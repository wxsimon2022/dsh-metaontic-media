# MetaOntic Media HTTP MCP

[用户接入指南](guide.html) 随服务部署到 `https://m.hadloop.com/guide`，从连接器凭证表单打开。

`apps/mcp-http` 是 MetaOntic Media 的独立 Python HTTP MCP 服务，使用官方 Python MCP SDK（FastMCP）和 Streamable HTTP 传输。它与现有 TypeScript stdio MCP 并行存在，使用独立的 `uv` 依赖管理，不纳入 pnpm workspace，也不参与现有 npm 发布流程。

独立市场连接器见 [单独打包、部署和验收](MARKET.md)。启用 `model-key` 后由每个用户提供单个 API Key，新增参考图导入、多图融合、批量预览、历史改稿、高清、版本对照、偏好、后台续查、图片处理和临时下载。下文描述默认 bearer 模式。

默认模式在原有 `system_ping` 基础上增加了 Python 原生 MetaOntic AI SDK、请求级模型凭证上下文、`media_connection_test` 和 `media_model_list`。默认模式不实现图片生成、图片编辑、文章创作或视频生成，不代理 TypeScript 媒体 MCP 的工具，也不接入 WorkBuddy Expert、WorkBuddy Connector 或 DSH。

## 当前能力

- 基于 FastMCP 的 Streamable HTTP MCP Server
- 环境变量与命令行覆盖配置
- MCP 访问 Bearer Token 鉴权
- 独立的模型服务 API Key 请求上下文，不同请求之间隔离
- 基于 `httpx.AsyncClient` 的异步模型服务 SDK：连接池、超时、取消、错误分类、安全日志和生命周期管理
- 模型目录、分类、能力描述、默认模型和账户可见性查询
- `system_ping`、`media_connection_test`、`media_model_list` 三个 MCP 工具
- `/healthz` 存活检查与 `/readyz` 就绪检查
- 统一请求 ID、访问日志、异常处理与可选轮转日志文件
- 官方 MCP 客户端协议级测试、pytest 自动化测试和独立的 GitHub Actions Python CI

## 环境要求

- Python 3.12 或 3.13
- uv

## 安装

```sh
cd apps/mcp-http
uv sync --locked
```

`uv sync --locked` 会创建独立虚拟环境并安装 `uv.lock` 中的锁定依赖。该目录没有 `package.json`，不会被 pnpm 当作 workspace 包处理。

## 配置

服务从进程环境变量读取配置，也支持通过命令行参数覆盖监听地址、端口、路径和日志级别。项目不会自动读取 `.env` 文件；本地开发时可先复制 `.env.example`，再自行加载环境变量。

```sh
cp .env.example .env
set -a
source .env
set +a
```

| 变量                        | 默认值                      | 说明                                                               |
| --------------------------- | --------------------------- | ------------------------------------------------------------------ |
| `MCP_SERVER_NAME`           | `MetaOntic Media MCP HTTP`  | 服务名称，1-128 个字符                                             |
| `MCP_HOST`                  | `127.0.0.1`                 | 监听地址，不能包含协议或路径                                       |
| `MCP_PORT`                  | `8000`                      | 监听端口，1-65535                                                  |
| `MCP_PATH`                  | `/mcp`                      | Streamable HTTP MCP 路径                                           |
| `MCP_MODEL_BASE_URL`        | `https://ai.bileego.com/v1` | 模型服务基础地址，仅由服务端配置；生产必须使用 HTTPS               |
| `MCP_AUTH_MODE`             | `bearer`                    | `bearer`、`model-key` 或 `none`；`none` 仅允许本地开发环境         |
| `MCP_AUTH_TOKEN`            | 无                          | MCP 访问 Bearer Token，至少 16 个字符，不能包含空白或控制字符      |
| `MCP_ENV`                   | `production`                | 环境标识，影响 `MCP_AUTH_MODE=none` 和本地 HTTP 模型地址的安全约束 |
| `MCP_LOG_LEVEL`             | `INFO`                      | `DEBUG`、`INFO`、`WARNING`、`ERROR` 或 `CRITICAL`                  |
| `MCP_LOG_FILE`              | 无                          | 可选日志文件路径，10 MiB 轮转并保留 5 个历史文件                   |
| `MCP_ALLOWED_HOSTS`         | 无                          | 逗号分隔的允许 Host，用于远程部署时的 DNS rebinding 防护           |
| `MCP_ALLOWED_ORIGINS`       | 无                          | 逗号分隔的允许 Origin                                              |
| `MCP_MAX_REQUEST_BODY_SIZE` | `4194304`                   | 最大请求体字节数，默认 4 MiB                                       |
| `MCP_JSON_RESPONSE`         | `true`                      | Streamable HTTP 是否返回 JSON 响应                                 |
| `MCP_STATELESS_HTTP`        | `true`                      | 是否启用无状态 HTTP 模式                                           |

