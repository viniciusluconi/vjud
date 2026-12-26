package fs

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNewRemovesCompressedCopies(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"a", "a.fasthttp.gz", "a.fasthttp.br", "deleted.fasthttp.zst", "report.gz"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := New(Opts{UploadPath: dir}); err != nil {
		t.Fatal(err)
	}
	left, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, file := range left {
		names = append(names, file.Name())
	}
	if len(names) != 2 || names[0] != "a" || names[1] != "report.gz" {
		t.Fatalf("files left = %v, want the uploads and nothing else", names)
	}
}
