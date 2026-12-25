// 只返回固定提示，避免将浏览器异常里的路径、地址或登录信息带入对话。
const messages = {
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
