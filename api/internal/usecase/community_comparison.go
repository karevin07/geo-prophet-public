package usecase

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"time"

	"github.com/geo-prophet/geo-prophet/api/internal/domain"
)

var communityID = regexp.MustCompile(`^[0-9a-f]{12}$`)

// Compare never substitutes the current date for missing import coverage. Rental figures
// require coverage for every city; when available, sales and rents share the older cutoff.
func (service *CommunityService) Compare(ctx context.Context, ids []string) (domain.CommunityComparison, error) {
	report := domain.CommunityComparison{Communities: []domain.ComparedCommunity{}}
	if len(ids) < 2 || len(ids) > 3 {
		return report, fmt.Errorf("%w: choose 2 or 3 communities", ErrInvalidInput)
	}
	seen := map[string]bool{}
	for _, id := range ids {
		if !communityID.MatchString(id) || seen[id] {
			return report, fmt.Errorf("%w: invalid or duplicate community ID", ErrInvalidInput)
		}
		seen[id] = true
	}
	records, err := service.repository.CommunitiesByID(ctx, ids)
	if err != nil {
		return report, err
	}
	byID := map[string]domain.CommunityRecord{}
	cities := map[string]bool{}
	for _, record := range records {
		byID[record.ID] = record
		cities[record.CityCode] = true
	}
	for _, id := range ids {
		record, ok := byID[id]
		if !ok {
			return report, fmt.Errorf("%w: community %q", ErrNotFound, id)
		}
		report.Communities = append(report.Communities, domain.ComparedCommunity{Community: describeCommunity(record), Years: []domain.ComparedCommunityYear{}})
	}
	salesKnown, rentsKnown := true, true
	var salesThrough, rentThrough time.Time
	for city := range cities {
		seasons, releases, err := service.repository.ImportedSalesByCity(ctx, city)
		if err != nil {
			return report, err
		}
		registered, known := registeredThrough(seasons, releases)
		salesKnown = salesKnown && known
		if known && (salesThrough.IsZero() || registered.Before(salesThrough)) {
			salesThrough = registered
		}
		seasons, releases, err = service.repository.ImportedRentalsByCity(ctx, city)
		if err != nil {
			return report, err
		}
		registered, known = registeredThrough(seasons, releases)
		rentsKnown = rentsKnown && known
		if known && (rentThrough.IsZero() || registered.Before(rentThrough)) {
			rentThrough = registered
		}
	}
	if !salesKnown {
		return report, nil
	}
	if rentsKnown && rentThrough.Before(salesThrough) {
		salesThrough = rentThrough
	}
	through := completeThrough(salesThrough)
	now := service.now()
	lastMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0)
	if through.After(lastMonth) {
		through = lastMonth
	}
	from, to := through.AddDate(0, -11, 0), through.AddDate(0, 1, 0)
	rentFrom := to.AddDate(0, -communityRentMonths, 0)
	yearFrom := time.Date(through.Year()-4, 1, 1, 0, 0, 0, 0, time.UTC)
	report.From, report.Through, report.RentFrom = from.Format("2006-01"), through.Format("2006-01"), rentFrom.Format("2006-01")
	report.RentCoverage = rentsKnown
	for index, id := range ids {
		item := &report.Communities[index]
		sales, err := service.repository.CommunitySalesWindow(ctx, id, yearFrom, to)
		if err != nil {
			return report, err
		}
		current, previous := marketPrices(sales, from, to), marketPrices(sales, from.AddDate(-1, 0, 0), from)
		item.RecentSales, item.PreviousSales = len(current), len(previous)
		if len(current) >= minCommunityMedianSales {
			item.MedianPricePerPing = new(math.Round(median(current)))
		}
		if len(current) >= minCommunityYoYSales && len(previous) >= minCommunityYoYSales {
			item.PriceYoY = change(median(current), median(previous))
		}
		item.MedianAreaPing, _, _ = communityLayout(sales, from, to)
		if len(current) < minCommunityMedianSales {
			item.MedianAreaPing = nil
		}
		for year := yearFrom.Year(); year <= through.Year(); year++ {
			start := time.Date(year, 1, 1, 0, 0, 0, 0, time.UTC)
			end := start.AddDate(1, 0, 0)
			if end.After(to) {
				end = to
			}
			prices := marketPrices(sales, start, end)
			point := domain.ComparedCommunityYear{Year: year, Sales: len(prices), Provisional: year == through.Year() && through.Month() != time.December}
			if len(prices) >= minCommunityMedianSales {
				point.MedianPricePerPing = new(math.Round(median(prices)))
			}
			item.Years = append(item.Years, point)
		}
		if !rentsKnown {
			continue
		}
		count, perPing, monthly, err := service.repository.CommunityLeasesWindow(ctx, id, rentFrom, to)
		if err != nil {
			return report, err
		}
		item.Rent = &domain.CommunityRent{From: report.RentFrom, Leases: count}
		if count >= minCommunityLeases && perPing != nil && monthly != nil {
			item.Rent.MedianRentPerPing, item.Rent.MedianMonthlyRent = new(math.Round(*perPing)), new(math.Round(*monthly))
			if prices := marketPrices(sales, rentFrom, to); len(prices) >= minCommunityMedianSales && median(prices) > 0 {
				item.Rent.GrossYield = new(*perPing * 12 / median(prices))
			}
		}
	}
	return report, nil
}
