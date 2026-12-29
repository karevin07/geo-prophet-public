package usecase

import (
	"fmt"
	"strings"
	"time"

	"github.com/geo-prophet/geo-prophet/api/internal/domain"
)

func sourceKey(source, dataset, city string) string {
	return fmt.Sprintf("%s|%s|%s", source, dataset, city)
}

func sourceHealth(snapshot domain.DataStatusSnapshot, now time.Time) []domain.SourceHealth {
	latest := make(map[string]domain.ImportRunStatus)
	succeeded := make(map[string]domain.ImportRunStatus)
	for _, run := range snapshot.LatestRuns {
		latest[sourceKey(run.Source, run.Dataset, run.CityCode)] = run
	}
	for _, run := range snapshot.SourceSuccessfulRuns {
		succeeded[sourceKey(run.Source, run.Dataset, run.CityCode)] = run
	}
	result := make([]domain.SourceHealth, 0)
	add := func(source, dataset, city string, maxAge time.Duration) {
		key := sourceKey(source, dataset, city)
		health := domain.SourceHealth{Source: source, Dataset: dataset, CityCode: city, Status: "not_imported"}
		stale := false
		if success, ok := succeeded[key]; ok && success.FinishedAt != nil {
			health.LastSuccessfulAt = success.FinishedAt
			health.RowsUpserted = &success.RowsUpserted
			health.Status = "healthy"
			basis := *success.FinishedAt
			if source == "lvr" && strings.HasSuffix(dataset, "_release") {
				if end, valid := releasePeriodEnd(success.Season); valid {
					basis = end
				}
			}
			stale = maxAge > 0 && now.Sub(basis) > maxAge
			if stale {
				health.Status = "stale"
			}
		}
		if run, ok := latest[key]; ok {
			health.LastAttemptAt, health.RunID = &run.StartedAt, run.ID
			switch run.Status {
			case "running":
				health.Status = "running"
				if run.FinishedAt == nil && now.Sub(run.StartedAt) > staleRun {
					health.Status = "interrupted"
				}
			case "failed":
				health.Status, health.ErrorKind = "failed", ErrorKind(run.Error)
				if source == "lvr" && health.ErrorKind == "unpublished" {
					if health.LastSuccessfulAt == nil {
						health.Status = "not_imported"
					} else if stale {
						health.Status = "stale"
					} else {
						health.Status = "healthy"
					}
				}
			}
		}
		result = append(result, health)
	}
	for _, city := range []string{"a", "f", "h"} {
		for _, dataset := range archiveDatasets {
			age := time.Duration(0) // Historic backfills are manual, not freshness signals.
			if dataset == "sales_release" || dataset == "rentals_release" || dataset == "presales_release" {
				age = staleReleaseAge
			}
			add("lvr", dataset, city, age)
		}
		add("addresspoint", "door_numbers", city, 30*24*time.Hour)
	}
	add("tdx", "transit", "", 7*24*time.Hour)
	for _, pair := range [][2]string{{"osm", "osm_facilities"}, {"nhi", "nhi_facilities"}, {"moe", "moe_schools"}} {
		add(pair[0], pair[1], "", 30*24*time.Hour)
	}
	return result
}
