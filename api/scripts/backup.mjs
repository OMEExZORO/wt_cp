import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'
import pg from 'pg'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

const readEnv = () => {
  try {
    const lines = readFileSync(resolve(root, '.env'), 'utf8').split(/\r?\n/).filter((line) => /^[A-Z_]+=/.test(line))
    return Object.fromEntries(lines.map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).replace(/^["']|["']$/g, '')]))
  } catch {
    return {}
  }
}

const env = { ...readEnv(), ...process.env }
const secret = env.BACKUP_PASSPHRASE || env.ENCRYPTION_KEY
if (!secret) throw new Error('Set BACKUP_PASSPHRASE or ENCRYPTION_KEY.')

const seal = (plain) => {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', scryptSync(secret, salt, 32), iv)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([salt, iv, cipher.getAuthTag(), body])
}

const open = (sealed) => {
  const decipher = createDecipheriv('aes-256-gcm', scryptSync(secret, sealed.subarray(0, 16), 32), sealed.subarray(16, 28))
  decipher.setAuthTag(sealed.subarray(28, 44))
  return Buffer.concat([decipher.update(sealed.subarray(44)), decipher.final()])
}

const summary = (data) => Object.entries(data.tables).map(([name, rows]) => `${name}: ${rows.length}`).join(', ')

const [command, file] = process.argv.slice(2)

if (command === 'check') {
  const data = JSON.parse(gunzipSync(open(readFileSync(resolve(file)))).toString('utf8'))
  console.log(`Backup from ${data.taken_at} is readable.\n${summary(data)}`)
} else {
  const client = new pg.Client({ connectionString: env.DATABASE_URL.replace(/[?&]sslmode=[^&]*/, ''), ssl: { rejectUnauthorized: false } })
  await client.connect()
  const skip = ['http_sessions', 'rate_limits', 'login_attempts', 'remember_tokens', 'password_resets', 'email_verifications']
  const names = (await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")).rows
    .map((row) => row.table_name)
    .filter((name) => !skip.includes(name))
  const data = { taken_at: new Date().toISOString(), tables: {} }
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  for (const name of names) {
    data.tables[name] = (await client.query(`SELECT row_to_json(t) AS row FROM "${name}" t`)).rows.map((item) => item.row)
  }
  await client.query('COMMIT')
  await client.end()
  const folder = resolve(env.BACKUP_DIR || resolve(root, '..', 'backups'))
  mkdirSync(folder, { recursive: true })
  const target = resolve(folder, `diagnocare-${data.taken_at.slice(0, 19).replace(/[:T]/g, '-')}.json.gz.enc`)
  writeFileSync(target, seal(gzipSync(JSON.stringify(data))))
  console.log(`Saved ${target}\n${summary(data)}`)
}
