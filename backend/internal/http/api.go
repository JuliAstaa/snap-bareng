// Package api holds the REST handlers.
package api

import (
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"snapbareng/internal/config"
	"snapbareng/internal/ratelimit"
	"snapbareng/internal/room"
)

const (
	maxUpload = 5 << 20
	// fileURLTTL: signed photo links outlive the room (2h idle) with margin; the files are
	// deleted with the room anyway.
	fileURLTTL = 24 * time.Hour
)

type API struct {
	Hub     *room.Hub
	Cfg     config.Config
	Limiter *ratelimit.Limiter
}

func (a *API) Register(app *fiber.App) {
	g := app.Group("/api")
	g.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"ok": true, "rooms": a.Hub.Count(), "now": time.Now().UnixMilli()})
	})
	g.Post("/rooms", a.createRoom)
	g.Get("/rooms/:code", a.getRoom)
	g.Post("/rooms/:code/shots/:round/:index", a.uploadShot)
	g.Post("/rooms/:code/result", a.uploadResult)
	g.Get("/results/:id", a.getResult)
	g.Get("/ice", a.ice)
	g.Get("/files/*", a.file)
}

func apiErr(c *fiber.Ctx, status int, code, msg string) error {
	return c.Status(status).JSON(fiber.Map{"error": code, "message": msg})
}

func (a *API) room(c *fiber.Ctx) *room.Room {
	return a.Hub.Get(strings.ToUpper(c.Params("code")))
}

// peer authenticates the X-Peer-Token header against the room.
func (a *API) peer(c *fiber.Ctx) (*room.Room, room.Role, error) {
	r := a.room(c)
	if r == nil {
		return nil, "", apiErr(c, fiber.StatusNotFound, "room_not_found", "Room tidak ditemukan atau sudah kedaluwarsa")
	}
	tok := c.Get("X-Peer-Token")
	if tok == "" {
		return nil, "", apiErr(c, fiber.StatusUnauthorized, "bad_token", "Token peserta tidak ada")
	}
	role, err := r.RoleForToken(tok)
	if err != nil {
		return nil, "", apiErr(c, fiber.StatusUnauthorized, "bad_token", "Token peserta tidak valid")
	}
	return r, role, nil
}
