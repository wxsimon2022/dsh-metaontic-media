# DSH 接入规划

插件标识为 `dsh-metaontic-media`，适配包为 `dsh-metaontic-media`。现有入口仅用于本地测试。真实插件能力和安装方式均待验证。

先查证官方生命周期与配置接口，再由 bootstrap 组装依赖，adapters 映射宿主能力。agents 和 tools 负责注册，ui 和 locale 处理展示与语言。公共业务、工具执行、提示词正文和 API 请求留在公共模块。

后续在隔离环境验证启动、配置隔离、注册、调用和卸载，分别记录模拟与真实结果。

## 独立交付规划

完整 npm 运行产物放入 `dist/dsh/`，最终 tgz 放入 `releases/{version}/dsh/`。构建、打包及清理只作用于 DSH 构建目录，不删除版本历史。命令和正式发布步骤见[构建规范](../build.md)与[发布手册](../release.md)。

当前导出 createDshApp，接收项目自定义的 DshHost 能力，含 logger、storage，可选 credentials、readConfig 和 dispose。该接口用于依赖注入，未验证官方 SDK。

## 单密钥设置

浏览器入口通过 plugins.bundle.config 插槽提供 MetaOntic Media 设置页。宿主通过受保护的同源路由检查 owner 身份，调用 credentials.describe、set、resolve。只显示保存状态，显隐只影响新输入。测试优先用草稿，留空时在宿主端解析已保存密钥。重新创建应用时可传入宿主 credentials 读取最新值。仅对固定服务的模型列表执行 GET，超时 10 秒，不自动重试或跟随重定向。已做本地模拟验证，未确认真实宿主和在线服务。
