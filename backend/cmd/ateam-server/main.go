package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/songsong/ateam/backend/internal/api"
	"github.com/songsong/ateam/backend/internal/broker"
	"github.com/songsong/ateam/backend/internal/config"
	"github.com/songsong/ateam/backend/internal/service"
	"github.com/songsong/ateam/backend/internal/store"
)

func main() {
	cfg := config.Load()

	st, err := store.Open(cfg.DBDriver, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("[ateam-server] failed to open store (%s): %v", cfg.DBDriver, err)
	}
	defer st.Close()

	br := broker.New(cfg.RedisURL, cfg.OnlineTTL)
	defer br.Close()

	hub, err := service.NewHub(st, br, cfg.StorageDir, cfg.LeaseTimeout)
	if err != nil {
		log.Fatalf("[ateam-server] failed to initialize hub: %v", err)
	}

	if os.Getenv("ATEAM_NO_SEED") != "true" {
		if err := hub.SeedDemoIfEmpty(context.Background()); err != nil {
			log.Printf("[ateam-server] warning: demo seed failed: %v", err)
		}
	}

	srv := api.NewServer(hub, cfg.AdminToken, cfg.FrontendDistDir)
	defer srv.Close()
	httpServer := &http.Server{
		Addr:              cfg.Addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("[ateam-server] listening on %s (db=%s, broker=%s)", cfg.Addr, st.Driver(), br.Backend())
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("[ateam-server] listen error: %v", err)
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh

	log.Printf("[ateam-server] shutting down...")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(ctx)
}
