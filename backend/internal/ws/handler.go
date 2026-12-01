// Package ws serves the realtime room channel.
package ws

import (
	"encoding/json"
	"log/slog"
	"strings"
	"time"

	"github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"

	"snapbareng/internal/room"
)

const (
	pingEvery   = 25 * time.Second
	readTimeout = 70 * time.Second
	writeWait   = 10 * time.Second
	joinTimeout = 15 * time.Second
	maxMsgSize  = 64 << 10 // SDP offers can be a few KB
)

// Upgrade rejects plain HTTP requests on the WS route.
func Upgrade(c *fiber.Ctx) error {
	if websocket.IsWebSocketUpgrade(c) {
		return c.Next()
	}
	return fiber.ErrUpgradeRequired
}

func Handler(hub *room.Hub) fiber.Handler {
	return websocket.New(func(conn *websocket.Conn) {
		code := strings.ToUpper(conn.Params("code"))
		r := hub.Get(code)
		if r == nil {
			writeErr(conn, "room_not_found", "Room tidak ditemukan atau sudah kedaluwarsa")
			return
		}
		conn.SetReadLimit(maxMsgSize)

		// First message must be `join`.
		_ = conn.SetReadDeadline(time.Now().Add(joinTimeout))
		var first room.InMsg
		if err := conn.ReadJSON(&first); err != nil || first.Type != "join" {
			writeErr(conn, "bad_message", "Pesan pertama harus join")
			return
		}
		token := first.Token
		if token == "" {
			token = conn.Query("token")
		}

		client := room.NewClient()
		role, err := r.Join(client, first.Name, token)
		if err != nil {
			if err == room.ErrRoomFull {
				writeErr(conn, "room_full", "Room sudah penuh (maks 2 orang)")
			} else {
				writeErr(conn, "room_not_found", "Room tidak ditemukan atau sudah kedaluwarsa")
			}
			return
		}
		log := slog.With("room", code, "role", role)
		log.Info("ws joined")

		go writePump(conn, client)
		defer func() {
			client.Close()
			r.Leave(client)
			log.Info("ws left")
		}()

		_ = conn.SetReadDeadline(time.Now().Add(readTimeout))
		conn.SetPongHandler(func(string) error {
			return conn.SetReadDeadline(time.Now().Add(readTimeout))
		})
		for {
			_, data, err := conn.ReadMessage()
			if err != nil {
				return
			}
			_ = conn.SetReadDeadline(time.Now().Add(readTimeout))
			var m room.InMsg
			if err := json.Unmarshal(data, &m); err != nil {
				continue
			}
			if m.Type == "ping" {
				// Answered here instead of the room loop so queueing never skews the clock sample.
				var p struct {
					T0 float64 `json:"t0"`
				}
				_ = json.Unmarshal(data, &p)
				b, _ := json.Marshal(map[string]any{"type": "pong", "t0": p.T0, "ts": time.Now().UnixMilli()})
				select {
				case client.Send <- b:
				default:
				}
				continue
			}
			select {
			case <-client.Closed:
				return
			default:
			}
			r.Handle(client, role, m)
		}
	}, websocket.Config{
		HandshakeTimeout: 10 * time.Second,
		ReadBufferSize:   4096,
		WriteBufferSize:  4096,
	})
}

func writePump(conn *websocket.Conn, c *room.Client) {
	t := time.NewTicker(pingEvery)
	defer func() {
		t.Stop()
		_ = conn.Close()
	}()
	for {
		select {
		case <-c.Closed:
			_ = conn.SetWriteDeadline(time.Now().Add(writeWait))
			_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""))
			return
		case b := <-c.Send:
			_ = conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := conn.WriteMessage(websocket.TextMessage, b); err != nil {
				c.Close()
				return
			}
		case <-t.C:
			_ = conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				c.Close()
				return
			}
		}
	}
}

func writeErr(conn *websocket.Conn, code, msg string) {
	_ = conn.SetWriteDeadline(time.Now().Add(writeWait))
	_ = conn.WriteJSON(map[string]string{"type": "error", "code": code, "message": msg})
	_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(4000, code))
}
