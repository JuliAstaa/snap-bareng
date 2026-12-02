# snap.bareng

Web photobooth for two people in different places: one room, a synchronized countdown, one shared photostrip. See `PRD.md`.

```
backend/   Go 1.24+ · Fiber v2 · WebSocket · MinIO (or local disk in dev)
frontend/  Next.js 16 (App Router, cacheComponents) · Tailwind v4 · Zustand
deploy/    Nginx, systemd units, env example
```

## Running locally

```bash
# 1. Backend (no MinIO: files go to ./data)
cd backend
URL_SECRET=dev go run ./cmd/server          # :8080

# 2. Frontend
cd frontend
npm install
npm run dev                                 # :3000, proxies /api to :8080
```

Open http://localhost:3000 in two browser windows (or a second device on the LAN; the camera only works over HTTPS, except on localhost).

Tests: `cd backend && go test ./...`

## How it works

- **The server is the source of truth.** Each room is an actor (one goroutine processes every event in order). Clients only send actions (`settings`, `ready`, `start`, `retake`, `phase`) and mirror the `state` snapshot. The protocol follows the PRD table; see `backend/internal/room/room.go`.
- **Synchronized shots.** The server sends `schedule` with `at` timestamps in server time. Each client measures its clock offset from 5 pings (keeping the one with the lowest RTT), re-measured whenever the user presses ready and on returning to the lobby. The countdown polls `serverNow()` every 25 ms.
- **Photos** are captured from the visible `<video>` element (max 1280 px, JPEG 0.85), uploaded over REST with 3 retries, and the server moves to `review` once every pair is in (or marks a shot as failed after 20 s).
- **Files** are stored under `raw/{code}/{round}/{index}_{role}.jpg` and `results/{id}.png` in the private bucket. The browser gets them through `/api/files/...?exp=&sig=`, a link HMAC-signed by the backend, which streams the object from MinIO. MinIO doesn't need to be publicly reachable, and the canvas isn't tainted by CORS.
- **Video** uses native WebRTC (perfect negotiation, guest = polite) with signaling over the room WS. TURN credentials come from `/api/ice` (coturn REST scheme). If video fails, the session still runs.
- **Two modes** (`mode` on `POST /api/rooms`): `remote` (default) is the two-device flow above. `local` is a one-device room: only the creator can join (others get `room_full`), there's no ready toggle or WebRTC, the camera opens without a mic, a shot is complete once the host photo is in, and each strip slot holds one wide 4:3 photo.
- **Rejoin:** the token is stored in `localStorage` (`snapbareng:{CODE}`). Opening the same link again rejoins with the same role.

## Deploy with Docker Compose (appserver + MinIO on dbserver)

```
Cloudflare Tunnel ─▶ appserver:3010  web (Next) ──/api, /ws──▶ api:8080 (Go, internal) ─▶ MinIO @ dbserver:9000
```

The tunnel only points at the frontend. Next proxies `/api` and `/ws` (including WebSocket upgrades) to the
backend over the compose network; the backend port isn't opened to the host.

**1. MinIO on the dbserver:** fill `MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY` with the MinIO root credentials.
The `snapbareng` bucket and its lifecycle rules (`raw/` 1 day, `results/` 7 days) are created by the backend at startup.
Make sure port 9000 (the S3 API, not the console) on the dbserver can be reached from the appserver.
(Optional, if you want a dedicated user later: `deploy/minio-policy.json`.)

**2. On the appserver:**

```bash
cp .env.example .env                    # HTTP_PORT, (optional) tunnel token
cp backend/.env.example backend/.env    # URL_SECRET, MINIO_ENDPOINT=<dbserver-ip>:9000, MinIO root user/password
docker compose up -d --build
docker compose logs -f api              # should log: storage: minio ... bucket=snapbareng
```

**3. Cloudflare Tunnel:** one Public Hostname entry, `snapbareng.juliasta.my.id` → `http://<appserver-ip>:3010` (`WEB_PORT` in `.env`).
Using cloudflared from this compose (`--profile tunnel`)? The service is `http://web:3000`.

The backend reads the visitor IP from `CF-Connecting-IP` (`PROXY_HEADER` in `backend/.env`), used for the room-creation limit.

With `STORAGE=minio`, the api container exits with a clear log message if MinIO can't be reached.
It doesn't silently fall back to storing files inside the container.

## Deploy manually (systemd)

1. Backend: `cd backend && GOOS=linux GOARCH=amd64 go build -o server ./cmd/server` → `/opt/snapbareng/backend/server`, env in the format of `backend/.env.example` → `/etc/snapbareng/backend.env`, unit `deploy/snapbareng-api.service`.
2. Frontend: `cd frontend && npm ci && npm run build`, then copy `.next/standalone/` → `/opt/snapbareng/web/`, plus `.next/static` → `/opt/snapbareng/web/.next/static` and `public/` → `/opt/snapbareng/web/public`. Unit: `deploy/snapbareng-web.service`.
3. Routing: `/api` + `/ws` → Go, the rest → Next (via Cloudflare Tunnel as above, or a reverse proxy like `deploy/nginx.conf`).
4. Cloudflare Tunnel → `http://appserver:80`.
5. The MinIO bucket and lifecycle rules (`raw/` 1 day, `results/` 7 days) are created automatically by the backend at startup.

## Scope status

| Milestone | Status |
| --- | --- |
| M1 (P0): room, invite link, lobby settings, ready, synced countdown, upload, progress, review/retake, editor, render + upload strip | ✅ |
| M2 (P1): rejoin token, QR, WA, Web Share, WebRTC video, new session in the same room | ✅ |
| M3 (P2): `/h/{id}` result page | ✅ |
| M3 (P2): background removal (MediaPipe), FR-20 | ❌ not built yet |
