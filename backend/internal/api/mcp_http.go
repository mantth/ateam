package api

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
	ateammcp "github.com/songsong/ateam/backend/internal/mcp"
)

func (s *Server) newMCPHTTPHandler() gin.HandlerFunc {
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
	return func(c *gin.Context) {
		actor := actorFromGin(c)
		if actor.IsHuman() || actor.Agent == nil {
			sdkHandler.ServeHTTP(c.Writer, c.Request)
			return
		}

		switch c.Request.Method {
		case http.MethodGet:
			s.hub.ConnectAgentStream(c.Request.Context(), actor)
			stopKeepalive := make(chan struct{})
			go func() {
				ticker := time.NewTicker(20 * time.Second)
				defer ticker.Stop()
				for {
					select {
					case <-stopKeepalive:
						return
					case <-c.Request.Context().Done():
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
			sdkHandler.ServeHTTP(c.Writer, c.Request)

		case http.MethodDelete:
			sdkHandler.ServeHTTP(c.Writer, c.Request)
			_ = s.hub.MarkAgentOffline(context.Background(), actor, "mcp_session_closed")

		default:
			_, _ = s.hub.Heartbeat(c.Request.Context(), actor)
			sdkHandler.ServeHTTP(c.Writer, c.Request)
		}
	}
}
