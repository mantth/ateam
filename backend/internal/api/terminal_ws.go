package api

import (
	"encoding/base64"
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"github.com/songsong/ateam/backend/internal/runtime"
)

type terminalWSMessage struct {
	Type     string                  `json:"type"`
	Data     string                  `json:"data,omitempty"`
	Cols     int                     `json:"cols,omitempty"`
	Rows     int                     `json:"rows,omitempty"`
	Status   *runtime.TerminalStatus `json:"status,omitempty"`
	ExitCode int                     `json:"exit_code"`
	Error    string                  `json:"error,omitempty"`
}

// handleListAgentTerminals returns PTY status for every CLI agent in the team.
func (s *Server) handleListAgentTerminals(c *gin.Context) {
	actor := actorFromGin(c)
	if !actor.IsHuman() {
		c.JSON(http.StatusForbidden, gin.H{"error": "terminal access is restricted to the Human Commander"})
		return
	}
	if s.terminals == nil {
		c.JSON(http.StatusOK, gin.H{"terminals": []runtime.TerminalStatus{}})
		return
	}
	agents, err := s.hub.ListAgents(c.Request.Context(), actor, c.Param("teamID"))
	if err != nil {
		writeServiceError(c, err)
		return
	}
	out := make([]runtime.TerminalStatus, 0, len(agents))
	for _, a := range agents {
		if runtime.IsTerminalRuntime(a.RuntimeType) {
			out = append(out, s.terminals.Status(a.ID))
		}
	}
	c.JSON(http.StatusOK, gin.H{"terminals": out})
}

// handleAgentTerminalWS attaches a browser xterm.js client to an agent's persistent PTY.
func (s *Server) handleAgentTerminalWS(c *gin.Context) {
	actor := actorFromGin(c)
	if !actor.IsHuman() {
		c.JSON(http.StatusForbidden, gin.H{"error": "terminal access is restricted to the Human Commander"})
		return
	}
	if s.terminals == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "local terminal manager is disabled on this server"})
		return
	}

	teamID := c.Param("teamID")
	agentID := c.Param("agentID")
	ctx := c.Request.Context()
	agent, err := s.hub.Store().GetAgent(ctx, teamID, agentID)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	if !runtime.IsTerminalRuntime(agent.RuntimeType) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "terminal is only available for claude_code, codex, and custom_cmd agents"})
		return
	}
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		writeServiceError(c, err)
		return
	}

	conn, err := wsUpgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		return
	}
	defer conn.Close()

	history, events, unsubscribe := s.terminals.Subscribe(agentID)
	defer unsubscribe()

	writeJSON := func(msg terminalWSMessage) bool {
		_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
		if err := conn.WriteJSON(msg); err != nil {
			return false
		}
		return true
	}

	// Initial state + scrollback replay.
	if !writeJSON(terminalWSMessage{Type: "state", Status: statusPtr(s.terminals.Status(agentID))}) {
		return
	}
	if len(history) > 0 {
		if !writeJSON(terminalWSMessage{Type: "history", Data: base64.StdEncoding.EncodeToString(history)}) {
			return
		}
	}

	cmdCh := make(chan terminalWSMessage, 16)
	doneCh := make(chan struct{})
	defer close(doneCh)

	go func() {
		for {
			var msg terminalWSMessage
			if err := conn.ReadJSON(&msg); err != nil {
				return
			}
			select {
			case cmdCh <- msg:
			case <-doneCh:
				return
			}
		}
	}()

	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()

	sendErr := func(err error) {
		if err == nil {
			return
		}
		writeJSON(terminalWSMessage{Type: "error", Error: err.Error()})
	}
	// Input/resize are expected before the PTY has been started and after it exits.
	sendIOErr := func(err error) {
		if err == nil || errors.Is(err, runtime.ErrTerminalNotRunning) {
			return
		}
		writeJSON(terminalWSMessage{Type: "error", Error: err.Error()})
	}

	for {
		select {
		case <-doneCh:
			return
		case ev, ok := <-events:
			if !ok {
				return
			}
			out := terminalWSMessage{Type: ev.Type, ExitCode: ev.ExitCode, Error: ev.Error, Status: ev.Status}
			if len(ev.Data) > 0 {
				out.Data = base64.StdEncoding.EncodeToString(ev.Data)
			}
			if !writeJSON(out) {
				return
			}
		case msg := <-cmdCh:
			switch msg.Type {
			case "start":
				status, err := s.terminals.Start(*agent, msg.Cols, msg.Rows)
				sendErr(err)
				if err == nil {
					writeJSON(terminalWSMessage{Type: "state", Status: statusPtr(status)})
				}
			case "restart":
				status, err := s.terminals.Restart(*agent, msg.Cols, msg.Rows)
				sendErr(err)
				if err == nil {
					writeJSON(terminalWSMessage{Type: "state", Status: statusPtr(status)})
				}
			case "stop":
				s.terminals.Stop(agentID)
			case "input":
				data, err := base64.StdEncoding.DecodeString(msg.Data)
				if err != nil {
					sendErr(err)
					continue
				}
				sendIOErr(s.terminals.Write(agentID, data))
			case "resize":
				sendIOErr(s.terminals.Resize(agentID, msg.Cols, msg.Rows))
			}
		case <-ticker.C:
			_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

func statusPtr(st runtime.TerminalStatus) *runtime.TerminalStatus {
	return &st
}
