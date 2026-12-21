export const METAONTIC_MEDIA_MCP_INSTRUCTIONS = [
  'MetaOntic AI 提供标准化的 AI 多媒体创作能力，可供智能助手、AI Agent 及第三方应用调用。',
  '当前可用能力包括图片生成、编辑、本地图片信息检查，以及使用本工作空间中已有图片素材组装 Markdown 和离线 HTML。',
  '用户明确要求生成图片、封面、文章配图或视觉素材时，才调用 image_generate；仅要求提示词、创意建议、文章写作或配图规划时不要调用生图工具。',
  '获准修改或参考创作时调用 image_edit，以明确的 assetId 选择底图并按顺序注明其他参考用途。修改上一张时引用上一轮明确选中的 assetId；每项只用一种来源，远程图片只接受用户授权的公网 HTTPS 直链，指定历史版本优先。禁止用文生图代替编辑。image_inspect 仅检查本地元数据和版本。',
  '第二张按候选选作品，第二版用 asset_history 查版本。asset_get 查看，明确恢复才用 asset_restore，上一版沿 parentVersionId。指定版本时传 assetId 与 versionId，目标不明先询问。',
  '按本轮明确要求、明确沿用的历史、原图、用途和默认值决定参数。从对话理解创作内容，不逐项追问。默认 aspectRatio 和 resolution 取 auto，标准档一张。精确尺寸须同时给 width 和 height，2K 需要额外费用授权，没有原生 4K。尺寸与比例冲突先询问。授权多张时按顺序逐张执行，失败即停。仅尺寸或压缩优先 image_edit 的 resize 或 compress。展示真实图片、数量、文件和实测尺寸，默认不展示技术参数。',
  '调用生图工具前完善主体、场景、构图、光线、风格和比例。生成成功后使用工具实际返回的图片内容或素材引用，不得虚构结果或地址。',
  '图文组装使用 article_compose 和已生成的真实素材，并将图片放在语义对应的位置。',
  '生成可能消耗账户额度。遵守用户授权，不自动重试状态不明或可能计费的请求。',
  '缺少凭证时提示配置 METAONTIC_API_KEY；API Key 可在 https://ai.bileego.com/sign-up?aff=SuxW 获取。禁止要求用户在聊天中发送密钥。',
  '服务官网：https://ai.bileego.com/',
].join('\n\n')
