# HTTP MCP 开发说明

## 定位与边界

`apps/mcp-http` 是独立的 Python Streamable HTTP MCP 服务，使用官方 Python MCP SDK 的 FastMCP 实现。第二阶段已接入 Python 原生 MetaOntic AI SDK、请求级模型凭证上下文、`media_connection_test` 和 `media_model_list`，并保留 `system_ping`。

市场模式的独立约束见 [MARKET.md](MARKET.md)，使用单密钥与持久化图片任务。下文默认指原有 bearer 模式。

- 不代理现有 TypeScript stdio MCP 的工具。
- 不在 Python 中重写现有 22 个媒体工具。
- 默认模式不实现图片生成、图片编辑、文章创作或视频生成。
- 不接入现有 WorkBuddy Expert、桌面 Connector 或 DSH。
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
│   │   └── bearer.py              # MCP Bearer Token 解析、比较与 ASGI 鉴权
│   ├── context/
│   │   └── identity.py            # 请求级模型凭证上下文与中间件
│   ├── sdk/
│   │   ├── client.py              # httpx.AsyncClient 模型服务客户端
│   │   ├── errors.py              # 错误分类、连接状态与结果类型
│   │   ├── models.py              # 模型目录、能力描述与可见性解析
│   │   └── security.py            # API Key 规范化与脱敏
│   └── tools/
│       ├── _strict.py             # 严格参数校验与 TS 兼容结果包装
│       ├── connection.py          # media_connection_test
│       ├── models.py              # media_model_list
│       └── system.py              # system_ping
└── tests/                         # pytest 单元、契约、HTTP 与协议级测试
```

## 配置设计

`config.Settings.from_env()` 负责统一读取环境变量，并支持 CLI 覆盖。配置错误通过 `SettingsError` 返回，错误消息只包含变量名和约束，不包含 Token、模型 API Key 或其他密钥值。

关键约束：

- 默认监听 `127.0.0.1:8000`，MCP 路径为 `/mcp`。
- 默认启用 Bearer Token；Token 至少 16 个字符，禁止空白和控制字符。
- `MCP_AUTH_MODE=none` 只允许 `MCP_ENV` 为 `local`、`development` 或 `test`，避免生产环境无鉴权启动。
- `MCP_MODEL_BASE_URL` 默认 `https://ai.bileego.com/v1`，只能由服务端环境变量配置；MCP 工具 Schema 不接受 `baseUrl`、`apiKey` 或 `userId`。
- 模型服务地址必须使用 HTTPS；`http` 仅允许 `MCP_ENV` 为本地开发或测试环境且主机为本机地址。地址不能包含用户信息、查询参数、片段或 `..` 路径段。
- 不配置全局模型服务 API Key，也不把模型 Key 写入配置文件。
- `Settings.public_dict()` 不包含 Token，可供日志和诊断使用。
- 本机监听默认启用 DNS rebinding 防护；远程部署通过 `MCP_ALLOWED_HOSTS` 和 `MCP_ALLOWED_ORIGINS` 显式配置。

## 鉴权与请求上下文

服务严格区分两种凭证：

1. **MCP 访问凭证**：`Authorization: Bearer <MCP_AUTH_TOKEN>`，用于访问 HTTP MCP 服务，由 `auth/bearer.py` 使用 `hmac.compare_digest` 做常量时间比较。
2. **模型服务 API Key**：`X-MetaOntic-API-Key: <用户自己的 API Key>`，只用于向模型服务发起 `GET /models` 请求。

中间件顺序为：

```text
RequestContextMiddleware
  -> BearerAuthMiddleware
  -> ModelCredentialMiddleware
  -> ServiceLifecycleMiddleware
  -> FastMCP Streamable HTTP
```

因此模型 Key 只有在 MCP Bearer 鉴权通过后才会被解析。`ModelCredentialMiddleware` 将结果写入当前请求的 ASGI `scope["state"]`，由 `RequestStateCredentialProvider` 和 `identity_from_context()` 从 FastMCP `Context.request_context.request.state` 读取，不使用全局变量保存当前用户凭证。

`RequestIdentity` 包含请求 ID、凭证状态、凭证指纹和 `SecretStr` 包装的模型 Key。指纹只用于请求级身份区分，不写入日志或持久化文件。缺失、空值和格式无效分别映射为 `MISSING`、`MISSING`、`INVALID`；重复的 `X-MetaOntic-API-Key` 头按无效处理。客户端不能通过 `userId`、`X-User-ID` 或其他工具参数声明身份并获取其他用户凭证。

