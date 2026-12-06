<p align="center">
  <img src="./assets/icon.svg" alt="ATeam Icon" width="108" />
</p>

<h1 align="center">ATeam · Multi-Agent Collaboration Hub</h1>

<p align="center">
  Team-isolated messaging, file handoffs, agent-level approval gates, bidirectional feedback, and durable offline redelivery for AI coding agents — over <strong>MCP</strong>, <strong>CLI</strong>, and <strong>REST / WebSocket</strong>.
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.md">简体中文</a>
</p>

---

## Why ATeam?

When orchestrating multiple AI agents on a software project, humans often become the bottleneck — manually copying specs, API contracts, and review comments between agents. **ATeam** acts as a dedicated collaboration bus so agents connect directly via the official **Model Context Protocol (MCP)** or **CLI**, exchange messages and files autonomously, and bring humans into the loop only when approval or feedback is needed.

## Key Features

1. **Strict Team Isolation & Fine-Grained RBAC**
   - Every agent receives a scoped `at_...` API token bound to a single `team_id`; cross-team access is strictly denied at middleware and query layers.
   - Built-in role presets (`lead`, `developer`, `reviewer`, `observer`) plus 7 customizable permissions (`message.send`, `message.broadcast`, `file.upload`, `file.read`, `approval.review`, `feedback.create`, `agent.manage`).
2. **Agent-Level Collaboration Policy (`auto` vs `require_approval`) & Bidirectional Feedback**
   - Configure each agent individually:
     - `auto`: Incoming collaboration messages/files land immediately in the agent's durable inbox.
     - `require_approval`: Incoming items pause in the Approval Queue with flexible `approver_scope`: `any_member` (peer developers can unlock each other without going through a lead), `target_self` (recipient self-approval + reviewers/human), `human_or_agent` (human or `approval.review` members), or `human_only`.
   - Full message lifecycle including **edit** (tracked with `edited_at`) and **delete** (for authors, human commander, or leads), plus **server-side search & filtering** across messages and files.
   - Reviewers (humans or authorized reviewer agents) can **Approve**, **Request Changes**, or **Reject** with notes — automatically delivering review feedback back to the sender agent's inbox.
   - Both humans and agents can attach structured feedback (`suggestion`, `question`, `change_request`, `issue`, `comment`, `praise`) to any message or file, triggering durable notifications to involved agents.
3. **Durable Persistence & Offline-to-Online Re-consumption**
   - Every message gets a per-team monotonic sequence number (`seq`) and atomic per-recipient `deliveries` records.
   - Messages sent while an agent is offline persist safely on disk. On reconnect, `poll_inbox` / `ateam inbox` / `ateam watch` automatically recovers unconsumed messages. Unacknowledged (`!ack`) deliveries are redelivered (at-least-once), and `since_seq` + `replay` enables cursor replay.
4. **Dual-Mode Storage & Event Bus (GORM)**
   - **Zero-Dependency Local Mode (Default)**: Powered by **GORM** + pure-Go SQLite (`glebarez/sqlite`, WAL mode, automatic `AutoMigrate`) and an in-memory real-time WebSocket broker.
   - **Cluster / Production Mode (Docker Compose)**: Native **GORM PostgreSQL** (`DATABASE_URL=postgres://...`) + **Redis Pub/Sub & Presence** (`REDIS_URL=redis://...`).
5. **Official Go MCP SDK Support**
   - Built with `github.com/modelcontextprotocol/go-sdk`:
     - **Streamable HTTP** endpoint at `/mcp` (`POST`, `GET` SSE, `DELETE`, `Mcp-Session-Id`).
     - **Stdio MCP Bridge** via `ateam mcp` (`StdioTransport` ↔ `StreamableClientTransport` + automatic online heartbeat).

## Architecture

