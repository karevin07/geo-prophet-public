package opendata_test

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/geo-prophet/geo-prophet/api/internal/opendata"
)

func TestDownloadRetryPolicy(t *testing.T) {
	for _, status := range []int{408, 429, 500, 502, 503, 504, 400, 401, 403, 404} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				if calls == 1 {
					w.WriteHeader(status)
					return
				}
				_, _ = w.Write([]byte("synthetic data"))
			}))
			defer server.Close()
			client := opendata.NewClient()
			client.RetryDelay = time.Millisecond
			body, err := client.Open(context.Background(), server.URL)
			if status == 408 || status == 429 || status >= 500 {
				if err != nil || calls != 2 {
					t.Fatalf("calls=%d error=%v", calls, err)
				}
				defer func() { _ = body.Close() }()
				data, readErr := io.ReadAll(body)
				if readErr != nil || string(data) != "synthetic data" {
					t.Fatalf("body=%q error=%v", data, readErr)
				}
			} else if err == nil || calls != 1 {
				t.Fatalf("permanent error retried: calls=%d error=%v", calls, err)
			}
		})
	}
}

func TestDownloadRetriesAreBounded(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer server.Close()
	client := opendata.NewClient()
	client.RetryDelay = time.Millisecond
	if _, err := client.Open(context.Background(), server.URL); err == nil || calls != 3 {
		t.Fatalf("calls=%d error=%v", calls, err)
	}
}

func TestDownloadRetryWaitCanBeCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Retry-After", "30")
		w.WriteHeader(http.StatusTooManyRequests)
		cancel()
	}))
	defer server.Close()
	client := opendata.NewClient()
	start := time.Now()
	if _, err := client.Open(ctx, server.URL); !errors.Is(err, context.Canceled) {
		t.Fatalf("error=%v", err)
	}
	if time.Since(start) > time.Second {
		t.Fatal("cancellation did not interrupt retry wait")
	}
}
