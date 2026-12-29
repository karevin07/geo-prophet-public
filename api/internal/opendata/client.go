// Package opendata downloads files from Taiwanese government open data portals.
package opendata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	defaultDataGovBaseURL = "https://data.gov.tw/api/v2/rest/dataset/"
	defaultLVRBaseURL     = "https://plvr.land.moi.gov.tw"
	// The Taiwan extract is about 330 MB and refreshed daily.
	defaultOSMExtractURL = "https://download.geofabrik.de/asia/taiwan-latest.osm.pbf"
	userAgent            = "geo-prophet-importer/1.0"
)

type Client struct {
	HTTP           *http.Client
	DataGovBaseURL string
	LVRBaseURL     string
	OSMURL         string
	// RetryDelay is the initial retry delay; zero uses one second.
	RetryDelay time.Duration
}

func NewClient() *Client {
	return &Client{
		// The OpenStreetMap extract exceeds 300MB and downloads at about 150 KB/s from
		// abroad; the timeout guards against stalled transfers.
		HTTP:           &http.Client{Timeout: 90 * time.Minute},
		DataGovBaseURL: defaultDataGovBaseURL,
		LVRBaseURL:     defaultLVRBaseURL,
		OSMURL:         defaultOSMExtractURL,
	}
}

type datasetResponse struct {
	Success bool `json:"success"`
	Result  struct {
		Distribution []struct {
			Description string `json:"resourceDescription"`
			Format      string `json:"resourceFormat"`
			DownloadURL string `json:"resourceDownloadUrl"`
		} `json:"distribution"`
	} `json:"result"`
}

// LatestCSVURL returns the last CSV distribution of a data.gov.tw dataset. Datasets that
// publish one file per month (e.g. Taoyuan) list them oldest first.
func (client *Client) LatestCSVURL(ctx context.Context, datasetID string) (string, error) {
	body, err := client.Open(ctx, client.DataGovBaseURL+url.PathEscape(datasetID))
	if err != nil {
		return "", err
	}
	defer func() { _ = body.Close() }()
	var response datasetResponse
	if err = json.NewDecoder(body).Decode(&response); err != nil {
		return "", fmt.Errorf("decode dataset %s: %w", datasetID, err)
	}
	distributions := response.Result.Distribution
	for index := len(distributions) - 1; index >= 0; index-- {
		if strings.EqualFold(distributions[index].Format, "CSV") && distributions[index].DownloadURL != "" {
			return distributions[index].DownloadURL, nil
		}
	}
	return "", fmt.Errorf("dataset %s has no CSV distribution", datasetID)
}

// OSMExtractURL returns the Taiwan OpenStreetMap extract (Geofabrik).
func (client *Client) OSMExtractURL() string { return client.OSMURL }

// LVRSeasonURL returns the archive of one season (e.g. 115S2) with every city's CSV files.
func (client *Client) LVRSeasonURL(season string) string {
	query := url.Values{"season": {season}, "type": {"zip"}, "fileName": {"lvr_landcsv.zip"}}
	return client.LVRBaseURL + "/DownloadSeason?" + query.Encode()
}

// LVRCurrentURL returns the archive of the latest 10-day release (本期資料).
func (client *Client) LVRCurrentURL() string {
	query := url.Values{"type": {"zip"}, "fileName": {"lvr_landcsv.zip"}}
	return client.LVRBaseURL + "/Download?" + query.Encode()
}

// Open issues a GET request and returns the body of a successful response.
func (client *Client) Open(ctx context.Context, target string) (io.ReadCloser, error) {
	for attempt := 0; attempt < 3; attempt++ {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		body, retryAfter, retry, err := client.openOnce(ctx, target)
		if err == nil || !retry || attempt == 2 {
			return body, err
		}
		delay := client.RetryDelay
		if delay <= 0 {
			delay = time.Second
		}
		delay *= time.Duration(1 << attempt)
		if retryAfter > delay {
			delay = retryAfter
		}
		if delay > 30*time.Second {
			delay = 30 * time.Second
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return nil, ctx.Err()
		case <-timer.C:
		}
	}
	panic("unreachable")
}

// Only retry failures before handing the streaming body to the caller. A failed
// read after this point must fail the import rather than concatenate two files.
func (client *Client) openOnce(ctx context.Context, target string) (io.ReadCloser, time.Duration, bool, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, 0, false, fmt.Errorf("build request: %w", err)
	}
	request.Header.Set("User-Agent", userAgent)
	response, err := client.HTTP.Do(request)
	if err != nil {
		retry := ctx.Err() == nil && retryableDownloadError(err)
		return nil, 0, retry, fmt.Errorf("get %s: %w", target, err)
	}
	if response.StatusCode != http.StatusOK {
		_ = response.Body.Close()
		retry := response.StatusCode == 408 || response.StatusCode == 429 || response.StatusCode == 500 || response.StatusCode == 502 || response.StatusCode == 503 || response.StatusCode == 504
		return nil, retryDelay(response.Header.Get("Retry-After")), retry, fmt.Errorf("get %s: unexpected status %s", target, response.Status)
	}
	return response.Body, 0, false, nil
}

func retryDelay(value string) time.Duration {
	if seconds, err := strconv.ParseInt(value, 10, 32); err == nil && seconds > 0 {
		return time.Duration(seconds) * time.Second
	}
	if date, err := http.ParseTime(value); err == nil && date.After(time.Now()) {
		return time.Until(date)
	}
	return 0
}

func retryableDownloadError(err error) bool {
	var requestError *url.Error
	if errors.As(err, &requestError) {
		err = requestError.Err
	}
	var dnsError *net.DNSError
	if errors.As(err, &dnsError) && dnsError.IsNotFound {
		return false
	}
	var networkError net.Error
	return errors.As(err, &networkError) || errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF)
}
