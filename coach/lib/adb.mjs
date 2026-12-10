// A small Android Debug Bridge (ADB) client: finds or downloads Google's `adb`, reads the
// screen's layout (uiautomator) and pixels (screencap), and taps or swipes.
// Coordinates in the callers are written for a 1080×2400, 420 dpi phone (Pixel 7) and scaled
// here to the connected phone, so the same steps work on other screen sizes.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chmod, mkdir, rm, writeFile } from 'node:fs/promises'
import { homedir, platform } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { PNG } from 'pngjs'
import { configDir } from './secrets.mjs'

const exec = promisify(execFile)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const EXE = platform() === 'win32' ? 'adb.exe' : 'adb'

function candidates() {
  const home = homedir()
  const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean)
  if (platform() === 'darwin') sdk.push(join(home, 'Library', 'Android', 'sdk'))
  if (platform() === 'win32') sdk.push(join(process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Android', 'Sdk'))
  if (platform() === 'linux') sdk.push(join(home, 'Android', 'Sdk'))
  return [join(configDir(), 'platform-tools', EXE), ...sdk.map((d) => join(d, 'platform-tools', EXE))]
}

/** Path of an `adb` program: on the PATH, in an Android SDK, or downloaded earlier by Coach. */
export async function findAdb() {
  try {
    await exec(EXE, ['version'])
    return EXE
  } catch {
    return candidates().find((p) => existsSync(p)) ?? null
  }
}

/** Downloads Google's official platform-tools (about 15 MB) into Coach's folder. */
export async function downloadAdb(onLog = () => {}) {
  const os = platform() === 'win32' ? 'windows' : platform() === 'darwin' ? 'darwin' : 'linux'
  const url = `https://dl.google.com/android/repository/platform-tools-latest-${os}.zip`
  onLog(`Downloading ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  const zip = join(configDir(), 'platform-tools.zip')
  await mkdir(configDir(), { recursive: true })
  await writeFile(zip, Buffer.from(await res.arrayBuffer()))
  await rm(join(configDir(), 'platform-tools'), { recursive: true, force: true })
  // Every supported system ships a zip extractor: tar on macOS/Windows 10+, unzip on Linux.
  if (platform() === 'linux') await exec('unzip', ['-q', '-o', zip, '-d', configDir()])
  else await exec('tar', ['-xf', zip, '-C', configDir()])
  await rm(zip, { force: true })
  const adb = join(configDir(), 'platform-tools', EXE)
  if (platform() !== 'win32') await chmod(adb, 0o755)
  return adb
}

export class Device {
  constructor(adb, serial = null) {
    this.adb = adb
    this.serial = serial
    this.width = 1080
    this.height = 2400
    this.density = 420
  }

  async run(args, { timeout = 25000, binary = false } = {}) {
    try {
      const { stdout } = await exec(this.adb, [...(this.serial ? ['-s', this.serial] : []), ...args], {
        timeout,
        encoding: binary ? 'buffer' : 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      })
      return stdout
    } catch (e) {
      if (e.killed) return binary ? Buffer.alloc(0) : ''
      throw e
    }
  }

  shell = (...args) => this.run(['shell', ...args])

  /** Connected phones: [{ serial, state, model }]. state "unauthorized" = accept the prompt on the phone. */
  static async list(adb) {
    const { stdout } = await exec(adb, ['devices', '-l'])
    return stdout
      .split('\n')
      .slice(1)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [serial, state] = l.split(/\s+/)
        return { serial, state, model: (l.match(/model:(\S+)/)?.[1] ?? '').replaceAll('_', ' ') }
      })
  }

  async init() {
    const size = (await this.shell('wm', 'size')).match(/(\d+)x(\d+)\s*$/m)
    if (size) [this.width, this.height] = [Number(size[1]), Number(size[2])]
    const dpi = (await this.shell('wm', 'density')).match(/(\d+)\s*$/m)
    if (dpi) this.density = Number(dpi[1])
    return this
  }

  // Reference layout (Pixel 7) → this phone. Layouts scale with density from the top, the bottom
  // and the left/right edges; full-width rows are centred.
  get k() {
    return this.density / 420
  }
  cx = () => Math.round(this.width / 2)
  left = (px) => Math.round(px * this.k)
  right = (px) => Math.round(this.width - (1080 - px) * this.k)
  top = (px) => Math.round(px * this.k)
  bottom = (px) => Math.round(this.height - (2400 - px) * this.k)

  async tap(x, y, wait = 1200) {
    await this.shell('input', 'tap', String(Math.round(x)), String(Math.round(y)))
    await sleep(wait)
  }

  async swipe(x1, y1, x2, y2, ms = 1400, wait = 1200) {
    await this.shell('input', 'swipe', ...[x1, y1, x2, y2, ms].map((v) => String(Math.round(v))))
    await sleep(wait)
  }

  /** Restarts an app (like swiping it away and opening it again), so it opens on its home screen. */
  async launch(pkg) {
    await this.shell('am', 'force-stop', pkg)
    await sleep(1000)
    await this.shell('monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1')
  }

  async back(wait = 1500) {
    await this.shell('input', 'keyevent', 'KEYCODE_BACK')
    await sleep(wait)
  }

  /**
   * Visible texts with their position: [{ x, y, top, bottom, label, click }].
   *
   * uiautomator waits for the screen to be still before reading it. Some phones (or apps) never are: then it says
   * "could not get idle state" or never answers, and a reader left hanging on the phone blocks the next one (so
   * it is stopped before trying again). After two failures Coach reads through the Forza! Health helper's
   * accessibility service instead, when it is installed and on (it has no such limit), for the rest of the run;
   * otherwise it turns the phone's animations off (restoreAnimations puts them back) and tries again. Some phones
   * also refuse the shared storage, so the file is written in /data/local/tmp after a failure there.
   */
  async dump() {
    if (this.viaHelper) {
      const nodes = await this.helperDump()
      if (nodes) return nodes
    }
    let last = ''
    for (let i = 0; i < 6; i++) {
      const file = i % 2 ? '/data/local/tmp/forza-ui.xml' : '/sdcard/forza-ui.xml'
      await this.shell('rm', '-f', file).catch(() => '')
      let r = ''
      try {
        r = await this.run(['shell', 'uiautomator', 'dump', file], { timeout: 20000 })
      } catch (e) {
        r = String(e.stderr || e.stdout || e.message || '')
      }
      if (r.includes('dumped')) {
        const xml = await this.run(['exec-out', 'cat', file])
        if (xml.includes('<hierarchy')) return parseNodes(xml)
        r = `empty file (${file})`
      }
      last = r.trim() || 'no answer within 20 seconds'
      await this.shell('pkill', '-f', 'uiautomator').catch(() => '')
      if (i === 1) {
        const nodes = await this.helperDump().catch(() => null)
        if (nodes) {
          this.viaHelper = true
          return nodes
        }
        if (/idle|no answer/i.test(last)) await this.animationsOff()
      }
      await sleep(1000)
    }
    const state = await this.readiness().catch(() => null)
    const why = state?.locked
      ? 'the phone is locked: unlock it'
      : state && !state.awake
        ? 'the screen is off: open the phone and unlock it'
        : `the phone said: ${last.slice(0, 160)}. On this phone, turn on Forza! Health → Build With Science workouts → Turn on in Accessibility, and Coach reads the screen through it`
    throw new Error(`Cannot read the phone screen (${why})`)
  }

  /**
   * The same list, read by the Forza! Health helper's accessibility service (BwsDumpReceiver prints it to the
   * phone's log). null when the helper is missing or its service is off. The service only sees Build With
   * Science: once it has worked, another app in front gives an empty list, like a screen without texts.
   */
  async helperDump() {
    const since = Number((await this.shell('date', '+%s')).trim()) || 0
    await this.shell('am', 'broadcast', '-a', 'app.forza.health.BWS_DUMP', '-n', 'app.forza.health/.BwsDumpReceiver')
    for (let t = 0; t < 10; t++) {
      const read = helperLog(await this.run(['logcat', '-d', '-v', 'epoch', '-s', 'ForzaBwsDump:I']), since)
      if (read === 'off') return this.viaHelper ? [] : null
      if (read) return read
      await sleep(500)
    }
    return null
  }

  /** Turns the phone's animations off (Developer options' three scales), remembering them. */
  async animationsOff() {
    if (this.savedAnimations) return
    const keys = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']
    this.savedAnimations = {}
    for (const k of keys) {
      this.savedAnimations[k] = String((await this.shell('settings', 'get', 'global', k).catch(() => '')) ?? '').trim()
      await this.shell('settings', 'put', 'global', k, '0').catch(() => '')
    }
  }

  /** Puts back the animations turned off by animationsOff. */
  async restoreAnimations() {
    if (!this.savedAnimations) return
    for (const [k, v] of Object.entries(this.savedAnimations)) {
      // Never set (a new phone) means Android's default, 1×. Deleting the setting is not enough: Android keeps
      // the value it has (0) until the phone restarts.
      const value = !v || v === 'null' || !Number.isFinite(Number(v)) ? '1' : v
      await this.shell('settings', 'put', 'global', k, value).catch(() => '')
    }
    this.savedAnimations = null
  }

  /** Screenshot as { width, height, rgb(x, y) } with a 9×9 average around the point. */
  async screencap() {
    const png = PNG.sync.read(await this.run(['exec-out', 'screencap', '-p'], { binary: true }))
    return {
      width: png.width,
      height: png.height,
      rgb(x, y) {
        const sum = [0, 0, 0]
        let n = 0
        for (let dx = -4; dx <= 4; dx++)
          for (let dy = -4; dy <= 4; dy++) {
            const px = Math.min(png.width - 1, Math.max(0, x + dx))
            const py = Math.min(png.height - 1, Math.max(0, y + dy))
            const i = (py * png.width + px) * 4
            sum[0] += png.data[i]
            sum[1] += png.data[i + 1]
            sum[2] += png.data[i + 2]
            n++
          }
        return sum.map((s) => Math.round(s / n))
      },
    }
  }

  /** The phone's own serial number: the same over USB and over Wi-Fi debugging. */
  async hardwareSerial() {
    return (await this.shell('getprop', 'ro.serialno')).trim()
  }

  /**
   * Whether the phone can be used now without disturbing anyone: screen on, unlocked, and how long
   * since someone last touched it (Android's power manager keeps that time).
   */
  async readiness() {
    const { locked, focus } = await this.foreground()
    return { ...parsePower(await this.shell('dumpsys', 'power')), locked, focus }
  }

  /** Shows (or replaces) a notification on the phone, so whoever holds it knows what is happening. */
  async notify(text) {
    const quote = (v) => `'${String(v).replaceAll("'", "'\\''")}'`
    await this.run(['shell', 'cmd', 'notification', 'post', '-S', 'bigtext', '-t', quote('Forza!'), 'forza-sync', quote(text)]).catch(() => {})
  }

  /** Name of the app in front, and whether the phone is locked. */
  async foreground() {
    const w = await this.shell('dumpsys', 'window')
    return {
      locked: /isKeyguardShowing=true|mDreamingLockscreen=true/.test(w),
      focus: w.match(/mCurrentFocus=Window\{\S+ \S+ ([^/}\s]+)/)?.[1] ?? null,
    }
  }
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#10;': '\n' }

export function parseNodes(xml) {
  const nodes = []
  for (const m of xml.matchAll(/<node [^>]*>/g)) {
    const attr = (name) => m[0].match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? ''
    const decode = (s) => s.replace(/&(amp|lt|gt|quot|apos|#10);/g, (e) => ENTITIES[e] ?? e).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    const label = decode(attr('text')).trim() || decode(attr('content-desc')).trim()
    if (!label) continue
    const [x1, y1, x2, y2] = (attr('bounds').match(/\d+/g) ?? []).map(Number)
    nodes.push({ x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2), top: y1, bottom: y2, label, click: attr('clickable') === 'true' })
  }
  return nodes
}

/**
 * The last complete dump in the helper's log lines ("<epoch> pid tid I ForzaBwsDump: <i>/<part>", then "end")
 * written at or after `since` (seconds): the nodes, 'off' when its accessibility service is off, or null.
 */
export function helperLog(text, since = 0) {
  const lines = []
  for (const l of String(text ?? '').split('\n')) {
    const m = l.match(/^\s*(\d+)(?:\.\d+)?\s+\d+\s+\d+\s+I\s+ForzaBwsDump\s*: ?(.*?)\r?$/)
    if (m && Number(m[1]) >= since) lines.push(m[2])
  }
  const end = lines.lastIndexOf('end')
  if (end < 0) return null
  let first = end - 1
  while (first >= 0 && !lines[first].startsWith('0/')) first--
  if (first < 0) return null
  const text2 = lines.slice(first, end).map((l) => l.replace(/^\d+\//, '')).join('')
  if (!text2.trim().startsWith('[{') && !/^\[\]\s*$/.test(text2.trim())) return 'off'
  try {
    const nodes = JSON.parse(text2)
    return nodes.map((n) => ({ x: n.x, y: n.y, top: n.top, bottom: n.bottom, label: String(n.label), click: !!n.click }))
  } catch {
    return null
  }
}

/** Screen on? Milliseconds since the last touch? (from `dumpsys power`; times are in uptime ms) */
export function parsePower(text) {
  const wake = text.match(/mLastWakeTime=(\d+) \((\d+) ms ago\)/)
  const touch = text.match(/mLastUserActivityTime(?:\(excludingAttention\))?=(\d+)/)
  const now = wake ? Number(wake[1]) + Number(wake[2]) : null
  return { awake: /mWakefulness=Awake/.test(text), idleMs: now !== null && touch ? Math.max(0, now - Number(touch[1])) : 0 }
}
