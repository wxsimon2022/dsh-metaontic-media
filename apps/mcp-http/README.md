# MetaOntic Media HTTP MCP

`apps/mcp-http` 是 MetaOntic Media 的独立 Python HTTP MCP 基础服务，使用官方 Python MCP SDK（FastMCP）和 Streamable HTTP 传输。它与现有 TypeScript stdio MCP 并行存在，使用独立的 `uv` 依赖管理，不纳入 pnpm workspace，也不参与现有 npm 发布流程。

当前阶段只提供一个 `system_ping` 工具，用于验证完整 MCP 调用链路。服务不代理现有 TypeScript MCP 的 22 个工具，不接入媒体创作业务，也不接入 WorkBuddy Expert 或 Connector。

## 当前能力

- 基于 FastMCP 的 Streamable HTTP MCP Server
- 环境变量与命令行覆盖配置
- Bearer Token 鉴权
- `/healthz` 存活检查与 `/readyz` 就绪检查
- 统一请求 ID、访问日志、异常处理与可选轮转日志文件
- `system_ping` 探活工具
- 官方 MCP 客户端协议级测试与 pytest 自动化测试
- 独立的 GitHub Actions Python CI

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

| 变量                        | 默认值                     | 说明                                                     |
| --------------------------- | -------------------------- | -------------------------------------------------------- |
| `MCP_SERVER_NAME`           | `MetaOntic Media MCP HTTP` | 服务名称，1-128 个字符                                   |
| `MCP_HOST`                  | `127.0.0.1`                | 监听地址，不能包含协议或路径                             |
| `MCP_PORT`                  | `8000`                     | 监听端口，1-65535                                        |
| `MCP_PATH`                  | `/mcp`                     | Streamable HTTP MCP 路径                                 |
| `MCP_AUTH_MODE`             | `bearer`                   | `bearer` 或 `none`；`none` 仅允许本地开发环境            |
| `MCP_AUTH_TOKEN`            | 无                         | Bearer Token，至少 16 个字符，不能包含空白或控制字符     |
| `MCP_ENV`                   | `production`               | 环境标识，影响 `MCP_AUTH_MODE=none` 的安全约束           |
| `MCP_LOG_LEVEL`             | `INFO`                     | `DEBUG`、`INFO`、`WARNING`、`ERROR` 或 `CRITICAL`        |
| `MCP_LOG_FILE`              | 无                         | 可选日志文件路径，10 MiB 轮转并保留 5 个历史文件         |
| `MCP_ALLOWED_HOSTS`         | 无                         | 逗号分隔的允许 Host，用于远程部署时的 DNS rebinding 防护 |
| `MCP_ALLOWED_ORIGINS`       | 无                         | 逗号分隔的允许 Origin                                    |
| `MCP_MAX_REQUEST_BODY_SIZE` | `4194304`                  | 最大请求体字节数，默认 4 MiB                             |
| `MCP_JSON_RESPONSE`         | `true`                     | Streamable HTTP 是否返回 JSON 响应                       |
| `MCP_STATELESS_HTTP`        | `true`                     | 是否启用无状态 HTTP 模式                                 |

生产环境必须使用 `MCP_AUTH_MODE=bearer` 和强随机 Token。建议通过 `openssl rand -hex 32` 生成 Token，并通过部署环境或密钥管理注入，不要提交到仓库或写入日志。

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

| 端点           | 鉴权              | 说明                                                          |
| -------------- | ----------------- | ------------------------------------------------------------- |
| `GET /healthz` | 不需要            | 返回 `{"status":"ok"}`                                        |
| `GET /readyz`  | 不需要            | 返回服务名称、版本、传输方式、路径、鉴权模式、环境和 UTC 时间 |
| `/mcp`         | 需要 Bearer Token | Streamable HTTP MCP 端点                                      |

除 `/healthz` 和 `/readyz` 外，所有 HTTP 路由都要求请求头：

```text
Authorization: Bearer <MCP_AUTH_TOKEN>
```

客户端配置示例（不同客户端的字段名称可能不同，请以客户端官方文档为准）：

```json
{
  "mcpServers": {
    "metaontic-http": {
      "type": "http",
      "url": "http://127.0.0.1:8000/mcp",
      "headers": {
        "Authorization": "Bearer ${METAONTIC_MCP_TOKEN}"
      }
    }
  }
}
```

## 测试与代码检查

```sh
uv run --locked pytest -v
uv run --locked ruff check .
uv run --locked ruff format --check .
```

测试会启动真实的本机 HTTP 子进程，并使用官方 MCP Python 客户端验证 `initialize`、`tools/list`、`tools/call`、Bearer Token 鉴权和 `system_ping`。测试不调用任何付费模型。

## 构建

```sh
uv build
```

该命令在 `apps/mcp-http/dist/` 生成 wheel 和 sdist，仅用于本地独立构建验证。构建产物不进入 npm 发布流程，也不发布到 PyPI。

## 安全说明

- 生产环境应通过 HTTPS 反向代理暴露服务，并限制来源网络。
- 不要将 Token 写入日志、命令历史或版本库。
- 远程部署时显式配置 `MCP_ALLOWED_HOSTS` 和 `MCP_ALLOWED_ORIGINS`。
- 本机监听默认启用 DNS rebinding 防护；非本机地址需要显式白名单。
- 服务不读取用户 API Key，不调用 MetaOntic 媒体模型，不保存用户数据。

## 已知限制

- 当前只有 `system_ping`，不提供图片、文章或视频工具。
- 不代理现有 TypeScript MCP 的 22 个工具。
- 不接入 WorkBuddy Expert、WorkBuddy Connector 或 DSH。
- 不实现旧版 SSE Transport。
- 不提供 Docker 镜像、公网部署或 PyPI 发布。
- 不包含数据库、Redis、消息队列或持久化存储。

## 相关文档

- [开发说明](DEVELOPMENT.md)
- [仓库开发规范](../../docs/development.md)
- [目录说明](../../docs/directory.md)
