// 字体只从固定的系统位置读取，工具参数不能提供路径或字体文件。
export function designFont(
  os: string,
  read: (file: string) => Promise<Uint8Array>,
) {
  const choices: Record<string, Record<'sans' | 'serif', [string, string]>> = {
    darwin: {
      sans: ['/System/Library/Fonts/STHeiti Medium.ttc', 'Heiti SC'],
      serif: ['/System/Library/Fonts/Supplemental/Songti.ttc', 'Songti SC'],
    },
    win32: {
      sans: ['C:/Windows/Fonts/msyh.ttc', 'Microsoft YaHei'],
      serif: ['C:/Windows/Fonts/simsun.ttc', 'SimSun'],
    },
    linux: {
      sans: [
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
        'Noto Sans CJK SC',
      ],
      serif: [
        '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc',
        'Noto Serif CJK SC',
      ],
    },
  }
  return async (family: 'sans' | 'serif') => {
    const entry = choices[os]?.[family]
    if (!entry) return
    const [file, name] = entry
    const bytes = await read(file).catch(() => undefined)
    if (bytes && bytes.length <= 96 * 1024 * 1024) return { name, bytes }
  }
}
