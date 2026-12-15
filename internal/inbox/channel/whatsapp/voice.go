package whatsapp

import (
	"bytes"
	"encoding/binary"
	"slices"

	"github.com/abhinavxd/libredesk/internal/attachment"
)

// voiceWaveformBars is how many bars WhatsApp draws for a voice message, each 0 to 100.
const voiceWaveformBars = 64

// voiceNote describes an Ogg Opus recording, which WhatsApp plays as a voice message.
type voiceNote struct {
	Seconds  uint32
	Waveform []byte
}

// voiceNoteFor reports whether an attachment is an Ogg Opus recording and measures it. The
// composer records voice messages in this format, and received ones are stored in it.
func voiceNoteFor(att attachment.Attachment) (voiceNote, bool) {
	switch normalizeMIME(att.ContentType) {
	case "audio/ogg", "audio/opus":
	default:
		return voiceNote{}, false
	}
	return parseOggOpus(att.Content)
}

// parseOggOpus reads an Ogg Opus stream's length from its last granule position and draws its
// waveform from the size of its packets: Opus spends few bytes on silence and many on speech.
func parseOggOpus(data []byte) (voiceNote, bool) {
	var (
		packets  [][]byte
		partial  []byte
		granule  int64
		position = 0
	)
	for position+27 <= len(data) {
		if !bytes.Equal(data[position:position+4], []byte("OggS")) {
			return voiceNote{}, false
		}
		pageGranule := int64(binary.LittleEndian.Uint64(data[position+6 : position+14]))
		segments := int(data[position+26])
		tableEnd := position + 27 + segments
		if tableEnd > len(data) {
			return voiceNote{}, false
		}
		body := tableEnd
		for _, lacing := range data[position+27 : tableEnd] {
			end := body + int(lacing)
			if end > len(data) {
				return voiceNote{}, false
			}
			partial = append(partial, data[body:end]...)
			body = end
			if lacing < 255 {
				packets = append(packets, partial)
				partial = nil
			}
		}
		if pageGranule > 0 {
			granule = pageGranule
		}
		position = body
	}
	if len(packets) < 3 || !bytes.HasPrefix(packets[0], []byte("OpusHead")) || len(packets[0]) < 19 {
		return voiceNote{}, false
	}
	preSkip := int64(binary.LittleEndian.Uint16(packets[0][10:12]))
	if granule <= preSkip {
		return voiceNote{}, false
	}
	// Opus always counts granules at 48 kHz. Rounded to the nearest second, as WhatsApp shows its
	// own recordings, and at least one.
	seconds := uint32((granule - preSkip + 24000) / 48000)
	return voiceNote{Seconds: max(seconds, 1), Waveform: packetWaveform(packets[2:])}, true
}

// packetWaveform averages the packets' sizes into voiceWaveformBars bars from 0 to 100, the
// quietest tenth of the packets at 0 and the loudest bar at 100.
func packetWaveform(audio [][]byte) []byte {
	bars := make([]byte, voiceWaveformBars)
	if len(audio) == 0 {
		return bars
	}
	sizes := make([]int, len(audio))
	for i, packet := range audio {
		sizes[i] = len(packet)
	}
	sorted := slices.Clone(sizes)
	slices.Sort(sorted)
	floor := float64(sorted[len(sorted)/10])

	means := make([]float64, voiceWaveformBars)
	peak := 0.0
	for bar := range means {
		from := bar * len(sizes) / voiceWaveformBars
		to := max((bar+1)*len(sizes)/voiceWaveformBars, from+1)
		to = min(to, len(sizes))
		if from >= len(sizes) {
			from = len(sizes) - 1
		}
		sum := 0
		for _, size := range sizes[from:to] {
			sum += size
		}
		means[bar] = max(float64(sum)/float64(to-from)-floor, 0)
		peak = max(peak, means[bar])
	}
	if peak == 0 {
		return bars
	}
	for i, mean := range means {
		bars[i] = byte(mean / peak * 100)
	}
	return bars
}
