package usecase

import (
	"testing"
	"time"

	"github.com/geo-prophet/geo-prophet/api/internal/domain"
)

func TestSourceHealthIncludesMissingSourcesAndPreservesLastSuccess(t *testing.T) {
	now := time.Date(2026, 10, 13, 12, 0, 0, 0, time.UTC)
	finished := now.Add(-24 * time.Hour)
	snapshot := domain.DataStatusSnapshot{
		LatestRuns: []domain.ImportRunStatus{
			{ID: 2, Source: "nhi", Dataset: "nhi_facilities", Status: "failed", StartedAt: now, Error: "connection reset by peer"},
		},
		SourceSuccessfulRuns: []domain.ImportRunStatus{
			{ID: 1, Source: "nhi", Dataset: "nhi_facilities", Status: "succeeded", FinishedAt: &finished, RowsUpserted: 123},
		},
	}
	rows := sourceHealth(snapshot, now)
	if len(rows) != 25 {
		t.Fatalf("expected 25 tracked source/dataset/city combinations, got %d", len(rows))
	}
	for _, row := range rows {
		if row.Source == "nhi" {
			if row.Status != "failed" || row.ErrorKind != "download" || row.LastSuccessfulAt == nil || row.RowsUpserted == nil || *row.RowsUpserted != 123 {
				t.Fatalf("failed source must keep successful history: %+v", row)
			}
		} else if row.Status != "not_imported" || row.LastSuccessfulAt != nil || row.RowsUpserted != nil {
			t.Fatalf("missing source must not look healthy: %+v", row)
		}
	}
}

func TestSourceHealthStates(t *testing.T) {
	now := time.Date(2026, 10, 13, 12, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name, status, want string
		age                time.Duration
	}{
		{"fresh", "succeeded", "healthy", time.Hour},
		{"overdue", "succeeded", "stale", 31 * 24 * time.Hour},
		{"running", "running", "running", time.Hour},
		{"interrupted", "running", "interrupted", 7 * time.Hour},
	} {
		t.Run(tc.name, func(t *testing.T) {
			finished := now.Add(-tc.age)
			run := domain.ImportRunStatus{Source: "osm", Dataset: "osm_facilities", Status: tc.status, StartedAt: finished}
			snapshot := domain.DataStatusSnapshot{LatestRuns: []domain.ImportRunStatus{run}}
			if tc.status == "succeeded" {
				run.FinishedAt = &finished
				snapshot.SourceSuccessfulRuns = []domain.ImportRunStatus{run}
			}
			for _, row := range sourceHealth(snapshot, now) {
				if row.Source == "osm" && row.Status != tc.want {
					t.Fatalf("status=%s want=%s", row.Status, tc.want)
				}
			}
		})
	}
}

func TestSourceHealthOldReleaseReimportDoesNotResetFreshness(t *testing.T) {
	now := time.Date(2026, 10, 13, 12, 0, 0, 0, time.UTC)
	snapshot := domain.DataStatusSnapshot{SourceSuccessfulRuns: []domain.ImportRunStatus{
		{Source: "lvr", Dataset: "sales_release", CityCode: "a", Season: "1150801-1150810", FinishedAt: &now},
	}}
	for _, row := range sourceHealth(snapshot, now) {
		if row.Dataset == "sales_release" && row.CityCode == "a" && row.Status != "stale" {
			t.Fatalf("old release reimport status=%s", row.Status)
		}
	}
}
