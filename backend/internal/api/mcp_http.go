package api

import (
	"context"
	"net/http"
	"time"

	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
	ateammcp "github.com/songsong/ateam/backend/internal/mcp"
)

func (s *Server) newMCPHTTPHandler() http.Handler {
	sdkHandler := sdkmcp.NewStreamableHTTPHandler(
		func(r *http.Request) *sdkmcp.Server {
			actor := actorFromCtx(r.Context())
			if actor.ID == "" {
				return nil
			}
			return ateammcp.NewServer(s.hub, actor)
		},
		&sdkmcp.StreamableHTTPOptions{
			SessionTimeout:  30 * time.Minute,
			StreamKeepAlive: 20 * time.Second,
		},
	)

	// Wrap the official Streamable HTTP handler with real-time presence tracking:
	// - GET /mcp (Standalone SSE stream): keeps agent online for the full stream lifetime and marks offline immediately on disconnect.
	// - POST /mcp (initialize / tools / ping): refreshes heartbeat TTL.
	// - DELETE /mcp (session close): marks agent offline immediately if no other persistent streams remain.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		actor := actorFromCtx(r.Context())
		if actor.IsHuman() || actor.Agent == nil {
			sdkHandler.ServeHTTP(w, r)
			return
		}

		switch r.Method {
		case http.MethodGet:
			s.hub.ConnectAgentStream(r.Context(), actor)
			stopKeepalive := make(chan struct{})
			go func() {
				ticker := time.NewTicker(20 * time.Second)
				defer ticker.Stop()
				for {
					select {
					case <-stopKeepalive:
						return
					case <-r.Context().Done():
						return
					case <-ticker.C:
						_, _ = s.hub.Heartbeat(context.Background(), actor)
					}
				}
			}()
			defer func() {
				close(stopKeepalive)
				s.hub.DisconnectAgentStream(actor, "mcp_sse_closed")
			}()
			sdkHandler.ServeHTTP(w, r)

		case http.MethodDelete:
			sdkHandler.ServeHTTP(w, r)
			_ = s.hub.MarkAgentOffline(context.Background(), actor, "mcp_session_closed")

		default:
			_, _ = s.hub.Heartbeat(r.Context(), actor)
			sdkHandler.ServeHTTP(w, r)
		}
	})
}
