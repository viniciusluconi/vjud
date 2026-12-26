package models

import "testing"

func TestDefaultEnabled(t *testing.T) {
	tests := []struct {
		name    string
		nType   NotificationType
		channel NotificationChannel
		want    bool
	}{
		{"assignment", NotificationTypeAssignment, NotificationChannelEmail, true},
		{"mention", NotificationTypeMention, NotificationChannelPush, true},
		{"new message on the phone", NotificationTypeNewReply, NotificationChannelPush, true},
		{"new message in the app", NotificationTypeNewReply, NotificationChannelInApp, true},
		{"new message by email", NotificationTypeNewReply, NotificationChannelEmail, false},
		{"new reply participating", NotificationTypeNewReplyParticipating, NotificationChannelPush, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := DefaultEnabled(tt.nType, tt.channel); got != tt.want {
				t.Fatalf("DefaultEnabled(%q, %q) = %v, want %v", tt.nType, tt.channel, got, tt.want)
			}
		})
	}
}
