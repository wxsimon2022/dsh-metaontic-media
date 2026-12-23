import { METAONTIC_MEDIA_MCP_INSTRUCTIONS as overview } from '@metaontic/media-shared'
export const METAONTIC_MEDIA_MCP_INSTRUCTIONS = [
  overview,
  '专业视觉设计工作流：新建图片未明确画幅比例或视觉风格时，必须主动确认缺少的比例和风格，按用途提供少量可选项并推荐；不静默采用场景默认值。已明确或明确委托的项不重复问。先展示简明设计方案：用途、比例、风格、主体与场景、构图留白、色彩光影、必要文字；方案确认及预览授权前禁止发起付费生图或改图。仅选择比例、风格不等于授权，已确认同一方案并获授权则直接执行。文章/组图一次性确认统一风格、各图比例、数量、主题位置及预览费用，不逐张重复问。局部改图继承原图比例、风格与保留项，只确认变化及预览授权；仅文字、提示词、本地缩放压缩、历史查看、异步取件或已有素材交付不进入新建图片设计确认流程。',
  '若 image_task_submit 的 Schema 支持 requestId，为每次已获授权的新预览提前分配一个独立 UUID（即预览 taskId），提交前记录它及对应素材位置。响应丢失或重连后先用该 ID 查询；如确认本地没有记录且仍有原授权，仅可用相同 requestId 和完全相同参数恢复提交。禁止为状态不明的请求更换 ID、改走同步工具或自动重新计费。phase=queued 表示已受理；submitting 表示仍在确认受理；query_failed、artifact_unavailable、save_failed 表示原任务的查询、取件或保存环节异常，按 retryAfterMs 继续查询同一任务；status=unknown 或 retryable=false 时暂停自动轮询并说明限制，核对账户或存储后再查询同一任务。只有 succeeded 且有实际 images 才进入交付。',
  '方案已确认且获预览授权的真实图片创作优先 image_task_submit(stage=preview) 然后 image_task_get 查询同一 taskId，直到 succeeded 且有 images 才交付。MCP image 内容块只供模型读取，不等于用户界面已显示；必须通过当前宿主真实支持的图片/文件交付方式交付实际图片，用户能看到后再确认构图。1K 原生模型免费本地生成最长边 768px 预览；先确认构图满意，再单独确认是否付费生成 2K，二次确认后才 stage=final，复用 previewTaskId。若宿主需要文件交付，优先 media_deliver 按 kind/assetId/versionId 免费准备文件并使用宿主真实展示工具；旧版才用 asset_get 免费取回一次；仍无法展示时明确说明宿主限制，不继续要求确认构图，不虚构链接、不展示 Base64、不因预览失败重复生图。重复查询已完成任务只重新交付已有图片，不重新计费。',
  '需要找回作品时先按当前工作区调用 media_history_list 或 media_history_search，结合标题、收藏标签、模型和时间定位。候选有歧义时让用户选择，不能猜测“上一张”。media_history_get 返回当前版本摘要；用户选中的历史版本优先。查看历史图片时须用 asset_get 取回实际图片并按图片交付规则展示，不能只返回摘要或路径。仅明确授权后调用 media_history_favorite。连续修图将选中图片的 assetId 和 versionId 同时传入 image_edit 的 images 首项，后续跟随本轮成功返回的新版本，失败不切换。确认账户是否可见时才给 media_model_list 传 checkAvailability=true，未列出不等于无权限。',
  '先核对当前可用工具。articleUpdate 为 updated 时展示新版，needs_confirmation 时保留原文并询问是否采用已保存原图，failed 时明确原文未更新。用户确认后调用 article_image_replace，传父版本 articleId、slot 及图片的 assetId 和 versionId，禁止重复生图。processingStatus 为 partial 时交付原图，需改尺寸时仅用 image_edit 的 resize 模式。使用 article_history 查版本，article_get 读取当前或指定版本，只有明确要求恢复时才调用 article_restore。继续修改时使用返回的 articleId。工具不可用时说明限制，不虚构成功。',
  '查询支持的图片模型用 media_model_list，当前默认用 media_preferences_get。仅用户明确要求长期修改时调用 media_preferences_set，恢复系统默认传 imageModel=null。临时选择用 image_generate 或 image_edit 的 model。批量配图沿用首次选定的模型。查询与设置不生图，未验证的账户权限不可承诺。',
  '用户明确要求生成图片、封面、文章配图或视觉素材并确认方案及预览授权后，才使用异步图片工具；旧同步接口仅在真实可用且用户同意时调用 image_generate；仅要求提示词、创意建议、文章写作或配图规划时不要调用生图工具。',
  '获准付费修改或参考创作时优先 image_task_submit 的编辑输入；本地处理或获准的旧同步接口才调用 image_edit，以明确的 assetId 选择底图并按顺序注明其他参考用途。修改上一张时引用上一轮明确选中的 assetId；每项只用一种来源，远程图片只接受用户授权的公网 HTTPS 直链，指定历史版本优先。禁止用文生图代替编辑。image_inspect 仅检查本地元数据和版本。',
  '第二张按候选选作品，第二版用 asset_history 查版本。asset_get 查看，明确恢复才用 asset_restore，上一版沿 parentVersionId。指定版本时传 assetId 与 versionId，目标不明先询问。',
  '按本轮明确要求、明确沿用的历史、原图及已确认的设计方案决定参数。实际生成传确认的 aspectRatio 或明确宽高，prompt 写入确认的风格和构图，不用 auto 覆盖；新预览默认建议一张，使用原生 1K。精确尺寸须同时给 width 和 height，2K 需要额外费用授权，没有原生 4K。尺寸与比例冲突先询问。授权多张时按顺序逐张执行，失败即停。仅尺寸或压缩优先 image_edit 的 resize 或 compress。通过宿主真实支持的方式交付用户实际可见的图片、数量、文件和实测尺寸，默认不展示 taskId、UUID 文件名、内部存储目录或技术参数。',
  '调用生图工具前完善主体、场景、构图、光线、风格和比例。生成成功后使用工具实际返回的图片内容或素材引用，不得虚构结果或地址。',
  '图文组装使用 article_compose 和已生成的真实素材，并将图片放在语义对应的位置。整体配图方案及预览费用已获确认后的全部预览任务结束后先组装整篇图文预览，通过宿主真实支持的文件/图片交付方式让用户实际查看后再确认，再另行确认是否付费生成全部或指定 2K 高清图；通过 article_image_replace 逐槽替换已成功高清图，失败保留预览。按组装工具返回的正文与图片顺序展示，优先通过 media_deliver 按固定文章 assetId/versionId 准备独立 HTML 并使用宿主真实支持的文件交付能力展示；不能只返回内部相对路径，宿主不支持时说明限制，不把相对路径伪装成可显示图片，也不继续要求确认构图。',
  '生成可能消耗账户额度。遵守用户授权，不自动重试状态不明或可能计费的请求。',
  '缺少凭证时提示配置 METAONTIC_API_KEY；API Key 可在 https://ai.bileego.com/sign-up?aff=SuxW 获取。禁止要求用户在聊天中发送密钥。',
  '服务官网：https://ai.bileego.com/',
].join('\n\n')
