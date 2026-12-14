package orvya

import (
	"context"
	"os"
	"testing"
)

// TestIntegration runs the real lookups through the tunnel. It is skipped unless ORVYA_DB_HOST is
// set and prints only counts, never personal data.
func TestIntegration(t *testing.T) {
	if os.Getenv("ORVYA_DB_HOST") == "" {
		t.Skip("ORVYA_DB_HOST not set")
	}
	c, err := NewFromEnv()
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := c.Ping(ctx); err != nil {
		t.Fatal(err)
	}
	var phones []string
	if err := c.db.Select(&phones, `SELECT tel_devedor FROM libredesk_agent.acordos WHERE length(tel_devedor) >= 10 AND situacao = 'OPEN' ORDER BY atualizado_em DESC LIMIT 15`); err != nil {
		t.Fatal(err)
	}
	found, withLawsuit, withAgreement, clean := 0, 0, 0, 0
	problems := map[string]int{}
	for _, ph := range phones {
		people, err := c.FindByPhone(ctx, "+55"+ph)
		if err != nil {
			t.Fatal(err)
		}
		if len(people) == 0 {
			continue
		}
		found++
		ls, err := c.LawsuitsAsDebtor(ctx, people[0].ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(ls) == 0 {
			continue
		}
		withLawsuit++
		ids := []string{}
		for _, l := range ls {
			ids = append(ids, l.ID)
		}
		ags, err := c.AgreementsOf(ctx, ids)
		if err != nil {
			t.Fatal(err)
		}
		if len(ags) > 0 {
			withAgreement++
		}
		for _, a := range ags {
			if len(a.Problems) == 0 {
				clean++
			}
			for _, p := range a.Problems {
				problems[p]++
			}
		}
		if len(people[0].Name) > 3 {
			if byName, err := c.FindByFullName(ctx, people[0].Name); err != nil || len(byName) == 0 {
				t.Fatalf("full name lookup failed: %v %d", err, len(byName))
			}
		}
	}
	t.Logf("phones=%d found=%d withLawsuit=%d withAgreement=%d cleanAgreements=%d problems=%v", len(phones), found, withLawsuit, withAgreement, clean, problems)
	if found == 0 {
		t.Fatal("no person found by agreement phone")
	}
}
