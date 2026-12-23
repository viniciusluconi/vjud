package models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	"github.com/lib/pq"
	"github.com/volatiletech/null/v9"
)

// FAQ suggestion review states.
const (
	FAQStatusPending  = "pending"
	FAQStatusApproved = "approved"
	FAQStatusRejected = "rejected"
)

// Tone and response-length presets shape the customer-facing voice.
var (
	Tones           = []string{"friendly", "professional", "neutral", "casual"}
	ResponseLengths = []string{"concise", "balanced", "detailed"}
)

// Assistant is one AI assistant: a persona plus the ai_assistant user that carries its identity.
type Assistant struct {
	ID               int            `db:"id" json:"id"`
	CreatedAt        time.Time      `db:"created_at" json:"created_at"`
	UpdatedAt        time.Time      `db:"updated_at" json:"updated_at"`
	UserID           int            `db:"user_id" json:"user_id"`
	Name             string         `db:"name" json:"name"`
	AvatarURL        null.String    `db:"avatar_url" json:"avatar_url"`
	Description      string         `db:"description" json:"description"`
	Instructions     string         `db:"instructions" json:"instructions"`
	Guardrails       string         `db:"guardrails" json:"guardrails"`
	Expectation      string         `db:"expectation" json:"expectation"`
	Tone             string         `db:"tone" json:"tone"`
	ResponseLength   string         `db:"response_length" json:"response_length"`
	MaxTurns         int            `db:"max_turns" json:"max_turns"`
	FallbackTeamID   null.Int       `db:"fallback_team_id" json:"fallback_team_id"`
	CitationsEnabled bool           `db:"citations_enabled" json:"citations_enabled"`
	HandoffEnabled   bool           `db:"handoff_enabled" json:"handoff_enabled"`
	Languages        pq.StringArray `db:"languages" json:"languages"`
	// KnowledgeDisabled keeps the shared knowledge base away from this assistant: it answers only from
	// its own instructions and tools, so another business's content never reaches its customers.
	KnowledgeDisabled bool  `db:"knowledge_disabled" json:"knowledge_disabled"`
	Enabled           bool  `db:"enabled" json:"enabled"`
	ToolIDs           []int `db:"-" json:"tool_ids"`

	// HumanPaced switches the assistant to the WhatsApp attendant mode: it answers only within its
	// business hours, after a human-like delay, may stay silent, pauses after an office message and
	// notifies the team instead of handing the conversation off.
	HumanPaced bool   `db:"human_paced" json:"human_paced"`
	Pacing     Pacing `db:"pacing" json:"pacing"`

	// RemoveAvatar, when set on a save request, clears the assistant's current avatar.
	RemoveAvatar bool `db:"-" json:"remove_avatar"`
}

// PreviewSource is one knowledge item a preview reply was grounded in.
type PreviewSource struct {
	ID    int     `json:"id"`
	Type  string  `json:"type"`
	Title string  `json:"title"`
	Score float64 `json:"score"`
	URL   string  `json:"url,omitempty"`
}

// RecentConversation is a summary row of a contact's past conversation, fed to the assistant as context.
type RecentConversation struct {
	UUID            string    `db:"uuid"`
	ReferenceNumber string    `db:"reference_number"`
	CreatedAt       time.Time `db:"created_at"`
	Subject         string    `db:"subject"`
	Status          string    `db:"status"`
}

// StatWindow holds the raw counts scanned for one time window.
type StatWindow struct {
	Conversations int     `db:"conversations"`
	Replies       int     `db:"replies"`
	Handoffs      int     `db:"handoffs"`
	Resolves      int     `db:"resolves"`
	Reopened      int     `db:"reopened"`
	CSATCount     int     `db:"csat_count"`
	CSATAvg       float64 `db:"csat_avg"`
	CSATPositive  float64 `db:"csat_positive"`
}

// AssistantStats is the computed window summary with derived rates and trend deltas vs the previous equal window.
type AssistantStats struct {
	RangeDays      int                `json:"range_days"`
	Conversations  int                `json:"conversations"`
	Replies        int                `json:"replies"`
	Handoffs       int                `json:"handoffs"`
	Resolved       int                `json:"resolved"`
	Reopened       int                `json:"reopened"`
	ResolutionRate float64            `json:"resolution_rate"`
	HandoffRate    float64            `json:"handoff_rate"`
	ReopenRate     float64            `json:"reopen_rate"`
	Depth          float64            `json:"depth"`
	CSATCount      int                `json:"csat_count"`
	CSATAvg        float64            `json:"csat_avg"`
	CSATPositive   float64            `json:"csat_positive"`
	Trends         map[string]float64 `json:"trends"`
}

