package conversation

// SetMessageTranscript merges a voice message's transcription into its meta and pushes the new meta to open conversations.
func (m *Manager) SetMessageTranscript(messageUUID string, patch map[string]any) error {
	return m.mergeWhatsAppMeta(m.q.MergeMessageMetaByUUID, messageUUID, patch)
}