`MCP_MODEL_BASE_URL` 只能由服务端配置，MCP 工具参数不接受 `baseUrl`、`apiKey` 或 `userId`。默认地址为 `https://ai.bileego.com/v1`；`http` 仅允许 `MCP_ENV` 为 `local`、`development` 或 `test` 且目标为本机地址时使用，用于本地测试。

生产环境必须使用 `MCP_AUTH_MODE=bearer` 和强随机 Token。建议通过 `openssl rand -hex 32` 生成 Token，并通过部署环境或密钥管理注入，不要提交到仓库或写入日志。

**不要配置全局模型服务 API Key。** 模型服务 API Key 由每个请求的 `X-MetaOntic-API-Key` 请求头提供，服务不会把它写入文件、日志或错误信息。

## 启动

```sh
uv run --locked metaontic-mcp-http
```

也可以使用模块入口：

```sh
uv run --locked python -m metaontic_mcp
```

常用命令行参数：

```sh
uv run --locked metaontic-mcp-http --host 127.0.0.1 --port 8000 --path /mcp --log-level INFO
uv run --locked metaontic-mcp-http --check
uv run --locked metaontic-mcp-http --version
```

## HTTP 端点

| 端点           | 鉴权              | 说明                                                                   |
| -------------- | ----------------- | ---------------------------------------------------------------------- |
| `GET /healthz` | 不需要            | 返回 `{"status":"ok"}`                                                 |
| `GET /readyz`  | 不需要            | 返回服务名称、版本、传输方式、路径、模型基础地址、鉴权模式、环境和时间 |
| `/mcp`         | 需要 Bearer Token | Streamable HTTP MCP 端点                                               |

除 `/healthz` 和 `/readyz` 外，所有 HTTP 路由都要求 MCP 访问请求头：

```text
Authorization: Bearer <MCP_AUTH_TOKEN>
```

需要调用模型服务相关工具时，客户端还必须在同一个 `/mcp` 请求中提供自己的模型服务 API Key：

```text
X-MetaOntic-API-Key: <用户自己的模型服务 API Key>
```

两种凭证用途不同：`Authorization` 用于访问 HTTP MCP 服务，`X-MetaOntic-API-Key` 仅用于访问模型服务。模型 Key 不会通过工具参数传入，也不会由服务端与其他用户共享。

客户端配置示例（不同客户端的字段名称和密钥注入方式可能不同，请以客户端官方文档为准；不要把真实 Key 提交到仓库）：

```json
{
  "mcpServers": {
    "metaontic-http": {
      "type": "http",
      "url": "http://127.0.0.1:8000/mcp",
      "headers": {
        "Authorization": "Bearer ${METAONTIC_MCP_TOKEN}",
        "X-MetaOntic-API-Key": "${METAONTIC_API_KEY}"
      }
    }
  }
}
```

## MCP 工具

| 工具                    | 说明                                                                | 外部模型请求                                            |
| ----------------------- | ------------------------------------------------------------------- | ------------------------------------------------------- |
| `system_ping`           | 检查 HTTP MCP 服务是否可达，返回服务名称、版本、传输方式和 UTC 时间 | 不发起                                                  |
| `media_connection_test` | 检查模型服务连通性及 API Key 是否可访问 `GET /models`               | 只读 `GET /models`，不生成图片                          |
| `media_model_list`      | 查询本地模型目录、分类、能力、默认模型；可选查询账户可见模型        | 默认离线；`checkAvailability=true` 时只读 `GET /models` |

`media_connection_test` 和 `media_model_list` 的工具名称、参数 Schema、结果字段和错误码尽量对齐现有 TypeScript MCP 契约。模型可见只表示 `GET /models` 返回了该模型，不代表账户拥有实际调用权限；结果中的 `invocationVerified` 始终为 `false`，本阶段不通过真实生成请求验证权限。

当前模型目录与 TypeScript 源码保持一致：图片默认模型为 Seedream 5.5（`doubao-seedream-5-5-261028`），同时包含 Seedream 5.0 Pro；视频和文本模型分类保留与 TypeScript 一致的常量，但本阶段不注册视频、文本或图片生成工具。

## 测试与代码检查

