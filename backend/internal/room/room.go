package room

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sync/atomic"
	"time"
)

var (
	ErrRoomClosed = errors.New("room closed")
	ErrRoomFull   = errors.New("room_full")
	ErrBadToken   = errors.New("bad_token")
	ErrBadShot    = errors.New("bad_shot")
)

// staleGuest: a guest disconnected this long (outside a session) gives up the slot to a newcomer.
const staleGuest = 5 * time.Minute

// Room is an actor: every state change runs inside loop(), one event at a time.
type Room struct {
	Code string
	Mode Mode
	hub  *Hub

	events chan func()
	done   chan struct{}

	lastActivity atomic.Int64

	// Fields below are only touched from loop().
	phase       Phase
	round       int
	settings    Settings
	peers       map[Role]*Peer
	shots       []*Shot
	schedule    *Schedule
	retakeIndex int
	resultID    string
	resultURL   string

	sessionTimer    *time.Timer
	disconnectTimer *time.Timer
	timerGen        int
}

func newRoom(code string, mode Mode, hub *Hub) *Room {
	r := &Room{
		Code:        code,
		Mode:        mode,
		hub:         hub,
		events:      make(chan func(), 128),
		done:        make(chan struct{}),
		phase:       PhaseLobby,
		settings:    DefaultSettings(),
		peers:       map[Role]*Peer{},
		retakeIndex: -1,
	}
	r.touch()
	go r.loop()
	return r
}

func (r *Room) loop() {
	for {
		select {
		case fn := <-r.events:
			fn()
		case <-r.done:
			r.stopTimers()
			for _, p := range r.peers {
				if p.conn != nil {
					p.conn.Close()
				}
			}
			return
		}
	}
}

func (r *Room) touch() { r.lastActivity.Store(time.Now().UnixMilli()) }

func (r *Room) LastActivity() time.Time { return time.UnixMilli(r.lastActivity.Load()) }

// do queues fn on the room goroutine.
func (r *Room) do(fn func()) bool {
	select {
	case <-r.done:
		return false
	case r.events <- fn:
		return true
	}
}

// call runs fn on the room goroutine and waits for it.
func call[T any](r *Room, fn func() T) (T, error) {
	ch := make(chan T, 1)
	if !r.do(func() { ch <- fn() }) {
		var zero T
		return zero, ErrRoomClosed
	}
	select {
	case v := <-ch:
		return v, nil
	case <-r.done:
		var zero T
		return zero, ErrRoomClosed
	}
}

func (r *Room) close() {
	select {
	case <-r.done:
	default:
		close(r.done)
	}
}

func hashToken(t string) string {
	h := sha256.Sum256([]byte(t))
	return hex.EncodeToString(h[:])
}

func newToken() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// ---- messages ----

type outMsg map[string]any

func encode(m outMsg) []byte {
	b, err := json.Marshal(m)
	if err != nil {
		slog.Error("encode message", "err", err)
	}
	return b
}

func (r *Room) snapshot() Snapshot {
	s := Snapshot{
		Code:        r.Code,
		Mode:        r.Mode,
		Phase:       r.phase,
		Round:       r.round,
		Settings:    r.settings,
		Peers:       []Peer{},
		Shots:       []Shot{},
		Schedule:    r.schedule,
		RetakeIndex: r.retakeIndex,
		ResultID:    r.resultID,
		ResultURL:   r.resultURL,
	}
	s.Settings.Slots = slices.Clone(r.settings.Slots)
	for _, role := range []Role{RoleHost, RoleGuest} {
		if p, ok := r.peers[role]; ok {
			s.Peers = append(s.Peers, *p)
		}
	}
	for _, sh := range r.shots {
		s.Shots = append(s.Shots, *sh)
	}
	return s
}

func (r *Room) broadcast(m outMsg) {
	b := encode(m)
	for _, p := range r.peers {
		if p.conn != nil {
			p.conn.push(b)
		}
	}
}

func (r *Room) broadcastState() {
	r.broadcast(outMsg{"type": "state", "state": r.snapshot()})
}

func sendErr(c *Client, code, msg string) {
	c.push(encode(outMsg{"type": "error", "code": code, "message": msg}))
}

// ---- joining and leaving ----

// Join attaches a WebSocket client. Called from the ws handler after the first `join` message.
func (r *Room) Join(c *Client, name, token string) (Role, error) {
	type res struct {
		role Role
		err  error
	}
	out, err := call(r, func() res {
		role, tok, err := r.join(c, name, token)
		if err != nil {
			return res{err: err}
		}
		c.push(encode(outMsg{"type": "welcome", "you": role, "role": role, "token": tok, "state": r.snapshot()}))
		r.broadcastState()
		return res{role: role}
	})
	if err != nil {
		return "", err
	}
	return out.role, out.err
}