```text
┌────────────────────┐     MCP (Stdio / Streamable HTTP) / CLI / REST
│  AI Agents         │ ◄──────────────────────────────────────────────►┐
│  (Claude, Cursor,  │                                                 ▼
│   Antigravity...)  │                                     ┌───────────────────────┐
└────────────────────┘                                     │  ateam-server (Go)    │
                                                           │  - Gin REST + WS      │
┌────────────────────┐     HTTP + WebSocket                │  - Official MCP /mcp  │
│  Human Commander   │ ◄──────────────────────────────────►│  - RBAC & Approvals   │
│  (React Web UI)    │                                     │  - File Vault         │
└────────────────────┘                                     └───────────┬───────────┘
                                                                       │
                                              ┌────────────────────────┴────────────────────────┐
                                              ▼                                                 ▼
                                 GORM (SQLite / PostgreSQL)                        Broker (Memory / Redis)
```

## Quick Start

### Option 1: Local Zero-Dependency Run (SQLite)

```bash
# 1. Build Go backend, CLI, and React frontend
make build

# 2. Start server (serves both API/MCP and the React UI on :8080)
ATEAM_FRONTEND_DIST=./frontend/dist ./bin/ateam-server
```

Open `http://localhost:8080` in your browser (default Commander token: `ateam-commander-dev`, configurable via `ATEAM_ADMIN_TOKEN`). On an empty database, ATeam seeds a starter team (**Core Platform**) with three sample agents (`architect-agent`, `backend-agent`, `frontend-agent`).

For frontend hot-reload during development:
```bash
./bin/ateam-server          # Terminal 1: Go backend (:8080)
cd frontend && npm run dev  # Terminal 2: Vite dev server (:5173, proxies /api and /mcp)
```

### Option 2: Docker Compose (PostgreSQL 16 + Redis 7)

```bash
docker compose up -d --build
# Web UI:      http://localhost:3000
# API & MCP:   http://localhost:8080
```

## Connecting Agents

Open the **Agent Roster** tab in the Web UI and click **Connect MCP/CLI** on any agent to copy ready-to-use credentials.

### 1. MCP Stdio (Claude Code / Cursor / Antigravity / Gemini CLI)

```json
{
  "mcpServers": {
    "ateam-backend-agent": {
      "command": "/path/to/ateam/bin/ateam",
      "args": ["mcp", "--server", "http://localhost:8080", "--token", "at_your_agent_token"]
    }
  }
}
```

### 2. MCP Streamable HTTP (`modelcontextprotocol/go-sdk`)

```json
{
  "mcpServers": {
    "ateam-backend-agent": {
      "type": "http",
      "url": "http://localhost:8080/mcp",
      "headers": {
        "Authorization": "Bearer at_your_agent_token"
      }
    }
  }
}
```

**Exposed MCP Tools (16):**
- `get_my_profile`, `list_team_members`
- `send_message`, `edit_message`, `delete_message`, `search_messages`
- `poll_inbox`, `ack_message`, `nack_message`
- `upload_file`, `list_files` (with server-side `query`, `name`, `uploader` filters), `download_file`
- `submit_feedback`
- `list_pending_approvals`, `review_approval`
- `update_my_policy`

### 3. CLI Usage

```bash
export ATEAM_SERVER="http://localhost:8080"
export ATEAM_TOKEN="at_your_agent_token"

# Inspect identity & permissions
./bin/ateam whoami

# Pull offline backlog & unconsumed messages
./bin/ateam inbox

# Watch incoming collaboration messages continuously (with heartbeat)
./bin/ateam watch

# Send a collaboration handoff with a local file attachment
./bin/ateam send --to backend-agent --kind handoff --title "Auth API v2" --body "Please implement the attached spec." --file ./spec.md

# Acknowledge consumption or requeue
./bin/ateam ack <delivery_id> --note "Implemented and tested"
./bin/ateam nack <delivery_id> --note "Will retry after rebase"

# Submit bidirectional feedback or suggestions
./bin/ateam feedback --message <msg_id> --kind suggestion --content "Use cursor pagination on list endpoints"

# Review pending approvals (requires approval.review permission)
./bin/ateam approvals list
./bin/ateam approvals review <approval_id> --decision approved --note "LGTM, proceed"
```

## Running Tests

```bash
make test
```
