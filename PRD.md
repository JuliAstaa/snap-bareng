# PRD snap.bareng: Photobooth Jarak Jauh

Nov 30, 2026 · @joelsz

## Ringkasan

snap.bareng adalah web photobooth untuk foto bareng dari tempat berbeda: dua orang masuk satu room, countdown jalan serentak, dan hasilnya satu photostrip berdua. Dipakai pribadi dan di-host di homeserver sendiri, dengan backend Go dan frontend Next.js.

**Masalah.** Photobooth mall menuntut dua orang hadir di tempat yang sama. Screenshot video call kualitasnya rendah dan tidak punya momen jepret bareng.

**Tujuan**

- Dua orang di jaringan berbeda bisa mulai foto bareng kurang dari 2 menit sejak link dibagikan.
- Selisih waktu jepret antar perangkat paling lama 150 ms.
- Foto diambil dari kamera lokal dengan resolusi penuh, bukan dari stream video call.

**Metrik keberhasilan**

| Metrik | Target |
| --- | --- |
| Waktu dari buka link sampai masuk lobby | < 30 detik |
| Satu sesi (lobby sampai download) | < 5 menit |
| Sesi yang selesai tanpa error koneksi | ≥ 90% |

Dasar dokumen ini: prototype HTML satu file (PeerJS) yang alurnya sudah teruji di mode simulasi dan dua tab.

## Ruang lingkup

Versi ini fokus pada sesi foto berdua yang andal. Fitur bisnis dan skala publik di luar cakupan.

**Masuk cakupan**

- Room berisi 2 orang, dibuat tanpa akun.
- Undangan lewat link, QR code, kirim ke WA, dan menu share bawaan HP.
- Lobby dengan video live dua arah, pengaturan oleh host, dan status siap.
- Countdown serentak berbasis jam server, upload foto ke server.
- Review dan retake per jepretan, susun slot, filter, render photostrip.
- Download hasil dan halaman hasil yang berlaku 7 hari.

**Di luar cakupan**

- Pembayaran, paket, dan voucher.
- Akun, login, dan galeri permanen.
- Cetak fisik otomatis ke printer booth.
- Room lebih dari 2 orang (dipertimbangkan setelah M3).
- Aplikasi mobile native.

## Pengguna dan user stories

Ada dua peran per room: **host** yang membuat room dan mengatur sesi, dan **tamu** yang bergabung lewat undangan. Keduanya tidak perlu akun.

| ID | Sebagai | Saya ingin | Supaya |
| --- | --- | --- | --- |
| US-01 | Host | membuat room dan langsung dapat link serta QR | bisa mengundang teman dalam hitungan detik |
| US-02 | Host | mengirim undangan ke WA dengan satu tap | tidak perlu menyalin link manual |
| US-03 | Tamu | membuka link, mengisi nama, lalu langsung masuk | tidak perlu daftar akun |
| US-04 | Host dan tamu | melihat video satu sama lain di lobby | bisa ngobrol dan atur pose sebelum mulai |
| US-05 | Host | mengatur layout, frame, caption, dan countdown | strip sesuai selera, dan tamu melihat perubahannya langsung |
| US-06 | Host dan tamu | menandai diri siap sebelum host mulai | tidak ada yang kaget saat countdown jalan |
| US-07 | Host dan tamu | jepret di momen yang sama | hasilnya terasa seperti foto bareng |
| US-08 | Host atau tamu | minta retake satu jepretan | foto yang jelek bisa diulang tanpa mengulang semua |
| US-09 | Host | memilih jepretan per slot dan filter | strip akhir berisi foto terbaik |
| US-10 | Host dan tamu | download strip yang sama dan dapat link hasil | dua-duanya punya salinan |
| US-11 | Host atau tamu | masuk lagi lewat link yang sama setelah koneksi putus | foto yang sudah ada tidak hilang |

## Alur pengguna

&#91;embedded content: alur pengguna · 8 langkah, 2 jalur kembali\]

