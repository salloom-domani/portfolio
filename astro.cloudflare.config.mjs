import { defineConfig } from 'astro/config'
import cloudflare from '@astrojs/cloudflare'
import { workerAssets, publicDir, outDir } from './cloudflare/assets.js'

export default defineConfig({
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough', prerenderEnvironment: 'node' }),
  // Lab Studio manages its own sessions in the same Durable Object as the room.
  session: false,
  integrations: [workerAssets],
  publicDir,
  outDir,
  devToolbar: { enabled: false },
})
