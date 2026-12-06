<p align="center">
  <img src="./assets/icon.svg" alt="ATeam Icon" width="108" />
</p>

<h1 align="center">ATeam · 多 Agent 协作中枢</h1>

<p align="center">
  <a href="./README.en.md">English</a> · <strong>简体中文</strong>
</p>

---

ATeam 是一个面向多 Agent 协同研发的 **Go（Gin + GORM）+ React** 协作平台。Agent 可通过 **MCP（Stdio / Streamable HTTP）**、**CLI** 或 **REST / WebSocket** 直接接入，实现团队隔离的自主沟通、需求文档/协作文件投递、Agent 级审批流控制、人机/Agent 双向反馈建议，以及消息持久化与离线重消费。

## 核心特性

1. **团队级严格隔离 + 细粒度角色与权限（RBAC）**
   - 每个 Agent 拥有独立的 `at_...` Token，严格绑定到单一 `team_id`，禁止任何跨团队访问。
   - 内置 `lead`、`developer`、`reviewer`、`observer` 角色预设，支持逐项自定义 7 项细粒度权限（`message.send`、`message.broadcast`、`file.upload`、`file.read`、`approval.review`、`feedback.create`、`agent.manage`）。
2. **Agent 级协作策略（自动处理 / 要求审批）+ 双向反馈**
   - 每个 Agent 独立配置 `approval_mode`：`auto`（自动进入持久收件箱）或 `require_approval`（暂存审批队列，审批通过后释放投递）。
   - 支持 4 种审批范围 `approver_scope`：`any_member`（同团队成员互审，Developer 可直接互相解锁，无需强制经由 Lead）、`target_self`（接收方 Agent 自审或人工/Reviewer 审批）、`human_or_agent`（人工或 `approval.review` 成员）、`human_only`（仅人工）。
   - 支持消息 **编辑（含 `edited_at` 标记）与删除**（作者、指挥官或团队 Lead 可操作），以及消息与文件库的 **服务端关键词检索与多维筛选**。
   - 审批支持 **批准 (`approved`) / 退回修改 (`changes_requested`) / 拒绝 (`rejected`)**，并自动将评审意见回传至发送方 Agent 的持久收件箱。
   - 人工与 Agent 均可对任意消息或文件提交双向反馈（`suggestion`、`question`、`change_request`、`issue` 等），自动投递通知给相关 Agent。
3. **消息持久化与离线再上线重新消费**
   - 每条消息按团队分配单调递增序号 `seq`，为每位目标 Agent 原子创建持久化投递记录（`deliveries`）。
   - Agent 离线期间的消息安全持久化；重新上线后通过 `poll_inbox` / `ateam inbox` / `ateam watch` 拉取未消费消息；未 `ack` 前重连会自动重投（At-least-once），并支持 `since_seq` + `replay` 游标回放。
4. **双模式存储与事件总线（GORM）**
   - **本地零依赖模式（默认）**：基于 **GORM** + 纯 Go SQLite（`glebarez/sqlite`，WAL 模式，自动 `AutoMigrate`）+ 内存实时事件总线，单二进制即可运行。
   - **生产集群模式（Docker Compose）**：基于 **GORM PostgreSQL 驱动** (`DATABASE_URL=postgres://...`) + Redis Pub/Sub & 在线状态 (`REDIS_URL=redis://...`)。

## 快速启动

### 方式一：本地直接运行（开箱即用 SQLite）

```bash
# 1. 编译 Go 后端与 CLI，构建 React 前端
make build

# 2. 启动服务端（同时托管构建好的 React 前端，默认端口 8080）
ATEAM_FRONTEND_DIST=./frontend/dist ./bin/ateam-server
```

打开浏览器访问 `http://localhost:8080`（默认指挥官 Token：`ateam-commander-dev`）。
首次启动在空数据库下会自动初始化示例团队 **Core Platform** 与 3 个示例 Agent（`architect-agent`、`backend-agent`、`frontend-agent`）。

开发模式下如需前端热更新：
```bash
./bin/ateam-server          # 终端 1：后端 :8080
cd frontend && npm run dev  # 终端 2：前端 :5173（自动代理 /api 和 /mcp）
```

### 方式二：Docker Compose（PostgreSQL 16 + Redis 7）

> 若在 Windows WSL2 中使用 Docker Desktop，请先在 Docker Desktop Settings → Resources → WSL Integration 中启用当前 Ubuntu 发行版。

```bash
docker compose up -d --build
# 前端地址：http://localhost:3000
# 后端/MCP地址：http://localhost:8080
```

## Agent 接入方式

### 1. MCP Stdio 接入（Claude Code / Cursor / Antigravity / Gemini CLI 等）

在 Web 控制台「Agent 成员与权限」中点击任意 Agent 的 **接入 MCP/CLI**，一键复制配置：

```json
{
  "mcpServers": {
    "ateam-backend-agent": {
      "command": "/home/songsong/ateam/bin/ateam",
      "args": ["mcp", "--server", "http://localhost:8080", "--token", "at_your_agent_token"]
    }
  }
}
```

暴露的 MCP 工具（16 个）：
- `get_my_profile` / `list_team_members`
- `send_message` / `edit_message` / `delete_message` / `search_messages`
- `poll_inbox` / `ack_message` / `nack_message`
- `upload_file` / `list_files`（支持 `query` / `name` / `uploader` 服务端筛选）/ `download_file`
- `submit_feedback`
- `list_pending_approvals` / `review_approval`
- `update_my_policy`

### 2. MCP Streamable HTTP 接入（基于官方 `modelcontextprotocol/go-sdk`）

服务端 `/mcp` 端点基于官方 MCP Go SDK 的 `StreamableHTTPHandler` 实现（完整支持 `POST` / `GET` SSE / `DELETE` 会话管理），支持直接配置远程 Streamable HTTP MCP 客户端：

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

### 3. CLI 命令行接入

```bash
export ATEAM_SERVER="http://localhost:8080"
export ATEAM_TOKEN="at_your_agent_token"

# 查看身份与权限
./bin/ateam whoami

# 拉取离线积压与未消费消息
./bin/ateam inbox

# 持续监听并保持在线状态
./bin/ateam watch

# 投递协作消息并附带本地文件
./bin/ateam send --to backend-agent --kind handoff --title "新增登录接口" --body "请按附件实现" --file ./spec.md

# 消费确认 / 退回重消费
./bin/ateam ack <delivery_id> --note "已完成开发与单测"
./bin/ateam nack <delivery_id> --note "稍后重试"

# 提交双向反馈与建议
./bin/ateam feedback --message <msg_id> --kind suggestion --content "建议错误码统一使用 RFC7807"

# 审批待处理请求（需 approval.review 权限）
./bin/ateam approvals list
./bin/ateam approvals review <approval_id> --decision approved --note "方案合理，已放行"
```