Baris atas dikerjakan sekali per room. Baris bawah adalah satu sesi foto, dan bisa diulang dari lobby tanpa membuat room baru.

## Kebutuhan fungsional

Ada 20 kebutuhan: P0 wajib ada di M1, P1 masuk M2, P2 masuk M3. Server selalu jadi sumber kebenaran state room; klien hanya mengirim aksi.

| ID | Modul | Kebutuhan | Prioritas |
| --- | --- | --- | --- |
| FR-01 | Room | Host membuat room; server memberi kode 6 karakter tanpa huruf ambigu dan URL `/r/{kode}`. | P0 |
| FR-02 | Room | Room berisi maksimal 2 peserta; peserta ketiga ditolak dengan pesan room penuh. | P0 |
| FR-03 | Room | Room kedaluwarsa 2 jam setelah aktivitas terakhir; foto mentah ikut dihapus. | P0 |
| FR-04 | Room | Peserta yang terputus bisa masuk lagi dengan token di localStorage dan tetap memegang peran yang sama. | P1 |
| FR-05 | Undangan | Link undangan dengan tombol Salin. | P0 |
| FR-06 | Undangan | QR code dari link undangan, dirender di klien. | P1 |
| FR-07 | Undangan | Tombol Kirim ke WA yang membuka `wa.me` dengan pesan dan link terisi. | P1 |
| FR-08 | Undangan | Tombol Bagikan lewat Web Share API; disembunyikan kalau browser tidak mendukung. | P1 |
| FR-09 | Lobby | Video live dua arah lewat WebRTC; kalau gagal tersambung, sesi tetap bisa jalan tanpa video. | P1 |
| FR-10 | Lobby | Host mengatur layout (strip 3, strip 4, grid 2x2), frame, caption, dan countdown (3, 5, 10 detik); perubahan sampai ke tamu < 300 ms. | P0 |
| FR-11 | Lobby | Status siap per peserta; tombol mulai aktif hanya kalau dua-duanya terhubung dan siap. | P0 |
| FR-12 | Sesi | Server menjadwalkan N jepretan (jumlah slot + 1 cadangan) dengan timestamp server; klien countdown memakai jam server yang sudah dikoreksi. | P0 |
| FR-13 | Sesi | Klien jepret dari kamera lokal, sisi panjang maks 1280 px, JPEG kualitas 0.85, upload ke server dengan retry 3 kali. | P0 |
| FR-14 | Sesi | Progres foto masuk ditampilkan per jepretan untuk dua peserta. | P0 |
| FR-15 | Review | Grid pasangan foto per jepretan; siapa pun bisa minta retake satu jepretan, dan retake dijadwalkan serentak. | P0 |
| FR-16 | Susun | Host memilih jepretan per slot dan filter; tamu melihat preview live. | P0 |
| FR-17 | Hasil | Photostrip dirender di klien (canvas) dari foto server; host mengupload hasil final ke server. | P0 |
| FR-18 | Hasil | Halaman hasil `/h/{id}` berisi download PNG, berlaku 7 hari, bisa dibuka tanpa join room. | P2 |
| FR-19 | Hasil | Sesi baru dari room yang sama tanpa membuat room ulang. | P1 |
| FR-20 | Sesi | Background removal (MediaPipe) supaya dua orang tampil di satu background. | P2 |

## Kebutuhan non-fungsional

Yang paling menentukan pengalaman adalah ketepatan waktu jepret: target selisih antar perangkat paling lama 150 ms.

