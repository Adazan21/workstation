// The studio's hidden renderer: one headless Microsoft Edge, drawn on the graphics card and spoken to over its debugging pipe (no port is ever open).
// Paper edit (studio/paper.mjs) and Motion (studio/motion.mjs) draw their frames on a canvas in a page here; Edge's own screenshots take up to a second each,
// a canvas hands back a picture in tens of milliseconds. It is muted, signed out of everything, uses a fresh empty profile each time, never shows a window,
// starts when first needed and closes after a minute and a half unused. renderer({ dir, track, most, what }) -> { tab(W, H, html), evalv(s, expr), turn(f), close() }
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'

const nap = ms => new Promise(r => setTimeout(r, ms))
export const EDGE = () => [process.env.WORKSTATION_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => f && fs.existsSync(f))
/* the flags: headless, no sound, no sign-in or sync, the GPU even when Windows would rather not */
export const FLAGS = ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin,msEdgeSignin,EdgeSignin,AutofillServerCommunication', '--disable-sync', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', '--window-size=1920,1920']

/* over Edge's debugging pipe: JSON messages, each ended by a zero byte (as webs.mjs does) */
export function link(w, r, what = 'renderer') {
  let parts = [], n = 0; const waits = new Map()
  r.on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const s = Buffer.concat(parts).toString('utf8'); parts = []; let m; try { m = JSON.parse(s) } catch { continue } if (m.id) { const x = waits.get(m.id); if (x) { waits.delete(m.id); clearTimeout(x.t); m.error ? x.no(Error(m.error.message)) : x.ok(m.result) } } } if (d.length) parts.push(d) })
  r.on('error', () => {}); w.on('error', () => {})
  const send = (method, params = {}, sessionId, ms = 30e3) => new Promise((ok, no) => { if (w.destroyed) return no(Error(`The ${what} closed.`)); const id = ++n, t = setTimeout(() => { waits.delete(id); no(Error(`The ${what} did not answer in time.`)) }, ms); waits.set(id, { ok, no, t }); w.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
  return { send, end: why => { for (const [, x] of waits) { clearTimeout(x.t); x.no(Error(why)) } waits.clear() } }
}

export function renderer({ dir, track = p => p, most = 3, what = 'renderer', idleMs = 90e3 }) {
  fs.mkdirSync(dir, { recursive: true }); let E = null, idle = null, running = 0; const queue = []
  function edge() {
    clearTimeout(idle); if (E) return E.ready
    const exe = EDGE(); if (!exe) return Promise.reject(Error(`Microsoft Edge was not found on this PC, so the ${what} cannot draw.`))
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), what.replace(/\W+/g, '-') + '-edge-')); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
    let home = process.env.USERPROFILE; try { home = os.userInfo().homedir || home } catch {} /* Edge will not start with a made-up home folder (the tests use one); its profile is still its own empty one */
    const proc = track(spawn(exe, [...FLAGS, '--user-data-dir=' + prof, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, USERPROFILE: home } })), e = { proc, prof, cdp: link(proc.stdio[3], proc.stdio[4], what) }
    const gone = () => { if (E === e) E = null; e.cdp.end(`The ${what} closed.`); setTimeout(() => fs.rm(prof, { recursive: true, force: true }, () => {}), 1500) }
    proc.on('exit', gone); proc.on('error', gone)
    e.ready = e.cdp.send('Browser.getVersion', {}, undefined, 25e3).then(() => e, x => { try { proc.kill() } catch {} gone(); throw x }); E = e; return e.ready
  }
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (!running && E) { try { E.proc.kill() } catch {} } }, idleMs); idle.unref?.() }
  /* at most a few renders at once; the rest wait their turn */
  const turn = f => new Promise((ok, no) => { queue.push({ f, ok, no }); pump() })
  function pump() { while (running < most && queue.length) { const j = queue.shift(); running++; Promise.resolve().then(j.f).then(j.ok, j.no).finally(() => { running--; if (!running && !queue.length) rest(); pump() }) } }
  const evalv = async (s, expr, ms = 60e3) => { const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, ms); if (r.exceptionDetails) throw Error(`The ${what}'s page: ` + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)); return r.result?.value }
  /* a page of its own (written to a file, as pages from file:// may show the PC's own pictures), ready once it says window.ready */
  async function tab(W, H, html) {
    const e = await edge(), file = path.join(dir, 'page-' + crypto.randomUUID().slice(0, 8) + '.html'); fs.writeFileSync(file, html)
    const { targetId } = await e.cdp.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await e.cdp.send('Target.attachToTarget', { targetId, flatten: true }), s = (m, p, ms) => e.cdp.send(m, p, sessionId, ms)
    const close = () => { e.cdp.send('Target.closeTarget', { targetId }).catch(() => {}); fs.rm(file, { force: true }, () => {}) }
    try {
      await s('Emulation.setDeviceMetricsOverride', { width: Math.min(W, 1920), height: Math.min(H, 1920), deviceScaleFactor: 1, mobile: false }); await s('Page.enable'); await s('Runtime.enable'); await s('Page.navigate', { url: 'file:///' + file.replace(/\\/g, '/') })
      for (let i = 0; i < 200; i++) { const r = await s('Runtime.evaluate', { expression: 'typeof window.ready', returnByValue: true }); if (r.result?.value === 'object') break; if (i === 199) throw Error(`A ${what} page did not finish loading.`); await nap(40) }
      await evalv(s, 'window.ready')
      return { s, close, pid: () => e.proc.pid, gpu: async () => evalv(s, `(() => { try { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'webgl2' } catch { return 'none' } })()`) }
    } catch (x) { close(); throw x }
  }
  return { tab, evalv, turn, close() { clearTimeout(idle); if (E) try { E.proc.kill() } catch {} } }
}
