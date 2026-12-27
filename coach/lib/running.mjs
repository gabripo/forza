// One Coach per computer: finds the one already running, and tells whether it is from before an update (the files on
// disk are new, but a program keeps the code it started with).
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** A fingerprint of Coach's own files, as they are on disk now. */
export async function codeOnDisk(root = ROOT) {
  const hash = createHash('sha256')
  for (const dir of ['coach', 'coach/lib', 'coach/public', 'shared']) {
    const files = (await readdir(join(root, dir), { withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name).sort()
    for (const name of files) hash.update(`${dir}/${name}\0`).update(await readFile(join(root, dir, name)))
  }
  return hash.digest('hex').slice(0, 12)
}

/** The Coach already running, from the file it left: { pid, port, token, status }, or null. */
export async function findRunning(file) {
  try {
    const other = JSON.parse(await readFile(file, 'utf8'))
    process.kill(other.pid, 0)
    const res = await fetch(`http://127.0.0.1:${other.port}/api/status`, { headers: { authorization: `Bearer ${other.token}` }, signal: AbortSignal.timeout(10_000) })
    return res.ok ? { ...other, status: await res.json() } : null
  } catch {
    return null
  }
}

/** Asks it to stop; true once it is gone. */
export async function stopRunning(pid, waitMs = 5000) {
  const gone = () => {
    try {
      process.kill(pid, 0)
      return false
    } catch {
      return true
    }
  }
  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    return gone()
  }
  for (const end = Date.now() + waitMs; Date.now() < end; ) {
    if (gone()) return true
    await new Promise((r) => setTimeout(r, 100))
  }
  return gone()
}
