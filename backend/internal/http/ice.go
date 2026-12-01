package api

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base64"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
)

const turnTTL = time.Hour

type iceServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username,omitempty"`
	Credential string   `json:"credential,omitempty"`
}

// ice returns STUN/TURN servers. TURN credentials follow the coturn REST scheme
// (use-auth-secret): username = "<expiry>:snapbareng", password = base64(HMAC-SHA1(secret, username)).
func (a *API) ice(c *fiber.Ctx) error {
	var servers []iceServer
	if len(a.Cfg.StunURLs) > 0 {
		servers = append(servers, iceServer{URLs: a.Cfg.StunURLs})
	}
	if a.Cfg.TurnSecret != "" && len(a.Cfg.TurnURLs) > 0 {
		user := strconv.FormatInt(time.Now().Add(turnTTL).Unix(), 10) + ":snapbareng"
		m := hmac.New(sha1.New, []byte(a.Cfg.TurnSecret))
		m.Write([]byte(user))
		servers = append(servers, iceServer{
			URLs:       a.Cfg.TurnURLs,
			Username:   user,
			Credential: base64.StdEncoding.EncodeToString(m.Sum(nil)),
		})
	}
	c.Set(fiber.HeaderCacheControl, "no-store")
	return c.JSON(fiber.Map{"iceServers": servers, "ttl": int(turnTTL.Seconds())})
}
