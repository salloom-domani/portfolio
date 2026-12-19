import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'jev-lab-studio',
    entrypoint: './cloudflare/worker.js',
    compatibilityDate: '2026-09-23',
    previewUrls: false,
    env: { LAB_ADMIN: bindings.secret() },
    // Keep the original class and backend so deployments retain the same namespace.
    exports: { Lab: exports.durableObject({ storage: 'sqlite' }) },
  },
})
