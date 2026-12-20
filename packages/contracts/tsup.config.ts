export default {
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  dts: true,
  loader: { '.md': 'text', '.svg': 'text', '.json': 'json' },
}
