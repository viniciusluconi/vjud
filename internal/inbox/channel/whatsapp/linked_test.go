package whatsapp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
)

type fakeLinked struct {
	ready   bool
	sent    []string
	media   []linked.Media
	sendErr error
}

func (f *fakeLinked) MessageID(int, string) (string, error) {
	if !f.ready {
		return "", linked.ErrNotReady
	}
	return "3EB0TESTID", nil
}

func (f *fakeLinked) SendText(_ context.Context, _ int, id, _, to, text string) error {
	f.sent = append(f.sent, id+"|"+to+"|"+text)
	return f.sendErr
}

func (f *fakeLinked) SendMedia(_ context.Context, _ int, id, _, to string, m linked.Media) error {
	f.media = append(f.media, m)
	return f.sendErr
}

func linkedInbox(t *testing.T, l LinkedSender, updater SourceIDUpdater) *WhatsApp {
	inb := testInbox(t, func(w http.ResponseWriter, r *http.Request) {
		t.Fatalf("a linked device send must not call Cloud API, got %s", r.URL.Path)
	}, updater)
	inb.linked = l
	return inb
}

const linkedMeta = `{"whatsapp":{"to_phone":"5511900000000","via_linked_device":true}}`

func TestSendViaLinkedDevice(t *testing.T) {
	l := &fakeLinked{ready: true}
	updater := &fakeSourceUpdater{}
	inb := linkedInbox(t, l, updater)

	err := inb.Send(models.OutboundMessage{
		UUID:        "msg-uuid",
		Content:     "<p>hello <b>there</b></p>",
		ContentType: models.ContentTypeHTML,
		Meta:        json.RawMessage(linkedMeta),
	})
	if err != nil {
		t.Fatalf("send: %v", err)
	}
	if len(l.sent) != 1 || l.sent[0] != "3EB0TESTID|5511900000000|hello *there*" {
		t.Fatalf("unexpected linked send: %v", l.sent)
	}
	// The ID is stored before the send, so the echo Meta sends back is matched to this message.
	if updater.uuid != "msg-uuid" || updater.sourceID != "3EB0TESTID" {
		t.Fatalf("unexpected source id update: %+v", updater)
	}
}

func TestSendViaLinkedDeviceAttachment(t *testing.T) {
	l := &fakeLinked{ready: true}
	inb := linkedInbox(t, l, nil)
	err := inb.Send(models.OutboundMessage{
		UUID:        "u",
		TextContent: "see attached",
		Meta:        json.RawMessage(linkedMeta),
		Attachments: attachment.Attachments{{Name: "invoice.pdf", ContentType: "application/pdf", Content: []byte("pdfbytes"), Size: 8}},
	})
	if err != nil {
		t.Fatalf("send: %v", err)
	}
	if len(l.media) != 1 || l.media[0].Type != "document" || l.media[0].Caption != "see attached" || l.media[0].FileName != "invoice.pdf" {
		t.Fatalf("unexpected linked media: %+v", l.media)
	}
}

func TestSendViaLinkedDeviceFailures(t *testing.T) {
	msg := models.OutboundMessage{UUID: "u", TextContent: "hi", Meta: json.RawMessage(linkedMeta)}

	if err := linkedInbox(t, nil, nil).Send(msg); !errors.Is(err, linked.ErrNotReady) {
		t.Fatalf("no linked sender: got %v", err)
	}
	if err := linkedInbox(t, &fakeLinked{}, nil).Send(msg); !errors.Is(err, linked.ErrNotReady) {
		t.Fatalf("device not connected: got %v", err)
	}
	boom := errors.New("boom")
	if err := linkedInbox(t, &fakeLinked{ready: true, sendErr: boom}, nil).Send(msg); !errors.Is(err, boom) {
		t.Fatalf("send error: got %v", err)
	}
}
