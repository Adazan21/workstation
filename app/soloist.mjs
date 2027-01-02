// Spotify Soloist: Spotify's own headless Spotify Connect player (developer.spotify.com/personal/documentation/soloist).
// This part starts it in the background (or finds one you already run), talks to its local WebSocket API on 127.0.0.1, and tells
// the pages the same {t:'media'} events spot.mjs does, so the pill and the island work unchanged. The buttons go back to it.
// A now-playing panel and a remote only: no library, no lyrics, no search. Nothing of what plays goes to Tiffany or any AI.
// Your own Soloist API key (made by you on Spotify's dashboard) lives only in Windows Credential Manager ("Workstation/Soloist"):
// it is pasted once in Settings, read into memory, and handed to Soloist with -k for the run. Never in a file, a log or a message.
// No key, no soloist.exe, not signed in, or another device playing: spot.mjs (Windows' media controls, or the Web API) speaks as before.
import { spawn as spawnIt } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import crypto from 'node:crypto'
import { vault as vaultIt } from './discordrpc.mjs'

export const VAULT = 'Workstation/Soloist'
const DOS = new Set(['toggle', 'play', 'pause', 'next', 'prev', 'seek', 'vol', 'mute', 'shuffle', 'repeat'])
const ART_HOST = /^https:\/\/([a-z0-9-]+\.)*(scdn\.co|spotifycdn\.com)\//i /* covers from Spotify's own picture servers only */
const KEY_OK = /^[\x21-\x7e]{1,4096}$/ /* Soloist's own rule: one line of printable letters, no spaces */

/// where soloist.exe is: the one you pointed at, else the usual places (Spotify asks that it is downloaded from them, so it is never shipped here)
export function findSoloist(env = process.env, chosen = '', exists = f => { try { return fs.statSync(f).isFile() } catch { return false } }) {
  const l = env.LOCALAPPDATA || '', u = env.USERPROFILE || ''
  const all = [chosen, l && path.join(l, 'soloist', 'soloist.exe'), l && path.join(l, 'Programs', 'soloist', 'soloist.exe'), u && path.join(u, 'soloist', 'soloist.exe'), u && path.join(u, 'Downloads', 'soloist', 'soloist.exe')]
  return all.find(f => f && exists(f)) || null
}
export const dataDirOf = (env = process.env) => path.join(env.LOCALAPPDATA || '', 'soloist', 'data')

/// a playback_state (as Soloist keeps it) into the pill's and the island's media event
export function toMedia(st, now = Date.now()) {
  const it = st?.item, d = it?.decorations ?? {}
  if (!it || !d.identity?.name || st.status === 'idle') return { on: false }
  const p = st.position ?? {}, dur = (+d.playback?.duration_ms || 0) / 1000
  let pos = (+p.position_ms || 0) + (p.timestamp_ms ? Math.max(0, now - p.timestamp_ms) * (+p.speed || 0) : 0); pos = pos / 1000; if (dur) pos = Math.min(pos, dur)
  const rep = st.options?.repeat, aa = st.available_actions
  return {
    on: true, app: 'spotify', via: 'soloist', source: 'Spotify' /* Spotify's name and logo stay beside its data */,
    title: d.identity.name, artist: (d.creators ?? []).map(c => c?.entity?.decorations?.identity?.name).filter(Boolean).join(', '), album: d.parent?.entity?.decorations?.identity?.name ?? '',
    playing: st.status === 'playing' || st.status === 'buffering', pos, dur, vol: st.volume == null ? null : Math.max(0, Math.min(100, +st.volume)) / 100, mute: !!st.mute,
    shuffle: !!st.options?.shuffle, repeat: rep === 'context' ? 'list' : rep === 'track' ? 'track' : 'off', other: null, next: true, prev: true, canSeek: aa ? !!aa.seek : true
  }
}
export function coverOf(st) { const c = st?.item?.decorations?.visual_identity?.cover ?? [], u = (c.find(x => x?.size === 'default') ?? c.find(x => x?.size === 'small') ?? c[0])?.url ?? ''; return ART_HOST.test(u) ? u : '' }