func (r *Room) join(c *Client, name, token string) (Role, string, error) {
	r.touch()
	name = cleanText(name, 24)
	if token != "" {
		h := hashToken(token)
		for role, p := range r.peers {
			if p.tokenHash == h {
				if p.conn != nil && p.conn != c {
					p.conn.Close()
				}
				p.conn = c
				p.Connected = true
				if name != "" {
					p.Name = name
				}
				if r.disconnectTimer != nil && r.allConnected() {
					r.disconnectTimer.Stop()
					r.disconnectTimer = nil
				}
				return role, token, nil
			}
		}
	}
	if r.Mode == ModeLocal {
		// One-device room: only the creator (with its token) can be in it.
		return "", "", ErrRoomFull
	}
	g, exists := r.peers[RoleGuest]
	if exists && (g.Connected || r.phase != PhaseLobby || time.Since(g.leftAt) < staleGuest) {
		return "", "", ErrRoomFull
	}
	if name == "" {
		name = "Teman"
	}
	tok := newToken()
	r.peers[RoleGuest] = &Peer{Role: RoleGuest, Name: name, Connected: true, tokenHash: hashToken(tok), conn: c}
	return RoleGuest, tok, nil
}

func (r *Room) allConnected() bool {
	if r.Mode == ModeLocal {
		h := r.peers[RoleHost]
		return h != nil && h.Connected
	}
	if len(r.peers) < 2 {
		return false
	}
	for _, p := range r.peers {
		if !p.Connected {
			return false
		}
	}
	return true
}

// Leave detaches a client (socket closed).
func (r *Room) Leave(c *Client) {
	r.do(func() {
		for role, p := range r.peers {
			if p.conn != c {
				continue
			}
			p.conn = nil
			p.Connected = false
			p.Ready = false
			p.leftAt = time.Now()
			r.broadcast(outMsg{"type": "peer_left", "who": role})
			if r.phase == PhaseSession && r.disconnectTimer == nil {
				gen := r.timerGen
				r.disconnectTimer = time.AfterFunc(disconnectGrace, func() {
					r.do(func() {
						r.disconnectTimer = nil
						if gen == r.timerGen && r.phase == PhaseSession && !r.allConnected() {
							slog.Info("peer did not return, back to lobby", "room", r.Code)
							r.resetToLobby()
						}
					})
				})
			}
			r.broadcastState()
		}
	})
}

// ---- incoming WebSocket messages ----

type InMsg struct {
	Type      string          `json:"type"`
	Name      string          `json:"name"`
	Token     string          `json:"token"`
	Ready     bool            `json:"ready"`
	Index     int             `json:"index"`
	Phase     Phase           `json:"phase"`
	SDP       json.RawMessage `json:"sdp,omitempty"`
	Candidate json.RawMessage `json:"candidate,omitempty"`
	SettingsPatch
}

func (r *Room) Handle(c *Client, role Role, m InMsg) {
	r.do(func() {
		r.touch()
		p := r.peers[role]
		if p == nil || p.conn != c {
			return
		}
		switch m.Type {
		case "settings":
			r.onSettings(c, role, m.SettingsPatch)
		case "ready":
			if r.phase != PhaseLobby {
				sendErr(c, "bad_phase", "Status siap hanya bisa diubah di lobby")
				return
			}
			p.Ready = m.Ready
			r.broadcastState()
		case "start":
			r.onStart(c, role)
		case "retake":
			r.onRetake(c, m.Index)
		case "phase":
			r.onPhase(c, role, m.Phase)
		case "signal":
			other := r.peers[role.Other()]
			if other != nil && other.conn != nil {
				msg := outMsg{"type": "signal", "from": role}
				if len(m.SDP) > 0 {
					msg["sdp"] = m.SDP
				}
				if len(m.Candidate) > 0 {
					msg["candidate"] = m.Candidate
				}
				other.conn.push(encode(msg))
			}
		default:
			sendErr(c, "bad_message", fmt.Sprintf("Pesan tidak dikenal: %q", m.Type))
		}
	})
}

