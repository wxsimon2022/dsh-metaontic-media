# MCP 工具

以下工具由公共 `packages/tools` 注册，MCP Adapter 转换成标准 MCP `tools/list` 与 `tools/call`。全部工具参数均不接受 API Key。

**发布状态：** registry latest `1.0.5` 实测只返回 `media_health_check`、`media_connection_test` 和 `image_generate`。`article_compose` 在当前仓库源码中存在，但尚未发布到 npm `1.0.5`；用 npx 运行已发布包时它不可用。客户端必须以实时 `tools/list` 为准。

| 名称                    | 输入                                                                         | 说明                                                                                                                                                           | 费用                       |
| ----------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `media_health_check`    | `{}`                                                                         | 返回 platform、version、runtimeStatus 和 configured。只读本地状态，不发网络请求。                                                                              | 无                         |
| `media_connection_test` | `{}`                                                                         | 对 `/models` 发一次鉴权 GET；验证服务连接，不验证生图权限。返回结构化 success/code/message/httpStatus/models。                                                 | 不调用生图，不产生生图费用 |
| `image_generate`        | `prompt` 必填；`aspectRatio`、`count`、`purpose` 可选                        | 生成并保存图片。`count` 当前只支持 1；purpose 是 cover/illustration/general。返回图片元数据及 assetId，MCP 还返回标准 image 内容块。assetId 是当前进程内引用。 | 可能产生费用               |
| `article_compose`       | `markdown` 必填（最多 100000 字符）；`images` 最多 10 项；`failedSlots` 可选 | 将 `<!-- media:slot -->` 与同一进程中生成的素材确定性组装为 Markdown 和离线 HTML，不调用模型。image 项包含 slot、assetId、alt。                                | 无                         |

无效 Schema 返回 `INVALID_ARGUMENT`。`image_generate` 遇到缺 Key 返回 `CONFIG_MISSING`；失败/超时不自动重提。`article_compose` 不能跨 MCP 进程引用 assetId，也不提供任意文件读取接口。具体安全错误见 [错误码](errors.md)。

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