| Aspek | Target |
| --- | --- |
| Sinkronisasi jepret | Selisih ≤ 150 ms. Offset jam dihitung dari 5 ping, diambil sampel dengan RTT terkecil, diulang tiap sesi dimulai. |
| Latensi state | Perubahan dari host sampai di tamu ≤ 300 ms (p95). |
| Konektivitas | Video WebRTC tersambung di ≥ 90% percobaan dengan TURN. Tanpa video, sesi tetap jalan selama WebSocket hidup. |
| Browser | Chrome dan Edge 2 versi terakhir, Safari iOS 16+, Firefox terbaru. HTTPS wajib karena kamera. |
| Privasi | Tanpa akun. Foto mentah dihapus saat room kedaluwarsa (maks 2 jam), hasil final disimpan 7 hari. Bucket private, akses lewat presigned URL. |
| Keamanan | Kode room acak 6 karakter dari 32 simbol (± 1 miliar kombinasi). Buat room maks 10 per jam per IP. Upload maks 5 MB, hanya JPEG/PNG, index jepretan divalidasi. |
| Ukuran file | Foto ≤ 400 KB per jepretan, strip PNG ≤ 4 MB. |
| Kapasitas | Satu instance Go menampung 50 room aktif bersamaan. |

## Arsitektur sistem

&#91;embedded content: arsitektur · 2 browser, 1 tunnel, 2 VM\]

State, jadwal jepret, dan upload foto lewat server Go. Video live mengalir langsung antar browser, dan baru lewat TURN kalau koneksi langsung gagal.

## Backend Go

Backend memegang state room di memori, menjadwalkan jepretan, menerima upload, dan meneruskan sinyal WebRTC. Satu goroutine per room memproses semua event berurutan, jadi tidak ada race antar peserta.

**Stack:** Go 1.24, Gofiber v2 + `gofiber/contrib/websocket`, `minio-go` v7, `slog` untuk logging. Redis baru dibutuhkan kalau nanti jalan lebih dari satu instance.

```
backend/
  cmd/server/main.go        # wiring, config, graceful shutdown
  internal/config/          # env: PORT, MINIO_*, TURN_SECRET, PUBLIC_URL
  internal/room/
    hub.go                  # registry room, generate kode, janitor expiry
    room.go                 # actor per room: state, event loop
    state.go                # struct State, transisi fase
    schedule.go             # jadwal jepretan berbasis waktu server
  internal/ws/handler.go    # upgrade, read/write pump, ping keepalive
  internal/http/
    rooms.go                # POST /api/rooms, GET /api/rooms/:code
    shots.go                # upload foto jepretan
    results.go              # upload dan ambil hasil final
    ice.go                  # kredensial STUN/TURN sementara
  internal/storage/minio.go # put, presign, delete prefix
  internal/ratelimit/
```

**REST API**

| Method | Path | Fungsi |
| --- | --- | --- |
| POST | `/api/rooms` | Buat room, balikan `{code, token}` untuk host |
| GET | `/api/rooms/:code` | Cek room: ada, penuh, fase saat ini |
| POST | `/api/rooms/:code/shots/:round/:index` | Upload foto jepretan (header `X-Peer-Token`), balikan URL presigned |
| POST | `/api/rooms/:code/result` | Host upload strip final, balikan `{resultId, url}` |
| GET | `/api/results/:id` | Metadata hasil dan URL download |
| GET | `/api/ice` | Daftar ICE server, kredensial TURN HMAC berlaku 1 jam |
| WS | `/ws/rooms/:code?token=` | Kanal realtime room |

**Protokol WebSocket** (JSON, field `type` menentukan jenis pesan)

| Pesan | Arah | Isi | Catatan |
| --- | --- | --- | --- |
| `join` | klien → server | `name`, `token?` | Token lama = rejoin dengan peran yang sama |
| `welcome` | server → klien | `you`, `role`, `token`, `state` | Token disimpan di localStorage |
| `state` | server → semua | snapshot state room | Dikirim tiap ada perubahan |
| `settings` | host → server | `layout`, `frame`, `caption`, `countdown`, `filter`, `slots` | Ditolak kalau bukan host |
| `ready` | klien → server | `ready` | Hanya di fase lobby |
| `start` | host → server | kosong | Valid kalau dua peserta terhubung dan siap |
| `schedule` | server → semua | `round`, `shots: [{index, at}]` | `at` = epoch ms waktu server |
| `photo_uploaded` | server → semua | `who`, `index`, `url` | Dipicu setelah upload REST berhasil |
| `retake` | klien → server | `index` | Hanya di fase review |
| `phase` | host → server | `edit`, `result`, atau `lobby` | Transisi manual |
| `ping` / `pong` | dua arah | `t0` / `t0`, `ts` | Sinkronisasi jam |
| `signal` | klien → server → klien lain | `sdp` atau `candidate` | Relay signaling WebRTC |
| `peer_left` | server → klien | `who` | Peserta lain terputus |
| `error` | server → klien | `code`, `message` | Misalnya `room_full`, `not_host` |

