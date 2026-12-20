#!/usr/bin/env node
// Updates the Forza! server (database, server functions, sign-in settings) without Forza! Coach:
// the same steps as Setup → Update the server, for the "Update the server" GitHub workflow or any
// computer with Node.js. Needs only the Supabase access token; it never prints a key.
//
//   SUPABASE_ACCESS_TOKEN=sbp_… node update-server.mjs <project-ref> [--app-url URL]
import { install, Management } from './lib/project.mjs'

const DEFAULT_APP_URL = 'https://gabripo.github.io/forza/'
const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)
const ref = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--app-url')
const token = process.env.SUPABASE_ACCESS_TOKEN?.trim()

if (!ref || !/^[a-z0-9]{20}$/.test(ref)) {
  console.error('Usage: SUPABASE_ACCESS_TOKEN=… node update-server.mjs <project-ref> [--app-url URL]')
  process.exit(2)
}
if (!token) {
  console.error('SUPABASE_ACCESS_TOKEN is missing: make one at https://supabase.com/dashboard/account/tokens')
  process.exit(2)
}

const appUrl = String(option('--app-url') || DEFAULT_APP_URL).replace(/\/?$/, '/')
try {
  // The keys install() returns stay in memory: nothing here writes or prints them.
  const r = await install(new Management(token), ref, { appUrl, onStep: (s) => console.log(`• ${s}`) })
  console.log(r.applied.length ? `Database updated: ${r.applied.join(', ')}` : 'Database already up to date')
  console.log('The server is up to date')
} catch (e) {
  console.error(`Update failed: ${e.message}`)
  process.exit(1)
}