/// a small WebSocket client (RFC 6455, text frames) for ws://127.0.0.1 only: Node 20 has none of its own
export function wsConnect(url, { onOpen, onMessage, onClose }) {
  const u = new URL(url); if (u.protocol !== 'ws:' || !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname)) throw new Error('Soloist is only reached on this PC')
  const key = crypto.randomBytes(16).toString('base64'), s = net.connect(+u.port || 80, u.hostname.replace(/^\[|\]$/g, ''))
  let buf = Buffer.alloc(0), open = false, parts = [], done = false
  const frame = (op, data) => { const b = Buffer.from(data), m = crypto.randomBytes(4), n = b.length, h = n < 126 ? Buffer.from([0x80 | op, 0x80 | n]) : n < 65536 ? Buffer.from([0x80 | op, 0xfe, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, 0xff]), (() => { const x = Buffer.alloc(8); x.writeBigUInt64BE(BigInt(n)); return x })()]); for (let i = 0; i < n; i++) b[i] ^= m[i & 3]; return Buffer.concat([h, m, b]) }
  const end = () => { if (done) return; done = true; try { s.destroy() } catch { } onClose?.() }
  s.on('connect', () => s.write(`GET ${u.pathname || '/'}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`))
  s.on('data', d => {
    buf = Buffer.concat([buf, d])
    if (!open) { const i = buf.indexOf('\r\n\r\n'); if (i < 0) return; const head = buf.subarray(0, i).toString(), want = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64'); if (!/^HTTP\/1\.1 101/.test(head) || !head.includes(want)) return end(); open = true; buf = buf.subarray(i + 4); onOpen?.() }
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 15, masked = buf[1] & 0x80; let n = buf[1] & 127, o = 2
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4 } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10 }
      if (n > 16e6) return end(); const mk = masked ? buf.subarray(o, o + 4) : null; if (masked) o += 4; if (buf.length < o + n) return
      const body = Buffer.from(buf.subarray(o, o + n)); if (mk) for (let i = 0; i < n; i++) body[i] ^= mk[i & 3]; buf = buf.subarray(o + n)
      if (op === 8) { try { s.write(frame(8, '')) } catch { } return end() } if (op === 9) { s.write(frame(10, body)); continue } if (op === 10) continue
      if (op === 1 || op === 0) { parts.push(body); if (fin) { const t = Buffer.concat(parts).toString('utf8'); parts = []; let m; try { m = JSON.parse(t) } catch { continue } onMessage?.(m) } }
    }
  })
  s.on('error', end); s.on('close', end)
  return { send: o => { if (open && !done) s.write(frame(1, JSON.stringify(o))) }, close: end, get open() { return open && !done } }
}

