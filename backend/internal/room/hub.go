package room

import (
	"context"
	"crypto/rand"
	"log/slog"
	"sync"
	"time"

	"snapbareng/internal/storage"
)

// Alphabet: A-Z and 2-9 without I, O (look like 1, 0). 32 symbols, 32^6 ≈ 1.07 billion codes.
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

const resultAlphabet = "abcdefghijkmnpqrstuvwxyz23456789"

func randomString(alphabet string, n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = alphabet[int(b[i])%len(alphabet)] // len is 32, so no modulo bias
	}
	return string(b)
}

type Result struct {
	ID        string    `json:"id"`
	RoomCode  string    `json:"-"`
	ObjectKey string    `json:"-"`
	ExpiresAt time.Time `json:"expiresAt"`
}

type Hub struct {
	Store     storage.Store
	Signer    storage.Signer
	RoomTTL   time.Duration
	ResultTTL time.Duration

	mu      sync.RWMutex
	rooms   map[string]*Room
	results map[string]Result
}

func NewHub(store storage.Store, signer storage.Signer, roomTTL, resultTTL time.Duration) *Hub {
	return &Hub{
		Store: store, Signer: signer, RoomTTL: roomTTL, ResultTTL: resultTTL,
		rooms: map[string]*Room{}, results: map[string]Result{},
	}
}

// Create makes a room with the host peer already registered. It returns the host token.
func (h *Hub) Create(hostName string, mode Mode) (*Room, string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	var code string
	for {
		code = randomString(codeAlphabet, 6)
		if _, taken := h.rooms[code]; !taken {
			break
		}
	}
	r := newRoom(code, mode, h)
	tok := newToken()
	name := cleanText(hostName, 24)
	if name == "" {
		name = "Host"
	}
	r.do(func() {
		r.peers[RoleHost] = &Peer{Role: RoleHost, Name: name, tokenHash: hashToken(tok), leftAt: time.Now()}
	})
	h.rooms[code] = r
	slog.Info("room created", "room", code, "mode", mode)
	return r, tok
}

func (h *Hub) Get(code string) *Room {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.rooms[code]
}

func (h *Hub) Count() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.rooms)
}

func (h *Hub) NewResultID() string { return randomString(resultAlphabet, 12) }

func (h *Hub) PutResult(res Result) {
	h.mu.Lock()
	h.results[res.ID] = res
	h.mu.Unlock()
}

// GetResult looks in memory first, then falls back to object metadata (after a restart).
func (h *Hub) GetResult(ctx context.Context, id string) (Result, bool) {
	h.mu.RLock()
	res, ok := h.results[id]
	h.mu.RUnlock()
	if ok {
		return res, time.Now().Before(res.ExpiresAt)
	}
	key := "results/" + id + ".png"
	info, err := h.Store.Stat(ctx, key)
	if err != nil {
		return Result{}, false
	}
	res = Result{ID: id, ObjectKey: key, ExpiresAt: info.LastModified.Add(h.ResultTTL)}
	return res, time.Now().Before(res.ExpiresAt)
}

// RunJanitor removes idle rooms (and their raw photos) and expired results until ctx ends.
func (h *Hub) RunJanitor(ctx context.Context, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			h.sweep(ctx)
		}
	}
}

func (h *Hub) sweep(ctx context.Context) {
	now := time.Now()
	var expired []*Room
	var expiredResults []Result
	h.mu.Lock()
	for code, r := range h.rooms {
		if now.Sub(r.LastActivity()) > h.RoomTTL {
			expired = append(expired, r)
			delete(h.rooms, code)
		}
	}
	for id, res := range h.results {
		if now.After(res.ExpiresAt) {
			expiredResults = append(expiredResults, res)
			delete(h.results, id)
		}
	}
	h.mu.Unlock()

	for _, r := range expired {
		r.close()
		if err := h.Store.DeletePrefix(ctx, "raw/"+r.Code+"/"); err != nil {
			slog.Error("delete raw photos", "room", r.Code, "err", err)
		}
		slog.Info("room expired", "room", r.Code)
	}
	for _, res := range expiredResults {
		if err := h.Store.DeletePrefix(ctx, res.ObjectKey); err != nil {
			slog.Error("delete result", "id", res.ID, "err", err)
		}
	}
}

// CloseAll stops every room actor (graceful shutdown).
func (h *Hub) CloseAll() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, r := range h.rooms {
		r.close()
	}
}
