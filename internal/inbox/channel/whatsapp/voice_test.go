package whatsapp

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/conversation/models"
)

// oggPage builds one Ogg page; the parser does not check the CRC, so it stays zero.
func oggPage(granule int64, packets ...[]byte) []byte {
	var table, body []byte
	for _, packet := range packets {
		size := len(packet)
		for size >= 255 {
			table = append(table, 255)
			size -= 255
		}
		table = append(table, byte(size))
		body = append(body, packet...)
	}
	page := []byte("OggS\x00\x00")
	page = binary.LittleEndian.AppendUint64(page, uint64(granule))
	page = append(page, make([]byte, 12)...) // serial, sequence and CRC
	page = append(page, byte(len(table)))
	page = append(page, table...)
	return append(page, body...)
}

// testOggOpus is a 2.5 second recording: one second of silence, then speech, then silence.
func testOggOpus() []byte {
	head := append([]byte("OpusHead\x01\x01"), 0x38, 0x01) // pre-skip 312
	head = append(head, make([]byte, 7)...)
	var stream bytes.Buffer
	stream.Write(oggPage(0, head))
	stream.Write(oggPage(0, []byte("OpusTags")))
	var packets [][]byte
	for i := range 125 { // 20 ms packets
		size := 4
		if i >= 50 && i < 100 {
			size = 120
		}
		packets = append(packets, bytes.Repeat([]byte{0xfc}, size))
	}
	stream.Write(oggPage(60*960, packets[:60]...))
	stream.Write(oggPage(125*960+312, packets[60:]...))
	return stream.Bytes()
}

func TestParseOggOpus(t *testing.T) {
	voice, ok := parseOggOpus(testOggOpus())
	if !ok {
		t.Fatal("a valid Ogg Opus stream was not recognised")
	}
	if voice.Seconds != 3 {
		t.Fatalf("seconds = %d, want 3 (2.5 rounds up)", voice.Seconds)
	}
	if len(voice.Waveform) != 64 {
		t.Fatalf("waveform has %d bars, want 64", len(voice.Waveform))
	}
	// Silence draws flat bars and speech the full height.
	if voice.Waveform[0] != 0 || voice.Waveform[63] != 0 || voice.Waveform[32] != 100 {
		t.Fatalf("unexpected waveform: %v", voice.Waveform)
	}
	for _, bad := range [][]byte{nil, []byte("RIFF....WAVEfmt "), testOggOpus()[:40]} {
		if _, ok := parseOggOpus(bad); ok {
			t.Fatalf("accepted %q as Ogg Opus", bad)
		}
	}
	// A packet longer than a page's 255 byte segment is joined back together.
	long := append(oggPage(0, append([]byte("OpusHead\x01\x01"), make([]byte, 9)...)), oggPage(0, []byte("OpusTags"))...)
	long = append(long, oggPage(48000, bytes.Repeat([]byte{1}, 700))...)
	if voice, ok := parseOggOpus(long); !ok || voice.Seconds != 1 {
		t.Fatalf("long packet: %+v %v", voice, ok)
	}
}

func TestVoiceNoteFor(t *testing.T) {
	ogg := testOggOpus()
	for contentType, want := range map[string]bool{
		"audio/ogg":                true,
		"audio/ogg; codecs=opus":   true,
		"audio/opus":               true,
		"audio/mpeg":               false,
		"application/octet-stream": false,
	} {
		if _, ok := voiceNoteFor(attachment.Attachment{ContentType: contentType, Content: ogg}); ok != want {
			t.Errorf("%s: voice = %v, want %v", contentType, ok, want)
		}
	}
	if _, ok := voiceNoteFor(attachment.Attachment{ContentType: "audio/ogg", Content: []byte("not ogg")}); ok {
		t.Error("an audio/ogg that is not Ogg Opus was taken for a voice message")
	}
}

// browser-voice.ogg is what the composer's recorder uploads: Chrome's WebM recording of its fake
// microphone (a beep), moved into Ogg Opus in the browser. 4.08 seconds, mono.
func TestParseBrowserRecording(t *testing.T) {
	data, err := os.ReadFile("testdata/browser-voice.ogg")
	if err != nil {
		t.Fatal(err)
	}
	voice, ok := voiceNoteFor(attachment.Attachment{ContentType: "audio/ogg", Content: data})
	if !ok {
		t.Fatal("the browser's recording was not taken for a voice message")
	}
	if voice.Seconds != 4 {
		t.Errorf("seconds = %d, want 4 (4.08 rounded)", voice.Seconds)
	}
	if len(voice.Waveform) != voiceWaveformBars {
		t.Fatalf("waveform has %d bars, want %d", len(voice.Waveform), voiceWaveformBars)
	}
	loudest := byte(0)
	for _, bar := range voice.Waveform {
		loudest = max(loudest, bar)
	}
	if loudest != 100 {
		t.Errorf("loudest bar = %d, want 100", loudest)
	}
}

func TestSendVoiceNoteViaLinkedDevice(t *testing.T) {
	l := &fakeLinked{ready: true}
	inb := linkedInbox(t, l, nil)
	err := inb.Send(models.OutboundMessage{
		UUID:        "u",
		Meta:        json.RawMessage(linkedMeta),
		Attachments: attachment.Attachments{{Name: "voice.ogg", ContentType: "audio/ogg", Content: testOggOpus()}},
	})
	if err != nil {
		t.Fatalf("send: %v", err)
	}
	if len(l.media) != 1 {
		t.Fatalf("expected one media send, got %d", len(l.media))
	}
	m := l.media[0]
	if !m.Voice || m.Type != "audio" || m.MIMEType != "audio/ogg; codecs=opus" || m.Seconds != 3 || len(m.Waveform) != 64 {
		t.Fatalf("not sent as a voice message: %+v", m)
	}

	// Other audio stays a plain audio file.
	l.media = nil
	if err := inb.Send(models.OutboundMessage{
		UUID:        "u2",
		Meta:        json.RawMessage(linkedMeta),
		Attachments: attachment.Attachments{{Name: "song.mp3", ContentType: "audio/mpeg", Content: []byte("ID3")}},
	}); err != nil {
		t.Fatalf("send: %v", err)
	}
	if l.media[0].Voice {
		t.Fatalf("an mp3 was sent as a voice message: %+v", l.media[0])
	}
}

func TestSendVoiceNoteViaCloudAPI(t *testing.T) {
	var (
		uploadedType string
		sent         map[string]any
	)
	inb := testInbox(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/media") {
			r.ParseMultipartForm(1 << 20)
			uploadedType = r.FormValue("type")
			writeJSONBody(w, map[string]string{"id": "MEDIAVOICE"})
			return
		}
		decodeBody(t, r, &sent)
		writeSendResponse(w, "wamid.VOICE")
	}, nil)

	err := inb.Send(models.OutboundMessage{
		UUID:        "u",
		Meta:        json.RawMessage(`{"whatsapp":{"to_phone":"919876543210"}}`),
		Attachments: attachment.Attachments{{Name: "voice.ogg", ContentType: "audio/ogg; codecs=opus", Content: testOggOpus()}},
	})
	if err != nil {
		t.Fatalf("send: %v", err)
	}
	if uploadedType != "audio/ogg" {
		t.Fatalf("uploaded as %q, want audio/ogg", uploadedType)
	}
	audio, _ := sent["audio"].(map[string]any)
	if sent["type"] != "audio" || audio["id"] != "MEDIAVOICE" || audio["voice"] != true {
		t.Fatalf("not sent as a voice message: %v", sent)
	}
}
