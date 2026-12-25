import { randomUUID } from 'node:crypto'
import { join, basename } from 'node:path'
import { lstat, mkdir, open, writeFile, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { wordDocument, type TeachingDocument } from './word.js'

import { assemble } from './deck.js'
import { boardPng } from './board.js'
import type { TeachingDeck } from '@metaontic/media-tools'

export function lessonFiles(
  dir: string,
  render: (lines: string[]) => Promise<Uint8Array> = boardPng,
) {
  async function write(ext: string, content: string | Uint8Array) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const file = join(dir, randomUUID() + ext)
    await writeFile(file, content, { flag: 'wx', mode: 0o600 })
    return file
  }
  async function load(id: string, ext = '.json') {
    try {
      if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
        throw Error()
      const path = join(dir, id + ext)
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
  }
  return {
    save: (json: string) => write('.json', json),
    async word(data: TeachingDocument) {
      const bytes = wordDocument(data)
      const path = await write('.docx', bytes)
      if (!(await readFile(path)).equals(bytes)) throw Error('WORD_EXPORT')
      return path
    },
    load,
    loadDeck: (id: string) => load(id, '.deck.json'),
    async exportDeck(deck: TeachingDeck) {
      const { parts, missing } = await assemble(deck, render)
      const files: Record<string, string> = {}
      for (const [name, bytes] of Object.entries(parts)) {
        const path = await write(name.slice(name.lastIndexOf('.')), bytes)
        if (!(await readFile(path)).equals(bytes)) throw Error('DECK_EXPORT')
        files[name] = path
      }
      const source = await write('.deck.json', JSON.stringify(deck))
      return {
        deckId: basename(source, '.deck.json'),
        style: deck.style,
        pages: deck.pages.length,
        minutes: deck.pages.reduce((n, p) => n + p.minutes, 0),
        files,
        missing,
        complete: !missing.length,
      }
    },
  }
}
