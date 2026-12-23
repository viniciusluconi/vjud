package stringutil

import "testing"

func TestBrazilMobileVariant(t *testing.T) {
	for in, want := range map[string]string{
		"5541988887777": "554188887777",
		"554188887777":  "5541988887777",
		"554133334444":  "", // landline
		"5541933334444": "", // no mobile is written without its 9 and starting with 3
		"15550000200":   "",
		"5541":          "",
		"":              "",
	} {
		if got := BrazilMobileVariant(in); got != want {
			t.Errorf("BrazilMobileVariant(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFormatWhatsAppNumber(t *testing.T) {
	for in, want := range map[string]string{
		"5541988887777": "+55 41 98888 7777",
		"554188887777":  "+55 41 8888 7777",
		"15550000200":   "+15550000200",
		"":              "",
	} {
		if got := FormatWhatsAppNumber(in); got != want {
			t.Errorf("FormatWhatsAppNumber(%q) = %q, want %q", in, got, want)
		}
	}
}