**Aturan fase room:** `lobby` → `session` → `review` → `edit` → `result` → kembali ke `lobby` untuk sesi baru. Retake mengubah `review` ke `session` untuk satu jepretan. Server pindah otomatis dari `session` ke `review` saat semua foto ronde itu masuk, atau menandai jepretan gagal setelah 20 detik. Kalau peserta putus saat `session`, room kembali ke `lobby` setelah masa tunggu 30 detik.

## Frontend Next.js

Frontend berupa 3 halaman, dan hampir semua logika ada di client component karena butuh kamera, canvas, dan WebSocket. Store di klien hanya cermin dari state server.

**Stack:** Next.js 15 (App Router, TypeScript, `output: 'standalone'`), Tailwind CSS, Zustand untuk store, `qrcode` untuk QR, WebRTC bawaan browser tanpa library.

| Route | Isi |
| --- | --- |
| `/` | Form nama, tombol Buat room |
| `/r/[code]` | Satu halaman yang berganti tampilan sesuai fase: join, lobby, sesi, review, susun, hasil |
| `/h/[id]` | Halaman hasil publik: preview strip dan tombol download |

```
frontend/
  app/
    page.tsx                  # home
    r/[code]/page.tsx         # server component tipis, render <RoomClient/>
    h/[id]/page.tsx           # hasil, fetch metadata di server
  components/room/
    RoomClient.tsx            # switch tampilan berdasarkan phase
    JoinForm.tsx
    VideoTiles.tsx            # video saya + video teman
    SharePanel.tsx            # link, Salin, QR, Kirim ke WA, Bagikan
    SettingsPanel.tsx         # layout, frame, caption, countdown (host)
    ReadyBar.tsx
    SessionView.tsx           # countdown overlay, flash, progres
    ReviewGrid.tsx
    StripEditor.tsx           # slot, pool jepretan, filter
    ResultView.tsx
  lib/
    ws.ts                     # koneksi WS + reconnect + antrean pesan
    clock.ts                  # ping/pong, offset, serverNow()
    rtc.ts                    # RTCPeerConnection, signaling lewat ws
    camera.ts                 # getUserMedia, capture ke JPEG
    strip.ts                  # render canvas (port dari prototype)
    upload.ts                 # upload dengan retry
  store/room.ts               # Zustand: state server, foto, status koneksi
```

**Catatan implementasi**

- Capture diambil dari elemen video yang sedang tampil di layar. Video tersembunyi bisa dijeda browser dan hasilnya hitam (temuan dari prototype).
- Countdown memakai `serverNow() = Date.now() + offset` yang dicek tiap 25 ms, bukan `setTimeout` panjang, supaya tidak meleset saat tab sibuk.
- Logika render strip di `lib/strip.ts` dipakai bersama oleh preview lobby, editor, dan hasil, jadi semua tampilan identik.
- Teks dari peserta lain (nama, caption) selalu dirender sebagai teks, tidak pernah sebagai HTML.

## Model data dan penyimpanan

State room hidup di memori proses Go; hanya file foto dan hasil yang disimpan, di MinIO. Tidak ada database relasional di versi ini.

| Entitas | Field utama | Lokasi |
| --- | --- | --- |
| Room | `code`, `phase`, `round`, `settings`, `peers[2]`, `slots`, `retakeIndex`, `lastActivity` | Memori (map + actor per room) |
| Peer | `id`, `role` (host/guest), `name`, `token` (hash), `ready`, `connected` | Memori, di dalam Room |
| Shot | `round`, `index`, `who`, `objectKey`, `uploadedAt` | Memori, file di MinIO |
| Result | `id` (acak 12 karakter), `roomCode`, `objectKey`, `expiresAt` | Memori + metadata objek MinIO |

