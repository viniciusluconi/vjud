package aiagent

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/abhinavxd/libredesk/internal/orvya"
)

// noteLine is one "Label: text" line of a team note.
type noteLine struct {
	Label string `json:"label"`
	Text  string `json:"text"`
}

// suggestionItem is one point of the assistant's suggestion: what it would tell the debtor or do,
// with the details it checked (a due date and value, for example) as sub-items.
type suggestionItem struct {
	Text    string   `json:"texto"`
	Details []string `json:"detalhes,omitempty"`
}

// teamNoteContent is a note for the office team laid out to be read at a glance: the case (debtor,
// lawsuit, request), what the team has to do, and what the assistant suggests doing about it, which
// the team accepts or rejects with the buttons under the note.
type teamNoteContent struct {
	Kind string
	// Lines identify the case, one per line.
	Lines []noteLine
	// Todo is the numbered list of actions for the team; empty on a note that is only a record.
	Todo []string
	// Suggestion is the numbered list of what the assistant would do if the team accepts.
	Suggestion []suggestionItem
	// Quote is text shown in italics under the lines (the text written to Orvya).
	Quote string
	// Text is a free-text message, for alerts that have no structured lines.
	Text string
	// ContactName is the debtor's name as the assistant confirmed it; empty uses the contact's.
	ContactName string
}

var htmlEscaper = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;")

func noteHeader(kind string) string { return "IA · " + strings.ToUpper(noteKindLabel(kind)) }

const noteNothingToDo = "Nada a fazer: só registro."

// html renders the note for the conversation (private note, HTML).
func (n teamNoteContent) html() string {
	var b strings.Builder
	b.WriteString("<p><strong>" + htmlEscaper.Replace(noteHeader(n.Kind)) + "</strong></p>")
	var lines []string
	for _, l := range n.Lines {
		if strings.TrimSpace(l.Text) != "" {
			lines = append(lines, "<strong>"+htmlEscaper.Replace(l.Label)+":</strong> "+htmlLines(l.Text))
		}
	}
	if len(lines) > 0 {
		b.WriteString("<p>" + strings.Join(lines, "<br>") + "</p>")
	}
	if q := strings.TrimSpace(n.Quote); q != "" {
		b.WriteString("<p><em>" + htmlLines(q) + "</em></p>")
	}
	if t := strings.TrimSpace(n.Text); t != "" {
		b.WriteString("<p>" + htmlLines(t) + "</p>")
	}
	switch {
	case len(n.Todo) > 0:
		b.WriteString("<p><strong>O que fazer:</strong></p><ol>")
		for _, t := range n.Todo {
			b.WriteString("<li>" + htmlLines(t) + "</li>")
		}
		b.WriteString("</ol>")
	case n.Kind == noteUrgencyRegister:
		b.WriteString("<p><em>" + noteNothingToDo + "</em></p>")
	}
	if len(n.Suggestion) > 0 {
		b.WriteString("<p><strong>Sugestão:</strong></p><ol>")
		for _, it := range n.Suggestion {
			b.WriteString("<li>" + htmlLines(it.Text))
			if len(it.Details) > 0 {
				b.WriteString("<ul>")
				for _, d := range it.Details {
					b.WriteString("<li>" + htmlLines(d) + "</li>")
				}
				b.WriteString("</ul>")
			}
			b.WriteString("</li>")
		}
		b.WriteString("</ol>")
	}
	return b.String()
}

// text renders the same note as plain text (previews and tests).
func (n teamNoteContent) text() string {
	out := []string{noteHeader(n.Kind)}
	for _, l := range n.Lines {
		if strings.TrimSpace(l.Text) != "" {
			out = append(out, l.Label+": "+strings.TrimSpace(l.Text))
		}
	}
	if q := strings.TrimSpace(n.Quote); q != "" {
		out = append(out, "_"+q+"_")
	}
	if t := strings.TrimSpace(n.Text); t != "" {
		out = append(out, t)
	}
	switch {
	case len(n.Todo) > 0:
		out = append(out, "O que fazer:")
		for i, t := range n.Todo {
			out = append(out, fmt.Sprintf("%d. %s", i+1, strings.TrimSpace(t)))
		}
	case n.Kind == noteUrgencyRegister:
		out = append(out, noteNothingToDo)
	}
	if len(n.Suggestion) > 0 {
		out = append(out, "Sugestão:")
		out = append(out, suggestionText(n.Suggestion))
	}
	return strings.Join(out, "\n")
}

// suggestionText writes the suggestion as a numbered list with indented sub-items.
func suggestionText(items []suggestionItem) string {
	var out []string
	for i, it := range items {
		out = append(out, fmt.Sprintf("%d. %s", i+1, strings.TrimSpace(it.Text)))
		for _, d := range it.Details {
			out = append(out, "   • "+strings.TrimSpace(d))
		}
	}
	return strings.Join(out, "\n")
}

var (
	cnjDigitsRe = regexp.MustCompile(`\b\d{20}\b`)
	cpfRe       = regexp.MustCompile(`(?i)\bCPF\s*:?\s*(\d{3})\.?(\d{3})\.?(\d{3})-?(\d{2})\b`)
)

// readableNumbers writes 20-digit lawsuit numbers with the CNJ mask and CPFs with dots and dash,
// so the team can read and search them.
func readableNumbers(s string) string {
	s = cnjDigitsRe.ReplaceAllStringFunc(s, orvya.FormatCNJ)
	return cpfRe.ReplaceAllString(s, "CPF $1.$2.$3-$4")
}

// formatPhoneBR writes a Brazilian WhatsApp number as (DD) NNNNN-NNNN; other numbers are kept.
func formatPhoneBR(raw string) string {
	d := onlyDigitsStr(raw)
	if strings.HasPrefix(d, "55") && (len(d) == 12 || len(d) == 13) {
		d = d[2:]
	}
	switch len(d) {
	case 10:
		return "(" + d[:2] + ") " + d[2:6] + "-" + d[6:]
	case 11:
		return "(" + d[:2] + ") " + d[2:7] + "-" + d[7:]
	}
	return strings.TrimSpace(raw)
}

// contactNameFromOrvya returns the contact's new first and last name: the name registered in Orvya,
// keeping a role suffix the team put on the contact (" - Devedora").
func contactNameFromOrvya(orvyaName, currentFirst, currentLast string) (string, string) {
	name := orvya.ContactName(orvyaName)
	current := strings.Join(strings.Fields(currentFirst+" "+currentLast), " ")
	if i := strings.Index(current, " - "); i > 0 {
		name += current[i:]
	}
	first, last, _ := strings.Cut(name, " ")
	return first, strings.TrimSpace(last)
}
