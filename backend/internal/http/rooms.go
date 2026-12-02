package api

import (
	"github.com/gofiber/fiber/v2"

	"snapbareng/internal/room"
)

func (a *API) createRoom(c *fiber.Ctx) error {
	ip := c.IP()
	if ip == "" {
		ip = c.Context().RemoteIP().String()
	}
	if !a.Limiter.Allow(ip) {
		return apiErr(c, fiber.StatusTooManyRequests, "rate_limited", "Terlalu banyak room dibuat. Coba lagi nanti.")
	}
	var body struct {
		Name string `json:"name"`
		Mode string `json:"mode"`
	}
	_ = c.BodyParser(&body)
	r, token := a.Hub.Create(body.Name, room.ParseMode(body.Mode))
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"code":  r.Code,
		"mode":  r.Mode,
		"token": token,
		"url":   a.Cfg.PublicURL + "/r/" + r.Code,
	})
}

func (a *API) getRoom(c *fiber.Ctx) error {
	r := a.room(c)
	if r == nil {
		return apiErr(c, fiber.StatusNotFound, "room_not_found", "Room tidak ditemukan atau sudah kedaluwarsa")
	}
	info, err := r.Info()
	if err != nil {
		return apiErr(c, fiber.StatusNotFound, "room_not_found", "Room tidak ditemukan atau sudah kedaluwarsa")
	}
	return c.JSON(info)
}
