package ai

// Speech to text for voice messages, through an OpenAI-compatible /audio/transcriptions endpoint
// (Groq's Whisper by default). Claude reads no audio, so this provider is what turns a voice
// message into text the agents and the AI assistant can read.

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
)

const (
	// DefaultTranscriptionBaseURL is used when the base URL is blank, as for the other providers.
	// New installs are seeded with Groq's endpoint (https://api.groq.com/openai/v1) instead.
	DefaultTranscriptionBaseURL = "https://api.openai.com/v1"

	// maxTranscriptionBytes is the smallest upload limit among the Whisper APIs (OpenAI, Groq free tier).
	maxTranscriptionBytes = 25 * 1024 * 1024
	// maxTranscriptionPromptBytes keeps the vocabulary hint inside Whisper's 224-token prompt.
	maxTranscriptionPromptBytes = 600
	maxTranscriptionRetries     = 2
)

var (
	// ErrTranscriptionDisabled means no transcription provider is configured.
	ErrTranscriptionDisabled = errors.New("audio transcription is not configured")
	// ErrAudioFormatUnsupported means the Whisper APIs do not read this kind of audio (AMR, raw AAC).
	ErrAudioFormatUnsupported = errors.New("audio format is not supported for transcription")
	// ErrAudioTooLarge means the file is over the provider's upload limit.
	ErrAudioTooLarge = errors.New("audio file is too large to transcribe")
)

// transcriptionExtensions maps an audio content type to the file extension the Whisper APIs read the format from.
var transcriptionExtensions = map[string]string{
	"audio/ogg":    "ogg",
	"audio/opus":   "ogg",
	"audio/mpeg":   "mp3",
	"audio/mp3":    "mp3",
	"audio/mp4":    "m4a",
	"audio/m4a":    "m4a",
	"audio/x-m4a":  "m4a",
	"audio/wav":    "wav",
	"audio/x-wav":  "wav",
	"audio/wave":   "wav",
	"audio/webm":   "webm",
	"audio/flac":   "flac",
	"audio/x-flac": "flac",
}

// TranscribableAudio reports whether a file of this content type can be sent for transcription.
func TranscribableAudio(contentType string) bool {
	_, ok := transcriptionExtension(contentType)
	return ok
}

func transcriptionExtension(contentType string) (string, bool) {
	mediaType, _, err := mime.ParseMediaType(contentType)
	if err != nil {
		mediaType = contentType
	}
	ext, ok := transcriptionExtensions[strings.ToLower(strings.TrimSpace(mediaType))]
	return ext, ok
}

// TranscriptionEnabled reports whether a transcription provider has a key and a model.
func (m *Manager) TranscriptionEnabled() bool {
	cfg, err := m.getRawProviderConfig(models.ProviderTypeTranscription)
	return err == nil && cfg.APIKey != "" && cfg.Model != ""
}

// Transcribe returns the text spoken in an audio file, or "" when nothing was said.
func (m *Manager) Transcribe(ctx context.Context, audio []byte, contentType string) (string, error) {
	cfg, err := m.getProviderConfig(models.ProviderTypeTranscription)
	if err != nil {
		return "", err
	}
	if cfg.APIKey == "" || cfg.Model == "" {
		return "", ErrTranscriptionDisabled
	}
	return m.transcribeWith(ctx, cfg, audio, contentType)
}

// TranscriptionUserError turns a Transcribe error into one an agent can read.
func (m *Manager) TranscriptionUserError(err error) error {
	switch {
	case errors.Is(err, ErrTranscriptionDisabled):
		return envelope.NewError(envelope.InputError, m.i18n.T("ai.transcription.notConfigured"), nil)
	case errors.Is(err, ErrAudioFormatUnsupported):
		return envelope.NewError(envelope.InputError, m.i18n.T("ai.transcription.unsupportedFormat"), nil)
	case errors.Is(err, ErrAudioTooLarge):
		return envelope.NewError(envelope.InputError, m.i18n.T("ai.transcription.tooLarge"), nil)
	}
	var envErr envelope.Error
	if errors.As(err, &envErr) {
		return err
	}
	return m.providerError(err)
}

func (m *Manager) transcribeWith(ctx context.Context, cfg models.ProviderConfig, audio []byte, contentType string) (string, error) {
	ext, ok := transcriptionExtension(contentType)
	if !ok {
		return "", ErrAudioFormatUnsupported
	}
	if len(audio) == 0 {
		return "", nil
	}
	if len(audio) > maxTranscriptionBytes {
		return "", ErrAudioTooLarge
	}

	baseURL := strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	if baseURL == "" {
		baseURL = DefaultTranscriptionBaseURL
	}
	body, formType, err := transcriptionForm(cfg, audio, "audio."+ext)
	if err != nil {
		return "", err
	}

	ctx, cancel := context.WithTimeout(ctx, overallRequestTimeout)
	defer cancel()
	for attempt := 0; ; attempt++ {
		text, retryAfter, retryable, err := m.transcriptionRequest(ctx, baseURL, cfg.APIKey, formType, body)
		if err == nil {
			return text, nil
		}
		if !retryable || attempt >= maxTranscriptionRetries || errors.Is(err, context.Canceled) {
			return "", err
		}
		delay := retryAfter
		if delay <= 0 {
			delay = backoffDelay(attempt)
		}
		m.lo.Warn("retrying transcription after transient error", "attempt", attempt+1, "delay", delay.String(), "error", err)
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(delay):
		}
	}
}

