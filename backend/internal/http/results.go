package api

import (
	"bytes"
	"errors"
	"io"
	"log/slog"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"snapbareng/internal/room"
	"snapbareng/internal/storage"
)

func (a *API) uploadResult(c *fiber.Ctx) error {
	r, role, err := a.peer(c)
	if r == nil {
		return err
	}
	if role != room.RoleHost {
		return apiErr(c, fiber.StatusForbidden, "not_host", "Hanya host yang bisa mengunggah hasil")
	}
	data, ct, err := readImage(c, maxUpload)
	if data == nil {
		return err
	}
	if ct != "image/png" {
		return apiErr(c, fiber.StatusUnsupportedMediaType, "bad_type", "Hasil harus PNG")
	}
	id := a.Hub.NewResultID()
	key := "results/" + id + ".png"
	if err := a.Hub.Store.Put(c.UserContext(), key, bytes.NewReader(data), int64(len(data)), ct); err != nil {
		slog.Error("store result", "room", r.Code, "err", err)
		return apiErr(c, fiber.StatusBadGateway, "storage", "Gagal menyimpan hasil")
	}
	res := room.Result{ID: id, RoomCode: r.Code, ObjectKey: key, ExpiresAt: time.Now().Add(a.Hub.ResultTTL)}
	a.Hub.PutResult(res)
	url := a.Hub.Signer.URL(key, a.Hub.ResultTTL)
	if err := r.SetResult(id, url); err != nil {
		return apiErr(c, fiber.StatusConflict, "bad_phase", "Room tidak sedang di tahap susun")
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"resultId": id, "url": url})
}

func (a *API) getResult(c *fiber.Ctx) error {
	id := c.Params("id")
	if len(id) != 12 {
		return apiErr(c, fiber.StatusNotFound, "not_found", "Hasil tidak ditemukan")
	}
	res, ok := a.Hub.GetResult(c.UserContext(), id)
	if !ok {
		return apiErr(c, fiber.StatusNotFound, "not_found", "Hasil tidak ditemukan atau sudah kedaluwarsa")
	}
	ttl := time.Until(res.ExpiresAt)
	return c.JSON(fiber.Map{
		"id":        res.ID,
		"url":       a.Hub.Signer.URL(res.ObjectKey, ttl),
		"expiresAt": res.ExpiresAt.UnixMilli(),
	})
}

// file streams a private object to holders of a signed link.
func (a *API) file(c *fiber.Ctx) error {
	key := c.Params("*")
	if strings.Contains(key, "..") || !(strings.HasPrefix(key, "raw/") || strings.HasPrefix(key, "results/")) {
		return fiber.ErrNotFound
	}
	if !a.Hub.Signer.Verify(key, c.Query("exp"), c.Query("sig")) {
		return apiErr(c, fiber.StatusForbidden, "bad_signature", "Link sudah tidak berlaku")
	}
	rc, info, err := a.Hub.Store.Get(c.UserContext(), key)
	if errors.Is(err, storage.ErrNotFound) {
		return fiber.ErrNotFound
	}
	if err != nil {
		slog.Error("read file", "key", key, "err", err)
		return fiber.ErrBadGateway
	}
	defer rc.Close()
	data, err := io.ReadAll(rc)
	if err != nil {
		return fiber.ErrBadGateway
	}
	ct := info.ContentType
	if ct == "" || ct == "application/octet-stream" {
		ct = "image/jpeg"
		if strings.HasSuffix(key, ".png") {
			ct = "image/png"
		}
	}
	c.Set(fiber.HeaderContentType, ct)
	c.Set(fiber.HeaderCacheControl, "private, max-age=3600")
	if c.Query("download") != "" {
		name := "snap-bareng-" + strings.TrimSuffix(key[strings.LastIndex(key, "/")+1:], ".png") + ".png"
		c.Set(fiber.HeaderContentDisposition, `attachment; filename="`+name+`"`)
	}
	return c.Send(data)
}