模型 Key 不进入工具参数、不进入日志、不进入异常文本、不写入磁盘。`repr` 和日志只输出请求 ID、凭证状态或哈希指纹。当前 `MCP_AUTH_TOKEN` 仍是部署级访问凭证，不是真实用户身份；生产部署应由可信网关完成用户认证并保证每个请求携带对应用户自己的模型 Key。该限制将在后续用户认证体系中继续完善。

## SDK 设计

`sdk/client.py` 的 `MetaOnticClient` 基于 `httpx.AsyncClient`，提供：

- 统一 `Accept: application/json`、`User-Agent` 和 `Cache-Control: no-store` 请求头。
- 每次请求显式传入 API Key，使用 `Authorization: Bearer <key>`，客户端实例本身不保存 Key。
- 默认 10 秒超时、连接池复用、`follow_redirects=False`、`trust_env=False`。
- `async with` 生命周期和幂等 `close()`；服务在 ASGI lifespan shutdown 阶段统一关闭共享客户端，不在每个无状态 HTTP 请求结束时关闭。
- `asyncio.CancelledError` 原样传播，不把取消误报为网络错误。
- 仅 `list_models` 暴露显式只读重试参数：默认 `retries=0`，最大 2 次，仅对网络、超时、429 和 5xx 等可重试错误生效；401/403/400 不重试。未来计费生成请求禁止默认自动重试。

错误分类与连接状态：

| 上游情况          | SDK 异常                | 连接结果 code         |
| ----------------- | ----------------------- | --------------------- |
| 400 请求参数错误  | `InvalidArgumentError`  | `INVALID_RESPONSE`    |
| 401 API Key 无效  | `AuthenticationError`   | `INVALID_API_KEY`     |
| 403 权限不足      | `PermissionDeniedError` | `PERMISSION_DENIED`   |
| 429 请求限流      | `RateLimitError`        | `RATE_LIMITED`        |
| 408/504 超时      | `RequestTimeoutError`   | `TIMEOUT`             |
| 5xx 上游异常      | `UpstreamServiceError`  | `SERVICE_UNAVAILABLE` |
| 3xx 重定向        | `RedirectError`         | `INVALID_RESPONSE`    |
| 其他非 200        | `UnexpectedStatusError` | `INVALID_RESPONSE`    |
| 网络连接失败      | `NetworkError`          | `NETWORK_ERROR`       |
| 响应不是合法 JSON | `InvalidResponseError`  | `INVALID_RESPONSE`    |
| 客户端已关闭      | `ClientClosedError`     | `SERVICE_UNAVAILABLE` |

`parse_visible_models` 只接受包含 `data` 数组且不含 `error` 字段的对象，过滤非法模型 ID、包含 API Key 的 ID 和 `sk-` 前缀，并保持首次出现顺序。日志只记录方法、路径、尝试次数、状态码和耗时，不记录请求头、响应体或 API Key。

## 模型管理

`sdk/models.py` 以现有 TypeScript 源码为参考：

- 默认图片模型为 Seedream 5.5：`doubao-seedream-5-5-261028`。
- 图片目录包含 Seedream 5.0 Pro 和 Seedream 5.5，保留别名、启用状态、操作和能力描述。
- 视频和文本模型分类保留与 `packages/shared/src/constants/models.ts` 一致的常量。
- `model_categories()` 返回分类映射；`list_local_models()` 默认离线返回图片模型目录、系统默认和账户可见性字段。
- `apply_account_visibility()` 只映射本地目录中的模型，不回显服务端返回的未知模型 ID；`invocationVerified` 始终为 `false`。

模型可见性仅表示 `GET /models` 返回了该 ID，不代表账户具有调用权限。本阶段不使用真实图片生成验证模型可用性。

## MCP 工具

所有工具通过 `tools/_strict.py` 注册，输入使用严格 Schema，拒绝额外字段，结果同时写入 `structuredContent` 和首个 JSON 文本块：

- `system_ping`：Python 服务自身探活，只读、幂等、无外部访问。
- `media_connection_test`：检查模型服务连通性及 API Key 是否可访问 `GET /models`，不生成图片；返回 `success`、`code`、`message`、可选 `httpStatus` 和 `models`。
- `media_model_list`：默认离线返回本地模型目录；`checkAvailability=true` 时调用 `GET /models` 查询账户可见性，并返回 `availabilityStatus`、`accountVisibility` 和 `invocationVerified`。

`media_connection_test` 和 `media_model_list` 的描述、参数 Schema 和必需结果字段与 `docs/mcp/tool-contract.json` 对齐，测试会直接比较 Python 与 TypeScript 契约基线。与本地 stdio MCP 的必要差异：

