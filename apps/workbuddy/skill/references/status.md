# 健康检查状态

- `runtimeStatus: ready` 表示运行时已加载本地凭证，未向远端验证。
- `runtimeStatus: unconfigured` 和 `configured: false` 表示未配置凭证，健康检查仍可执行。
- `INVALID_CONFIG` 表示本地配置格式无效。检查脚本进程的环境变量设置，勿分享其值。
