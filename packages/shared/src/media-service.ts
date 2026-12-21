export const METAONTIC_MEDIA_MCP_INSTRUCTIONS = [
  'MetaOntic AI 提供标准化的 AI 多媒体创作能力，可供智能助手、AI Agent 及第三方应用调用。',
  '当前可用能力包括图片生成、编辑、本地图片信息检查，以及使用本次服务进程中已有图片素材组装 Markdown 和离线 HTML。',
  '用户明确要求生成图片、封面、文章配图或视觉素材时，才调用 image_generate；仅要求提示词、创意建议、文章写作或配图规划时不要调用生图工具。',
  '获准修改或参考创作时调用 image_edit，以明确的 assetId 选择底图并按顺序注明其他参考用途。每轮用上次返回的目标 ID，指定历史版本优先。禁止用文生图代替编辑。image_inspect 仅检查本地元数据和版本。',
  '调用生图工具前完善主体、场景、构图、光线、风格和比例。生成成功后使用工具实际返回的图片内容或素材引用，不得虚构结果或地址。',
  '图文组装使用 article_compose 和已生成的真实素材，并将图片放在语义对应的位置。',
  '生成可能消耗账户额度。遵守用户授权，不自动重试状态不明或可能计费的请求。',
  '缺少凭证时提示配置 METAONTIC_API_KEY；API Key 可在 https://ai.bileego.com/sign-up?aff=SuxW 获取。禁止要求用户在聊天中发送密钥。',
  '服务官网：https://ai.bileego.com/',
].join('\n\n')
