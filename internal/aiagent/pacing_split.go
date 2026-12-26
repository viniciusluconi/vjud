package aiagent

// A WhatsApp reply goes out as a few short messages, the way a person types: the model separates
// the parts with "|||" (or a blank line), anything still long is broken into sentences here, and
// each part is sent on its own with "typing..." and a short pause in between.

import (
	"context"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
)

const (
	partSeparator = "|||"
	// maxPartChars is the longest single message; longer text is split into sentences.
	maxPartChars = 220
	// maxPartSentences keeps each message to one or two sentences.
	maxPartSentences = 2
	// maxParts caps one reply; extra parts are joined into the last one.
	maxParts = 4

	partPauseMin     = 1 * time.Second
	partPauseMax     = 3 * time.Second
	partPausePerChar = 25 * time.Millisecond
)

var blankLineRe = regexp.MustCompile(`\n[ \t]*\n+`)

// abbreviations that end with a period but do not end a sentence.
var abbreviations = []string{"sr.", "sra.", "srta.", "dr.", "dra.", "nº.", "n.", "art.", "proc.", "av.", "r.", "obs.", "ex.", "etc.", "tel.", "cel."}

// splitPacedMessage turns the model's message into the WhatsApp messages to send.
func splitPacedMessage(msg string) []string {
	msg = strings.ReplaceAll(strings.TrimSpace(msg), "\r\n", "\n")
	if msg == "" {
		return nil
	}
	var chunks []string
	for _, block := range strings.Split(msg, partSeparator) {
		for _, p := range blankLineRe.Split(block, -1) {
			if p = strings.TrimSpace(p); p != "" {
				chunks = append(chunks, p)
			}
		}
	}
	var parts []string
	for _, c := range chunks {
		// A block with line breaks (payment data, list of installments) stays together.
		if strings.Contains(c, "\n") || utf8.RuneCountInString(c) <= maxPartChars && countSentences(c) <= maxPartSentences {
			parts = append(parts, c)
			continue
		}
		parts = append(parts, packSentences(splitSentences(c))...)
	}
	if len(parts) > maxParts {
		tail := strings.Join(parts[maxParts-1:], " ")
		parts = append(parts[:maxParts-1], tail)
	}
	return parts
}

// splitSentences breaks text after ., ! or ? followed by a space, keeping abbreviations,
// numbers ("R$ 1.234,56") and times intact.
func splitSentences(s string) []string {
	var out []string
	start := 0
	rs := []rune(s)
	for i := 0; i < len(rs); i++ {
		r := rs[i]
		if r != '.' && r != '!' && r != '?' {
			continue
		}
		// Swallow repeated punctuation and closing quotes/parentheses.
		j := i + 1
		for j < len(rs) && strings.ContainsRune(".!?)\"'”", rs[j]) {
			j++
		}
		if j < len(rs) && rs[j] != ' ' && rs[j] != '\n' {
			continue
		}
		if r == '.' && endsWithAbbreviation(string(rs[start:i+1])) {
			continue
		}
		if sent := strings.TrimSpace(string(rs[start:j])); sent != "" {
			out = append(out, sent)
		}
		start = j
		i = j - 1
	}
	if rest := strings.TrimSpace(string(rs[start:])); rest != "" {
		out = append(out, rest)
	}
	return out
}

func endsWithAbbreviation(s string) bool {
	low := strings.ToLower(s)
	for _, a := range abbreviations {
		if strings.HasSuffix(low, " "+a) || low == a {
			return true
		}
	}
	return false
}

func countSentences(s string) int { return len(splitSentences(s)) }

// packSentences groups sentences into messages of up to two sentences and maxPartChars.
func packSentences(sents []string) []string {
	var out []string
	var cur []string
	curLen := 0
	for _, s := range sents {
		n := utf8.RuneCountInString(s)
		if len(cur) > 0 && (len(cur) >= maxPartSentences || curLen+1+n > maxPartChars) {
			out = append(out, strings.Join(cur, " "))
			cur, curLen = nil, 0
		}
		cur = append(cur, s)
		curLen += n + 1
	}
	if len(cur) > 0 {
		out = append(out, strings.Join(cur, " "))
	}
	return out
}

// partPause is the typing pause before a part: 1 to 3 seconds, longer for longer text.
func partPause(part string) time.Duration {
	d := partPauseMin + time.Duration(utf8.RuneCountInString(part))*partPausePerChar
	return min(max(d, partPauseMin), partPauseMax)
}

func sleepCtx(ctx context.Context, d time.Duration) bool {
	if d <= 0 {
		return true
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

// showTyping shows "typing..." on WhatsApp, tied to the customer's message being answered.
func (m *Manager) showTyping(conv cmodels.Conversation, last cmodels.Message) {
	if m.whatsAppTyping == nil || conv.InboxChannel != channelWhatsApp || !last.SourceID.Valid || last.SourceID.String == "" {
		return
	}
	m.whatsAppTyping(conv.InboxID, last.SourceID.String)
}

// typeFor shows the customer "typing..." for as long as the next message takes to be written. It returns false when ctx
// ends first.
func (m *Manager) typeFor(ctx context.Context, conv cmodels.Conversation, last cmodels.Message, d time.Duration) bool {
	if conv.InboxChannel == channelWhatsApp {
		m.showTyping(conv, last)
	} else {
		defer m.keepTyping(conv.UUID)()
	}
	return sleepCtx(ctx, d)
}

// postPacedParts sends the parts in order, with typing and a pause between them. It stops early,
// without error, when anyone else writes in the conversation in between (the customer or the
// office), so nothing is sent on top of them. It returns how many parts were sent.
func (m *Manager) postPacedParts(ctx context.Context, conv cmodels.Conversation, a models.Assistant, last cmodels.Message, parts []string) (int, error) {
	prevID := 0
	for i, part := range parts {
		if i > 0 {
			if latest := m.latestPublicMessageID(conv.UUID); latest != prevID {
				m.lo.Info("ai paced: conversation moved on between parts, not sending the rest", "conversation_uuid", conv.UUID, "sent", i, "parts", len(parts))
				return i, nil
			}
			if !m.typeFor(ctx, conv, last, partPause(part)) {
				return i, ctx.Err()
			}
		}
		meta := map[string]any{"ai_assistant_id": a.ID}
		if len(parts) > 1 {
			meta["ai_part"] = i + 1
		}
		msg, err := m.convo.QueueReply(nil, conv.InboxID, a.UserID, conv.ContactID, conv.UUID, articleCitationHTML(part, nil), nil, nil, nil, "", meta)
		if err != nil {
			m.lo.Error("error sending assistant reply part", "conversation_uuid", conv.UUID, "part", i+1, "error", err)
			return i, err
		}
		prevID = msg.ID
	}
	return len(parts), nil
}
