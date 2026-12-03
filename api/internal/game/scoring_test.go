package game

import "testing"

// Expected values computed independently from the SQL formula:
// round(5000 * exp(-(end-start)/11.5)), 0 outside the range.
func TestScoreRange(t *testing.T) {
	cases := []struct {
		start, end, target     int
		wantScore              int
		wantBust, wantBullseye bool
	}{
		{2000, 2000, 2000, 5000, false, true},  // exact bullseye, width 0
		{1995, 2005, 2000, 2096, false, false}, // width 10, in range
		{1990, 2010, 2000, 878, false, false},  // width 20, in range
		{1990, 1999, 2000, 0, true, false},     // target just outside
		{1970, 2025, 2050, 0, true, false},     // way outside
	}

	for _, c := range cases {
		score, bust, bullseye := ScoreRange(c.start, c.end, c.target)
		if score != c.wantScore || bust != c.wantBust || bullseye != c.wantBullseye {
			t.Errorf("ScoreRange(%d,%d,%d) = (%d,%v,%v), want (%d,%v,%v)",
				c.start, c.end, c.target, score, bust, bullseye, c.wantScore, c.wantBust, c.wantBullseye)
		}
	}
}
