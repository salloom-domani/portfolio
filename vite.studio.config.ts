import { defineConfig } from 'vite'

// This single private entry is deliberately outside Astro's public asset graph.
export default defineConfig({
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'dist/studio',
    lib: {
      entry: 'src/studio/Editor.tsx',
      formats: ['es'],
      fileName: () => 'editor.js',
    },
  },
})
