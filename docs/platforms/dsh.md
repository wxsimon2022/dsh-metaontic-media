# DSH 接入规划

插件标识为 `dsh-metaontic-media`，适配包为 `dsh-metaontic-media`。现有入口仅用于本地测试。真实插件能力和安装方式均待验证。

先查证官方生命周期与配置接口，再由 bootstrap 组装依赖，adapters 映射宿主能力。agents 和 tools 负责注册，ui 和 locale 处理展示与语言。公共业务、工具执行、提示词正文和 API 请求留在公共模块。

后续在隔离环境验证启动、配置隔离、注册、调用和卸载，分别记录模拟与真实结果。

## 独立交付规划

完整 npm 运行产物放入 `dist/dsh/`，最终 tgz 放入 `releases/{version}/dsh/`。构建、打包及清理只作用于 DSH 构建目录，不删除版本历史。命令和正式发布步骤见[构建规范](../build.md)与[发布手册](../release.md)。

当前导出 createDshApp，接收项目自定义的 DshHost 能力，含 logger、storage，可选 credentials、readConfig 和 dispose。该接口用于依赖注入，未验证官方 SDK。

## 单密钥设置

浏览器入口通过 plugins.bundle.config 插槽提供 MetaOntic Media 设置页。宿主通过受保护的同源路由检查 owner 身份，调用 credentials.describe、set、resolve。只显示保存状态，显隐只影响新输入。测试优先用草稿，留空时在宿主端解析已保存密钥。重新创建应用时可传入宿主 credentials 读取最新值。仅对固定服务的模型列表执行 GET，超时 10 秒，不自动重试或跟随重定向。已做本地模拟验证，未确认真实宿主和在线服务。

## 付费图片工具审批

插件在宿主 `tools/pre-execute` 事件中检查图片工具调用，在宿主放行后对可能计费的操作返回 `ask`，由 `ctx.approval` 经 `dsh-client-ui-approval` 显示确认弹窗。覆盖 `image_generate`、默认 `image_edit`，以及 `image_task_submit` 的 `preview` 和 `final` 两阶段；本地 `image_edit` 的 `resize`、`compress` 与只读、排版、历史、交付工具不弹窗。用户拒绝后工具不会执行；会话审批策略为 `never` 时宿主按策略拒绝付费调用。公共操作判定位于 `packages/tools`，宿主文案和事件接入位于 `apps/dsh/src/adapters/approval.ts`。本地单测已验证分类与监听，真实 DSH 客户端弹窗待实测。

## 交互式选择

DSH 默认预设提供宿主工具 `ask_user_question`。自媒体助手与图片设计师两个预设共用公共提示词，在需要用户在有限方案中选择时优先调用该工具，集中询问缺失比例/风格/规格、方案与预览授权、构图确认、2K 高清授权、视频参数/脚本/首帧、历史或目标版本、模型和备用服务等事项，并按真实 Schema 填写问题与选项；工具不可用、失败或被关闭时回退为文字选项。交互选择不替代上述 `ctx.approval` 付费审批，提示词也不通过平台名称分支；实际 DSH 客户端是否展示选择卡仍需单独验收。
