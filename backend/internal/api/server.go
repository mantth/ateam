package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/songsong/ateam/backend/internal/domain"
	"github.com/songsong/ateam/backend/internal/service"
)

type ctxKey string

const actorCtxKey ctxKey = "actor"

type Server struct {
	hub             *service.Hub
	adminToken      string
	frontendDistDir string
	mux             *http.ServeMux
}

func NewServer(hub *service.Hub, adminToken, frontendDistDir string) *Server {
	s := &Server{
		hub:             hub,
		adminToken:      adminToken,
		frontendDistDir: frontendDistDir,
		mux:             http.NewServeMux(),
	}
	s.registerRoutes()
	return s
}

func (s *Server) Handler() http.Handler {
	return s.corsMiddleware(s.mux)
}

func (s *Server) registerRoutes() {
	// Health & System Info (public)
	s.mux.HandleFunc("GET /api/v1/health", s.handleHealth)

	// Authenticated routes
	auth := s.authMiddleware

	// Caller identity & real-time presence
	s.mux.Handle("GET /api/v1/me", auth(http.HandlerFunc(s.handleMe)))
	s.mux.Handle("POST /api/v1/heartbeat", auth(http.HandlerFunc(s.handleHeartbeat)))
	s.mux.Handle("POST /api/v1/offline", auth(http.HandlerFunc(s.handleOffline)))

	// Teams
	s.mux.Handle("GET /api/v1/teams", auth(http.HandlerFunc(s.handleListTeams)))
	s.mux.Handle("POST /api/v1/teams", auth(http.HandlerFunc(s.handleCreateTeam)))
	s.mux.Handle("GET /api/v1/teams/{teamID}", auth(http.HandlerFunc(s.handleGetTeam)))
	s.mux.Handle("DELETE /api/v1/teams/{teamID}", auth(http.HandlerFunc(s.handleDeleteTeam)))

	// Team Custom Roles
	s.mux.Handle("GET /api/v1/teams/{teamID}/roles", auth(http.HandlerFunc(s.handleListTeamRoles)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/roles", auth(http.HandlerFunc(s.handleCreateTeamRole)))
	s.mux.Handle("PATCH /api/v1/teams/{teamID}/roles/{roleID}", auth(http.HandlerFunc(s.handleUpdateTeamRole)))
	s.mux.Handle("DELETE /api/v1/teams/{teamID}/roles/{roleID}", auth(http.HandlerFunc(s.handleDeleteTeamRole)))

	// Agents
	s.mux.Handle("GET /api/v1/teams/{teamID}/agents", auth(http.HandlerFunc(s.handleListAgents)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/agents", auth(http.HandlerFunc(s.handleCreateAgent)))
	s.mux.Handle("PATCH /api/v1/teams/{teamID}/agents/{agentID}", auth(http.HandlerFunc(s.handleUpdateAgent)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/agents/{agentID}/rotate-token", auth(http.HandlerFunc(s.handleRotateAgentToken)))
	s.mux.Handle("DELETE /api/v1/teams/{teamID}/agents/{agentID}", auth(http.HandlerFunc(s.handleDeleteAgent)))

	// Files (Collaboration Artifacts)
	s.mux.Handle("GET /api/v1/teams/{teamID}/files", auth(http.HandlerFunc(s.handleListFiles)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/files", auth(http.HandlerFunc(s.handleUploadFile)))
	s.mux.Handle("GET /api/v1/teams/{teamID}/files/{fileID}", auth(http.HandlerFunc(s.handleGetFileMeta)))
	s.mux.Handle("GET /api/v1/teams/{teamID}/files/{fileID}/content", auth(http.HandlerFunc(s.handleDownloadFile)))
	s.mux.Handle("DELETE /api/v1/teams/{teamID}/files/{fileID}", auth(http.HandlerFunc(s.handleDeleteFile)))

	// Messages
	s.mux.Handle("GET /api/v1/teams/{teamID}/messages", auth(http.HandlerFunc(s.handleListMessages)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/messages", auth(http.HandlerFunc(s.handleSendMessage)))
	s.mux.Handle("GET /api/v1/teams/{teamID}/messages/{messageID}", auth(http.HandlerFunc(s.handleGetMessage)))
	s.mux.Handle("PATCH /api/v1/teams/{teamID}/messages/{messageID}", auth(http.HandlerFunc(s.handleUpdateMessage)))
	s.mux.Handle("DELETE /api/v1/teams/{teamID}/messages/{messageID}", auth(http.HandlerFunc(s.handleDeleteMessage)))

	// Durable Inbox (Offline/Online Redelivery & Ack)
	s.mux.Handle("GET /api/v1/teams/{teamID}/inbox", auth(http.HandlerFunc(s.handlePollInbox)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/deliveries/{deliveryID}/ack", auth(http.HandlerFunc(s.handleAckDelivery)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/deliveries/{deliveryID}/nack", auth(http.HandlerFunc(s.handleNackDelivery)))

	// Approvals
	s.mux.Handle("GET /api/v1/teams/{teamID}/approvals", auth(http.HandlerFunc(s.handleListApprovals)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/approvals/{approvalID}/review", auth(http.HandlerFunc(s.handleReviewApproval)))

	// Bidirectional Feedback & Suggestions
	s.mux.Handle("GET /api/v1/teams/{teamID}/feedbacks", auth(http.HandlerFunc(s.handleListFeedbacks)))
	s.mux.Handle("POST /api/v1/teams/{teamID}/feedbacks", auth(http.HandlerFunc(s.handleCreateFeedback)))

	// Real-time WebSocket stream (accepts ?token=... or Authorization header)
	s.mux.Handle("GET /api/v1/ws", auth(http.HandlerFunc(s.handleWS)))

	// Official MCP Streamable HTTP endpoint (supports POST, GET SSE stream, DELETE session)
	mcpHandler := s.newMCPHTTPHandler()
	s.mux.Handle("/mcp", auth(mcpHandler))

	// Optional static frontend serving when built
	s.mux.HandleFunc("/", s.handleSPAFallback)
}

func (s *Server) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := extractToken(r)
		if token == "" {
			writeError(w, http.StatusUnauthorized, "missing authentication token")
			return
		}

		// Human Commander token
		if s.adminToken != "" && token == s.adminToken {
			name := strings.TrimSpace(r.Header.Get("X-Actor-Name"))
			if name == "" {
				name = "Human Commander"
			}
			actor := domain.Actor{
				Type: domain.ActorHuman,
				ID:   "human_commander",
				Name: name,
				Role: "commander",
			}
			ctx := context.WithValue(r.Context(), actorCtxKey, actor)
			next.ServeHTTP(w, r.WithContext(ctx))
			return
		}

		// Agent token (strictly bound to one team)
		agent, err := s.hub.Store().GetAgentByToken(r.Context(), token)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "invalid authentication token")
			return
		}
		actor := domain.Actor{
			Type:   domain.ActorAgent,
			ID:     agent.ID,
			Name:   agent.Name,
			Role:   agent.Role,
			TeamID: agent.TeamID,
			Agent:  agent,
		}
		ctx := context.WithValue(r.Context(), actorCtxKey, actor)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func extractToken(r *http.Request) string {
	authz := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authz), "bearer ") {
		return strings.TrimSpace(authz[7:])
	}
	if tok := strings.TrimSpace(r.Header.Get("X-ATeam-Token")); tok != "" {
		return tok
	}
	if tok := strings.TrimSpace(r.URL.Query().Get("token")); tok != "" {
		return tok
	}
	return ""
}

func actorFromCtx(ctx context.Context) domain.Actor {
	if a, ok := ctx.Value(actorCtxKey).(domain.Actor); ok {
		return a
	}
	return domain.Actor{}
}

func (s *Server) corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, X-ATeam-Token, X-Actor-Name, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID")
		w.Header().Set("Access-Control-Expose-Headers", "Mcp-Session-Id, MCP-Protocol-Version")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleSPAFallback(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") || strings.HasPrefix(r.URL.Path, "/mcp") {
		writeError(w, http.StatusNotFound, "endpoint not found")
		return
	}
	if s.frontendDistDir == "" {
		writeJSON(w, http.StatusOK, map[string]string{"service": "ateam-server", "status": "ok"})
		return
	}
	clean := filepath.Clean(r.URL.Path)
	candidate := filepath.Join(s.frontendDistDir, clean)
	if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
		http.ServeFile(w, r, candidate)
		return
	}
	indexPath := filepath.Join(s.frontendDistDir, "index.html")
	if _, err := os.Stat(indexPath); err == nil {
		http.ServeFile(w, r, indexPath)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"service": "ateam-server", "status": "ok"})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func writeServiceError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, service.ErrForbidden):
		writeError(w, http.StatusForbidden, err.Error())
	case errors.Is(err, service.ErrNotFound):
		writeError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, service.ErrBadRequest):
		writeError(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, service.ErrConflict):
		writeError(w, http.StatusConflict, err.Error())
	default:
		writeError(w, http.StatusInternalServerError, err.Error())
	}
}
