import fs from 'node:fs'
import path from 'node:path'
import { randomBytes, createHash, createCipheriv, createDecipheriv, hkdfSync } from 'node:crypto'
import { check, UserError } from './errors.mjs'
import { fresh, uid } from './profiles.mjs'
export * from './profiles.mjs'

export const digest = (value) => createHash('sha256').update(value).digest('hex')

export function createStore(folder, vault, trial) {
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  const keyPath = path.join(folder, vault ? 'master.protected' : 'master.key')
  let master
  if (!fs.existsSync(keyPath)) {
    const raw = randomBytes(32)
    fs.writeFileSync(keyPath, vault ? vault.encryptString(raw.toString('base64')) : raw, {
      mode: 0o600,
      flag: 'wx',
    })
  }
  const bytes = fs.readFileSync(keyPath)
  master = vault ? Buffer.from(vault.decryptString(bytes), 'base64') : bytes
  check(master.length === 32, '无法解锁本机密钥。')
  const filename = (owner) => path.join(folder, digest(owner) + '.bin')
  const derive = (owner) => hkdfSync('sha256', master, Buffer.from(owner), 'Aeris/v1', 32)
  function read(owner) {
    let cfg = fresh()
    if (fs.existsSync(filename(owner))) {
      try {
        const bytes = fs.readFileSync(filename(owner))
        const decipher = createDecipheriv('aes-256-gcm', derive(owner), bytes.subarray(0, 12))
        decipher.setAuthTag(bytes.subarray(12, 28))
        cfg = JSON.parse(
          Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'),
        )
      } catch {
        throw new UserError('无法解密配置。请检查数据目录和本机密钥。', 500)
      }
    } else if (trial) cfg.active = 'trial'
    if (trial) cfg.profiles.unshift({ ...trial, internal: true, id: 'trial', requiresKey: false, key: '' })
    if (!cfg.profiles.some((p) => p.id === cfg.active)) cfg.active = cfg.profiles[0]?.id
    return cfg
  }
  function write(owner, cfg) {
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', derive(owner), nonce)
    const data = JSON.stringify({ ...cfg, profiles: cfg.profiles.filter((p) => !p.internal) })
    const body = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()])
    const file = filename(owner)
    const tmp = file + '.' + uid()
    fs.writeFileSync(tmp, Buffer.concat([nonce, cipher.getAuthTag(), body]), { mode: 0o600 })
    fs.renameSync(tmp, file)
  }
  return {
    read,
    write,
    clear: (owner) => {
      if (fs.existsSync(filename(owner))) fs.unlinkSync(filename(owner))
    },
  }
}
