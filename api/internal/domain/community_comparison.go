package domain

// CommunityComparison uses one coverage cutoff for every selected community.
type CommunityComparison struct {
	From         string              `json:"from"`
	Through      string              `json:"through"`
	RentFrom     string              `json:"rentFrom"`
	RentCoverage bool                `json:"rentCoverage"`
	Communities  []ComparedCommunity `json:"communities"`
}

type ComparedCommunity struct {
	Community          Community               `json:"community"`
	RecentSales        int                     `json:"recentSales"`
	PreviousSales      int                     `json:"previousSales"`
	MedianPricePerPing *float64                `json:"medianPricePerPing"`
	PriceYoY           *float64                `json:"priceYoY"`
	MedianAreaPing     *float64                `json:"medianAreaPing"`
	Rent               *CommunityRent          `json:"rent"`
	Years              []ComparedCommunityYear `json:"years"`
}

type ComparedCommunityYear struct {
	Year               int      `json:"year"`
	Sales              int      `json:"sales"`
	MedianPricePerPing *float64 `json:"medianPricePerPing"`
	Provisional        bool     `json:"provisional"`
}
