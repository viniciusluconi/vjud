package viajud

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/envelope"
)

const robotUnavailable = "O robô dos tribunais não está respondendo. Tente de novo em instantes; se continuar, avise o administrador."

// errRobotDown means the robot could not be reached, so nothing was asked of the court.
var errRobotDown = errors.New("viajud robot unreachable")

// RobotError is a refusal explained by the robot, in words meant for the person.
type RobotError struct {
	Status int
	Detail string
}

func (e *RobotError) Error() string { return e.Detail }

// robot is the client of the court robot.
type robot struct {
	url    string
	token  string
	client *http.Client
}

func newRobot(url, token string) *robot {
	// No client timeout: collecting a large case takes up to an hour. Callers bound the call with their context.
	return &robot{url: strings.TrimRight(url, "/"), token: token, client: &http.Client{}}
}

// RobotResponse is a raw reply of the robot.
type RobotResponse struct {
	ContentType string
	PageURL     string
	Body        []byte
}

func (r *robot) do(ctx context.Context, method, path, contentType string, body io.Reader, user User) (RobotResponse, error) {
	req, err := http.NewRequestWithContext(ctx, method, r.url+path, body)
	if err != nil {
		return RobotResponse{}, err
	}
	req.Header.Set("X-Robo-Token", r.token)
	req.Header.Set("X-Usuario-Id", strconv.Itoa(user.ID))
	admin := "0"
	if user.Manager {
		admin = "1"
	}
	req.Header.Set("X-Usuario-Admin", admin)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	resp, err := r.client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return RobotResponse{}, ctx.Err()
		}
		return RobotResponse{}, fmt.Errorf("%w: %w", errRobotDown, err)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return RobotResponse{}, fmt.Errorf("%w: %w", errRobotDown, err)
	}
	if resp.StatusCode >= 300 {
		return RobotResponse{}, robotError(resp.StatusCode, data)
	}
	return RobotResponse{ContentType: resp.Header.Get("Content-Type"), PageURL: resp.Header.Get("X-Url"), Body: data}, nil
}

// robotError keeps the robot's explanation. A validation error of its framework has no text for people.
func robotError(status int, body []byte) error {
	var e struct {
		Detail any `json:"detail"`
	}
	detail := "O robô recusou o pedido. Atualize a tela e tente de novo."
	if json.Unmarshal(body, &e) == nil {
		if s, ok := e.Detail.(string); ok && s != "" {
			detail = s
		}
	}
	return &RobotError{Status: status, Detail: detail}
}

// call sends in as JSON and decodes the reply into out; either may be nil.
func (r *robot) call(ctx context.Context, method, path string, in, out any, user User) error {
	var body io.Reader
	contentType := ""
	if in != nil {
		b, err := json.Marshal(in)
		if err != nil {
			return err
		}
		body, contentType = bytes.NewReader(b), "application/json"
	}
	resp, err := r.do(ctx, method, path, contentType, body, user)
	if err != nil || out == nil {
		return err
	}
	return json.Unmarshal(resp.Body, out)
}

// Relay forwards a request of a screen to the robot, which validates it and answers for the court.
func (m *Manager) Relay(ctx context.Context, method, path, contentType string, body []byte, user User) (RobotResponse, error) {
	resp, err := m.robot.do(ctx, method, path, contentType, bytes.NewReader(body), user)
	if err != nil {
		return resp, m.relayError(path, err)
	}
	return resp, nil
}

// relayError turns a robot failure into the envelope the screens show.
func (m *Manager) relayError(path string, err error) error {
	if e, ok := errors.AsType[*RobotError](err); ok {
		switch e.Status {
		case http.StatusNotFound:
			return notFoundError(e.Detail)
		case http.StatusConflict:
			return conflictError(e.Detail)
		case http.StatusForbidden:
			return envelope.NewError(envelope.PermissionError, e.Detail, nil)
		}
		if e.Status >= 500 {
			m.lo.Error("viajud robot failed", "path", path, "status", e.Status)
			return envelope.NewError(envelope.GeneralError, e.Detail, nil)
		}
		return inputError(e.Detail)
	}
	m.lo.Error("error calling viajud robot", "path", path, "error", err)
	return envelope.NewError(envelope.GeneralError, robotUnavailable, nil)
}

