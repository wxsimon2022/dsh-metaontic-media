import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { lstat, mkdir, open, writeFile, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { wordDocument, type TeachingDocument } from './word.js'

export function lessonFiles(dir: string) {
  async function write(ext: string, content: string | Uint8Array) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const file = join(dir, randomUUID() + ext)
    await writeFile(file, content, { flag: 'wx', mode: 0o600 })
    return file
  }
  return {
    save: (json: string) => write('.json', json),
    async word(data: TeachingDocument) {
      const bytes = wordDocument(data)
      const path = await write('.docx', bytes)
      if (!(await readFile(path)).equals(bytes)) throw Error('WORD_EXPORT')
      return path
    },
    async load(id: string) {
      try {
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
          throw Error()
        const path = join(dir, id + '.json')
        if (!(await lstat(path)).isFile()) throw Error()
        const file = await open(
          path,
          constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
        )
        try {
          const info = await file.stat()
          if (!info.isFile() || info.size > 48 * 1024 * 1024) throw Error()
          return JSON.parse(await file.readFile('utf8')) as unknown
        } finally {
          await file.close()
        }
      } catch {
        throw Error('INVALID_SNAPSHOT')
      }
    },
  }
}
