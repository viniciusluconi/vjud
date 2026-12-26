package models

import (
	"testing"

	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/volatiletech/null/v9"
)

func TestWhatsAppPhone(t *testing.T) {
	number := umodels.ChannelIdentity{Channel: "whatsapp", Identifier: "554588887777"}
	tests := []struct {
		name       string
		channel    string
		identities umodels.ChannelIdentities
		want       string
	}{
		{"number", "whatsapp", umodels.ChannelIdentities{number}, "554588887777"},
		{"other channel", "livechat", umodels.ChannelIdentities{number}, ""},
		{"no identity ignores the editable phone field", "whatsapp", nil, ""},
		{"user id is not a number", "whatsapp", umodels.ChannelIdentities{{Channel: "whatsapp", Identifier: "BR.1349"}, number}, "554588887777"},
		{"two numbers", "whatsapp", umodels.ChannelIdentities{number, {Channel: "whatsapp", Identifier: "5511911112222"}}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := Conversation{InboxChannel: tt.channel}
			c.Contact.PhoneNumber = null.StringFrom("5511900000000")
			c.Contact.ChannelIdentities = tt.identities
			if got := c.WhatsAppPhone(); got != tt.want {
				t.Errorf("got %q, want %q", got, tt.want)
			}
		})
	}
}