// System is one court system and what the robot is doing on it.
type System struct {
	ID          string `json:"id"`
	Name        string `json:"nome"`
	Court       string `json:"tribunal"`
	Software    string `json:"software"`
	Configured  bool   `json:"configurado"`
	Group       string `json:"grupo,omitempty"`
	SecondLevel bool   `json:"segundo_grau,omitempty"`

	Suspension json.RawMessage `json:"suspenso,omitempty"`
	Busy       bool            `json:"ocupado,omitempty"`
	Reading    bool            `json:"atualizando,omitempty"`
	Queue      int             `json:"fila,omitempty"`
	Browser    json.RawMessage `json:"navegador,omitempty"`
}

func (s System) suspended() bool {
	return len(s.Suspension) > 0 && string(s.Suspension) != "null"
}

// refused reports whether the court refused the login and the robot waits for someone to fix it.
func (s System) refused() bool {
	var state struct {
		Manual bool `json:"manual"`
	}
	return s.suspended() && json.Unmarshal(s.Suspension, &state) == nil && state.Manual
}

// desk is the list where the system's notices are shown: second-level sources appear in the first-level one.
func (s System) desk() string {
	if s.Group != "" {
		return s.Group
	}
	return s.ID
}

func isEproc(system string) bool { return strings.HasPrefix(system, "eproc") }

const systemsKey = "sistemas_conhecidos"

// Systems returns the court systems with their live state, and whether the robot answered. With the
// robot down it returns the last known systems, so the lists stay readable.
func (m *Manager) Systems(ctx context.Context) ([]System, bool) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	resp, err := m.robot.do(ctx, http.MethodGet, "/api/robo/estado", "", nil, User{})
	if err == nil {
		var systems []System
		if systems, err = decodeSystems(resp.Body); err == nil {
			m.rememberSystems(systems)
			return systems, true
		}
	}
	m.lo.Warn("viajud robot state unavailable", "error", err)
	return m.knownSystems(), false
}

// decodeSystems keeps the robot's order, which is the order the courts are shown in.
func decodeSystems(body []byte) ([]System, error) {
	var state struct {
		Systems json.RawMessage `json:"sistemas"`
	}
	if err := json.Unmarshal(body, &state); err != nil {
		return nil, err
	}
	dec := json.NewDecoder(bytes.NewReader(state.Systems))
	if _, err := dec.Token(); err != nil {
		return nil, err
	}
	var out []System
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return nil, err
		}
		var s System
		if err := dec.Decode(&s); err != nil {
			return nil, err
		}
		s.ID, _ = key.(string)
		out = append(out, s)
	}
	return out, nil
}

func (m *Manager) rememberSystems(systems []System) {
	known := make([]System, len(systems))
	for i, s := range systems {
		known[i] = System{ID: s.ID, Name: s.Name, Court: s.Court, Software: s.Software, Configured: s.Configured, Group: s.Group, SecondLevel: s.SecondLevel}
	}
	m.systemsMu.Lock()
	defer m.systemsMu.Unlock()
	raw, err := json.Marshal(known)
	if err != nil {
		return
	}
	if old, _ := json.Marshal(m.systems); bytes.Equal(old, raw) {
		return
	}
	m.systems = known
	if err := m.setConfig(map[string]string{systemsKey: string(raw)}); err != nil {
		m.lo.Error("error saving known court systems", "error", err)
	}
}

// knownSystems returns the systems as last seen, without live state.
func (m *Manager) knownSystems() []System {
	m.systemsMu.Lock()
	defer m.systemsMu.Unlock()
	if len(m.systems) == 0 {
		_ = json.Unmarshal([]byte(m.config(systemsKey)), &m.systems)
	}
	return append([]System(nil), m.systems...)
}

func (m *Manager) systemName(id string) string {
	for _, s := range m.knownSystems() {
		if s.ID == id {
			return s.Name
		}
	}
	return id
}
