import { DurableObject } from 'cloudflare:workers'
import { createApp } from 'astro/app/entrypoint'
import { createLab, headers } from '../server/application.js'
import { roomStorage } from './storage.js'
// Inline as server-only strings, never as files in the static asset directory.
import editor from '../dist/studio/editor.js?raw'
import editorStyle from '../admin/editor.css?raw'
import creatorStyle from '../admin/creator.css?raw'

const app = createApp()
const files = {
  '/admin/editor.js': editor,
  '/admin/editor.css': editorStyle,
  '/admin/creator.css': creatorStyle,
}

// A missing or misconfigured secret disables login, not the public lab.
function owner(secret) {
  if (!secret) return null
  try {
    const { salt, hash } = JSON.parse(secret)
    if (/^[0-9a-f]{32}$/.test(salt) && /^[0-9a-f]{128}$/.test(hash)) return { salt, hash }
  } catch {
    // Never log a parsing exception that could contain secret material.
  }
  console.error('LAB_ADMIN must contain the JSON produced by setup.js.')
  return null
}

export class Lab extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const admin = owner(env.LAB_ADMIN)
    this.handle = createLab({ admin, ...roomStorage(ctx.storage) })
  }

  async fetch(request) {
    const url = new URL(request.url)
    const response = await this.handle({
      method: request.method,
      path: url.pathname,
      headers: request.headers,
      body: request.body,
      ip: request.headers.get('CF-Connecting-IP') || 'unknown',
      origin: this.env.ORIGIN || url.origin,
      page: (locals) => app.render(request, { locals }),
      privateAsset: (path) =>
        new Response(files[path], {
          headers: { 'Content-Type': path.endsWith('.js') ? 'text/javascript' : 'text/css' },
        }),
    })
    const result = new Response(response.body, response)
    for (const [name, value] of Object.entries(headers)) result.headers.set(name, value)
    return result
  }
}

export default {
  fetch(request, _env, ctx) {
    const url = new URL(request.url)
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
      url.protocol = 'https:'
      return Response.redirect(url, 308)
    }
    // Cloudflare serves only our allowlisted static assets before this point.
    // All dynamic requests share one owner, one revision and one transaction log.
    return ctx.exports.Lab.getByName('portfolio').fetch(request)
  },
}
