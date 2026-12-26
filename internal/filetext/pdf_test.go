package filetext

import (
	"bytes"
	"compress/zlib"
	"fmt"
	"testing"
)

func TestPDFTheProviderRefuses(t *testing.T) {
	for name, tc := range map[string]struct {
		blob          string
		pdf, password bool
	}{
		"plain":                    {"%PDF-1.4\ntrailer <</Root 1 0 R>>", true, false},
		"after a few other bytes":  {"\xef\xbb\xbf\n%PDF-1.4", true, false},
		"with a password":          {"%PDF-1.7\ntrailer\n<< /Root 1 0 R /Encrypt 12 0 R >>", true, true},
		"password in the trailer":  {"%PDF-1.6\ntrailer <</Encrypt<</Filter/Standard>>/Root 1 0 R>>", true, true},
		"text that talks about it": {"%PDF-1.4\n(use /Encrypt no arquivo)", true, false},
		"something else":           {"<html>erro 404</html>", false, false},
		"empty":                    {"", false, false},
	} {
		if pdf, password := IsPDF([]byte(tc.blob)), PDFEncrypted([]byte(tc.blob)); pdf != tc.pdf || password != tc.password {
			t.Errorf("%s: PDF %t, password %t, want %t and %t", name, pdf, password, tc.pdf, tc.password)
		}
	}
}

func TestPDFPages(t *testing.T) {
	var packed bytes.Buffer
	w := zlib.NewWriter(&packed)
	fmt.Fprint(w, "2 0 3 60 <</Type/Pages/Count 41/Kids[3 0 R]>> <</Type/Page/Parent 2 0 R>>")
	w.Close()

	for name, tc := range map[string]struct {
		blob string
		want int
	}{
		"page tree":      {"%PDF-1.4\n2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n3 0 obj <</Type /Page>>", 2},
		"no total":       {"%PDF-1.4\n3 0 obj <</Type /Page>> 4 0 obj <</Type/Page /Parent 2 0 R>>", 2},
		"object streams": {"%PDF-1.5\n1 0 obj\n<</Type/ObjStm/N 2/First 9/Filter/FlateDecode/Length 90>>\nstream\r\n" + packed.String() + "\nendstream", 41},
		"not a PDF":      {"hello", 0},
	} {
		if got := PDFPages([]byte(tc.blob)); got != tc.want {
			t.Errorf("%s: PDFPages = %d, want %d", name, got, tc.want)
		}
	}
}
