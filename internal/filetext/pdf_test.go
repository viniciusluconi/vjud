package filetext

import (
	"bytes"
	"compress/zlib"
	"fmt"
	"testing"
)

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
