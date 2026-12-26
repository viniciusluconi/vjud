package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"testing"
	"time"

	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakePhone keeps the queue in the database and answers in the phone's place.
type fakePhone struct {
	*linked.Manager
	verdict linked.Verdict
	pages   []linked.HistoryPage
	err     error
	asked   []string // chat and anchor
	files   map[*linked.HistoryFile]error
}

func (p *fakePhone) SendCheck(int, string) linked.Verdict { return p.verdict }

func (p *fakePhone) RequestHistory(_ context.Context, _ int, phone string, anchorID string, _ bool, _ time.Time) (linked.HistoryPage, error) {
	p.asked = append(p.asked, phone+" "+anchorID)
	if p.err != nil || len(p.pages) == 0 {
		return linked.HistoryPage{}, p.err
	}
	page := p.pages[0]
	p.pages = p.pages[1:]
	return page, nil
}

func (p *fakePhone) DownloadHistoryFile(_ context.Context, _ int, f *linked.HistoryFile) ([]byte, error) {
	return []byte("file"), p.files[f]
}

func wamid(id string) string {
	return "wamid." + base64.StdEncoding.EncodeToString(append([]byte{0x18, byte(len(id))}, id...))
}

func TestWhatsAppMediaBackfill(t *testing.T) {
	e := newWhatsAppTest(t)
	gap := backfillFileGap
	backfillFileGap = func() time.Duration { return time.Millisecond }
	t.Cleanup(func() { backfillFileGap = gap })
	device, err := linked.New(t.Context(), e.db, e.lo)
	require.NoError(t, err)
	phone := &fakePhone{Manager: device, verdict: linked.Verdict{Allowed: true}, files: map[*linked.HistoryFile]error{}}

	const from = "554566660000"
	start := time.Now().Add(-90 * 24 * time.Hour).Truncate(time.Second)
	at := func(n int) time.Time { return start.Add(time.Duration(n) * time.Hour) }
	id := func(n int) string { return fmt.Sprintf("3EB0C431C26A%04X", n) }
	// 0 to 5 are files, 6 is a text, and 7 a file with nothing after it.
	for n := range 8 {
		m := whatsapp.ParsedMessage{ID: wamid(id(n)), From: from, Timestamp: at(n), Type: whatsapp.MessageTypeMediaPlaceholder, Source: whatsapp.MessageSourceHistory}
		if n == 6 {
			m.Type, m.Text = "text", "ok"
		}
		require.NoError(t, ingestWhatsAppCopy(t.Context(), e.App, e.inbox, m))
	}
	step := func() bool {
		t.Helper()
		asked, err := backfillWhatsAppMedia(t.Context(), e.App, phone, time.Now())
		require.NoError(t, err)
		return asked
	}
	later := func() {
		e.db.MustExec(`UPDATE whatsapp_media_backfill_requests SET created_at = created_at - interval '2 hours'`)
	}

	assert.False(t, step(), "nobody asked for the files")
	e.db.MustExec(`INSERT INTO whatsapp_media_backfills (inbox_id) VALUES ($1)`, e.inbox)
	phone.verdict = linked.Verdict{Code: linked.BlockAwaitingConfirmation}
	assert.False(t, step(), "the number is restricted")
	phone.verdict = linked.Verdict{Allowed: true}

	// The phone says nothing of the chat: it is asked again an hour later.
	require.True(t, step())
	assert.False(t, step())
	later()
	file := func(kind, name string, size int64) *linked.HistoryFile {
		return &linked.HistoryFile{Type: kind, FileName: name, MIMEType: "application/pdf", Size: size}
	}
	laudo, gone := file("document", "laudo.pdf", 4), file("image", "", 4)
	laudo.Caption = "o laudo"
	phone.files[gone] = linked.ErrFileGone
	phone.pages = []linked.HistoryPage{{Messages: []linked.HistoryMessage{
		{ID: id(5), At: at(5), File: laudo},
		{ID: id(4), At: at(4), File: gone},
		{ID: id(2), At: at(2), File: file("video", "", 900<<20)},
	}}}
	require.True(t, step())
	assert.Equal(t, []string{from + " " + id(6), from + " " + id(6)}, phone.asked)

	got, missing := e.stored(wamid(id(5)))
	assert.Nil(t, missing)
	assert.Equal(t, 1, got.Files)
	assert.Equal(t, "o laudo", got.Content)
	_, missing = e.stored(wamid(id(4)))
	assert.Equal(t, cmodels.MissingMediaUnknownType, missing.Type)
	_, missing = e.stored(wamid(id(2)))
	assert.Equal(t, cmodels.MissingMediaTooLarge, missing.Reason)
	outcomes := func() map[string]int {
		out := map[string]int{}
		rows, err := e.db.Query(`SELECT outcome, COUNT(*) FROM whatsapp_media_backfill_files GROUP BY 1`)
		require.NoError(t, err)
		defer rows.Close()
		for rows.Next() {
			var k string
			var n int
			require.NoError(t, rows.Scan(&k, &n))
			out[k] = n
		}
		return out
	}
	assert.Equal(t, map[string]int{linked.FileAttached: 1, linked.FileGone: 1, linked.FileTooLarge: 1, linked.FileAbsent: 1}, outcomes(), "the phone passed over 3")

	// The phone has nothing before 1.
	phone.pages = []linked.HistoryPage{{End: true, Messages: []linked.HistoryMessage{{ID: id(1), At: at(1), File: file("audio", "", 4)}}}}
	require.True(t, step())
	assert.Equal(t, from+" "+id(2), phone.asked[2])
	assert.Equal(t, 2, outcomes()[linked.FileAttached])
	assert.Equal(t, 2, outcomes()[linked.FileAbsent])
	assert.False(t, step(), "the last message waits for another after it")

	// A number without an account counts as an answer, and three close the conversation.
	e.db.MustExec(`DELETE FROM whatsapp_media_backfill_files`)
	phone.err = linked.ErrNotOnWhatsApp
	for range 3 {
		require.True(t, step())
		later()
	}
	assert.False(t, step())
	jobs, err := device.Backfills(t.Context())
	require.NoError(t, err)
	assert.Len(t, jobs, 1)

	// A phone that is off is left alone until tomorrow.
	e.db.MustExec(`DELETE FROM whatsapp_media_backfill_requests`)
	phone.err = linked.ErrPhoneSilent
	for range backfillMaxSilent {
		require.True(t, step())
		later()
	}
	assert.False(t, step())
	jobs, err = device.Backfills(t.Context())
	require.NoError(t, err)
	assert.Empty(t, jobs)

	// WhatsApp asked to slow down.
	e.db.MustExec(`UPDATE whatsapp_media_backfills SET paused_until = NULL`)
	e.db.MustExec(`DELETE FROM whatsapp_media_backfill_requests`)
	phone.err = linked.ErrSlowDown
	_, err = backfillWhatsAppMedia(t.Context(), e.App, phone, time.Now())
	require.ErrorIs(t, err, linked.ErrSlowDown)
	assert.False(t, step())

	// The day's limit.
	e.db.MustExec(`UPDATE whatsapp_media_backfills SET paused_until = NULL`)
	e.db.MustExec(`INSERT INTO whatsapp_media_backfill_requests (inbox_id, conversation_id, answered, found) SELECT $1, 0, true, 1 FROM generate_series(1, $2)`, e.inbox, backfillRequestsPerDay)
	assert.False(t, step())
}
