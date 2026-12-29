package opendata

import (
	"context"
	"crypto/x509"
	"io"
	"net"
	"net/http"
	"strings"
	"syscall"
	"testing"
	"time"
)

type retryTransport func(*http.Request) (*http.Response, error)

func (transport retryTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return transport(request)
}

func TestTransportResetRetriesButCertificateErrorsDoNot(t *testing.T) {
	for _, tc := range []struct {
		name     string
		err      error
		attempts int
	}{
		{"reset", &net.OpError{Op: "read", Net: "tcp", Err: syscall.ECONNRESET}, 3},
		{"certificate", x509.UnknownAuthorityError{}, 1},
		{"missing_host", &net.DNSError{Err: "no such host", IsNotFound: true}, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			client := NewClient()
			client.RetryDelay = time.Millisecond
			client.HTTP = &http.Client{Transport: retryTransport(func(*http.Request) (*http.Response, error) {
				calls++
				return nil, tc.err
			})}
			if _, err := client.Open(context.Background(), "https://synthetic.test"); err == nil || calls != tc.attempts {
				t.Fatalf("calls=%d error=%v", calls, err)
			}
		})
	}
}

func TestRetryDelayParsesSecondsAndHTTPDate(t *testing.T) {
	if retryDelay("2") != 2*time.Second || retryDelay("-1") != 0 || retryDelay("bad") != 0 {
		t.Fatal("incorrect retry delay")
	}
	if delay := retryDelay(time.Now().Add(10 * time.Second).UTC().Format(http.TimeFormat)); delay < 8*time.Second || delay > 10*time.Second {
		t.Fatalf("HTTP date delay=%s", delay)
	}
}

func TestRetryClosesRejectedResponseBody(t *testing.T) {
	calls, closed := 0, false
	client := NewClient()
	client.RetryDelay = time.Millisecond
	client.HTTP = &http.Client{Transport: retryTransport(func(request *http.Request) (*http.Response, error) {
		calls++
		if calls == 1 {
			return &http.Response{StatusCode: 503, Status: "503 Service Unavailable", Header: http.Header{}, Body: &closeTrackedBody{closed: &closed}}, nil
		}
		if !closed {
			t.Fatal("rejected response body not closed")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("synthetic"))}, nil
	})}
	body, err := client.Open(context.Background(), "https://synthetic.test")
	if err != nil {
		t.Fatal(err)
	}
	if err := body.Close(); err != nil {
		t.Fatal(err)
	}
	if calls != 2 {
		t.Fatalf("calls=%d", calls)
	}
}

type closeTrackedBody struct{ closed *bool }

func (body *closeTrackedBody) Read([]byte) (int, error) { return 0, io.EOF }
func (body *closeTrackedBody) Close() error             { *body.closed = true; return nil }
