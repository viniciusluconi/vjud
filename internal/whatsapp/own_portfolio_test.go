package whatsapp

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestCheckLoginToken(t *testing.T) {
	scopes := []string{"business_management", "whatsapp_business_management", "whatsapp_business_messaging"}
	for name, tc := range map[string]struct {
		data map[string]any
		ok   bool
	}{
		"valid":         {map[string]any{"app_id": "APP", "type": "USER", "is_valid": true, "scopes": scopes}, true},
		"other app":     {map[string]any{"app_id": "OTHER", "type": "USER", "is_valid": true, "scopes": scopes}, false},
		"system user":   {map[string]any{"app_id": "APP", "type": "SYSTEM_USER", "is_valid": true, "scopes": scopes}, false},
		"expired":       {map[string]any{"app_id": "APP", "type": "USER", "is_valid": false, "scopes": scopes}, false},
		"missing scope": {map[string]any{"app_id": "APP", "type": "USER", "is_valid": true, "scopes": scopes[:2]}, false},
	} {
		t.Run(name, func(t *testing.T) {
			c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Query().Get("input_token") != "person" || r.Header.Get("Authorization") != "Bearer APP|secret" {
					t.Errorf("unexpected request %s %s", r.URL, r.Header.Get("Authorization"))
				}
				writeJSON(w, 200, map[string]any{"data": tc.data})
			})
			err := c.CheckLoginToken(context.Background(), "", "APP", "secret", "person")
			if tc.ok && err != nil || !tc.ok && !errors.Is(err, ErrLoginToken) {
				t.Fatalf("unexpected result: %v", err)
			}
		})
	}
}

func TestListPortfolioNumbersSkipsRefusedPortfolio(t *testing.T) {
	c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/me/businesses"):
			writeJSON(w, 200, map[string]any{"data": []any{map[string]string{"id": "B1", "name": "Refused"}, map[string]string{"id": "B2", "name": "Orvya"}}})
		case strings.HasSuffix(r.URL.Path, "/B1/owned_whatsapp_business_accounts"):
			metaError(w, 403, "no access", 200)
		case strings.HasSuffix(r.URL.Path, "/B2/owned_whatsapp_business_accounts"):
			writeJSON(w, 200, map[string]any{"data": []any{map[string]string{"id": "W2", "name": "ODSign"}}})
		case strings.HasSuffix(r.URL.Path, "/W2/phone_numbers"):
			writeJSON(w, 200, map[string]any{"data": []any{map[string]any{"id": "P2", "display_phone_number": "+55 45 0000-0000", "is_on_biz_app": true}}})
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	})
	got, err := c.ListPortfolioNumbers(context.Background(), testAccount())
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].ID != "P2" || got[0].WABAID != "W2" || got[0].BusinessID != "B2" || !got[0].IsOnBizApp {
		t.Fatalf("unexpected numbers %+v", got)
	}
}

func TestSystemUserToken(t *testing.T) {
	for name, existing := range map[string]bool{"existing user": true, "new user": false} {
		t.Run(name, func(t *testing.T) {
			var posts []string
			c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
				path := strings.TrimPrefix(r.URL.Path, "/v26.0")
				if r.Method == http.MethodGet {
					users := []any{}
					if existing {
						users = append(users, map[string]string{"id": "U1", "name": "Atende"})
					}
					writeJSON(w, 200, map[string]any{"data": users})
					return
				}
				posts = append(posts, path)
				switch path {
				case "/B1/system_users":
					writeJSON(w, 200, map[string]string{"id": "U1"})
				case "/U1/applications":
					metaError(w, 400, "already installed", 100)
				case "/U1/access_tokens":
					if r.URL.Query().Get("appsecret_proof") != sign([]byte(testToken), "SECRET") {
						metaError(w, 400, "(#100) This method must be called with appsecret_proof.", 100)
						return
					}
					if q := r.URL.Query(); q.Get("business_app") != "APP" || q.Get("scope") != strings.Join(LoginScopes, ",") {
						t.Errorf("unexpected fields %s", r.URL.RawQuery)
					}
					writeJSON(w, 200, map[string]string{"access_token": "permanent"})
				default:
					writeJSON(w, 200, map[string]bool{"success": true})
				}
			})
			token, err := c.SystemUserToken(context.Background(), testAccount(), "APP", "B1", "Atende")
			if err != nil || token != "permanent" {
				t.Fatalf("unexpected result %q %v", token, err)
			}
			want := "/WABA1/assigned_users /U1/applications /U1/access_tokens"
			if !existing {
				want = "/B1/system_users " + want
			}
			if got := strings.Join(posts, " "); got != want {
				t.Fatalf("unexpected calls %q", got)
			}
		})
	}
}

