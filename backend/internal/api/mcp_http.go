package api

import (
	"encoding/json"
	"net/http"

	"github.com/songsong/ateam/backend/internal/mcp"
)

func (s *Server) handleMCPHTTP(w http.ResponseWriter, r *http.Request) {
	var req mcp.Request
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, mcp.Response{
			JSONRPC: "2.0",
			Error:   &mcp.RPCError{Code: -32700, Message: "parse error: " + err.Error()},
		})
		return
	}

	disp := mcp.NewDispatcher(s.hub)
	resp := disp.Handle(r.Context(), actorFromCtx(r.Context()), req)
	if resp == nil {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}
