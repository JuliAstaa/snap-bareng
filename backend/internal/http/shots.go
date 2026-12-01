package api

import (
	"bytes"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/gofiber/fiber/v2"
)

// readImage returns the request body if it is a JPEG or PNG within the size limit.
// The body may be raw bytes or multipart with a `file` field.
func readImage(c *fiber.Ctx, max int) ([]byte, string, error) {
	var data []byte
	if fh, err := c.FormFile("file"); err == nil {
		if fh.Size > int64(max) {
			return nil, "", apiErr(c, fiber.StatusRequestEntityTooLarge, "too_large", "File terlalu besar")
		}
		f, err := fh.Open()
		if err != nil {
			return nil, "", apiErr(c, fiber.StatusBadRequest, "bad_file", "File tidak bisa dibaca")
		}
		defer f.Close()
		buf := new(bytes.Buffer)
		if _, err := buf.ReadFrom(f); err != nil {
			return nil, "", apiErr(c, fiber.StatusBadRequest, "bad_file", "File tidak bisa dibaca")
		}
		data = buf.Bytes()
	} else {
		data = c.Body()
	}
	if len(data) == 0 {
		return nil, "", apiErr(c, fiber.StatusBadRequest, "empty", "File kosong")
	}
	if len(data) > max {
		return nil, "", apiErr(c, fiber.StatusRequestEntityTooLarge, "too_large", "File terlalu besar")
	}
	ct := http.DetectContentType(data)
	if ct != "image/jpeg" && ct != "image/png" {
		return nil, "", apiErr(c, fiber.StatusUnsupportedMediaType, "bad_type", "Hanya JPEG atau PNG")
	}
	// Copy: fasthttp reuses the request buffer after the handler returns.
	return bytes.Clone(data), ct, nil
}

func (a *API) uploadShot(c *fiber.Ctx) error {
	r, role, err := a.peer(c)
	if r == nil {
		return err
	}
	round, err1 := strconv.Atoi(c.Params("round"))
	index, err2 := strconv.Atoi(c.Params("index"))
	if err1 != nil || err2 != nil || round < 1 || index < 0 || index > 10 {
		return apiErr(c, fiber.StatusBadRequest, "bad_index", "Ronde atau index jepretan tidak valid")
	}
	if err := r.CheckUpload(role, round, index); err != nil {
		return apiErr(c, fiber.StatusConflict, "bad_shot", "Jepretan ini tidak sedang dijadwalkan")
	}
	data, ct, err := readImage(c, maxUpload)
	if data == nil {
		return err
	}
	ext := "jpg"
	if ct == "image/png" {
		ext = "png"
	}
	key := fmt.Sprintf("raw/%s/%d/%d_%s.%s", r.Code, round, index, role, ext)
	if err := a.Hub.Store.Put(c.UserContext(), key, bytes.NewReader(data), int64(len(data)), ct); err != nil {
		slog.Error("store shot", "room", r.Code, "key", key, "err", err)
		return apiErr(c, fiber.StatusBadGateway, "storage", "Gagal menyimpan foto")
	}
	url := a.Hub.Signer.URL(key, fileURLTTL)
	if err := r.PhotoUploaded(role, round, index, key, url); err != nil {
		return apiErr(c, fiber.StatusConflict, "bad_shot", "Jepretan ini sudah tidak berlaku")
	}
	return c.JSON(fiber.Map{"url": url})
}
