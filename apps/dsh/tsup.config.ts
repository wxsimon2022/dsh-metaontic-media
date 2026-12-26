export default {
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  dts: false,
  minifyWhitespace: true,
  splitting: false,
  loader: { '.md': 'text', '.svg': 'text', '.json': 'json' },
  noExternal: [
    /^@metaontic\//,
    'zod',
    'fast-png',
    'fflate',
    'jpeg-js',
    'iobuffer',
    'pako',
  ],
}