// transcriptionForm builds the multipart body of an /audio/transcriptions request.
func transcriptionForm(cfg models.ProviderConfig, audio []byte, filename string) ([]byte, string, error) {
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	fields := [][2]string{
		{"model", cfg.Model},
		{"response_format", "json"},
		{"temperature", "0"},
	}
	if lang := strings.ToLower(strings.TrimSpace(cfg.Language)); lang != "" {
		fields = append(fields, [2]string{"language", lang})
	}
	if prompt := strings.TrimSpace(cfg.Instructions); prompt != "" {
		fields = append(fields, [2]string{"prompt", trimToRuneBoundary(prompt, maxTranscriptionPromptBytes)})
	}
	for _, f := range fields {
		if err := w.WriteField(f[0], f[1]); err != nil {
			return nil, "", fmt.Errorf("writing transcription form: %w", err)
		}
	}
	part, err := w.CreateFormFile("file", filename)
	if err != nil {
		return nil, "", fmt.Errorf("writing transcription form: %w", err)
	}
	if _, err := part.Write(audio); err != nil {
		return nil, "", fmt.Errorf("writing transcription form: %w", err)
	}
	if err := w.Close(); err != nil {
		return nil, "", fmt.Errorf("writing transcription form: %w", err)
	}
	return buf.Bytes(), w.FormDataContentType(), nil
}

// transcriptionRequest sends one attempt; retryAfter/retryable tell the caller whether and when to retry.
func (m *Manager) transcriptionRequest(ctx context.Context, baseURL, apiKey, formType string, body []byte) (string, time.Duration, bool, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/audio/transcriptions", bytes.NewReader(body))
	if err != nil {
		return "", 0, false, fmt.Errorf("creating request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Content-Type", formType)

	resp, err := m.providerHTTPClient.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return "", 0, false, ctx.Err()
		}
		return "", 0, true, fmt.Errorf("%w: making HTTP request: %w", ErrProviderUnavailable, err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, maxProviderResponseBytes))
	if err != nil {
		return "", 0, true, fmt.Errorf("reading response body: %w", err)
	}
	switch {
	case resp.StatusCode == http.StatusOK:
		var out struct {
			Text string `json:"text"`
		}
		if err := json.Unmarshal(respBytes, &out); err != nil {
			return "", 0, false, fmt.Errorf("parsing transcription response: %w", err)
		}
		return strings.TrimSpace(out.Text), 0, false, nil
	case resp.StatusCode == http.StatusUnauthorized:
		m.lo.Error("unauthorized from transcription provider (401)", "base_url", baseURL)
		return "", 0, false, ErrInvalidAPIKey
	case resp.StatusCode == http.StatusRequestEntityTooLarge:
		return "", 0, false, ErrAudioTooLarge
	case resp.StatusCode == http.StatusTooManyRequests:
		return "", parseRetryAfter(resp.Header.Get("Retry-After")), true, fmt.Errorf("%w: status %d: %s", ErrRateLimited, resp.StatusCode, string(respBytes))
	case resp.StatusCode >= 500:
		return "", 0, true, fmt.Errorf("%w: status %d: %s", ErrProviderUnavailable, resp.StatusCode, string(respBytes))
	default:
		return "", 0, false, fmt.Errorf("transcription API error: status %d: %s", resp.StatusCode, string(respBytes))
	}
}

// testTranscription sends one second of silence, which checks the key, the URL and the model.
func (m *Manager) testTranscription(ctx context.Context, cfg models.ProviderConfig) error {
	if cfg.APIKey == "" {
		return ErrApiKeyNotSet
	}
	_, err := m.transcribeWith(ctx, cfg, silentWAV(time.Second), "audio/wav")
	return err
}

// silentWAV returns a 16 kHz mono 16-bit PCM WAV file of silence.
func silentWAV(d time.Duration) []byte {
	const rate, channels, bits = 16000, 1, 16
	dataLen := int(d.Seconds()*rate) * channels * bits / 8
	var b bytes.Buffer
	b.WriteString("RIFF")
	_ = binary.Write(&b, binary.LittleEndian, uint32(36+dataLen))
	b.WriteString("WAVEfmt ")
	_ = binary.Write(&b, binary.LittleEndian, uint32(16))
	_ = binary.Write(&b, binary.LittleEndian, uint16(1))
	_ = binary.Write(&b, binary.LittleEndian, uint16(channels))
	_ = binary.Write(&b, binary.LittleEndian, uint32(rate))
	_ = binary.Write(&b, binary.LittleEndian, uint32(rate*channels*bits/8))
	_ = binary.Write(&b, binary.LittleEndian, uint16(channels*bits/8))
	_ = binary.Write(&b, binary.LittleEndian, uint16(bits))
	b.WriteString("data")
	_ = binary.Write(&b, binary.LittleEndian, uint32(dataLen))
	b.Write(make([]byte, dataLen))
	return b.Bytes()
}
