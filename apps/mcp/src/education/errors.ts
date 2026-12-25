// 只返回固定提示，避免将浏览器异常里的路径、地址或登录信息带入对话。
const messages = {
  WORD_EXPORT: 'Word 文件校验失败，请检查本机存储权限或导出可复制正文。',
  SESSION_EXISTS: '已有课堂记录，请先导出并关闭当前会话。',
  INVALID_SNAPSHOT: '无法读取该课堂快照，请使用本机未结束的有效 JSON 记录。',
  BEFORE_CHECKPOINT:
    '播放进度早于记录位置，请将同一课时定位到已保存的时间点后重试。',
  LOGIN_MODE: '请先导出并关闭原会话，再更改是否保留登录。',
  PROFILE_BUSY: '专用登录目录不可用，请检查权限或先关闭已有的教育浏览器。',

  CHROME_MISSING: '请安装桌面版 Google Chrome，完成后重新检查。',
  CHROME_START_FAILED:
    'Chrome 启动失败，请在有桌面环境的本机运行并检查启动权限。',
  LOGIN_OR_REDIRECT:
    '当前页面可能需要登录或已跳转，请在专用窗口自行登录并返回外研教师平台。',
  SELECT_LESSON: '请先打开课程详情并选择课时。',
  NO_VIDEO: '未找到可见播放器，请选课并播放，或提供授权字幕。',
  LESSON_CHANGED: '播放器或课时已变更，请先导出原记录。',
  NO_SESSION: '还没有课堂记录，请先选择课时并授权采样。',
  BROWSER_CLOSED: '请先打开外研教师平台。',
  BUSY: '请等待上一次操作结束。',
  UNKNOWN_TOOL: '未找到该工具，请检查连接器版本。',
  INVALID_INPUT: '请检查参数及本次课堂授权。',
  FAILED: '操作未完成，请检查页面、网络或文件权限。可改用授权附件。',
}
export function failure(error: unknown) {
  const code =
    error instanceof Error && Object.hasOwn(messages, error.message)
      ? (error.message as keyof typeof messages)
      : 'FAILED'
  return JSON.stringify({ code, message: messages[code] })
}