Struktur objek di bucket private `snapbareng`:

```
raw/{roomCode}/{round}/{index}_{host|guest}.jpg   # lifecycle: hapus setelah 1 hari
results/{resultId}.png                             # lifecycle: hapus setelah 7 hari
```

Janitor di server menghapus prefix `raw/{roomCode}/` saat room kedaluwarsa. Lifecycle rule MinIO jadi jaring pengaman kalau server restart sebelum janitor jalan.

## Deployment

Semua jalan di homeserver Proxmox. Pengecualiannya TURN: Cloudflare Tunnel tidak meneruskan UDP, jadi TURN butuh port terbuka atau layanan terkelola.

| Komponen | Tempat | Catatan |
| --- | --- | --- |
| Go API + WS | VM appserver, systemd | Port internal 8080 |
| Next.js standalone | VM appserver, systemd | Port internal 3000 |
| Nginx | VM appserver | `/api` dan `/ws` ke Go (dengan header Upgrade), sisanya ke Next.js; `client_max_body_size 6m` |
| MinIO | VM minio | Bucket `snapbareng` private + lifecycle rule |
| HTTPS publik | Cloudflare Tunnel ke Nginx | WebSocket didukung; atur timeout idle WS di atas 100 detik dengan ping tiap 25 detik |
| TURN | coturn atau layanan terkelola | Lihat di bawah |

**Pilihan TURN**

1. **coturn di homeserver**: butuh IP publik dan port forwarding router (3478 UDP/TCP, 5349 TLS, rentang relay misalnya 49160 sampai 49200 UDP). Tidak bisa dipakai kalau ISP rumah memakai CGNAT.
2. **TURN terkelola** (misalnya Cloudflare Realtime TURN atau Metered): tanpa buka port, cek kuota gratisnya dulu. Disarankan untuk M2 supaya cepat jalan.

Kredensial TURN dibuat backend lewat `/api/ice` (username berisi expiry, password HMAC dari shared secret), jadi secret tidak pernah sampai ke klien.

## Milestone

&#91;embedded content: milestone · 3 fase, 3 gate, tanpa tanggal\]

Tanggal belum ditentukan; setiap fase dianggap selesai setelah lolos gate-nya. Kebutuhan P0 masuk M1, P1 masuk M2, P2 masuk M3.

## Risiko dan pertanyaan terbuka

Risiko terbesar ada di jaringan: CGNAT di seluler dan di koneksi rumah bisa menggagalkan video P2P maupun TURN mandiri.

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| CGNAT jaringan seluler | Video WebRTC gagal tersambung | TURN; sesi tetap jalan tanpa video |
| ISP rumah memakai CGNAT | coturn di homeserver tidak bisa diakses | Pakai TURN terkelola |
| Safari iOS menghentikan kamera saat tab di background | Jepretan hitam atau gagal | Deteksi track `ended`, tampilkan tombol aktifkan kamera lagi |
| Jam perangkat melenceng | Jepretan tidak serentak | Offset dihitung ulang tiap sesi dimulai |
| Pencahayaan dua orang berbeda | Strip terlihat tidak menyatu | Default filter seragam; background removal di M3 |
| Upload lambat di seluler | Review tertahan | Kompres di klien, retry, batas tunggu 20 detik lalu tawarkan retake |

**Pertanyaan terbuka**

- [ ] Domain atau subdomain apa yang dipakai?
- [ ] Tetap maksimal 2 orang, atau naik ke 4 orang setelah M3?
- [ ] Hasil final cukup 7 hari, atau perlu galeri pribadi permanen?
- [ ] Kapan frame custom (PNG dengan koordinat slot) masuk cakupan?
- [ ] Pakai coturn sendiri atau TURN terkelola? Tergantung apakah koneksi rumah kena CGNAT.
