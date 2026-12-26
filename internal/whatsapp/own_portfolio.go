package whatsapp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
)

// Connecting numbers of the portfolio that owns the Meta app. Embedded Signup only onboards other
// businesses: Meta refuses an account of the app's own portfolio (error 3441128). The person signs in
// with Facebook Login for Business instead, and a system user of the portfolio gives the permanent token.

// LoginScopes are the permissions asked from the person and given to the system user's token.
var LoginScopes = []string{"business_management", "whatsapp_business_management", "whatsapp_business_messaging"}

// ErrLoginToken means the token is not a valid user token of the app with every permission in LoginScopes.
var ErrLoginToken = errors.New("the facebook login does not give the access needed")

const maxGraphPages = 20

// PortfolioNumber is a phone number of a WhatsApp Business Account that a portfolio owns.
type PortfolioNumber struct {
	PhoneNumber
	BusinessID   string `json:"business_id"`
	BusinessName string `json:"business_name"`
	WABAID       string `json:"waba_id"`
	WABAName     string `json:"waba_name"`
}

type graphNode struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// listGraph reads every page of a Graph API edge.
func listGraph[T any](ctx context.Context, c *Client, acc Account, path, fields string) ([]T, error) {
	var out []T
	endpoint := fmt.Sprintf("%s/%s/%s?fields=%s&limit=100", c.baseURL, acc.Version(), path, fields)
	for page := 0; endpoint != "" && page < maxGraphPages; page++ {
		if page > 0 {
			if err := c.checkAuthenticatedHost(endpoint); err != nil {
				return nil, err
			}
		}
		body, err := c.doRequest(ctx, http.MethodGet, endpoint, nil, acc)
		if err != nil {
			return nil, err
		}
		var resp struct {
			Data   []T `json:"data"`
			Paging struct {
				Next string `json:"next"`
			} `json:"paging"`
		}
		if err := json.Unmarshal(body, &resp); err != nil {
			return nil, fmt.Errorf("decoding %s: %w", path, err)
		}
		out = append(out, resp.Data...)
		endpoint = resp.Paging.Next
	}
	return out, nil
}