func TestSystemUserTokenRefused(t *testing.T) {
	c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet:
			writeJSON(w, 200, map[string]any{"data": []any{map[string]string{"id": "U1", "name": "Atende"}}})
		case strings.HasSuffix(r.URL.Path, "/applications"):
			metaError(w, 400, "the app cannot be installed", 10)
		case strings.HasSuffix(r.URL.Path, "/access_tokens"):
			metaError(w, 400, "the app is not installed", 100)
		case strings.HasSuffix(r.URL.Path, "/system_user_access_tokens"):
			metaError(w, 400, "not a client", 200)
		default:
			writeJSON(w, 200, map[string]bool{"success": true})
		}
	})
	_, err := c.SystemUserToken(context.Background(), testAccount(), "APP", "B1", "Atende")
	refused, ok := errors.AsType[*MetaAPIError](err)
	if !ok || refused.UserText() != "the app is not installed" || !strings.Contains(err.Error(), "the app cannot be installed") || !strings.Contains(err.Error(), "not a client (code 200") {
		t.Fatalf("expected all of Meta's refusals, got %v", err)
	}
}

func TestSystemUserTokenOtherWays(t *testing.T) {
	pause := systemUserTokenPause
	systemUserTokenPause = 0
	defer func() { systemUserTokenPause = pause }()
	for name, tc := range map[string]struct {
		portfolio bool
		code      int
		want      string
	}{
		"on the portfolio":        {true, 100, "/U1/access_tokens /B1/system_user_access_tokens"},
		"after a passing failure": {false, 2, "/U1/access_tokens /B1/system_user_access_tokens /U1/access_tokens"},
	} {
		t.Run(name, func(t *testing.T) {
			var posts []string
			c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
				path := strings.TrimPrefix(r.URL.Path, "/v26.0")
				posts = append(posts, path)
				onPortfolio := path == "/B1/system_user_access_tokens"
				if onPortfolio && r.URL.Query().Get("system_user_id") != "U1" {
					t.Errorf("unexpected fields %s", r.URL.RawQuery)
				}
				if onPortfolio && tc.portfolio || len(posts) == 3 {
					writeJSON(w, 200, map[string]string{"access_token": "permanent"})
					return
				}
				metaError(w, 400, "refused", tc.code)
			})
			token, err := c.generateSystemUserToken(context.Background(), testAccount(), "APP", "B1", "U1")
			if err != nil || token != "permanent" || strings.Join(posts, " ") != tc.want {
				t.Fatalf("unexpected result %q %v, calls %q", token, err, posts)
			}
		})
	}
}

func TestSubscribeNumberWebhook(t *testing.T) {
	acc := testAccount()
	var calls []string
	c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		calls = append(calls, r.URL.Path+" "+string(raw))
		writeJSON(w, 200, map[string]bool{"success": true})
	})
	if err := c.SubscribeNumberWebhook(context.Background(), acc, "https://desk.example.test/webhooks/whatsapp/1", "verify-me"); err != nil {
		t.Fatal(err)
	}
	if len(calls) != 2 || calls[0] != "/v26.0/WABA1/subscribed_apps " {
		t.Fatalf("expected a subscribe without a callback first, got %q", calls)
	}
	if !strings.HasPrefix(calls[1], "/v26.0/"+acc.PhoneNumberID+" ") || !strings.Contains(calls[1], "webhook_configuration") || !strings.Contains(calls[1], "verify-me") {
		t.Fatalf("expected the callback on the number, got %q", calls[1])
	}
}

func TestListPortfolioNumbersKeepsOrder(t *testing.T) {
	const portfolios = 3 * portfolioReads
	c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
		switch id := parts[1]; parts[2] {
		case "businesses":
			var data []any
			for i := range portfolios {
				data = append(data, map[string]string{"id": fmt.Sprintf("B%d", i)})
			}
			writeJSON(w, 200, map[string]any{"data": data})
		case "owned_whatsapp_business_accounts":
			writeJSON(w, 200, map[string]any{"data": []any{map[string]string{"id": "W" + id[1:]}}})
		default:
			writeJSON(w, 200, map[string]any{"data": []any{map[string]string{"id": "P" + id[1:]}}})
		}
	})
	got, err := c.ListPortfolioNumbers(context.Background(), testAccount())
	if err != nil || len(got) != portfolios {
		t.Fatalf("unexpected numbers %+v %v", got, err)
	}
	for i, n := range got {
		if want := fmt.Sprint(i); n.BusinessID != "B"+want || n.WABAID != "W"+want || n.ID != "P"+want {
			t.Fatalf("number %d out of place: %+v", i, n)
		}
	}
}

func TestListPortfolioNumbersRefused(t *testing.T) {
	c, _ := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/me/businesses") {
			writeJSON(w, 200, map[string]any{"data": []any{map[string]string{"id": "B1"}}})
			return
		}
		metaError(w, 403, "no access", 200)
	})
	_, err := c.ListPortfolioNumbers(context.Background(), testAccount())
	if refused, ok := errors.AsType[*MetaAPIError](err); !ok || refused.UserText() != "no access" {
		t.Fatalf("expected Meta's refusal, got %v", err)
	}
}

func TestOnCloudAPI(t *testing.T) {
	for platform, want := range map[string]bool{"": true, "CLOUD_API": true, "ON_PREMISE": false, "NOT_APPLICABLE": false} {
		if got := (PhoneNumber{PlatformType: platform}).OnCloudAPI(); got != want {
			t.Errorf("%q: got %v", platform, got)
		}
	}
}
