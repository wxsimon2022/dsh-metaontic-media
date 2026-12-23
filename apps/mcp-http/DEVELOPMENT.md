# HTTP MCP 开发说明

## 定位与边界

`apps/mcp-http` 是独立的 Python Streamable HTTP MCP 服务，使用官方 Python MCP SDK 的 FastMCP 实现。当前阶段只用于验证 HTTP MCP 的完整调用链路，因此只提供 `system_ping`。

必须保持以下边界：

- 不代理现有 TypeScript stdio MCP 的工具。
- 不在 Python 中重写现有 22 个媒体工具。
- 不接入媒体创作、WorkBuddy Expert、WorkBuddy Connector 或 DSH。
- 不修改现有 TypeScript 公共模块、构建流程、npm 发布流程和四个正式发布产物。
- 不引入数据库、Redis、消息队列或跨语言进程通信。
- 不实现旧版 SSE Transport。
- 不调用真实付费模型。

## 目录职责

```text
apps/mcp-http/
├── pyproject.toml                 # Python 项目、依赖、测试与 Ruff 配置
├── uv.lock                        # 锁定的 Python 依赖
├── .env.example                   # 本地环境变量示例
├── .gitignore                     # Python 虚拟环境与本地缓存
├── README.md                      # 安装、启动、配置与使用说明
├── DEVELOPMENT.md                 # 本开发说明
├── src/metaontic_mcp/
│   ├── __init__.py                # 包版本读取
│   ├── __main__.py                # CLI 与 uvicorn 启动入口
│   ├── config.py                  # 环境变量、校验与安全默认值
│   ├── server.py                  # FastMCP 装配、健康检查、日志和中间件
│   ├── auth/
│   │   └── bearer.py              # Bearer Token 解析、比较与 ASGI 鉴权
│   └── tools/
│       └── system.py              # system_ping 工具
└── tests/                         # pytest 单元、HTTP 与协议级测试
```

## 配置设计

`config.Settings.from_env()` 负责统一读取环境变量，并支持 CLI 覆盖。配置错误通过 `SettingsError` 返回，错误消息只包含变量名和约束，不包含 Token 或其他密钥值。

关键约束：

- 默认监听 `127.0.0.1:8000`，MCP 路径为 `/mcp`。
- 默认启用 Bearer Token；Token 至少 16 个字符，禁止空白和控制字符。
- `MCP_AUTH_MODE=none` 只允许 `MCP_ENV` 为 `local`、`development` 或 `test`，避免生产环境无鉴权启动。
- `Settings.public_dict()` 不包含 Token，可供日志和诊断使用。
- 本机监听默认启用 DNS rebinding 防护；远程部署通过 `MCP_ALLOWED_HOSTS` 和 `MCP_ALLOWED_ORIGINS` 显式配置。

## 鉴权设计

`auth/bearer.py` 严格解析 `Authorization: Bearer <token>`，使用 `hmac.compare_digest` 进行常量时间比较。缺失、格式错误或错误 Token 返回：

```json
{ "error": "unauthorized", "message": "Missing or invalid bearer token" }
```

同时返回 `401`、`WWW-Authenticate: Bearer realm="metaontic-mcp-http"` 和 `Cache-Control: no-store`。拒绝日志只记录请求 ID、路径和拒绝原因，不记录 Token。

`/healthz` 与 `/readyz` 是公开探活端点，不要求 Token；其余 HTTP 路由默认受鉴权中间件保护。

## 服务装配与异常处理

`server.py` 负责创建 FastMCP、注册工具和健康检查路由，并通过中间件完成：

- 生成或沿用合法的 `X-Request-ID`。
- 为响应添加 `X-Request-ID`、`X-Content-Type-Options: nosniff` 和 `Cache-Control: no-store`。
- 捕获未处理的 HTTP 异常，返回统一的 500 JSON，并记录请求 ID。
- 记录请求方法、路径、状态码、耗时和请求 ID，不记录 Authorization 头。

日志统一输出到 stderr；配置 `MCP_LOG_FILE` 时额外写入轮转文件，单文件 10 MiB，保留 5 个历史文件。

## 工具扩展规则

后续新增 Python 工具时：

1. 先确认该能力属于 Python HTTP MCP 的独立职责，而不是现有 TypeScript MCP 的代理。
2. 在 `src/metaontic_mcp/tools/` 按领域增加模块，并通过 `register_tools()` 注册。
3. 工具输入使用明确的类型和校验，返回结构化结果；错误消息不得暴露密钥或内部路径。
4. 补充成功、异常、鉴权和协议级测试。
5. 更新本目录 README、开发说明和必要的仓库架构文档。
6. 确认不改变现有 TypeScript 构建、测试和发布产物。

工具注解应准确描述只读、破坏性、幂等和外部访问属性。`system_ping` 是只读、幂等、无外部访问的探活工具。

## 测试策略

测试分为三层：

1. **配置与鉴权单元测试**：默认值、非法配置、Token 约束、常量时间比较边界和脱敏输出。
2. **ASGI HTTP 测试**：`/healthz`、`/readyz`、请求 ID、鉴权拒绝、异常响应和响应头。
3. **真实协议测试**：启动真实 uvicorn 子进程，使用官方 MCP Python 客户端连接 `/mcp`，验证 `initialize`、`tools/list`、`tools/call system_ping`、无 Token 和错误 Token 的拒绝结果。

协议测试使用临时日志文件与随机空闲端口，不依赖外网或真实模型服务。模拟测试和真实宿主测试必须分开报告；本目录的协议测试不等同于 DSH 或 WorkBuddy 真实宿主验收。

## 本地检查

```sh
cd apps/mcp-http
uv sync --locked
uv run --locked pytest -v
uv run --locked ruff check .
uv run --locked ruff format --check .
```

修改 Python 代码后应运行上述检查。新增或修改依赖时使用 `uv lock` 更新 `uv.lock`，并确认 `uv sync --locked` 仍可安装。

## CI 与发布边界

`.github/workflows/mcp-http.yml` 仅在 `apps/mcp-http/**` 或该工作流文件变化时运行 Python 检查，不替代现有 TypeScript 双端兼容性工作流。

本目录不参与以下现有流程：

- 根 `pnpm` workspace 构建与打包。
- npm 包发布与镜像同步。
- DSH、WorkBuddy Connector 和 WorkBuddy Expert 的正式归档。
- 根版本号递增。

当前不构建 Docker 镜像，不发布 Python 包，不自动合并或发布。
