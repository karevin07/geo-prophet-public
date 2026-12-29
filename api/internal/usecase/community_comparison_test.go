package usecase

import (
	"context"
	"errors"
	"github.com/geo-prophet/geo-prophet/api/internal/domain"
	"testing"
	"time"
)

func (*communityRepositoryStub) ImportedRentalsByCity(context.Context, string) ([]string, []string, error) {
	return nil, nil, nil
}
func (s *communityRepositoryStub) CommunitySalesWindow(context.Context, string, time.Time, time.Time) ([]domain.Transaction, error) {
	return s.sales, nil
}
func (s *communityRepositoryStub) CommunityLeasesWindow(ctx context.Context, id string, from, _ time.Time) (int, *float64, *float64, error) {
	return s.CommunityLeases(ctx, id, from)
}

type comparisonStub struct {
	communityRepositoryStub
	saleSeasons, rentSeasons map[string][]string
	salesByID                map[string][]domain.Transaction
	window, rentWindow       [2]time.Time
	err                      error
}

func (s *comparisonStub) ImportedSalesByCity(_ context.Context, city string) ([]string, []string, error) {
	return s.saleSeasons[city], nil, s.err
}
func (s *comparisonStub) ImportedRentalsByCity(_ context.Context, city string) ([]string, []string, error) {
	return s.rentSeasons[city], nil, nil
}
func (s *comparisonStub) CommunitySalesWindow(_ context.Context, id string, from, to time.Time) ([]domain.Transaction, error) {
	s.window = [2]time.Time{from, to}
	return s.salesByID[id], nil
}
func (s *comparisonStub) CommunityLeasesWindow(_ context.Context, _ string, from, to time.Time) (int, *float64, *float64, error) {
	s.rentWindow = [2]time.Time{from, to}
	return s.leases, s.rentPerPing, s.monthlyRent, nil
}

func comparisonFixture() (*CommunityService, *comparisonStub, []string) {
	ids := []string{"aaaaaaaaaaaa", "bbbbbbbbbbbb"}
	first, second := communityRecord("測試街", "1號"), communityRecord("測試街", "2號")
	first.ID, second.ID, second.CityCode = ids[0], ids[1], "f"
	s := &comparisonStub{communityRepositoryStub: communityRepositoryStub{byID: []domain.CommunityRecord{second, first}, leases: 3, rentPerPing: new(1000.0), monthlyRent: new(30000.0)}, saleSeasons: map[string][]string{"a": {"115S3"}, "f": {"115S2"}}, rentSeasons: map[string][]string{"a": {"115S2"}, "f": {"115S2"}}, salesByID: map[string][]domain.Transaction{}}
	service := NewCommunityService(s)
	service.now = func() time.Time { return time.Date(2026, 10, 13, 0, 0, 0, 0, time.UTC) }
	return service, s, ids
}

func TestCommunityComparisonSharedWindow(t *testing.T) {
	service, s, ids := comparisonFixture()
	for _, id := range ids {
		for range 5 {
			s.salesByID[id] = append(s.salesByID[id], communitySale("2025-06-01", 600000, "三層"), communitySale("2024-06-01", 500000, "三層"))
		}
		special := communitySale("2025-06-01", 100000, "三層")
		special.SpecialReasons = []string{"親友交易"}
		s.salesByID[id] = append(s.salesByID[id], communitySale("2026-03-01", 100000, "三層"), special)
	}
	report, err := service.Compare(context.Background(), ids)
	if err != nil {
		t.Fatal(err)
	}
	if report.From != "2025-03" || report.Through != "2026-02" || report.RentFrom != "2023-03" || !report.RentCoverage {
		t.Fatalf("window: %+v", report)
	}
	if s.window[0].Format("2006-01") != "2022-01" || s.window[1].Format("2006-01") != "2026-03" || s.rentWindow[1] != s.window[1] {
		t.Fatalf("query windows: %v %v", s.window, s.rentWindow)
	}
	for index, item := range report.Communities {
		if item.Community.ID != ids[index] || item.RecentSales != 5 || item.PreviousSales != 5 || item.MedianPricePerPing == nil || *item.MedianPricePerPing != 600000 || item.PriceYoY == nil || *item.PriceYoY < .19 || *item.PriceYoY > .21 {
			t.Fatalf("comparison: %+v", item)
		}
		if item.Rent == nil || item.Rent.GrossYield == nil || *item.Rent.GrossYield < .02 || *item.Rent.GrossYield > .022 {
			t.Fatalf("rent: %+v", item.Rent)
		}
		if len(item.Years) != 5 || item.Years[4].MedianPricePerPing != nil || !item.Years[4].Provisional {
			t.Fatalf("years: %+v", item.Years)
		}
	}
}

