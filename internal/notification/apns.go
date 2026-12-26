package notifier

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	nmodels "github.com/abhinavxd/libredesk/internal/notification/models"
	"github.com/golang-jwt/jwt/v5"
	"github.com/knadh/go-i18n"
)

const (
	apnsProductionURL = "https://api.push.apple.com"
	apnsSandboxURL    = "https://api.sandbox.push.apple.com"
	apnsTimeout       = 15 * time.Second
	// The connection stays open for a long time, and a firewall may drop it without telling: it is checked
	// whenever Apple takes long to answer.
	apnsPingAfter   = 5 * time.Second
	apnsPingTimeout = 5 * time.Second
	// Apple refuses a provider token older than an hour, and one that is renewed too often.
	apnsTokenLifetime = 45 * time.Minute

	EnvironmentProduction = "production"
	EnvironmentSandbox    = "sandbox"
)

// APNsConfig is the key that identifies this server to Apple (Certificates, Identifiers & Profiles › Keys).
type APNsConfig struct {
	KeyID  string
	TeamID string
	// Topic is the app's bundle identifier.
	Topic string
	// Key is the content of the .p8 file.
	Key []byte
}

// apnsClient delivers notifications to iPhones through the Apple Push Notification service.
type apnsClient struct {
	cfg    APNsConfig
	key    *ecdsa.PrivateKey
	i18n   *i18n.I18n
	client *http.Client
	hosts  map[string]string

	mu       sync.Mutex
	token    string
	issuedAt time.Time
}

type apnsAlert struct {
	Title string `json:"title"`
	Body  string `json:"body,omitempty"`
}

type apnsAPS struct {
	Alert apnsAlert `json:"alert"`
	Sound string    `json:"sound"`
	Badge *int      `json:"badge,omitempty"`
}

type apnsPayload struct {
	APS apnsAPS `json:"aps"`
	// URL is the web address of what the notification is about; the app opens the matching screen.
	URL string `json:"url"`
}

var errDeviceGone = errors.New("the phone no longer receives notifications of the app")

// apnsTypeKeys are mostly the texts of the notification settings, which name each kind of notice without
// saying anything about the case, the people or the conversation.
var apnsTypeKeys = map[nmodels.NotificationType]string{
	nmodels.NotificationTypeAssignment:             "notification.type.assignment",
	nmodels.NotificationTypeMention:                "notification.type.mention",
	nmodels.NotificationTypeConversationReopened:   "notification.type.conversationReopened",
	nmodels.NotificationTypeNewReply:               "notification.newMessageOnPhone",
	nmodels.NotificationTypeNewReplyParticipating:  "notification.newMessageOnPhone",
	nmodels.NotificationTypeSLAFirstResponseWarn:   "notification.type.slaFirstResponseWarning",
	nmodels.NotificationTypeSLAFirstResponseBreach: "notification.type.slaFirstResponseBreach",
	nmodels.NotificationTypeSLANextResponseWarn:    "notification.type.slaNextResponseWarning",
	nmodels.NotificationTypeSLANextResponseBreach:  "notification.type.slaNextResponseBreach",
	nmodels.NotificationTypeSLAResolutionWarn:      "notification.type.slaResolutionWarning",
	nmodels.NotificationTypeSLAResolutionBreach:    "notification.type.slaResolutionBreach",
	nmodels.NotificationTypeCourtNotice:            "notification.type.courtNotice",
}

// newAPNsClient returns nil when there is no key: the app works without notifications on the phone.
func newAPNsClient(cfg APNsConfig, i18n *i18n.I18n) (*apnsClient, error) {
	if cfg.KeyID == "" && cfg.TeamID == "" && len(cfg.Key) == 0 {
		return nil, nil
	}
	if cfg.KeyID == "" || cfg.TeamID == "" || cfg.Topic == "" || len(cfg.Key) == 0 {
		return nil, errors.New("apns needs key_id, team_id, topic and the key")
	}
	key, err := jwt.ParseECPrivateKeyFromPEM(cfg.Key)
	if err != nil {
		return nil, fmt.Errorf("reading the apns key: %w", err)
	}
	return &apnsClient{
		cfg:  cfg,
		key:  key,
		i18n: i18n,
		client: &http.Client{
			Transport: &http.Transport{
				Proxy: http.ProxyFromEnvironment,
				// Apple only answers over HTTP/2.
				ForceAttemptHTTP2:   true,
				HTTP2:               &http.HTTP2Config{SendPingTimeout: apnsPingAfter, PingTimeout: apnsPingTimeout},
				TLSHandshakeTimeout: 10 * time.Second,
				IdleConnTimeout:     10 * time.Minute,
			},
			Timeout: apnsTimeout,
		},
		hosts: map[string]string{EnvironmentProduction: apnsProductionURL, EnvironmentSandbox: apnsSandboxURL},
	}, nil
}

