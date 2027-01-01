export default {
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  dts: false,
  splitting: false,
  bundle: true,
  loader: { '.wasm': 'binary' },
  minifyWhitespace: true,
  noExternal: [/.*/],
  banner: { js: '#!/usr/bin/env node' },
}
