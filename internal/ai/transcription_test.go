package ai

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/zerodha/logf"
)

func newTranscriptionManager(t *testing.T) *Manager {
	t.Helper()
	lo := logf.New(logf.Opts{})
	return &Manager{lo: &lo, providerHTTPClient: http.DefaultClient}
}

func TestTranscribeSendsWhisperForm(t *testing.T) {
	var (
		gotAuth, gotModel, gotLang, gotPrompt, gotTemp, gotFormat, gotFile string
		gotAudio                                                           []byte
	)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/openai/v1/audio/transcriptions" {
			t.Errorf("path = %s", r.URL.Path)
		}
		gotAuth = r.Header.Get("Authorization")
		if err := r.ParseMultipartForm(1 << 20); err != nil {
			t.Fatalf("parsing form: %v", err)
		}
		gotModel = r.FormValue("model")
		gotLang = r.FormValue("language")
		gotPrompt = r.FormValue("prompt")
		gotTemp = r.FormValue("temperature")
		gotFormat = r.FormValue("response_format")
		f, hdr, err := r.FormFile("file")
		if err != nil {
			t.Fatalf("reading file: %v", err)
		}
		gotFile = hdr.Filename
		gotAudio, _ = io.ReadAll(f)
		_, _ = w.Write([]byte(`{"text":"  Olá, quero negociar a parcela.  "}`))
	}))
	defer srv.Close()

	m := newTranscriptionManager(t)
	cfg := models.ProviderConfig{BaseURL: srv.URL + "/openai/v1/", APIKey: "gsk_test", Model: "whisper-large-v3-turbo", Language: "PT", Instructions: "boleto, parcela, acordo"}
	text, err := m.transcribeWith(context.Background(), cfg, []byte("OggS-fake"), "audio/ogg; codecs=opus")
	if err != nil {
		t.Fatalf("transcribe: %v", err)
	}
	if text != "Olá, quero negociar a parcela." {
		t.Errorf("text = %q", text)
	}
	checks := map[string][2]string{
		"auth":            {gotAuth, "Bearer gsk_test"},
		"model":           {gotModel, "whisper-large-v3-turbo"},
		"language":        {gotLang, "pt"},
		"prompt":          {gotPrompt, "boleto, parcela, acordo"},
		"temperature":     {gotTemp, "0"},
		"response_format": {gotFormat, "json"},
		"filename":        {gotFile, "audio.ogg"},
		"audio":           {string(gotAudio), "OggS-fake"},
	}
	for name, c := range checks {
		if c[0] != c[1] {
			t.Errorf("%s = %q, want %q", name, c[0], c[1])
		}
	}
}

func TestTranscribeErrors(t *testing.T) {
	m := newTranscriptionManager(t)

	if _, err := m.transcribeWith(context.Background(), models.ProviderConfig{APIKey: "k", Model: "w"}, []byte("x"), "audio/amr"); !errors.Is(err, ErrAudioFormatUnsupported) {
		t.Errorf("amr: err = %v, want ErrAudioFormatUnsupported", err)
	}
	if _, err := m.transcribeWith(context.Background(), models.ProviderConfig{APIKey: "k", Model: "w"}, make([]byte, maxTranscriptionBytes+1), "audio/ogg"); !errors.Is(err, ErrAudioTooLarge) {
		t.Errorf("too large: err = %v, want ErrAudioTooLarge", err)
	}

	unauthorized := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer unauthorized.Close()
	if _, err := m.transcribeWith(context.Background(), models.ProviderConfig{BaseURL: unauthorized.URL, APIKey: "bad", Model: "w"}, []byte("x"), "audio/mpeg"); !errors.Is(err, ErrInvalidAPIKey) {
		t.Errorf("401: err = %v, want ErrInvalidAPIKey", err)
	}

	badRequest := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":{"message":"could not process file"}}`))
	}))
	defer badRequest.Close()
	if _, err := m.transcribeWith(context.Background(), models.ProviderConfig{BaseURL: badRequest.URL, APIKey: "k", Model: "w"}, []byte("x"), "audio/mpeg"); err == nil || !strings.Contains(err.Error(), "could not process file") {
		t.Errorf("400: err = %v, want the provider's message", err)
	}
}

func TestTranscribeRetriesServerErrors(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) == 1 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte(`{"text":"ok"}`))
	}))
	defer srv.Close()

	m := newTranscriptionManager(t)
	text, err := m.transcribeWith(context.Background(), models.ProviderConfig{BaseURL: srv.URL, APIKey: "k", Model: "w"}, []byte("x"), "audio/ogg")
	if err != nil || text != "ok" {
		t.Fatalf("text = %q, err = %v", text, err)
	}
	if calls.Load() != 2 {
		t.Errorf("calls = %d, want 2", calls.Load())
	}
}

func TestTranscribableAudio(t *testing.T) {
	for ct, want := range map[string]bool{
		"audio/ogg; codecs=opus": true,
		"audio/OGG":              true,
		"audio/mpeg":             true,
		"audio/mp4":              true,
		"audio/amr":              false,
		"audio/aac":              false,
		"image/png":              false,
	} {
		if got := TranscribableAudio(ct); got != want {
			t.Errorf("TranscribableAudio(%q) = %v, want %v", ct, got, want)
		}
	}
}

func TestSilentWAVHeader(t *testing.T) {
	wav := silentWAV(1e9)
	if len(wav) != 44+32000 || string(wav[:4]) != "RIFF" || string(wav[8:12]) != "WAVE" || string(wav[36:40]) != "data" {
		t.Errorf("unexpected WAV: len %d, header %q", len(wav), wav[:12])
	}
}

func TestKeylessTranscriptionURL(t *testing.T) {
	for url, want := range map[string]bool{
		"http://whisper:8000/v1":         true,
		"http://localhost:8000/v1":       true,
		"http://127.0.0.1:8000/v1":       true,
		"http://172.18.0.9:8000/v1":      true,
		"http://192.168.1.20/v1":         true,
		"http://[::1]:8000/v1":           true,
		"https://api.groq.com/openai/v1": false,
		"https://api.openai.com/v1":      false,
		"http://8.8.8.8/v1":              false,
		"":                               false,
		"whisper:8000":                   false,
	} {
		if got := keylessTranscriptionURL(url); got != want {
			t.Errorf("keylessTranscriptionURL(%q) = %v, want %v", url, got, want)
		}
	}
}

func TestTranscriptionConfiguredWithoutKey(t *testing.T) {
	local := models.ProviderConfig{BaseURL: "http://whisper:8000/v1", Model: "Systran/faster-whisper-small"}
	if !transcriptionConfigured(local) {
		t.Error("a local Whisper with a model needs no key")
	}
	remote := models.ProviderConfig{BaseURL: "https://api.groq.com/openai/v1", Model: "whisper-large-v3-turbo"}
	if transcriptionConfigured(remote) {
		t.Error("a remote provider without a key must stay off")
	}
	local.Model = ""
	if transcriptionConfigured(local) {
		t.Error("no model means off")
	}
}