// CheckLoginToken confirms with Meta that a token from the browser is a user token of this app, with every permission needed.
func (c *Client) CheckLoginToken(ctx context.Context, version, appID, appSecret, token string) error {
	acc := Account{AccessToken: appID + "|" + appSecret, APIVersion: version}
	endpoint := fmt.Sprintf("%s/%s/debug_token?input_token=%s", c.baseURL, acc.Version(), url.QueryEscape(token))
	body, err := c.doRequest(ctx, http.MethodGet, endpoint, nil, acc)
	if err != nil {
		return err
	}
	var out struct {
		Data struct {
			AppID   string   `json:"app_id"`
			Type    string   `json:"type"`
			IsValid bool     `json:"is_valid"`
			Scopes  []string `json:"scopes"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return fmt.Errorf("decoding token details: %w", err)
	}
	if !out.Data.IsValid || out.Data.AppID != appID || out.Data.Type != "USER" {
		return ErrLoginToken
	}
	for _, s := range LoginScopes {
		if !slices.Contains(out.Data.Scopes, s) {
			return fmt.Errorf("%w: missing %s", ErrLoginToken, s)
		}
	}
	return nil
}

// ListPortfolioNumbers returns the WhatsApp numbers of the portfolios the person manages. A portfolio
// that refuses to be read is skipped, unless no other gives a number.
func (c *Client) ListPortfolioNumbers(ctx context.Context, acc Account) ([]PortfolioNumber, error) {
	businesses, err := listGraph[graphNode](ctx, c, acc, "me/businesses", "id,name")
	if err != nil {
		return nil, err
	}
	var (
		out     []PortfolioNumber
		lastErr error
	)
	for _, b := range businesses {
		wabas, err := listGraph[graphNode](ctx, c, acc, b.ID+"/owned_whatsapp_business_accounts", "id,name")
		if err != nil {
			lastErr = err
			continue
		}
		for _, w := range wabas {
			numbers, err := listGraph[PhoneNumber](ctx, c, acc, w.ID+"/phone_numbers", "id,display_phone_number,verified_name,is_on_biz_app,platform_type")
			if err != nil {
				lastErr = err
				continue
			}
			for _, n := range numbers {
				out = append(out, PortfolioNumber{PhoneNumber: n, BusinessID: b.ID, BusinessName: b.Name, WABAID: w.ID, WABAName: w.Name})
			}
		}
	}
	if len(out) == 0 && lastErr != nil {
		return nil, lastErr
	}
	return out, nil
}

// SystemUserToken returns a permanent token of the portfolio's system user of that name, created when
// missing, after giving it control of the WhatsApp account.
func (c *Client) SystemUserToken(ctx context.Context, acc Account, appID, businessID, name string) (string, error) {
	users, err := listGraph[graphNode](ctx, c, acc, businessID+"/system_users", "id,name")
	if err != nil {
		return "", fmt.Errorf("listing system users: %w", err)
	}
	var userID string
	for _, u := range users {
		if u.Name == name {
			userID = u.ID
			break
		}
	}
	if userID == "" {
		var created graphNode
		if err := c.postGraph(ctx, acc, businessID+"/system_users", map[string]any{"name": name, "role": "EMPLOYEE"}, &created); err != nil {
			return "", fmt.Errorf("creating system user: %w", err)
		}
		if userID = created.ID; userID == "" {
			return "", errors.New("no system user in meta response")
		}
	}
	if err := c.postGraph(ctx, acc, acc.WABAID+"/assigned_users", map[string]any{"user": userID, "tasks": []string{"MANAGE"}}, nil); err != nil {
		return "", fmt.Errorf("assigning system user to waba: %w", err)
	}
	// Fails when the app is installed already. When it is not, the token call below says why.
	if err := c.postGraph(ctx, acc, userID+"/applications", map[string]any{"business_app": appID}, nil); err != nil {
		c.lo.Debug("installing app on system user", "error", err)
	}
	var out struct {
		AccessToken string `json:"access_token"`
	}
	if err := c.postGraph(ctx, acc, userID+"/access_tokens", map[string]any{"business_app": appID, "scope": strings.Join(LoginScopes, ",")}, &out); err != nil {
		return "", fmt.Errorf("generating system user token: %w", err)
	}
	if out.AccessToken == "" {
		return "", errors.New("no access token in meta response")
	}
	return out.AccessToken, nil
}

// postGraph posts to the Graph API with the proof of the app secret, without which Meta refuses to generate tokens.
func (c *Client) postGraph(ctx context.Context, acc Account, path string, payload map[string]any, out any) error {
	if acc.AppSecret != "" {
		payload["appsecret_proof"] = sign([]byte(acc.AccessToken), acc.AppSecret)
	}
	body, err := c.doRequest(ctx, http.MethodPost, fmt.Sprintf("%s/%s/%s", c.baseURL, acc.Version(), path), payload, acc)
	if err != nil || out == nil {
		return err
	}
	if err := json.Unmarshal(body, out); err != nil {
		return fmt.Errorf("decoding %s: %w", path, err)
	}
	return nil
}

// SubscribeNumberWebhook subscribes the app to the WABA and points only this number's webhook at callbackURL,
// so the account's other numbers keep delivering to the app's own address. The subscribe call has no body,
// which also takes away a callback set earlier for the whole account.
func (c *Client) SubscribeNumberWebhook(ctx context.Context, acc Account, callbackURL, verifyToken string) error {
	if err := c.ClearAccountWebhook(ctx, acc); err != nil {
		return fmt.Errorf("subscribing app to waba: %w", err)
	}
	if err := c.setNumberWebhook(ctx, acc, map[string]string{"override_callback_uri": callbackURL, "verify_token": verifyToken}); err != nil {
		return fmt.Errorf("overriding number callback: %w", err)
	}
	return nil
}

// ClearAccountWebhook keeps the app subscribed to the WABA and gives its webhook back to the app's own address.
func (c *Client) ClearAccountWebhook(ctx context.Context, acc Account) error {
	_, err := c.doRequest(ctx, http.MethodPost, fmt.Sprintf("%s/%s/%s/subscribed_apps", c.baseURL, acc.Version(), acc.WABAID), nil, acc)
	return err
}

// ClearNumberWebhook gives the number's webhook back to the account's or the app's address.
func (c *Client) ClearNumberWebhook(ctx context.Context, acc Account) error {
	return c.setNumberWebhook(ctx, acc, map[string]string{"override_callback_uri": ""})
}

func (c *Client) setNumberWebhook(ctx context.Context, acc Account, cfg map[string]string) error {
	return c.postGraph(ctx, acc, acc.PhoneNumberID, map[string]any{"webhook_configuration": cfg}, nil)
}
