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
	"sync"
	"time"
)

// Connecting numbers of the portfolio that owns the Meta app. Embedded Signup only onboards other
// businesses: Meta refuses an account of the app's own portfolio (error 3441128). The person signs in
// with Facebook Login for Business instead, and a system user of the portfolio gives the permanent token.

// LoginScopes are the permissions asked from the person and given to the system user's token.
var LoginScopes = []string{"business_management", "whatsapp_business_management", "whatsapp_business_messaging"}

// ErrLoginToken means the token is not a valid user token of the app with every permission in LoginScopes.
var ErrLoginToken = errors.New("the facebook login does not give the access needed")

// portfolioReads is how many portfolios or accounts are read from Meta at the same time.
const portfolioReads = 4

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

// listGraph reads every page of a Graph API edge. Without fields, Meta sends its default ones.
func listGraph[T any](ctx context.Context, c *Client, acc Account, path, fields string) ([]T, error) {
	var out []T
	endpoint := fmt.Sprintf("%s/%s/%s?limit=100", c.baseURL, acc.Version(), path)
	if fields != "" {
		endpoint += "&fields=" + fields
	}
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
	accounts, accountsErr := readEach(businesses, func(b graphNode) ([]PortfolioNumber, error) {
		wabas, err := listGraph[graphNode](ctx, c, acc, b.ID+"/owned_whatsapp_business_accounts", "id,name")
		out := make([]PortfolioNumber, len(wabas))
		for i, w := range wabas {
			out[i] = PortfolioNumber{BusinessID: b.ID, BusinessName: b.Name, WABAID: w.ID, WABAName: w.Name}
		}
		return out, err
	})
	out, numbersErr := readEach(accounts, func(a PortfolioNumber) ([]PortfolioNumber, error) {
		numbers, err := c.ListPhoneNumbers(ctx, Account{WABAID: a.WABAID, AccessToken: acc.AccessToken, AppSecret: acc.AppSecret, APIVersion: acc.APIVersion})
		out := make([]PortfolioNumber, len(numbers))
		for i, n := range numbers {
			out[i] = a
			out[i].PhoneNumber = n
		}
		return out, err
	})
	if len(out) == 0 {
		return []PortfolioNumber{}, errors.Join(accountsErr, numbersErr)
	}
	return out, nil
}

// readEach reads a list for each item, a few at a time, and joins the lists in the order of the items.
func readEach[In, Out any](items []In, read func(In) ([]Out, error)) ([]Out, error) {
	var (
		wg    sync.WaitGroup
		slots = make(chan struct{}, portfolioReads)
		lists = make([][]Out, len(items))
		errs  = make([]error, len(items))
	)
	for i, item := range items {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			lists[i], errs[i] = read(item)
		})
	}
	wg.Wait()
	return slices.Concat(lists...), errors.Join(errs...)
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
	installErr := c.postGraph(ctx, acc, userID+"/applications", map[string]any{"business_app": appID}, nil)
	token, err := c.generateSystemUserToken(ctx, acc, appID, businessID, userID)
	if err != nil {
		return "", fmt.Errorf("generating system user token (installing the app before it: %v): %w", installErr, err)
	}
	return token, nil
}

// systemUserTokenPause is the wait before asking again for a token after a passing failure at Meta.
var systemUserTokenPause = 3 * time.Second

// generateSystemUserToken asks for the token on the system user and, if refused, on the portfolio: Meta documents
// both, and does not take both for every app. The fields go in the address, as its guide sends them as form fields
// and not as JSON. The error has every refusal, and unwraps to the system user's.
func (c *Client) generateSystemUserToken(ctx context.Context, acc Account, appID, businessID, userID string) (string, error) {
	proof, scope := sign([]byte(acc.AccessToken), acc.AppSecret), strings.Join(LoginScopes, ",")
	routes := []struct {
		edge   string
		params url.Values
	}{
		{userID + "/access_tokens", url.Values{"business_app": {appID}, "scope": {scope}, "appsecret_proof": {proof}}},
		{businessID + "/system_user_access_tokens", url.Values{"system_user_id": {userID}, "scope": {scope}, "appsecret_proof": {proof}}},
	}
	for try := 1; ; try++ {
		var errs []error
		passing := false
		for _, route := range routes {
			var out struct {
				AccessToken string `json:"access_token"`
			}
			err := c.postGraph(ctx, acc, route.edge+"?"+route.params.Encode(), nil, &out)
			if err == nil && out.AccessToken != "" {
				return out.AccessToken, nil
			}
			if err == nil {
				err = errors.New("no access token in meta response")
			}
			if refused, ok := errors.AsType[*MetaAPIError](err); ok {
				// 1 and 2 are Meta's codes for a failure of its own, to be tried again.
				passing = passing || refused.Code == 1 || refused.Code == 2
				err = fmt.Errorf("%w (code %d, subcode %d, trace %s: %s)", err, refused.Code, refused.Subcode, refused.FBTraceID, refused.Message)
			}
			errs = append(errs, fmt.Errorf("%s: %w", route.edge, err))
		}
		if passing && try < 3 {
			select {
			case <-time.After(systemUserTokenPause):
				continue
			case <-ctx.Done():
			}
		}
		return "", errors.Join(errs...)
	}
}

func (c *Client) postGraph(ctx context.Context, acc Account, path string, payload, out any) error {
	body, err := c.doRequest(ctx, http.MethodPost, fmt.Sprintf("%s/%s/%s", c.baseURL, acc.Version(), path), payload, acc)
	if err != nil || out == nil {
		return err
	}
	if err := json.Unmarshal(body, out); err != nil {
		edge, _, _ := strings.Cut(path, "?")
		return fmt.Errorf("decoding %s: %w", edge, err)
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
