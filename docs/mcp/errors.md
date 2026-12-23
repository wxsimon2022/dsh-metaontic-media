# 错误处理

工具失败返回结构化 `success: false` 及 `error.code`/`error.message`，MCP 标记 `isError: true`。不会返回原始鉴权头或内部堆栈。

| 错误码                                   | 处理                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `CONFIG_MISSING`                         | 安全配置 `METAONTIC_API_KEY`，不要在对话中发送 Key。                 |
| `INVALID_ARGUMENT`                       | 按工具 JSON Schema 修正输入。                                        |
| `IMAGE_AUTH`                             | 检查 Key 有效性和 MetaOntic AI 账户的图片权限。                      |
| `IMAGE_TIMEOUT`                          | 先核对服务端任务记录；禁止超时后直接重提。                           |
| `IMAGE_FAILED`                           | 原生成任务失败或取消。                                               |
| `IMAGE_UNKNOWN`                          | 上游状态不明；核对原任务，不自动重试。                               |
| `IMAGE_INVALID`                          | 上游没有返回可用图片。                                               |
| `IMAGE_SAVE_FAILED`                      | 模型任务可能已成功，但本机保存失败；检查输出目录权限并先核对原任务。 |
| `RUNTIME_NOT_READY` / `RUNTIME_DISPOSED` | 重新启动 MCP 客户端连接。                                            |
| `TOOL_NOT_FOUND`                         | 使用 `tools/list` 返回的工具名。                                     |
| `TOOL_EXECUTION_FAILED`                  | 未分类的安全通用失败；不含服务端原始响应。                           |

连接测试另返回 `SUCCESS`、`CONFIG_MISSING`、`INVALID_API_KEY`、`PERMISSION_DENIED`、`RATE_LIMITED`、`NETWORK_ERROR`、`TIMEOUT`、`SERVICE_UNAVAILABLE` 或 `INVALID_RESPONSE`。模型列表查询成功不等于图片生成权限验证成功。余额类服务错误若未由上游以可确认的结构化标识返回，当前按通用生图失败处理，不根据自然语言猜测账户状态。

图片请求遇到 IMAGE_BUSY 时核对正在执行或状态不明的任务。IMAGE_IMPORT_DENIED 表示导入文件名、目录或权限不符合要求。IMAGE_UNSUPPORTED 表示输入或转换方式不可用。IMAGE_EDIT_REJECTED 表示渠道拒绝参考图请求。不要改用纯文生图或自动重复提交。

`IMAGE_SIZE_CONFLICT` 表示明确比例和尺寸冲突，须先向用户确认。单边超出 1–4096 像素返回 `IMAGE_SIZE_LIMIT` 或格式校验错误。保持尺寸和透明度无法满足字节上限时返回 `IMAGE_BYTE_LIMIT`，不要擅自改小尺寸或调用模型。

视频专用错误：`VIDEO_UNSUPPORTED`（参数或素材不支持）、`VIDEO_AUTH`（原账户不一致）、`VIDEO_QUERY_FAILED`（查询暂时失败）、`VIDEO_UNKNOWN`（状态不明）、`VIDEO_INVALID`（MP4 无效或未取回）、`VIDEO_SAVE_FAILED`（本地保存/交付失败）。错误不代表可重新付费提交。
