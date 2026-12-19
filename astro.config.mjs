import { defineConfig } from 'astro/config'
import node from '@astrojs/node'

// Node routes requests and supplies filtered locals before Astro renders.
// Static files are served only by server.js's explicit asset lists.
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'middleware' }),
  publicDir: './static',
  devToolbar: { enabled: false },
})
