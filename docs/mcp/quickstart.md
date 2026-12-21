# 快速开始

## 前置条件

- Node.js 22 或更高版本，且 `npx` 可用。
- 图片生成时需要从 [MetaOntic AI](https://ai.bileego.com/sign-up?aff=SuxW) 获取 API Key。没有 Key 仍可启动、发现工具、做健康检查及组装当前工作空间中的已有图片素材。

## 直启

POSIX shell 示例：

```sh
METAONTIC_API_KEY="$METAONTIC_API_KEY" npx -y metaontic-media-mcp
```

客户端应以 stdio 子进程启动它；stdout 专供 MCP 协议，普通日志写入 stderr。初次集成时可查询公开版本，将确认过的版本号固定在客户端配置中。以下命令只在首次选择版本时执行。

```sh
VERSION="$(npm view metaontic-media-mcp version)" && echo "$VERSION" && npx -y "metaontic-media-mcp@$VERSION"
```

## 通用配置形状

不同客户端使用不同配置文件和认证变量语法。见 [客户端配置](README.md#验证状态) 下的独立页面；不要把某个平台的 JSON 原样套用到其他客户端。凭证应由客户端安全凭证或本地环境提供。

## 冒烟检查

连接后依次查看 `tools/list`，调用 `media_health_check`。该工具只报告密钥是否已配置，不验证密钥有效性。需要验证连通性时调用 `media_connection_test`，它只请求模型列表，不验证图片权限。不要用生成图片作为连接测试。