- 凭证来源从本地 `METAONTIC_API_KEY` 环境变量改为每个 HTTP 请求的 `X-MetaOntic-API-Key` 请求头；工具参数仍不接收密钥。
- 为兼容现有结果结构，`CONFIG_MISSING` 文案沿用 TypeScript 版本；HTTP 客户端实际通过请求头提供模型 Key。
- Python SDK 将 HTTP 400 明确归类为请求参数错误（`INVALID_ARGUMENT`），连接结果 code 仍为 `INVALID_RESPONSE`，message 为“请求参数错误”；TypeScript 对 400 使用“模型服务返回异常状态”。
- Python 暂不提供偏好持久化，`media_model_list` 的 `userDefault` 固定为 `null`，不注册 `media_preferences_get/set`。

## 服务装配与生命周期

`server.py` 创建 FastMCP、注册工具和健康检查路由，并组装请求上下文、MCP 鉴权、模型凭证上下文和进程生命周期中间件。共享 `MetaOnticClient` 在 ASGI lifespan shutdown 时关闭，避免 FastMCP 无状态模式下把单个请求结束误当成服务关闭。

`register_strict_tool` 使用 FastMCP 1.30 的内部工具管理器注册严格 Schema。当前 `mcp==1.30.0` 已在 `uv.lock` 中锁定；升级 MCP SDK 时必须重新验证工具发现、调用和上下文传递。

日志统一输出到 stderr；配置 `MCP_LOG_FILE` 时额外写入轮转文件，单文件 10 MiB，保留 5 个历史文件。

## 测试策略

测试分为五类：

1. **SDK 单元测试**：初始化、关闭、请求头、鉴权、模型列表解析、400/401/403/429/5xx、网络与超时、非法响应、取消、有限重试、脱敏和并发凭证隔离。
2. **模型管理测试**：默认模型、分类、能力描述、本地筛选、账户可见性映射和非法模型 ID 过滤。
3. **请求上下文测试**：每请求凭证注入、重复头拒绝、客户端声明用户 ID 无效、日志不泄露 Key 和上下文解析。
4. **工具与契约测试**：工具发现、严格参数校验、结果包装、错误码、与 TypeScript 契约基线的名称/描述/Schema/必需字段比较。
5. **真实 HTTP 协议测试**：启动真实 uvicorn 子进程，使用官方 MCP Python 客户端验证 `initialize`、`tools/list`、`tools/call`、Bearer Token 拒绝、模型连接测试、模型列表、并发请求凭证隔离和日志脱敏。

模型服务使用本地 Mock HTTP 服务，测试不访问外网，不调用真实付费模型。协议测试使用临时日志文件与随机空闲端口；本目录的协议测试不等同于 DSH、WorkBuddy 或公网部署验收。

## 本地检查

```sh
cd apps/mcp-http
uv sync --locked
uv run --locked pytest -v
uv run --locked ruff check .
uv run --locked ruff format --check .
```

修改 Python 代码后应运行上述检查。新增或修改依赖时使用 `uv lock` 更新 `uv.lock`，并确认 `uv sync --locked` 仍可安装。`uv build` 可用于本地 wheel/sdist 构建验证，不发布到 PyPI。

## CI 与发布边界

`.github/workflows/mcp-http.yml` 仅在 `apps/mcp-http/**` 或该工作流文件变化时运行 Python 检查，不替代现有 TypeScript 双端兼容性工作流。

本目录不参与以下现有流程：

- 根 `pnpm` workspace 构建与打包。
- npm 包发布与镜像同步。
- DSH、WorkBuddy Connector 和 WorkBuddy Expert 的正式归档。
- 根版本号递增。

当前不构建 Docker 镜像，不发布 Python 包，不自动合并或发布。

## 已知限制与风险

- 尚无真实用户认证体系；`MCP_AUTH_TOKEN` 是部署级访问凭证，用户隔离依赖每个请求提供自己的模型 Key 以及可信网关边界。
- 不提供偏好存储，`media_model_list` 的 `userDefault` 固定为 `null`。
- 只查询模型列表，不验证模型实际调用权限，也不执行图片、文章或视频生成。
- 模型服务异常、网络超时、限流和非法响应均通过 Mock HTTP 验证，未对真实模型服务做付费调用验证。
- 未验证真实外部宿主、Docker 镜像或 DSH/WorkBuddy 集成；公网部署由 `deploy.sh` 维护，当前验证范围为 HTTPS 健康检查和 MCP 协议端点。
