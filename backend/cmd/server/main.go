package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/recover"

	"snapbareng/internal/config"
	api "snapbareng/internal/http"
	"snapbareng/internal/ratelimit"
	"snapbareng/internal/room"
	"snapbareng/internal/storage"
	"snapbareng/internal/ws"
)

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, nil)))
	cfg := config.Load()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var store storage.Store
	switch cfg.Storage {
	case "minio":
		if cfg.MinioEndpoint == "" || cfg.MinioAccessKey == "" || cfg.MinioSecretKey == "" {
			slog.Error("STORAGE=minio needs MINIO_ENDPOINT, MINIO_ACCESS_KEY and MINIO_SECRET_KEY")
			os.Exit(1)
		}
		m, err := storage.NewMinio(ctx, cfg.MinioEndpoint, cfg.MinioAccessKey, cfg.MinioSecretKey, cfg.MinioBucket, cfg.MinioUseSSL)
		if err != nil {
			slog.Error("minio", "endpoint", cfg.MinioEndpoint, "err", err)
			os.Exit(1)
		}
		store = m
		slog.Info("storage: minio", "endpoint", cfg.MinioEndpoint, "bucket", cfg.MinioBucket)
	case "local":
		l, err := storage.NewLocal(cfg.DataDir)
		if err != nil {
			slog.Error("local storage", "err", err)
			os.Exit(1)
		}
		store = l
		slog.Warn("storage: local disk", "dir", cfg.DataDir)
	default:
		slog.Error("STORAGE must be minio, local or auto", "got", cfg.Storage)
		os.Exit(1)
	}

	hub := room.NewHub(store, storage.Signer{Secret: cfg.URLSecret}, cfg.RoomTTL, cfg.ResultTTL)
	limiter := ratelimit.New(cfg.RoomsPerHourIP, time.Hour)

	fcfg := fiber.Config{
		AppName:               "snap.bareng",
		BodyLimit:             6 << 20,
		DisableStartupMessage: true,
		ReadTimeout:           30 * time.Second,
		WriteTimeout:          30 * time.Second,
	}
	if cfg.ProxyHeader != "" {
		fcfg.ProxyHeader = cfg.ProxyHeader
	}
	app := fiber.New(fcfg)
	app.Use(recover.New())
	if cfg.CORSOrigins != "" {
		app.Use(cors.New(cors.Config{
			AllowOrigins: cfg.CORSOrigins,
			AllowHeaders: "Content-Type, X-Peer-Token",
		}))
	}

	(&api.API{Hub: hub, Cfg: cfg, Limiter: limiter}).Register(app)
	app.Use("/ws", ws.Upgrade)
	app.Get("/ws/rooms/:code", ws.Handler(hub))

	go hub.RunJanitor(ctx, time.Minute)
	go func() {
		t := time.NewTicker(10 * time.Minute)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				limiter.Cleanup()
			}
		}
	}()

	go func() {
		slog.Info("listening", "port", cfg.Port)
		if err := app.Listen(":" + cfg.Port); err != nil {
			slog.Error("listen", "err", err)
			stop()
		}
	}()

	<-ctx.Done()
	slog.Info("shutting down")
	hub.CloseAll()
	if err := app.ShutdownWithTimeout(cfg.ShutdownTimeout); err != nil {
		slog.Error("shutdown", "err", err)
	}
}
