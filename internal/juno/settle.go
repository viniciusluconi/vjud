package juno

import (
	"regexp"
	"strings"
)

var (
	// A line that is only the start of a list item, heading or rule: read alone, "-" under a text turns it into a heading.
	danglingMarker = regexp.MustCompile(`^\s*([-=*+#>_~]+|\d+[.)]?)\s*$`)
	openLink       = regexp.MustCompile(`!?\[[^\]\n]*(\](\([^)\n]*)?)?$`)
	fence          = regexp.MustCompile("(?m)^\\s*```")
)

// Settle returns the part of an answer still being written that already reads as it will in the end:
// without a table that has no rows yet, a half link or a bare list marker, and with open bold closed.
func Settle(text string) string {
	if len(fence.FindAllString(text, -1))%2 == 1 {
		// Inside a code block everything is shown as it is.
		return text
	}
	start := strings.LastIndex(text, "\n") + 1
	head, last := text[:start], text[start:]
	if danglingMarker.MatchString(last) {
		return strings.TrimRight(head, "\n")
	}
	if table := tableStart(text); table >= 0 && strings.Count(text[table:], "\n") < 2 {
		return strings.TrimRight(text[:table], "\n")
	}
	if i := openLink.FindStringIndex(last); i != nil {
		last = last[:i[0]]
	}
	// The mark that is arriving, before its text.
	last = strings.TrimRight(last, "*_`~")
	for _, mark := range []string{"**", "~~", "`"} {
		if strings.Count(last, mark)%2 == 1 {
			last = strings.TrimRight(last, " ") + mark
		}
	}
	return head + last
}

// tableStart returns where the table that ends the text begins, or -1.
func tableStart(text string) int {
	at := -1
	for end := len(text); end > 0; {
		begin := strings.LastIndex(text[:end], "\n") + 1
		if !strings.HasPrefix(strings.TrimSpace(text[begin:end]), "|") {
			break
		}
		at, end = begin, begin-1
	}
	return at
}