func (r *Room) onSettings(c *Client, role Role, p SettingsPatch) {
	if role != RoleHost {
		sendErr(c, "not_host", "Hanya host yang bisa mengubah pengaturan")
		return
	}
	if r.phase == PhaseSession || r.phase == PhaseResult {
		sendErr(c, "bad_phase", "Pengaturan tidak bisa diubah sekarang")
		return
	}
	s := &r.settings
	lobby := r.phase == PhaseLobby
	if p.Layout != nil && lobby {
		if n, ok := Layouts[*p.Layout]; ok && *p.Layout != s.Layout {
			s.Layout = *p.Layout
			s.Slots = defaultSlots(n)
		}
	}
	if p.Frame != nil && Frames[*p.Frame] {
		s.Frame = *p.Frame
	}
	if p.Caption != nil {
		s.Caption = cleanText(*p.Caption, maxCaption)
	}
	if p.Countdown != nil && Countdown[*p.Countdown] && lobby {
		s.Countdown = *p.Countdown
	}
	if p.Filter != nil && Filters[*p.Filter] {
		s.Filter = *p.Filter
	}
	if p.Slots != nil && len(p.Slots) == Layouts[s.Layout] {
		valid := true
		for _, idx := range p.Slots {
			if idx < -1 || idx >= max(len(r.shots), Layouts[s.Layout]+1) {
				valid = false
			}
		}
		if valid {
			s.Slots = slices.Clone(p.Slots)
		}
	}
	r.broadcastState()
}

func (r *Room) onStart(c *Client, role Role) {
	if role != RoleHost {
		sendErr(c, "not_host", "Hanya host yang bisa memulai")
		return
	}
	if r.phase != PhaseLobby {
		sendErr(c, "bad_phase", "Sesi sudah berjalan")
		return
	}
	if !r.allConnected() {
		sendErr(c, "not_ready", "Teman belum terhubung")
		return
	}
	// One device: pressing start is the ready signal.
	if r.Mode != ModeLocal {
		for _, p := range r.peers {
			if !p.Ready {
				sendErr(c, "not_ready", "Belum semua siap")
				return
			}
		}
	}
	n := Layouts[r.settings.Layout] + 1 // one spare shot
	r.shots = make([]*Shot, n)
	idx := make([]int, n)
	for i := range n {
		r.shots[i] = &Shot{Index: i}
		idx[i] = i
	}
	r.settings.Slots = defaultSlots(Layouts[r.settings.Layout])
	r.resultID, r.resultURL = "", ""
	r.scheduleShots(idx)
}

func (r *Room) scheduleShots(indexes []int) {
	r.round++
	r.phase = PhaseSession
	items := buildSchedule(time.Now(), r.settings.Countdown, indexes)
	for _, it := range items {
		sh := r.shots[it.Index]
		sh.Round, sh.At, sh.Host, sh.Guest, sh.Failed = r.round, it.At, nil, nil, false
	}
	r.schedule = &Schedule{Round: r.round, Shots: items}
	r.broadcast(outMsg{"type": "schedule", "round": r.round, "shots": items})
	r.broadcastState()

	r.stopSessionTimer()
	gen := r.timerGen
	last := time.UnixMilli(items[len(items)-1].At)
	r.sessionTimer = time.AfterFunc(time.Until(last)+uploadGrace, func() {
		r.do(func() {
			if gen != r.timerGen || r.phase != PhaseSession {
				return
			}
			for _, it := range items {
				if sh := r.shots[it.Index]; !sh.complete(r.Mode) {
					sh.Failed = true
				}
			}
			slog.Info("upload deadline passed", "room", r.Code, "round", r.round)
			r.toReview()
		})
	})
}

func (r *Room) stopSessionTimer() {
	r.timerGen++
	if r.sessionTimer != nil {
		r.sessionTimer.Stop()
		r.sessionTimer = nil
	}
}

func (r *Room) stopTimers() {
	r.stopSessionTimer()
	if r.disconnectTimer != nil {
		r.disconnectTimer.Stop()
		r.disconnectTimer = nil
	}
}

func (r *Room) toReview() {
	r.stopSessionTimer()
	r.phase = PhaseReview
	r.schedule = nil
	r.retakeIndex = -1
	r.broadcastState()
}

func (r *Room) onRetake(c *Client, index int) {
	if r.phase != PhaseReview {
		sendErr(c, "bad_phase", "Retake hanya bisa di tahap review")
		return
	}
	if index < 0 || index >= len(r.shots) {
		sendErr(c, "bad_index", "Jepretan tidak ada")
		return
	}
	r.retakeIndex = index
	r.scheduleShots([]int{index})
}

