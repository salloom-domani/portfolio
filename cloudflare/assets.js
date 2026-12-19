import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { assets } from '../server/assets.js'

export const publicDir = './dist/worker-assets'
export const outDir = './dist/cloudflare'

// Stage only allowlisted files, then check the final output too: Cloudflare
// serves static files before the Worker has a chance to authenticate anyone.
export const workerAssets = {
  name: 'lab-public-assets',
  hooks: {
    'astro:build:start'() {
      rmSync(publicDir, { recursive: true, force: true })
      for (const [path, file] of assets) {
        mkdirSync(dirname(publicDir + path), { recursive: true })
        copyFileSync(file, publicDir + path)
      }
      writeFileSync(
        publicDir + '/_headers',
        `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Cache-Control: public, max-age=0, must-revalidate
  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'
`,
      )
    },
    'astro:build:done'() {
      // The Vite adapter writes a preview-only copy. Wrangler dev already
      // reads the root file, so keep local credentials out of build artifacts.
      rmSync(outDir + '/server/.dev.vars', { force: true })
      const files = readdirSync(outDir + '/client', { recursive: true }).map((name) =>
        name.replaceAll('\\', '/'),
      )
      for (const path of files) {
        if (!assets.has('/' + path) && !['fonts', '_headers', '.assetsignore'].includes(path))
          throw Error(`Unexpected public Cloudflare asset: ${path}`)
      }
      for (const path of assets.keys()) {
        if (!files.includes(path.slice(1))) throw Error(`Missing public Cloudflare asset: ${path}`)
      }
    },
  },
}
