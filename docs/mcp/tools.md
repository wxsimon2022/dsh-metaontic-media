# MCP 工具

以下工具由公共 `packages/tools` 注册，MCP Adapter 转换成标准 MCP `tools/list` 与 `tools/call`。全部工具参数均不接受 API Key。

**发布状态：** registry latest `1.0.5` 实测只返回 `media_health_check`、`media_connection_test` 和 `image_generate`。`article_compose` 在当前仓库源码中存在，但尚未发布到 npm `1.0.5`；用 npx 运行已发布包时它不可用。客户端必须以实时 `tools/list` 为准。

| 名称                    | 输入                                                                           | 说明                                                                                                                                                                                       | 费用                       |
| ----------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| `media_health_check`    | `{}`                                                                           | 检查 MCP 平台、版本、Runtime 和本地密钥配置状态。不会访问网络，不验证密钥或账户余额。返回 platform、version、runtimeStatus、configured。                                                   | 无                         |
| `media_connection_test` | `{}`                                                                           | 仅在用户要求测试或排障时对 `/models` 发鉴权 GET；验证模型列表接口连通，不验证图片生成权限。返回结构化 success/code/message/httpStatus/models。                                             | 不调用生图，不产生生图费用 |
| `image_generate`        | `prompt` 必填；`aspectRatio`、`count`、`purpose` 可选                          | 仅在用户明确要求实际生成图片时调用。根据提示词生成并保存图片；`count` 仅支持 1，`purpose` 为 cover/illustration/general，返回素材引用和元数据；MCP 客户端同时尽可能收到标准 image 内容块。 | 可能产生费用               |
| `article_compose`       | `markdown` 必填（1–100000 字符）；`images` 必填（0–10 项）；`failedSlots` 可选 | 将文章标记、已有素材和 alt 文本按指定位置组装为 Markdown 与离线 HTML。素材只限同一 MCP 进程内的真实 assetId，不生成图片、不调用模型。                                                      | 无                         |

`image_generate` 的 `prompt` 为 1–12000 字符；`aspectRatio` 可选，允许 `1:1`、`4:3`、`3:2`、`16:9`、`3:4`、`2:3`、`9:16`，默认封面 `16:9`、其他用途 `1:1`；`count` 可选且仅支持 1；`purpose` 可选，默认 `general`。无效 Schema 返回 `INVALID_ARGUMENT`，缺 Key 返回 `CONFIG_MISSING`；失败/超时不自动重提。`article_compose` 不能跨 MCP 进程引用 assetId，也不提供任意文件读取接口。具体安全错误见 [错误码](errors.md)。

## 调用例

```json
{
  "name": "image_generate",
  "arguments": {
    "prompt": "Photorealistic green melon fields at the edge of an oasis, warm morning light",
    "aspectRatio": "16:9",
    "count": 1,
    "purpose": "cover"
  }
}
```

```json
{
  "name": "article_compose",
  "arguments": {
    "markdown": "# Example\n\n<!-- media:cover -->\n\nIntroduction.",
    "images": [
      {
        "slot": "cover",
        "assetId": "00000000-0000-4000-8000-000000000000",
        "alt": "Melon field at sunrise"
      }
    ]
  }
}
```

第二个例子中的 UUID 仅展示形状；实际调用必须使用本次 `image_generate` 的真实返回值。
