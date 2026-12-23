package proactive

import (
	"regexp"
	"strings"
)

// messageVariable matches {{.FirstName}} and {{.AgentName}}, with an optional "| fallback" as in the widget's greeting,
// and the comma or space before it, which leaves with an empty name: "Oi, {{.FirstName}}!" becomes "Oi!".
var messageVariable = regexp.MustCompile(`(,?[ \t]*)\{\{\s*\.(\w+)(?:\s*\|\s*([^}]*))?\s*\}\}`)

// NamesAgent reports whether the message says the name of who sends it.
func (c Campaign) NamesAgent() bool {
	for _, match := range messageVariable.FindAllStringSubmatch(c.Message, -1) {
		if strings.EqualFold(match[2], "AgentName") {
			return true
		}
	}
	return false
}

// RenderMessage fills in the customer's and the sender's first names. Unknown variables stay as they were written.
func RenderMessage(message, customer, agent string) string {
	return messageVariable.ReplaceAllStringFunc(message, func(found string) string {
		match := messageVariable.FindStringSubmatch(found)
		var value string
		switch strings.ToLower(match[2]) {
		case "firstname":
			value = customer
		case "agentname":
			value = agent
		default:
			return found
		}
		if value = strings.TrimSpace(value); value == "" {
			value = strings.TrimSpace(match[3])
		}
		if value == "" {
			return ""
		}
		return match[1] + value
	})
}
