package api

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/songsong/ateam/backend/internal/runtime"
)

func (s *Server) handleListLocalRuntimes(c *gin.Context) {
	reg := runtime.NewRegistry()
	if s.supervisor != nil && s.supervisor.Registry() != nil {
		reg = s.supervisor.Registry()
	}
	runtimes := reg.DetectAll(c.Request.Context())
	c.JSON(http.StatusOK, gin.H{"runtimes": runtimes})
}

func (s *Server) handleTestLocalRuntime(c *gin.Context) {
	var body struct {
		RuntimeType string `json:"runtime_type"`
		BinaryPath  string `json:"binary_path"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid json body"})
		return
	}
	reg := runtime.NewRegistry()
	if s.supervisor != nil && s.supervisor.Registry() != nil {
		reg = s.supervisor.Registry()
	}
	res, err := reg.Test(c.Request.Context(), body.RuntimeType, body.BinaryPath)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"runtime": res})
}

func (s *Server) handleListAgentRuns(c *gin.Context) {
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	agentID := c.Query("agent_id")
	status := c.Query("status")
	limit, _ := strconv.Atoi(c.Query("limit"))
	offset, _ := strconv.Atoi(c.Query("offset"))

	runs, err := s.hub.ListAgentRuns(c.Request.Context(), actor, teamID, agentID, status, limit, offset)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"runs": runs})
}

func (s *Server) handleDeleteAgentRun(c *gin.Context) {
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	runID := c.Param("runID")

	if err := s.hub.DeleteAgentRun(c.Request.Context(), actor, teamID, runID); err != nil {
		writeServiceError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true, "run_id": runID})
}

func (s *Server) handleGetAgentRunLogs(c *gin.Context) {
	if s.supervisor == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "local dispatcher is not enabled"})
		return
	}
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	runID := c.Param("runID")

	logs, err := s.supervisor.ReadRunLogs(c.Request.Context(), actor, teamID, runID)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"run_id": runID, "logs": logs})
}

func (s *Server) handleCancelAgentRun(c *gin.Context) {
	if s.supervisor == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "local dispatcher is not enabled"})
		return
	}
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	runID := c.Param("runID")

	if err := s.supervisor.CancelRun(c.Request.Context(), actor, teamID, runID); err != nil {
		writeServiceError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true, "run_id": runID})
}

func (s *Server) handleDispatchAgent(c *gin.Context) {
	if s.supervisor == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "local dispatcher is not enabled"})
		return
	}
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	agentID := c.Param("agentID")

	if err := s.supervisor.TriggerAgent(c.Request.Context(), actor, teamID, agentID); err != nil {
		writeServiceError(c, err)
		return
	}
	c.JSON(http.StatusAccepted, gin.H{"ok": true, "agent_id": agentID})
}

func (s *Server) handleListIDEClients(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"clients": runtime.ListIDEClients()})
}

func (s *Server) handleSyncIDEConfig(c *gin.Context) {
	actor := actorFromGin(c)
	if !actor.IsHuman() {
		c.JSON(http.StatusForbidden, gin.H{"error": "only human commander can sync local IDE configs"})
		return
	}
	var body struct {
		ClientType string `json:"client_type"`
		TeamID     string `json:"team_id"`
		AgentID    string `json:"agent_id"`
		ServerURL  string `json:"server_url"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid json body"})
		return
	}
	agent, err := s.hub.Store().GetAgent(c.Request.Context(), body.TeamID, body.AgentID)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	mcpURL := body.ServerURL
	if mcpURL == "" && s.supervisor != nil && s.supervisor.ServerURL() != "" {
		mcpURL = s.supervisor.ServerURL() + "/mcp"
	}
	if mcpURL == "" {
		scheme := "http"
		if c.Request.TLS != nil {
			scheme = "https"
		}
		mcpURL = scheme + "://" + c.Request.Host + "/mcp"
	} else if len(mcpURL) < 4 || mcpURL[len(mcpURL)-4:] != "/mcp" {
		mcpURL = mcpURL + "/mcp"
	}

	res, err := runtime.SyncIDEMCPConfig(body.ClientType, agent.Name, mcpURL, agent.Token, "")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, res)
}

func (s *Server) handleGetAgentWorktree(c *gin.Context) {
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	agentID := c.Param("agentID")
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		writeServiceError(c, err)
		return
	}
	agent, err := s.hub.Store().GetAgent(c.Request.Context(), teamID, agentID)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	st, err := runtime.GetWorktreeStatus(c.Request.Context(), agent.WorkingDir, agent.Name)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"worktree": st, "error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"worktree": st})
}

func (s *Server) handleRemoveAgentWorktree(c *gin.Context) {
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	agentID := c.Param("agentID")
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		writeServiceError(c, err)
		return
	}
	agent, err := s.hub.Store().GetAgent(c.Request.Context(), teamID, agentID)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	if err := runtime.RemoveWorktree(c.Request.Context(), agent.WorkingDir, agent.Name); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func (s *Server) handleGetAgentDiff(c *gin.Context) {
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	agentID := c.Param("agentID")
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		writeServiceError(c, err)
		return
	}
	agent, err := s.hub.Store().GetAgent(c.Request.Context(), teamID, agentID)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
	defer cancel()
	summary, err := runtime.GetAgentDiffSummary(ctx, *agent)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"diff": summary})
}

func (s *Server) handleGetAgentFileDiff(c *gin.Context) {
	actor := actorFromGin(c)
	teamID := c.Param("teamID")
	agentID := c.Param("agentID")
	path := c.Query("path")
	if path == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "path query parameter is required"})
		return
	}
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		writeServiceError(c, err)
		return
	}
	agent, err := s.hub.Store().GetAgent(c.Request.Context(), teamID, agentID)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
	defer cancel()
	diff, err := runtime.GetAgentFileDiff(ctx, *agent, path)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"file": diff})
}
