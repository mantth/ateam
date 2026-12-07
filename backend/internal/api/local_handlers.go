package api

import (
	"net/http"
	"strconv"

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

	runs, err := s.hub.ListAgentRuns(c.Request.Context(), actor, teamID, agentID, status, limit)
	if err != nil {
		writeServiceError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"runs": runs})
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
