package room

import (
	"strings"
	"time"
	"unicode/utf8"
)

type Phase string

const (
	PhaseLobby   Phase = "lobby"
	PhaseSession Phase = "session"
	PhaseReview  Phase = "review"
	PhaseEdit    Phase = "edit"
	PhaseResult  Phase = "result"
)

// Mode: remote = two people on two devices; local = everyone in front of one device.
type Mode string

const (
	ModeRemote Mode = "remote"
	ModeLocal  Mode = "local"
)

func ParseMode(s string) Mode {
	if Mode(s) == ModeLocal {
		return ModeLocal
	}
	return ModeRemote
}

type Role string

const (
	RoleHost  Role = "host"
	RoleGuest Role = "guest"
)

func (r Role) Other() Role {
	if r == RoleHost {
		return RoleGuest
	}
	return RoleHost
}

var (
	Layouts   = map[string]int{"strip3": 3, "strip4": 4, "grid": 4}
	Frames    = map[string]bool{"classic": true, "noir": true, "blush": true, "mint": true, "film": true}
	Filters   = map[string]bool{"none": true, "bw": true, "warm": true, "cool": true, "vintage": true}
	Countdown = map[int]bool{3: true, 5: true, 10: true}
)

const maxCaption = 40

type Settings struct {
	Layout    string `json:"layout"`
	Frame     string `json:"frame"`
	Caption   string `json:"caption"`
	Countdown int    `json:"countdown"`
	Filter    string `json:"filter"`
	// Slots maps each strip slot to a shot index (-1 = empty).
	Slots []int `json:"slots"`
}

func DefaultSettings() Settings {
	s := Settings{Layout: "strip3", Frame: "classic", Caption: "snap.bareng", Countdown: 3, Filter: "none"}
	s.Slots = defaultSlots(3)
	return s
}

func defaultSlots(n int) []int {
	out := make([]int, n)
	for i := range out {
		out[i] = i
	}
	return out
}

// SettingsPatch has pointer fields so the host can change one setting at a time.
type SettingsPatch struct {
	Layout    *string `json:"layout"`
	Frame     *string `json:"frame"`
	Caption   *string `json:"caption"`
	Countdown *int    `json:"countdown"`
	Filter    *string `json:"filter"`
	Slots     []int   `json:"slots"`
}

func cleanText(s string, max int) string {
	s = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, strings.TrimSpace(s))
	if utf8.RuneCountInString(s) > max {
		s = string([]rune(s)[:max])
	}
	return s
}

type Peer struct {
	Role      Role   `json:"role"`
	Name      string `json:"name"`
	Ready     bool   `json:"ready"`
	Connected bool   `json:"connected"`

	tokenHash string
	conn      *Client
	leftAt    time.Time
}

type Photo struct {
	URL        string    `json:"url"`
	UploadedAt time.Time `json:"uploadedAt"`
	objectKey  string
}

type Shot struct {
	Index  int    `json:"index"`
	Round  int    `json:"round"`
	At     int64  `json:"at"`
	Host   *Photo `json:"host"`
	Guest  *Photo `json:"guest"`
	Failed bool   `json:"failed"`
}

func (s *Shot) photo(r Role) **Photo {
	if r == RoleHost {
		return &s.Host
	}
	return &s.Guest
}

func (s *Shot) complete(m Mode) bool {
	if m == ModeLocal {
		return s.Host != nil
	}
	return s.Host != nil && s.Guest != nil
}

type ScheduleItem struct {
	Index int   `json:"index"`
	At    int64 `json:"at"`
}

type Schedule struct {
	Round int            `json:"round"`
	Shots []ScheduleItem `json:"shots"`
}

// Snapshot is what clients receive in `state` and `welcome` messages.
type Snapshot struct {
	Code        string    `json:"code"`
	Mode        Mode      `json:"mode"`
	Phase       Phase     `json:"phase"`
	Round       int       `json:"round"`
	Settings    Settings  `json:"settings"`
	Peers       []Peer    `json:"peers"`
	Shots       []Shot    `json:"shots"`
	Schedule    *Schedule `json:"schedule"`
	RetakeIndex int       `json:"retakeIndex"`
	ResultID    string    `json:"resultId,omitempty"`
	ResultURL   string    `json:"resultUrl,omitempty"`
}
