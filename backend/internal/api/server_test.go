package api_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/songsong/ateam/backend/internal/api"
	"github.com/songsong/ateam/backend/internal/broker"
	"github.com/songsong/ateam/backend/internal/service"
	"github.com/songsong/ateam/backend/internal/store"
)

func setupGinTestServer(t *testing.T) (*httptest.Server, func()) {
	t.Helper()
	dir := t.TempDir()
	st, err := store.Open("sqlite", filepath.Join(dir, "gin_test.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	br := broker.New("", 30*time.Second)
	hub, err := service.NewHub(st, br, filepath.Join(dir, "files"), 5*time.Minute)
	if err != nil {
		t.Fatalf("new hub: %v", err)
	}
	srv := api.NewServer(hub, "test-admin", "")
	ts := httptest.NewServer(srv.Handler())
	return ts, func() {
		ts.Close()
		br.Close()
		_ = st.Close()
	}
}

func doReq(t *testing.T, method, url, token string, body any) *http.Response {
	t.Helper()
	var r *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = bytes.NewReader(b)
	} else {
		r = bytes.NewReader(nil)
	}
	req, err := http.NewRequest(method, url, r)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("do request: %v", err)
	}
	return resp
}

func TestGinRoutesAuthAndMCP(t *testing.T) {
	ts, cleanup := setupGinTestServer(t)
	defer cleanup()

	// 1. Public health endpoint
	resp := doReq(t, http.MethodGet, ts.URL+"/api/v1/health", "", nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on health, got %d", resp.StatusCode)
	}
	_ = resp.Body.Close()

	// 2. Unauthenticated rejected with 401
	resp = doReq(t, http.MethodGet, ts.URL+"/api/v1/teams", "", nil)
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", resp.StatusCode)
	}
	_ = resp.Body.Close()

	// 3. Create team & agent via Gin JSON binding
	resp = doReq(t, http.MethodPost, ts.URL+"/api/v1/teams", "test-admin", map[string]any{"name": "GinTeam"})
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 creating team, got %d", resp.StatusCode)
	}
	var team struct {
		ID string `json:"id"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&team)
	_ = resp.Body.Close()

	resp = doReq(t, http.MethodPost, ts.URL+"/api/v1/teams/"+team.ID+"/agents", "test-admin", map[string]any{
		"name":          "gin-agent",
		"role":          "developer",
		"approval_mode": "auto",
	})
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 creating agent, got %d", resp.StatusCode)
	}
	var agent struct {
		ID    string `json:"id"`
		Token string `json:"token"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&agent)
	_ = resp.Body.Close()

	// 4. Upload, search, and delete file via Gin
	resp = doReq(t, http.MethodPost, ts.URL+"/api/v1/teams/"+team.ID+"/files", agent.Token, map[string]any{
		"name":    "gin-spec.md",
		"content": "# Gin Router",
	})
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 uploading file, got %d", resp.StatusCode)
	}
	var uploaded struct {
		ID string `json:"id"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&uploaded)
	_ = resp.Body.Close()

	resp = doReq(t, http.MethodDelete, ts.URL+"/api/v1/teams/"+team.ID+"/files/"+uploaded.ID, agent.Token, nil)
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("expected 204 deleting file, got %d", resp.StatusCode)
	}
	_ = resp.Body.Close()

	// 5. Official MCP Streamable HTTP endpoint mounted on Gin /mcp
	mcpPayload := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"gin-test","version":"1.0"}}}`
	req, _ := http.NewRequest(http.MethodPost, ts.URL+"/mcp", bytes.NewBufferString(mcpPayload))
	req.Header.Set("Authorization", "Bearer "+agent.Token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	mcpResp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("mcp request: %v", err)
	}
	defer mcpResp.Body.Close()
	if mcpResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /mcp initialize, got %d", mcpResp.StatusCode)
	}
	if mcpResp.Header.Get("Mcp-Session-Id") == "" {
		t.Fatalf("expected Mcp-Session-Id header from Gin-mounted StreamableHTTPHandler")
	}
}
