package aiagent

import (
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/aiagent/models"
)

func TestPacedKnowledgeFollowsAssistantSetting(t *testing.T) {
	m := &Manager{}
	cal := alwaysOpenCalendar(time.UTC)
	now := time.Date(2026, 12, 28, 10, 0, 0, 0, time.UTC)

	on := models.Assistant{Name: "X"}
	tools := m.pacedKnowledgeTools(on)
	if len(tools) != 1 || tools[0].Name() != "search_knowledge_base" {
		t.Fatalf("expected the knowledge base tool, got %d tools", len(tools))
	}
	if !strings.Contains(buildPacedSystemPrompt(on, now, cal), "search_knowledge_base") {
		t.Error("the prompt must mention the knowledge base when the assistant has it")
	}

	off := models.Assistant{Name: "X", KnowledgeDisabled: true}
	if len(m.pacedKnowledgeTools(off)) != 0 {
		t.Error("an assistant kept away from the knowledge base must not get the tool")
	}
	if strings.Contains(buildPacedSystemPrompt(off, now, cal), "search_knowledge_base") {
		t.Error("the prompt must not mention a tool the assistant does not have")
	}
}
