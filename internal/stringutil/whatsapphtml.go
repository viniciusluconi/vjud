package stringutil

import (
	"html"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

var (
	waParagraphBreak = regexp.MustCompile(`\n{2,}`)
	// Code keeps the marks typed in it: ```fenced``` across lines, or `inline` on one line.
	waCodeSpan = regexp.MustCompile("```[\\s\\S]+?```|`[^`\\n]+`")
	waSlot     = regexp.MustCompile("(\\d+)")
)

var waMarkTags = map[rune]string{'*': "strong", '_': "em", '~': "s"}

// WhatsApp2HTML turns a WhatsApp text message into the editor's HTML: a paragraph per block of
// lines, line breaks kept, and *bold*, _italic_ and ~strikethrough~ as tags, so a stored text
// message can go out again. HTML2WhatsApp turns the result back into the same text.
func WhatsApp2HTML(text string) string {
	text = strings.Trim(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	if strings.TrimSpace(text) == "" {
		return ""
	}

	// Private-use characters stand in for code while the marks are parsed.
	var code []string
	text = waCodeSpan.ReplaceAllStringFunc(text, func(span string) string {
		code = append(code, span)
		return "" + strconv.Itoa(len(code)-1) + ""
	})

	var b strings.Builder
	for _, paragraph := range waParagraphBreak.Split(text, -1) {
		b.WriteString("<p>")
		for i, line := range strings.Split(paragraph, "\n") {
			if i > 0 {
				b.WriteString("<br>")
			}
			b.WriteString(waParseMarks([]rune(html.EscapeString(line))))
		}
		b.WriteString("</p>")
	}
	return waSlot.ReplaceAllStringFunc(b.String(), func(slot string) string {
		n, _ := strconv.Atoi(slot[len("") : len(slot)-len("")])
		if n < 0 || n >= len(code) {
			return ""
		}
		return strings.ReplaceAll(html.EscapeString(code[n]), "\n", "<br>")
	})
}

// waParseMarks wraps marked runs from the left, so the tags it writes always nest properly.
func waParseMarks(rs []rune) string {
	var b strings.Builder
	plainFrom := 0
	for i := 0; i < len(rs); {
		if tag, ok := waMarkTags[rs[i]]; ok && waCanOpen(rs, i) {
			if end := waFindClose(rs, i); end > 0 {
				b.WriteString(string(rs[plainFrom:i]))
				b.WriteString("<" + tag + ">" + waParseMarks(rs[i+1:end]) + "</" + tag + ">")
				i = end + 1
				plainFrom = i
				continue
			}
		}
		i++
	}
	b.WriteString(string(rs[plainFrom:]))
	return b.String()
}

func waIsWordRune(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsNumber(r)
}

// A mark opens at the start of the text or after a character that is not a letter or digit,
// and its text neither starts with a space nor with the same mark.
func waCanOpen(rs []rune, i int) bool {
	return (i == 0 || !waIsWordRune(rs[i-1])) &&
		i+1 < len(rs) &&
		!unicode.IsSpace(rs[i+1]) &&
		rs[i+1] != rs[i]
}

// The matching mark ends a run that does not end in a space and is not followed by a letter or digit.
func waFindClose(rs []rune, i int) int {
	for j := i + 2; j < len(rs); j++ {
		if rs[j] == rs[i] && !unicode.IsSpace(rs[j-1]) && (j+1 == len(rs) || !waIsWordRune(rs[j+1])) {
			return j
		}
	}
	return -1
}
