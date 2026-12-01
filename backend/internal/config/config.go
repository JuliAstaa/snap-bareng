// Package config reads server configuration from environment variables.
package config

import (
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Port      string
	PublicURL string
	// CORSOrigins is a comma separated list; empty disables CORS (same-origin behind Nginx).
	CORSOrigins string

	// Storage is "minio" or "local". "auto" (default) = minio when MinioEndpoint is set.
	Storage string
	// MinIO. With local storage, files are kept on disk in DataDir (dev).
	MinioEndpoint  string
	MinioAccessKey string
	MinioSecretKey string
	MinioBucket    string
	MinioUseSSL    bool
	DataDir        string

	// URLSecret signs file download URLs served by this backend.
	URLSecret []byte

	TurnSecret string
	TurnURLs   []string
	StunURLs   []string

	RoomTTL        time.Duration
	ResultTTL      time.Duration
	RoomsPerHourIP int
	// ProxyHeader holds the real client IP (set by Cloudflare / a reverse proxy). Empty = socket address.
	ProxyHeader     string
	ShutdownTimeout time.Duration
}

func Load() Config {
	c := Config{
		Port:            env("PORT", "8080"),
		PublicURL:       strings.TrimRight(env("PUBLIC_URL", "http://localhost:3000"), "/"),
		CORSOrigins:     env("CORS_ORIGINS", ""),
		Storage:         strings.ToLower(env("STORAGE", "auto")),
		MinioEndpoint:   env("MINIO_ENDPOINT", ""),
		MinioAccessKey:  env("MINIO_ACCESS_KEY", ""),
		MinioSecretKey:  env("MINIO_SECRET_KEY", ""),
		MinioBucket:     env("MINIO_BUCKET", "snapbareng"),
		MinioUseSSL:     envBool("MINIO_USE_SSL", false),
		DataDir:         env("DATA_DIR", "./data"),
		TurnSecret:      env("TURN_SECRET", ""),
		TurnURLs:        list(env("TURN_URLS", "")),
		StunURLs:        list(env("STUN_URLS", "stun:stun.l.google.com:19302")),
		RoomTTL:         envDur("ROOM_TTL", 2*time.Hour),
		ResultTTL:       envDur("RESULT_TTL", 7*24*time.Hour),
		RoomsPerHourIP:  envInt("ROOMS_PER_HOUR_IP", 10),
		ProxyHeader:     env("PROXY_HEADER", "CF-Connecting-IP"),
		ShutdownTimeout: 10 * time.Second,
	}
	// Accept "http://host:9000" as well as "host:9000".
	if u, err := url.Parse(c.MinioEndpoint); err == nil && (u.Scheme == "http" || u.Scheme == "https") {
		c.MinioEndpoint = u.Host
		c.MinioUseSSL = u.Scheme == "https"
	}
	if c.Storage == "auto" {
		c.Storage = "local"
		if c.MinioEndpoint != "" {
			c.Storage = "minio"
		}
	}
	if s := os.Getenv("URL_SECRET"); s != "" {
		c.URLSecret = []byte(s)
	} else {
		b := make([]byte, 32)
		_, _ = rand.Read(b)
		c.URLSecret = []byte(hex.EncodeToString(b))
		slog.Warn("URL_SECRET not set; using a random one (file links break on restart)")
	}
	return c
}

func env(k, def string) string {
	if v, ok := os.LookupEnv(k); ok {
		return v
	}
	return def
}

func envBool(k string, def bool) bool {
	v, err := strconv.ParseBool(os.Getenv(k))
	if err != nil {
		return def
	}
	return v
}

func envInt(k string, def int) int {
	v, err := strconv.Atoi(os.Getenv(k))
	if err != nil {
		return def
	}
	return v
}

func envDur(k string, def time.Duration) time.Duration {
	v, err := time.ParseDuration(os.Getenv(k))
	if err != nil {
		return def
	}
	return v
}

func list(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