func (r *Room) onPhase(c *Client, role Role, to Phase) {
	if role != RoleHost {
		sendErr(c, "not_host", "Hanya host yang bisa pindah tahap")
		return
	}
	switch {
	case to == PhaseEdit && r.phase == PhaseReview:
		r.phase = PhaseEdit
	case to == PhaseReview && r.phase == PhaseEdit:
		r.phase = PhaseReview
	case to == PhaseResult && r.phase == PhaseEdit && r.resultID != "":
		r.phase = PhaseResult
	case to == PhaseLobby && r.phase != PhaseSession:
		r.resetToLobby()
		return
	default:
		sendErr(c, "bad_phase", fmt.Sprintf("Tidak bisa pindah dari %s ke %s", r.phase, to))
		return
	}
	r.broadcastState()
}

// resetToLobby starts a fresh session in the same room. Raw photos of the old session are kept
// in storage until the room expires.
func (r *Room) resetToLobby() {
	r.stopTimers()
	r.phase = PhaseLobby
	r.shots = nil
	r.schedule = nil
	r.retakeIndex = -1
	r.resultID, r.resultURL = "", ""
	r.settings.Slots = defaultSlots(Layouts[r.settings.Layout])
	for _, p := range r.peers {
		p.Ready = false
	}
	r.broadcastState()
}

// ---- HTTP side ----

// RoleForToken resolves a peer token sent in X-Peer-Token.
func (r *Room) RoleForToken(token string) (Role, error) {
	type res struct {
		role Role
		ok   bool
	}
	h := hashToken(token)
	v, err := call(r, func() res {
		for role, p := range r.peers {
			if p.tokenHash == h {
				return res{role, true}
			}
		}
		return res{}
	})
	if err != nil {
		return "", err
	}
	if !v.ok {
		return "", ErrBadToken
	}
	return v.role, nil
}

// CheckUpload validates that role may upload a photo for (round, index) right now.
func (r *Room) CheckUpload(role Role, round, index int) error {
	v, err := call(r, func() error {
		if index < 0 || index >= len(r.shots) {
			return ErrBadShot
		}
		sh := r.shots[index]
		if sh.Round != round || (r.phase != PhaseSession && r.phase != PhaseReview) {
			return ErrBadShot
		}
		return nil
	})
	if err != nil {
		return err
	}
	return v
}

// PhotoUploaded records a stored photo and advances to review once a round is complete.
func (r *Room) PhotoUploaded(role Role, round, index int, key, url string) error {
	v, err := call(r, func() error {
		r.touch()
		if index < 0 || index >= len(r.shots) || r.shots[index].Round != round {
			return ErrBadShot
		}
		sh := r.shots[index]
		*sh.photo(role) = &Photo{URL: url, UploadedAt: time.Now(), objectKey: key}
		if sh.complete(r.Mode) {
			sh.Failed = false
		}
		r.broadcast(outMsg{"type": "photo_uploaded", "who": role, "index": index, "round": round, "url": url})
		if r.phase == PhaseSession && r.schedule != nil && r.schedule.Round == round {
			done := true
			for _, it := range r.schedule.Shots {
				if !r.shots[it.Index].complete(r.Mode) {
					done = false
				}
			}
			if done {
				r.toReview()
				return nil
			}
		}
		r.broadcastState()
		return nil
	})
	if err != nil {
		return err
	}
	return v
}

// SetResult stores the final strip and moves both peers to the result screen.
func (r *Room) SetResult(id, url string) error {
	v, err := call(r, func() error {
		if r.phase != PhaseEdit && r.phase != PhaseResult {
			return errors.New("bad_phase")
		}
		r.touch()
		r.resultID, r.resultURL = id, url
		r.phase = PhaseResult
		r.broadcastState()
		return nil
	})
	if err != nil {
		return err
	}
	return v
}

type Info struct {
	Code  string `json:"code"`
	Mode  Mode   `json:"mode"`
	Phase Phase  `json:"phase"`
	Full  bool   `json:"full"`
	Host  string `json:"host"`
}

func (r *Room) Info() (Info, error) {
	return call(r, func() Info {
		i := Info{Code: r.Code, Mode: r.Mode, Phase: r.phase}
		if r.Mode == ModeLocal {
			i.Full = true
		}
		if h := r.peers[RoleHost]; h != nil {
			i.Host = h.Name
		}
		if g := r.peers[RoleGuest]; g != nil && r.Mode != ModeLocal {
			i.Full = g.Connected || r.phase != PhaseLobby || time.Since(g.leftAt) < staleGuest
		}
		return i
	})
}
