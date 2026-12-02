package room

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"snapbareng/internal/storage"
)

func newTestHub(t *testing.T) *Hub {
	t.Helper()
	st, err := storage.NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return NewHub(st, storage.Signer{Secret: []byte("test")}, time.Hour, time.Hour)
}

// waitFor drains a client's messages until one has the given type.
func waitFor(t *testing.T, c *Client, typ string) map[string]any {
	t.Helper()
	deadline := time.After(2 * time.Second)
	for {
		select {
		case b := <-c.Send:
			var m map[string]any
			_ = json.Unmarshal(b, &m)
			if m["type"] == typ {
				return m
			}
		case <-deadline:
			t.Fatalf("timeout waiting for %q", typ)
		}
	}
}

func phaseOf(m map[string]any) string {
	return m["state"].(map[string]any)["phase"].(string)
}

func TestCodeFormat(t *testing.T) {
	h := newTestHub(t)
	r, tok := h.Create("Ana", ModeRemote)
	if len(r.Code) != 6 || strings.ContainsAny(r.Code, "IO01") || tok == "" {
		t.Fatalf("bad code %q", r.Code)
	}
}

func TestFullSessionFlow(t *testing.T) {
	h := newTestHub(t)
	r, hostTok := h.Create("Ana", ModeRemote)

	host := NewClient()
	role, err := r.Join(host, "Ana", hostTok)
	if err != nil || role != RoleHost {
		t.Fatalf("host join: %v %v", role, err)
	}
	guest := NewClient()
	role, err = r.Join(guest, "Budi", "")
	if err != nil || role != RoleGuest {
		t.Fatalf("guest join: %v %v", role, err)
	}
	welcome := waitFor(t, guest, "welcome")
	guestTok := welcome["token"].(string)

	// Third person is refused.
	if _, err := r.Join(NewClient(), "Cici", ""); err != ErrRoomFull {
		t.Fatalf("expected room_full, got %v", err)
	}

	// Guest cannot change settings.
	cd := 5
	r.Handle(guest, RoleGuest, InMsg{Type: "settings", SettingsPatch: SettingsPatch{Countdown: &cd}})
	if m := waitFor(t, guest, "error"); m["code"] != "not_host" {
		t.Fatalf("expected not_host, got %v", m)
	}

	// Host sets countdown 3, layout strip3.
	cd = 3
	r.Handle(host, RoleHost, InMsg{Type: "settings", SettingsPatch: SettingsPatch{Countdown: &cd}})

	// Start refused until both ready.
	r.Handle(host, RoleHost, InMsg{Type: "start"})
	if m := waitFor(t, host, "error"); m["code"] != "not_ready" {
		t.Fatalf("expected not_ready, got %v", m)
	}
	r.Handle(host, RoleHost, InMsg{Type: "ready", Ready: true})
	r.Handle(guest, RoleGuest, InMsg{Type: "ready", Ready: true})
	r.Handle(host, RoleHost, InMsg{Type: "start"})
	sched := waitFor(t, guest, "schedule")
	shots := sched["shots"].([]any)
	if len(shots) != 4 { // 3 slots + 1 spare
		t.Fatalf("expected 4 shots, got %d", len(shots))
	}
	first := int64(shots[0].(map[string]any)["at"].(float64))
	if d := time.Until(time.UnixMilli(first)); d < 4*time.Second || d > 5*time.Second {
		t.Fatalf("first shot should be lead+countdown away, got %v", d)
	}

	// Late reconnect with the guest token keeps the guest role.
	g2 := NewClient()
	if role, err := r.Join(g2, "", guestTok); err != nil || role != RoleGuest {
		t.Fatalf("rejoin: %v %v", role, err)
	}

	// Upload all photos -> review.
	for i := range 4 {
		for _, role := range []Role{RoleHost, RoleGuest} {
			if err := r.CheckUpload(role, 1, i); err != nil {
				t.Fatalf("check upload %d: %v", i, err)
			}
			if err := r.PhotoUploaded(role, 1, i, "k", "/u"); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := r.CheckUpload(RoleHost, 1, 9); err != ErrBadShot {
		t.Fatalf("expected bad shot for index 9")
	}
	info, _ := r.Info()
	if info.Phase != PhaseReview {
		t.Fatalf("expected review, got %s", info.Phase)
	}

	// Retake shot 2 -> session round 2 with one shot.
	r.Handle(g2, RoleGuest, InMsg{Type: "retake", Index: 2})
	sched = waitFor(t, g2, "schedule")
	if sched["round"].(float64) != 2 || len(sched["shots"].([]any)) != 1 {
		t.Fatalf("bad retake schedule %v", sched)
	}
	if err := r.CheckUpload(RoleHost, 1, 2); err != ErrBadShot {
		t.Fatal("old round must be rejected")
	}
	_ = r.PhotoUploaded(RoleHost, 2, 2, "k", "/u")
	_ = r.PhotoUploaded(RoleGuest, 2, 2, "k", "/u")
	if info, _ := r.Info(); info.Phase != PhaseReview {
		t.Fatalf("expected review after retake, got %s", info.Phase)
	}

	// Edit, result, new session.
	r.Handle(host, RoleHost, InMsg{Type: "phase", Phase: PhaseEdit})
	if err := r.SetResult("abcdefghijkm", "/res"); err != nil {
		t.Fatal(err)
	}
	r.Handle(host, RoleHost, InMsg{Type: "phase", Phase: PhaseLobby})
	for {
		m := waitFor(t, host, "state")
		if phaseOf(m) == "lobby" {
			st := m["state"].(map[string]any)
			if st["resultId"] != nil || len(st["shots"].([]any)) != 0 {
				t.Fatalf("lobby not reset: %v", st)
			}
			break
		}
	}
}

func TestBuildSchedule(t *testing.T) {
	now := time.UnixMilli(0)
	items := buildSchedule(now, 3, []int{0, 1, 2})
	want := []int64{4500, 10000, 15500}
	for i, it := range items {
		if it.At != want[i] {
			t.Fatalf("shot %d at %d, want %d", i, it.At, want[i])
		}
	}
}

func TestLocalModeFlow(t *testing.T) {
	h := newTestHub(t)
	r, hostTok := h.Create("Ana", ModeLocal)

	host := NewClient()
	if role, err := r.Join(host, "Ana", hostTok); err != nil || role != RoleHost {
		t.Fatalf("host join: %v %v", role, err)
	}
	if m := waitFor(t, host, "welcome"); m["state"].(map[string]any)["mode"] != "local" {
		t.Fatalf("snapshot should carry mode: %v", m)
	}

	// Nobody else can join a one-device room.
	if _, err := r.Join(NewClient(), "Budi", ""); err != ErrRoomFull {
		t.Fatalf("expected room_full, got %v", err)
	}
	if info, _ := r.Info(); !info.Full || info.Mode != ModeLocal {
		t.Fatalf("info should be full/local: %+v", info)
	}

	// Start works without a ready toggle; host photos alone complete a shot.
	r.Handle(host, RoleHost, InMsg{Type: "start"})
	sched := waitFor(t, host, "schedule")
	n := len(sched["shots"].([]any))
	for i := range n {
		if err := r.PhotoUploaded(RoleHost, 1, i, "k", "/u"); err != nil {
			t.Fatal(err)
		}
	}
	if info, _ := r.Info(); info.Phase != PhaseReview {
		t.Fatalf("expected review, got %s", info.Phase)
	}
}
