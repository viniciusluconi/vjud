package conversation

import (
	"fmt"
	"time"
)

// SetMessageTranscript merges a voice message's transcription into its meta and pushes the new meta to open conversations.
func (m *Manager) SetMessageTranscript(messageUUID string, patch map[string]any) error {
	return m.mergeWhatsAppMeta(m.q.MergeMessageMetaByUUID, messageUUID, patch)
}

// PendingTranscriptMessages returns the voice messages received within the last `within` whose
// transcription was queued and never finished, oldest first.
func (m *Manager) PendingTranscriptMessages(within time.Duration) ([]string, error) {
	var uuids []string
	if err := m.q.GetPendingTranscriptMessages.Select(&uuids, fmt.Sprintf("%d seconds", int(within.Seconds()))); err != nil {
		m.lo.Error("error fetching messages awaiting transcription", "error", err)
		return nil, err
	}
	return uuids, nil
}
