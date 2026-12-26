package models

import (
	"encoding/json"
	"time"
)

// MetaMissingMedia is the message meta that names a WhatsApp file the app does not have.
const MetaMissingMedia = "wa_media_missing"

// Why a WhatsApp file is missing.
const (
	MissingMediaTooLarge    = "too_large"
	MissingMediaUnavailable = "unavailable"
	// The download failed and will be tried again.
	MissingMediaPending = "pending"
)

// MissingMediaUnknownType is the type of a file the history sync only says that there was.
const MissingMediaUnknownType = "file"

// MissingMedia is what the agents are told about a WhatsApp file the app does not have.
type MissingMedia struct {
	Type     string `json:"type"` // image, video, audio, document, sticker or MissingMediaUnknownType
	Filename string `json:"filename,omitempty"`
	Size     int64  `json:"size,omitempty"`
	Reason   string `json:"reason"`
	// Notice is set when the file came without a caption: the message's content is then the app's notice.
	Notice bool `json:"notice,omitempty"`
	// Since is when the first download of a pending file failed.
	Since time.Time `json:"since,omitzero"`
}

// MissingMedia returns the WhatsApp file the app does not have, or nil.
func (m *Message) MissingMedia() *MissingMedia {
	missing, _ := m.whatsAppMeta()
	return missing
}

// IsNotice reports whether the content is the app's notice for something WhatsApp sent that it cannot show or did not
// keep, and not the sender's words.
func (m *Message) IsNotice() bool {
	missing, unsupported := m.whatsAppMeta()
	return unsupported || (missing != nil && missing.Notice)
}

func (m *Message) whatsAppMeta() (missing *MissingMedia, unsupported bool) {
	var meta struct {
		Missing     *MissingMedia `json:"wa_media_missing"`
		Unsupported bool          `json:"wa_unsupported"`
	}
	if err := json.Unmarshal(m.Meta, &meta); err != nil {
		return nil, false
	}
	return meta.Missing, meta.Unsupported
}
