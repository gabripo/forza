// A family member's Forza! app, as they see and use it, in the coach's own browser.
//
// A browser keeps one sign-in per site address (its storage is per origin: scheme, host and port). Opened at the
// app's usual address, a person's sign-in would replace the coach's own Forza! there. So each person gets a port
// of their own on this computer (http://127.0.0.1:4601/forza/, …), always the same one, where Coach hands out the
// app's files fetched from where the app is published: a separate place for each person, whose sign-in stays.
import { createServer } from 'node:http'

export const FIRST_PORT = 4600
const LAST_PORT = 4699
const PASSED = ['content-type', 'cache-control']

/** Where the app's files come from ("https://gabripo.github.io") and the folder it lives in ("/forza/"). */
export function appTarget(appUrl) {
  const u = new URL(appUrl)
  return { origin: u.origin, path: u.pathname.replace(/\/?$/, '/') }
}

/**
 * A server that only hands out the app's files (read-only, nothing of Coach's), for requests addressed to this
 * computer by name or number (DNS-rebinding protection, as for Coach itself).
 */
export function appProxy(appUrl, fetchImpl = fetch) {
  return createServer(async (req, res) => {
    const host = (req.headers.host ?? '').split(':')[0]
    if (host !== '127.0.0.1' && host !== 'localhost') return void res.writeHead(403).end()
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end()
    const { origin, path } = appTarget(appUrl())
    const u = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (!u.pathname.startsWith(path)) return void res.writeHead(302, { location: path }).end()
    try {
      const r = await fetchImpl(`${origin}${u.pathname}${u.search}`, { method: req.method, redirect: 'manual' })
      const headers = { 'x-content-type-options': 'nosniff' }
      for (const k of PASSED) if (r.headers.get(k)) headers[k] = r.headers.get(k)
      // A redirect of the published app ("/forza" → "/forza/") stays on this address.
      const to = r.headers.get('location')
      if (to) headers.location = to.startsWith(origin) ? to.slice(origin.length) : to
      res.writeHead(r.status, headers)
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await r.arrayBuffer()))
    } catch {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }).end('Forza! could not be reached: check the internet connection.')
    }
  })
}

/** Listens on `wanted` (the person's port so far) or the first free port of the range not given to someone else. */
export async function listenOnPort(server, wanted, taken) {
  const candidates = [...(wanted ? [wanted] : []), ...Array.from({ length: LAST_PORT - FIRST_PORT }, (_, i) => FIRST_PORT + 1 + i).filter((p) => p !== wanted && !taken.has(p))]
  for (const port of candidates) {
    const ok = await new Promise((resolve) => {
      const fail = () => resolve(false)
      server.once('error', fail)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', fail)
        resolve(true)
      })
    })
    if (ok) return port
  }
  throw Object.assign(new Error(`No free port between ${FIRST_PORT} and ${LAST_PORT} on this computer`), { status: 409 })
}