func TestCommunityComparisonThresholds(t *testing.T) {
	for _, counts := range [][3]int{{2, 5, 2}, {3, 4, 3}, {4, 5, 3}, {5, 5, 3}} {
		service, s, ids := comparisonFixture()
		s.leases = counts[2]
		for _, id := range ids {
			for range counts[0] {
				s.salesByID[id] = append(s.salesByID[id], communitySale("2025-06-01", 600000, "三層"))
			}
			for range counts[1] {
				s.salesByID[id] = append(s.salesByID[id], communitySale("2024-06-01", 500000, "三層"))
			}
		}
		report, err := service.Compare(context.Background(), ids)
		if err != nil {
			t.Fatal(err)
		}
		item := report.Communities[0]
		if (item.MedianPricePerPing != nil) != (counts[0] >= 3) || (item.PriceYoY != nil) != (counts[0] >= 5 && counts[1] >= 5) || (item.Rent.MedianMonthlyRent != nil) != (counts[2] >= 3) {
			t.Fatalf("thresholds %v: %+v", counts, item)
		}
	}
}

func TestCommunityComparisonCoverageAndInput(t *testing.T) {
	service, s, ids := comparisonFixture()
	delete(s.saleSeasons, "f")
	report, err := service.Compare(context.Background(), ids)
	if err != nil || report.Through != "" || len(report.Communities) != 2 || report.Communities[0].Rent != nil {
		t.Fatalf("missing sales: %+v %v", report, err)
	}
	s.saleSeasons["f"] = []string{"115S2"}
	delete(s.rentSeasons, "f")
	report, err = service.Compare(context.Background(), ids)
	if err != nil || report.Through != "2026-02" || report.RentCoverage || report.Communities[0].Rent != nil {
		t.Fatalf("missing rentals: %+v %v", report, err)
	}
	for _, invalid := range [][]string{nil, ids[:1], {ids[0], ids[0]}, {"invalid", ids[0]}, {ids[0], ids[1], "cccccccccccc", "dddddddddddd"}} {
		if _, err := service.Compare(context.Background(), invalid); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("input %v: %v", invalid, err)
		}
	}
	if _, err := service.Compare(context.Background(), []string{ids[0], "cccccccccccc"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing ID: %v", err)
	}
	s.err = context.Canceled
	if _, err := service.Compare(context.Background(), ids); !errors.Is(err, context.Canceled) {
		t.Fatalf("repository error: %v", err)
	}
}

func TestCommunityComparisonUsesOlderRentalCoverageAndCapsFutureImports(t *testing.T) {
	service, stub, ids := comparisonFixture()
	stub.saleSeasons["f"] = []string{"115S3"}
	report, err := service.Compare(context.Background(), ids)
	if err != nil || report.Through != "2026-02" {
		t.Fatalf("older rental cutoff: %+v %v", report, err)
	}
	delete(stub.rentSeasons, "f")
	report, err = service.Compare(context.Background(), ids)
	if err != nil || report.Through <= "2026-02" || report.RentCoverage {
		t.Fatalf("sales-only cutoff: %+v %v", report, err)
	}
	for _, city := range []string{"a", "f"} {
		stub.saleSeasons[city], stub.rentSeasons[city] = []string{"150S2"}, []string{"150S2"}
	}
	report, err = service.Compare(context.Background(), ids)
	if err != nil || report.Through != "2026-09" {
		t.Fatalf("future coverage must stop at last month: %+v %v", report, err)
	}
}