// say: to the pages. prefs(): the settings. off(): Soloist stopped speaking, so the other source tells its own state again.
// The rest is for the checks: env, vault, spawn, connect, fetch, and where Soloist's runtime files are.
export function soloist({ say, prefs = () => ({}), off = () => { }, track = c => c, killTree = c => { try { c.kill() } catch { } }, env = process.env, vault = vaultIt,
  spawn = spawnIt, connect = wsConnect, fetch: get = globalThis.fetch, dataDir = dataDirOf(env), find = () => findSoloist(env, prefs().soloistExe || ''), clock = Date.now, checks = false }) {
  let key = null /* in memory only: null not read yet, '' none saved */, reading = null, proc = null, sock = null, connecting = false, logged = false, active = false, st = {}, live = false
  let fails = 0, state = 'off', why = '', art = '', coverUrl = '', mutedFrom = null, gaveAt = 0, lastSent = ''
  const wanted = () => !checks && prefs().soloist !== false
  const status = (s, w = '') => { if (s === state && w === why) return; state = s; why = w; tellState() }
  const tellState = () => say({ t: 'soloist', state, why, saved: !!key, exe: !!find() })
  const readKey = () => reading ??= vault('read', VAULT).then(r => { const [, p] = String(r || '').split('.'); key = p ? Buffer.from(p, 'base64').toString('utf8') : ''; return key }).catch(() => { key = ''; return key }).finally(() => { reading = null })

  function address() {
    if (env.WORKSTATION_SOLOIST_WS) return env.WORKSTATION_SOLOIST_WS /* the checks' stand-in */
    try { const port = +fs.readFileSync(path.join(dataDir, 'ws.port'), 'utf8').trim(); let a = '127.0.0.1'; try { a = fs.readFileSync(path.join(dataDir, 'ws.addr'), 'utf8').trim() || a } catch { } return port > 0 && port < 65536 && /^(127\.0\.0\.1|localhost|::1)$/.test(a) ? `ws://${a === '::1' ? '[::1]' : a}:${port}` : '' } catch { return '' }
  }
  function start(exe) {
    if (proc || !key) return
    const c = proc = track(spawn(exe, ['-n', String(prefs().soloistName || 'Workstation').slice(0, 64), '-k', key, '-w', '127.0.0.1:0', '--integrator-name', 'Workstation'], { windowsHide: true, stdio: 'ignore' })) /* its output is never kept: nothing it says reaches a log */
    c.on?.('exit', code => { if (proc !== c) return; proc = null; gaveAt = clock(); if (code === 10) status('expired', 'This Soloist build has expired. Download the newest one from Spotify.'); else status('setup', 'Soloist stopped. It starts again in a moment.') })
    c.on?.('error', () => { if (proc === c) { proc = null; gaveAt = clock() + 60e3; status('setup', 'Soloist would not start.') } })
    status('starting')
  }
  function join(url) {
    if (sock || connecting) return; connecting = true
    let me; try { me = connect(url, { onOpen: () => { connecting = false; sock = me; fails = 0; status('connected', 'Pick this PC in Spotify (Connect to a device).') }, onMessage: m => heard(m), onClose: () => { if (!me?.open && connecting) fails++; if (sock === me || connecting) { sock = null; connecting = false; logged = active = false; st = {}; emit() } } }) } catch { connecting = false }
  }
  /// every few seconds: the key, then a Soloist to talk to (yours, or one started here), then its socket
  async function tick() {
    if (!wanted()) return stop()
    if (key == null) await readKey()
    if (sock || connecting) return
    const url = address(); if (url && (fails < 2 || proc || !key)) return join(url) /* one you run yourself works with no key here; a stale port file is passed over */
    if (!key) return status('setup', 'Paste your Soloist API key in Settings to use it.')
    const exe = find(); if (!exe) return status('setup', 'soloist.exe was not found. Download it from Spotify and point to it in Settings.')
    if (!proc && clock() - gaveAt > 5000) { fails = 0; start(exe) }
  }
  function stop() { try { sock?.close() } catch { } sock = null; connecting = false; if (proc) { killTree(proc); proc = null } logged = active = false; st = {}; emit(); status('off') }

  function heard(m) {
    switch (m?.type) {
      case 'auth_state': logged = !!m.logged_in; active = !!m.is_active; if (logged) sock?.send({ type: 'command', command: 'get_state' }); status(logged ? 'ready' : 'connected', logged ? '' : 'Pick this PC in Spotify (Connect to a device).'); break
      case 'playback_state': { const { type, ...rest } = m; st = rest; if (m.is_active != null) active = !!m.is_active; break }
      case 'track_changed': st = { ...st, item: m.item }; break
      case 'playback_changed': st = { ...st, status: m.status }; break
      case 'volume_changed': st = { ...st, volume: m.volume }; break
      case 'position_sync': st = { ...st, position: m.position }; break
      case 'options_changed': st = { ...st, options: m.options }; break
      case 'context_changed': st = { ...st, context: m.context }; break
      case 'device_changed': active = !!m.is_active; break
      case 'error': if (/auth/i.test(m.message ?? '')) status('connected', 'Pick this PC in Spotify (Connect to a device).'); return
      default: return
    }
    emit()
  }
  /// tells the pages, the same shape as spot.mjs; while Soloist is not the one playing, it stays quiet and the other source speaks
  function emit(force = false) {
    const m = sock && logged && active ? toMedia({ ...st, mute: mutedFrom != null }, clock()) : { on: false }
    if (!m.on) { if (live) { live = false; lastSent = ''; off() } return }
    if (!live) force = true /* Soloist takes over: its cover goes with its first word */
    live = true; const u = coverOf(st); if (u && u !== coverUrl) cover(u)
    const sig = JSON.stringify({ ...m, pos: Math.round(m.pos) }); if (!force && sig === lastSent) return; lastSent = sig
    say({ t: 'media', ...m, ...(force && art ? { art } : {}) })
  }
  async function cover(u) { coverUrl = u; try { const g = await get(u, { signal: AbortSignal.timeout?.(8e3) }); if (!g.ok || coverUrl !== u) return; art = 'data:' + (g.headers.get('content-type') || 'image/jpeg') + ';base64,' + Buffer.from(await g.arrayBuffer()).toString('base64'); if (live) say({ t: 'media', ...toMedia({ ...st, mute: mutedFrom != null }, clock()), art }) } catch { } }

  const cmd = (command, o = {}) => sock?.send({ type: 'command', command, ...o })
  /// the pill's and the island's buttons, while Soloist plays
  function act(what, v) {
    if (!DOS.has(what) || !live) return; const n = +v, m = toMedia(st, clock())
    if (what === 'toggle') cmd(m.playing ? 'pause' : 'play')
    else if (what === 'play' || what === 'pause') cmd(what)
    else if (what === 'next') cmd('skip_next')
    else if (what === 'prev') cmd('skip_prev')
    else if (what === 'seek' && isFinite(n)) cmd('seek', { position_ms: Math.max(0, Math.round(n * 1000)) })
    else if (what === 'vol' && isFinite(n)) { mutedFrom = null; cmd('set_volume', { volume: Math.round(Math.max(0, Math.min(1, n)) * 100) }) }
    else if (what === 'mute') { if (mutedFrom != null) { const b = mutedFrom; mutedFrom = null; cmd('set_volume', { volume: Math.round(b * 100) }) } else { mutedFrom = m.vol ?? 0.5; cmd('set_volume', { volume: 0 }) } }
    else if (what === 'shuffle') cmd('set_shuffle', { enabled: !m.shuffle })
    else if (what === 'repeat') { const to = { off: 'list', list: 'track', track: 'off' }[m.repeat] ?? 'list'; if (to === 'track') { cmd('set_repeat_context', { enabled: false }); cmd('set_repeat_track', { enabled: true }) } else { cmd('set_repeat_track', { enabled: false }); cmd('set_repeat_context', { enabled: to === 'list' }) } }
  }

  const timer = setInterval(() => { tick().catch(() => { }); if (live && toMedia(st).playing) emit() }, 3000); timer.unref?.()
  return {
    tick, live: () => live, do: act, hello: () => { tellState(); if (live) emit(true) }, stop: () => { clearInterval(timer); stop() },
    act: {
      'soloist.state': () => tellState(),
      /// the Settings paste box: into Windows Credential Manager, never a file; the key is not echoed back or logged
      'soloist.key': async ({ key: k }) => {
        const s = String(k ?? '').trim(); if (!KEY_OK.test(s)) return status(state, 'That does not look like a Soloist API key (one line, no spaces).')
        const ok = await vault('write', VAULT, 'soloist', s); if (ok !== 'True') return status('error', 'Windows did not keep the key.')
        key = s; if (proc) { killTree(proc); proc = null } gaveAt = 0; status('setup', 'Saved. Starting Soloist.'); tick().catch(() => { })
      },
      'soloist.forget': async () => { await vault('delete', VAULT); key = ''; stop(); status('setup', 'Forgotten. Paste a key to use Soloist again.') },
    },
    _t: { heard, state: () => state, key: () => key }, /* for tests/soloist-test.mjs only */
  }
}
