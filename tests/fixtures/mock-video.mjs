// Mock MP4 container, not a playable clip: tests verify bytes and structural checks only.
function box(type, ...payload) {
  const data = Buffer.concat(payload)
  const header = Buffer.alloc(8)
  header.writeUInt32BE(data.length + 8)
  header.write(type, 4, 'ascii')
  return Buffer.concat([header, data])
}
export const mockVideo = Buffer.concat([
  box('ftyp', Buffer.from('isom'), Buffer.alloc(4)),
  box(
    'moov',
    box('trak', box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from('vide')))),
  ),
  box('mdat', Buffer.from([1, 2, 3, 4])),
])
