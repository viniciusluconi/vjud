package businesshours

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
)

func TestValidate(t *testing.T) {
	m := &Manager{i18n: testutil.NewI18n(t)}
	for name, tc := range map[string]struct {
		hours, holidays string
		wantErr         bool
	}{
		"always open":           {"", "", false},
		"always open, null":     {"null", "null", false},
		"always open, empty":    {"{}", "[]", false},
		"a working day":         {`{"Monday":{"open":"07:30","close":"18:00"}}`, `[{"name":"Christmas","date":"2026-12-25"}]`, false},
		"through the night":     {`{"Monday":{"open":"22:00","close":"06:00"}}`, "", false},
		"clock that is not one": {`{"Monday":{"open":"25:99","close":"nope"}}`, "", true},
		"day without closing":   {`{"Monday":{"open":"09:00"}}`, "", true},
		"day that is not one":   {`{"Segunda":{"open":"09:00","close":"18:00"}}`, "", true},
		"hours as a list":       {`["09:00"]`, "", true},
		"holiday without date":  {"{}", `[{"name":"Christmas"}]`, true},
		"holiday day first":     {"{}", `[{"name":"Christmas","date":"25/12/2026"}]`, true},
	} {
		t.Run(name, func(t *testing.T) {
			if err := m.validate([]byte(tc.hours), []byte(tc.holidays)); (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, want one: %v", err, tc.wantErr)
			}
		})
	}
}