// alert is what shows on a locked phone. The title and body of the web's push name the conversation, its
// author and its text, so they are left out: only the court notices, written for locked screens (see
// internal/viajud/avisos.go), keep theirs.
func (c *apnsClient) alert(nType nmodels.NotificationType, payload nmodels.PushPayload) apnsAlert {
	if nType == nmodels.NotificationTypeCourtNotice {
		return apnsAlert{Title: payload.Title, Body: payload.Body}
	}
	key, ok := apnsTypeKeys[nType]
	if !ok {
		key = "globals.terms.notification"
	}
	text := c.i18n.T(key)
	// Texts with a plural form ("Notification | Notifications") use the first one.
	text, _, _ = strings.Cut(text, "|")
	return apnsAlert{Title: strings.TrimSpace(text)}
}

// send delivers one notification to one phone. It returns errDeviceGone when the phone must be forgotten.
func (c *apnsClient) send(ctx context.Context, device NotificationDevice, delivery pushDelivery, badge *int) error {
	body, err := json.Marshal(apnsPayload{
		APS: apnsAPS{Alert: c.alert(delivery.Reference.Type, delivery.Payload), Sound: "default", Badge: badge},
		URL: delivery.Payload.URL,
	})
	if err != nil {
		return err
	}
	token, err := c.providerToken("" /** refused **/)
	if err != nil {
		return err
	}
	status, reason, err := c.post(ctx, device, token, delivery.Payload.Tag, body)
	if err != nil {
		return err
	}
	if status == http.StatusForbidden && reason == "ExpiredProviderToken" {
		if token, err = c.providerToken(token); err != nil {
			return err
		}
		if status, reason, err = c.post(ctx, device, token, delivery.Payload.Tag, body); err != nil {
			return err
		}
	}
	switch {
	case status == http.StatusOK:
		return nil
	case status == http.StatusGone, reason == "BadDeviceToken", reason == "Unregistered":
		return errDeviceGone
	default:
		// It includes a topic that is not the app's: a wrong setting must not make the server forget every phone.
		return fmt.Errorf("apns answered %d %s", status, reason)
	}
}

func (c *apnsClient) post(ctx context.Context, device NotificationDevice, token, tag string, body []byte) (int, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.hosts[device.Environment]+"/3/device/"+device.Token, bytes.NewReader(body))
	if err != nil {
		return 0, "", err
	}
	req.Header.Set("Authorization", "bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("apns-topic", c.cfg.Topic)
	req.Header.Set("apns-push-type", "alert")
	req.Header.Set("apns-priority", "10")
	req.Header.Set("apns-expiration", strconv.FormatInt(time.Now().Add(pushTTL*time.Second).Unix(), 10))
	// Several notices about the same thing replace each other. The tag has the conversation's id, and
	// Apple takes at most 64 bytes, so it goes hashed.
	sum := sha256.Sum256([]byte(tag))
	req.Header.Set("apns-collapse-id", hex.EncodeToString(sum[:]))

	resp, err := c.client.Do(req)
	if err != nil {
		// The address in the error has the phone's token, which must not reach the log.
		if failed, ok := errors.AsType[*url.Error](err); ok {
			err = failed.Err
		}
		return 0, "", err
	}
	defer resp.Body.Close()
	var answer struct {
		Reason string `json:"reason"`
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return 0, "", err
	}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &answer)
	}
	return resp.StatusCode, answer.Reason, nil
}

// providerToken is the signed statement of who this server is. refused is one that Apple no longer takes: it is
// only replaced once, no matter how many requests were using it.
func (c *apnsClient) providerToken(refused string) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.token != "" && c.token != refused && time.Since(c.issuedAt) < apnsTokenLifetime {
		return c.token, nil
	}
	now := time.Now()
	t := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{"iss": c.cfg.TeamID, "iat": now.Unix()})
	t.Header["kid"] = c.cfg.KeyID
	signed, err := t.SignedString(c.key)
	if err != nil {
		return "", fmt.Errorf("signing the apns token: %w", err)
	}
	c.token, c.issuedAt = signed, now
	return signed, nil
}