// FAQSuggestion is a candidate Q&A mined from a resolved conversation, awaiting review.
type FAQSuggestion struct {
	ID                          int       `db:"id" json:"id"`
	CreatedAt                   time.Time `db:"created_at" json:"created_at"`
	UpdatedAt                   time.Time `db:"updated_at" json:"updated_at"`
	ConversationID              int       `db:"conversation_id" json:"conversation_id"`
	Question                    string    `db:"question" json:"question"`
	Answer                      string    `db:"answer" json:"answer"`
	Status                      string    `db:"status" json:"status"`
	ReviewedByID                null.Int  `db:"reviewed_by_id" json:"reviewed_by_id"`
	ReviewedAt                  null.Time `db:"reviewed_at" json:"reviewed_at"`
	ConversationUUID            string    `db:"conversation_uuid" json:"conversation_uuid"`
	ConversationReferenceNumber string    `db:"reference_number" json:"conversation_reference_number"`
}

// Pacing defaults, from the attendance base: ~2 min of quiet, then 3-10 min, and replies to
// off-hours messages spread over the first 90 minutes of the next business morning.
const (
	DefaultQuietSeconds         = 120
	DefaultDelayMinMinutes      = 3
	DefaultDelayMaxMinutes      = 10
	DefaultMorningSpreadMinutes = 90
)

// Pacing holds the human-paced mode settings, stored as JSONB.
type Pacing struct {
	// BusinessHoursID limits replies to these business hours and holidays; 0 means always open.
	BusinessHoursID int `json:"business_hours_id"`
	// QuietSeconds is how long the customer must stop typing before a reply is prepared.
	QuietSeconds int `json:"quiet_seconds"`
	// DelayMinMinutes and DelayMaxMinutes bound the extra, per-message random wait.
	DelayMinMinutes int `json:"delay_min_minutes"`
	DelayMaxMinutes int `json:"delay_max_minutes"`
	// MorningSpreadMinutes spreads replies to off-hours messages after the next opening.
	MorningSpreadMinutes int `json:"morning_spread_minutes"`
	// AnyTime lets the assistant reply at any hour, every day. The business hours then only set the
	// office's working days: the deadlines the assistant promises and the pause after an office message.
	AnyTime bool `json:"any_time"`
	// OfficePauseDisabled turns off the pause until the next business day after an office message.
	OfficePauseDisabled bool `json:"office_pause_disabled"`
	// WindowGuardDisabled turns off the WhatsApp 24-hour customer service window check.
	WindowGuardDisabled bool `json:"window_guard_disabled"`
	// ReplyDelayMinSeconds and ReplyDelayMaxSeconds switch to quick replies: the answer goes out a
	// random number of seconds in this range after the customer's last message, and the quiet
	// period and the minute delays are ignored. Zero maximum keeps the minute-based pacing.
	ReplyDelayMinSeconds int `json:"reply_delay_min_seconds"`
	ReplyDelayMaxSeconds int `json:"reply_delay_max_seconds"`
}

// QuickReplies reports whether the delay is in seconds (ReplyDelay*Seconds) instead of minutes.
func (p Pacing) QuickReplies() bool { return p.ReplyDelayMaxSeconds > 0 }

// Normalize fills defaults and clamps out-of-range values.
func (p *Pacing) Normalize() {
	if p.QuietSeconds <= 0 || p.QuietSeconds > 1800 {
		p.QuietSeconds = DefaultQuietSeconds
	}
	// An unset delay range (both zero, as in a pacing saved before these fields existed) takes the
	// defaults; an explicit maximum keeps a zero minimum.
	if p.DelayMaxMinutes <= 0 || p.DelayMaxMinutes > 120 {
		p.DelayMaxMinutes = DefaultDelayMaxMinutes
		if p.DelayMinMinutes == 0 {
			p.DelayMinMinutes = DefaultDelayMinMinutes
		}
	}
	if p.DelayMinMinutes < 0 || p.DelayMinMinutes > 120 {
		p.DelayMinMinutes = DefaultDelayMinMinutes
	}
	if p.DelayMinMinutes > p.DelayMaxMinutes {
		p.DelayMinMinutes = p.DelayMaxMinutes
	}
	if p.MorningSpreadMinutes <= 0 || p.MorningSpreadMinutes > 240 {
		p.MorningSpreadMinutes = DefaultMorningSpreadMinutes
	}
	if p.BusinessHoursID < 0 {
		p.BusinessHoursID = 0
	}
	if p.ReplyDelayMaxSeconds < 0 || p.ReplyDelayMaxSeconds > 120 {
		p.ReplyDelayMaxSeconds = 0
	}
	if p.ReplyDelayMinSeconds < 0 || p.ReplyDelayMinSeconds > p.ReplyDelayMaxSeconds {
		p.ReplyDelayMinSeconds = p.ReplyDelayMaxSeconds
	}
}

// Scan implements sql.Scanner for the JSONB column.
func (p *Pacing) Scan(src any) error {
	*p = Pacing{}
	var raw []byte
	switch v := src.(type) {
	case nil:
		return nil
	case []byte:
		raw = v
	case string:
		raw = []byte(v)
	default:
		return fmt.Errorf("unsupported pacing type %T", src)
	}
	if len(raw) == 0 {
		return nil
	}
	return json.Unmarshal(raw, p)
}

// Value implements driver.Valuer for the JSONB column.
func (p Pacing) Value() (driver.Value, error) {
	b, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return string(b), nil
}