```sh
uv run --locked pytest -v
uv run --locked ruff check .
uv run --locked ruff format --check .
```

测试使用本地 Mock 模型 HTTP 服务，不访问真实模型服务或产生付费调用。协议测试会启动真实的本机 HTTP 子进程，并使用官方 MCP Python 客户端验证 `initialize`、`tools/list`、`tools/call`、Bearer Token 鉴权、模型 Key 请求隔离、`system_ping`、`media_connection_test` 和 `media_model_list`。

## 构建

```sh
uv build
```

该命令在 `apps/mcp-http/dist/` 生成 wheel 和 sdist，仅用于本地独立构建验证。构建产物不进入 npm 发布流程，也不发布到 PyPI。

## 部署

仓库提供 `apps/mcp-http/deploy.sh`，通过 SSH/rsync 将本目录同步到目标服务器，并维护 systemd 服务、nginx HTTPS 反向代理和 acme.sh 证书。默认部署目标：

- 主机：`39.107.85.202`
- 目录：`/home/biu/mcp-http`
- 域名：`m.hadloop.com`
- 本机监听：`127.0.0.1:8000`

```sh
apps/mcp-http/deploy.sh --market
```

市场域名新站默认启用 model-key。已有基础站未指定模式时会在同步前停止。迁移静态令牌客户端后才可使用 --market。要继续使用基础模式，指定 MCP_AUTH_MODE=bearer。

首次部署会在远端生成权限为 `600` 的 `.env` 和随机 `MCP_AUTH_TOKEN`；已有 `.env` 中的 Token 不会被覆盖。证书不存在或已过期时，脚本会先放行 ACME HTTP 校验并通过 `acme.sh` 申请 Let's Encrypt 证书，再写入 HTTPS 站点配置。

可通过环境变量覆盖 `DEPLOY_HOST`、`DEPLOY_USER`、`DEPLOY_PORT`、`DEPLOY_SSH_TARGET`、`DEPLOY_PATH`、`DOMAIN`、`MCP_PORT` 等参数；`--dry-run` 只显示 rsync 变更，不修改远端服务。

部署后脚本会验证：

- 本机 `/healthz`、`/readyz` 与 nginx 反代后的 HTTPS 健康检查
- 未携带 Bearer Token 的 `/mcp` 返回 `401`
- 市场模式检查公网 /readyz 和反代后的指南，随后使用 smoke_market.py 验证用户密钥和工具。基础模式使用静态 Token 检查 initialize。

访问地址为 `https://m.hadloop.com/mcp`。认证 Token 只保存在远端 `${DEPLOY_PATH}/.env`，不要写入仓库、日志或命令历史。

## 安全说明

- 生产环境应通过 HTTPS 反向代理暴露服务，并限制来源网络。
- 反向代理和访问日志不得记录 `Authorization` 或 `X-MetaOntic-API-Key` 请求头。
- 不要把 `MCP_AUTH_TOKEN` 或模型服务 API Key 写入日志、命令历史或版本库。
- 服务只在 MCP Bearer 鉴权通过后解析模型 Key，并把请求级身份保存在当前请求的 ASGI 状态中；不使用全局变量保存用户凭证，不持久化明文 Key。
- 当前 `MCP_AUTH_TOKEN` 是部署级访问凭证，不等同于真实用户身份。生产部署应在可信网关层完成用户认证，并确保每个用户只提交自己的模型 Key；服务本身不提供虚构的用户身份查询接口。
- 远程部署时显式配置 `MCP_ALLOWED_HOSTS` 和 `MCP_ALLOWED_ORIGINS`。
- 本机监听默认启用 DNS rebinding 防护；非本机地址需要显式白名单。

## 已知限制

- 默认模式只有 `system_ping`、`media_connection_test`、`media_model_list`，不提供图片生成、图片编辑、文章创作或视频工具。
- 不代理 TypeScript 媒体 MCP 的工具。
- 不接入 WorkBuddy Expert、WorkBuddy Connector 或 DSH。
- Python 侧暂不提供模型偏好持久化，`media_model_list` 的 `userDefault` 固定为 `null`，也不提供 `media_preferences_get/set`。
- 当前只查询模型列表，不验证模型实际调用权限，也不执行计费生成请求。
- 不实现旧版 SSE Transport。
- 不提供 Docker 镜像或 PyPI 发布；公网部署由 `deploy.sh` 维护。
- 不包含数据库、Redis、消息队列或持久化存储。

## 相关文档

- [开发说明](DEVELOPMENT.md)
- [仓库开发规范](../../docs/development.md)
- [目录说明](../../docs/directory.md)
