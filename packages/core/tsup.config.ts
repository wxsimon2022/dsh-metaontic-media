export default {
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  dts: true,
  noExternal: [/^@resvg\//],
  loader: { '.wasm': 'binary', '.md': 'text', '.svg': 'text', '.json': 'json' },
}
