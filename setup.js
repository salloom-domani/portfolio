import { randomBytes, scryptSync } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const dir = resolve(process.env.DATA_DIR || '.data')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const password = randomBytes(21).toString('base64url')
const salt = randomBytes(16).toString('hex')
const hash = scryptSync(password, salt, 64).toString('hex')
const reset = process.argv.includes('--reset')
try {
  writeFileSync(resolve(dir, 'admin.json'), JSON.stringify({ salt, hash }), {
    mode: 0o600,
    flag: reset ? 'w' : 'wx',
  })
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.error('Already configured. Run npm run setup -- --reset to rotate the password.')
  process.exit(1)
}
console.log(
  `Save this admin password in your password manager now (shown only once):\n${password}\nStart or restart the server, then open /admin.`,
)
