GO ?= $(shell which go 2>/dev/null || echo /home/songsong/.cache/go-toolchain/bin/go)

.PHONY: build build-backend build-frontend build-desktop sync-desktop-assets test run-server dev-frontend docker-up docker-down

build: build-backend build-frontend

build-backend:
	cd backend && $(GO) build -o ../bin/ateam-server ./cmd/ateam-server
	cd backend && $(GO) build -o ../bin/ateam ./cmd/ateam

build-frontend:
	cd frontend && npm run build

sync-desktop-assets: build-frontend
	rm -rf desktop/frontend_dist/*
	cp -R frontend/dist/* desktop/frontend_dist/

build-desktop: sync-desktop-assets
	cd desktop && $(GO) build -tags production -ldflags="-w -s" -o ../bin/ateam-desktop .

test:
	cd backend && $(GO) test -v ./...

run-server: build-backend
	./bin/ateam-server

dev-frontend:
	cd frontend && npm run dev

docker-up:
	docker compose up -d --build

docker-down:
	docker compose down
