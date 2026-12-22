package main

import (
	"bytes"
	"encoding/base64"
	"testing"
)

func TestIsBrandingImage(t *testing.T) {
	// A 1x1 transparent PNG.
	png, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=")
	svg := []byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`)
	html := []byte(`<!DOCTYPE html><html><body><script>alert(1)</script></body></html>`)
	tests := []struct {
		name string
		ext  string
		data []byte
		want bool
	}{
		{"png", "png", png, true},
		{"svg", "svg", svg, true},
		{"png named jpg", "jpg", png, false},
		{"html named svg", "svg", html, false},
		{"html named png", "png", html, false},
		{"pdf extension", "pdf", png, false},
	}
	for _, tt := range tests {
		r := bytes.NewReader(tt.data)
		if got := isBrandingImage(tt.ext, r); got != tt.want {
			t.Errorf("%s: got %v, want %v", tt.name, got, tt.want)
		}
		if pos, _ := r.Seek(0, 1); pos != 0 {
			t.Errorf("%s: reader left at %d, want 0", tt.name, pos)
		}
	}
}
