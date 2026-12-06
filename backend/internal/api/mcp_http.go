package api

import (
	"net/http"
	"time"

	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
	ateammcp "github.com/songsong/ateam/backend/internal/mcp"
)

func (s *Server) newMCPHTTPHandler() http.Handler {
	return sdkmcp.NewStreamableHTTPHandler(
		func(r *http.Request) *sdkmcp.Server {
			actor := actorFromCtx(r.Context())
			if actor.ID == "" {
				return nil
			}
			return ateammcp.NewServer(s.hub, actor)
		},
		&sdkmcp.StreamableHTTPOptions{
			SessionTimeout: 30 * time.Minute,
		},
	)
}
