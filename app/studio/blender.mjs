// The 3D studio: Blender, in the person's own window, with Tiffany working in it live.
// Blender is the portable copy in tools/blender (nothing installed). It starts with our own small add-on, studio/blender/tiffany_link.py,
// loaded by --python, which listens on 127.0.0.1 on a random port and answers only our random token. It writes the port, the token and
// its process id to a file in the desktop's data folder once its window is up; this module reads that file, connects, and relays commands.
// Blender is started detached, so a restart of the desktop never takes the person's unsaved work with it: the next start finds it again.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'

const NAME = 'Blender', BUSY = 'Tiffany is working in Blender…'
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const sleep = ms => new Promise(r => setTimeout(r, ms))

/* The portable Blender: tools/blender/<its folder>/blender.exe, or the folder itself */
export function findBlender(root) {
  const direct = path.join(root, 'blender.exe'); if (fs.existsSync(direct)) return direct
  let dirs = []; try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort().reverse() } catch { return null }
  for (const d of dirs) { const f = path.join(root, d, 'blender.exe'); if (fs.existsSync(f)) return f }
  return null
}

export const TOOLS = [
  ['blender_open', "Opens Blender, the 3D studio, on the person's screen right now (or brings up the one already open), optionally with a .blend file. Blender is their own window: everything you do with the other blender_ tools happens live in it, in front of them. The other blender_ tools open it by themselves when needed.", { path: { type: 'string', description: 'Optional full path of a .blend file to open' } }, []],
  ['blender_run', "Runs Python (bpy) inside the person's open Blender, on its main thread, and returns what it printed and any error with its traceback. Use it to build and change the 3D scene live: objects, meshes, modifiers, materials and node trees, lights, cameras, world, animation, render settings. Names you define stay for the next call. Work in small visible steps so they can watch it come together, check with blender_snapshot, and never quit Blender, open file dialogs or block for long.", { python: { type: 'string', description: 'Python code to run; bpy is already imported' }, target: { type: 'string', description: 'The object this step works on, or "Object:VertexGroup", so Tiffany\'s hand shows it in the viewport (worked out from the code if left out)' }, about: { type: 'string', description: 'A few words for the person about this step, shown beside her hand, e.g. "Shaping the trunk"' } }, ['python']],
  ['blender_scene', "Describes the scene open in the person's Blender: every object with its type, place, rotation, scale and materials, the materials, the camera, the frame range, the render engine and resolution, and the file and whether it has unsaved changes.", {}, []],
  ['blender_snapshot', "Takes a picture of Blender's 3D viewport as it looks right now (a small PNG), so you can see your work and check it before telling the person it is done.", { size: { type: 'number', description: 'Longest side in pixels, 160 to 1600; 800 if not given' } }, []],
  ['blender_save', "Saves the scene in the person's Blender as a .blend file. Give a full path to save as a new file; leave it out to save over the file that is open.", { path: { type: 'string', description: 'Full path of the .blend file to write' } }, []],
].map(([name, description, properties, required]) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } }))

export const NO_CHAT = "Open the desktop's chat to talk to Tiffany"

/* Tiffany's hand in Blender (the add-on's "hand" command): which object a step works on and what to call it. The tool's own target and about
   win; otherwise the object the code names last (objects["X"], objects.get("X"), then .name = "X"), with a vertex group it names as "Object:Group" */
const SAYS = [[/primitive_(\w+?)_add/, m => 'Adding a ' + m[1].replace(/_/g, ' ')], [/modifiers\.new\([^)]*type\s*=\s*["'](\w+)/, m => 'Adding a ' + m[1].toLowerCase().replace(/_/g, ' ') + ' modifier'], [/keyframe_insert/, () => 'Animating'], [/\bmaterials?\b|node_tree/, (m, t) => 'Painting' + (t ? ' ' + t : '')], [/\.lights?\b|type\s*=\s*["'](SUN|POINT|SPOT|AREA)["']/, () => 'Lighting the scene'], [/camera/i, () => 'Placing the camera']]
export function aimOf(code = '', q = {}) {
  const objs = [...code.matchAll(/objects(?:\[\s*|\.get\(\s*)(["'])(.+?)\1/g)].map(m => m[2]), named = [...code.matchAll(/\.name\s*=\s*(["'])(.+?)\1/g)].map(m => m[2]), group = /vertex_groups(?:\[\s*|\.get\(\s*|\.new\(\s*name\s*=\s*)(["'])(.+?)\1/.exec(code)?.[2]
  let target = String(q.target ?? '').trim().slice(0, 120); if (!target) { const o = objs.at(-1) || named.at(-1) || ''; target = o && group ? o + ':' + group : o }
  const short = target.split(':')[0], hit = SAYS.map(([re, f]) => { const m = re.exec(code); return m && f(m, short) }).find(Boolean)
  return { target: target || null, say: String(q.about ?? '').replace(/\s+/g, ' ').trim().slice(0, 64) || hit || (short ? 'Working on ' + short : 'Working in Blender') }
}

/* ask(text, onUpdate): Blender's own conversation with Tiffany; onUpdate({ text, steps: [{ label, state: 'run'|'ok'|'bad' }], done }) streams her answer.
   openChat(): shows that conversation in the desktop (the panel's "Open in the desktop"); without it the desktop is told with studio.chat. */
/* hand(): { on, calm } for Tiffany's hand (off: none; calm, for Less motion: it jumps and the view stays put) */
export function blender({ here, data, say, toast = () => {}, clean = x => ({ ...process.env, ...x }), exe, pre = [], addon, wait = 120e3, mode = 'side', ask, openChat, every = 700, hand = () => ({ on: true }) }) {
  const linkFile = path.join(data, 'studio', 'blender-link.json')
  addon ??= path.join(here, 'studio', 'blender', 'tiffany_link.py')
  const exeOf = () => exe ?? process.env.WORKSTATION_BLENDER ?? findBlender(path.join(here, '..', 'tools', 'blender'))
  let link = null /* { port, token, pid } */, sock = null, buf = '', next = 1, starting = null, proc = null, watch = null, busy = 0, busyOff = null
  let poll = null, polling = false, mending = false, latest = null /* { pid, r }: the panel's last answer, sent again if the link comes back */
  const waiting = new Map()

  function gone(why) {
    stopPoll()
    for (const [, w] of waiting) { clearTimeout(w.t); w.no(Error(why)) } waiting.clear()
    sock?.destroy(); sock = null; buf = ''
  }
  function ended() {
    const pid = link?.pid; gone('Blender closed.'); link = null; proc = null; latest = null; clearInterval(watch); watch = null
    try { fs.rmSync(linkFile, { force: true }) } catch {}
    if (pid) say({ t: 'dock.ask', pid, mode: 'off', name: NAME }); say({ t: 'studio.app', app: 'blender', on: false })
  }
  function connect(l) {
    return new Promise((ok, no) => {
      const s = net.connect({ host: '127.0.0.1', port: l.port }); s.setEncoding('utf8'); s.setNoDelay(true)
      s.once('connect', () => { sock = s; ok(s); startPoll() }); s.once('error', e => { if (sock !== s) no(e) })
      s.on('data', d => { buf += d; let n; while ((n = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, n); buf = buf.slice(n + 1); let r; try { r = JSON.parse(line) } catch { continue } const w = waiting.get(r.id); if (w) { waiting.delete(r.id); clearTimeout(w.t); w.ok(r) } } })
      s.on('close', () => { if (sock === s) gone('The link to Blender closed.') })
    })
  }
  function send(cmd, args = {}, ms = 320e3) {
    if (!sock || !link) return Promise.reject(Error('Blender is not connected.'))
    const id = next++
    return new Promise((ok, no) => { const t = setTimeout(() => { waiting.delete(id); no(Error('Blender did not answer in time.')) }, ms); waiting.set(id, { ok, no, t }); sock.write(JSON.stringify({ ...args, token: link.token, id, cmd }) + '\n') })
  }
  const readLink = () => { try { const l = JSON.parse(fs.readFileSync(linkFile, 'utf8')); return l.port && l.token && l.pid ? l : null } catch { return null } }
  /* Watches Blender's process; if only the link dropped while Blender is still open, it links up again so its Tiffany panel keeps working */
  function watchPid() {
    clearInterval(watch)
    watch = setInterval(() => {
      if (link && !alive(link.pid)) return ended()
      if (link && !sock && !starting && !mending) { mending = true; const l = link; connect(l).catch(() => {}).finally(() => { mending = false }) }
    }, 3000); watch.unref?.()
  }

  /* Blender's Tiffany panel: what is typed there waits in the add-on's inbox. While connected (and only then) it is fetched about every 700 ms,
     handed to ask(), and her answer streams back with 'reply'; a burst of updates is folded into the newest one, one in flight at a time */
  function startPoll() {
    clearInterval(poll); poll = setInterval(pollInbox, every); poll.unref?.()
    if (latest && latest.pid === link?.pid) send('reply', latest.r, 10e3).catch(() => {})
  }
  function stopPoll() { clearInterval(poll); poll = null }
  async function pollInbox() {
    if (polling || !sock || !link) return
    polling = true
    try { const r = await send('inbox', { ask: !!ask }, 5e3); for (const m of (r?.ok && Array.isArray(r.items) ? r.items : [])) take(m) } catch {} finally { polling = false }
  }
  const stepsOf = a => (Array.isArray(a) ? a : []).slice(-12).map(s => ({ label: String(s?.label ?? '').slice(0, 160), state: ['run', 'ok', 'bad'].includes(s?.state) ? s.state : 'run' }))
  function answer(n) {
    const pid = link?.pid; let want = null, flying = false, last = { n, text: '', steps: [], done: false }
    const flush = () => {
      if (flying || !want) return
      const r = want; want = null; flying = true
      send('reply', r, 10e3).catch(() => {}).finally(() => { flying = false; flush() })
    }
    const put = u => {
      if (last.done) return /* a finished answer stays finished */
      last = { n, text: String(u?.text ?? '').slice(-8000), steps: stepsOf(u?.steps), done: !!u?.done }
      want = last; if (pid === link?.pid) latest = { pid, r: last }; flush()
    }
    put.end = () => put({ ...last, done: true })
    put.fail = e => put({ ...last, text: (last.text ? last.text + '\n\n' : '') + 'Tiffany could not finish: ' + String(e?.message || e || 'something went wrong'), done: true })
    return put
  }
  function take(m) {
    if (!m || typeof m !== 'object') return
    if (m.open) { try { if (openChat) openChat(); else say({ t: 'studio.chat', app: 'blender', open: true }) } catch {} return }
    const text = String(m.text ?? '').trim(); if (!text) return
    const put = answer(m.n)
    if (!ask) return put({ text: NO_CHAT, steps: [], done: true })
    let p; try { p = ask(text, put) } catch (e) { p = Promise.reject(e) }
    Promise.resolve(p).then(() => put.end(), e => put.fail(e))
  }

  /* Connected to a running Blender, or a new one started (with the file, if given); resolves to 'here', 'found' or 'started' */
  async function ready(file) {
    if (sock && link && alive(link.pid)) return 'here'
    const old = readLink() /* one the desktop started before it restarted */
    if (old && alive(old.pid)) { try { link = old; await connect(old); await send('ping', {}, 10e3); watchPid(); say({ t: 'studio.app', app: 'blender', on: true, pid: link.pid }); return 'found' } catch { gone('stale'); link = null } }
    return starting ??= (async () => {
      const bin = exeOf(); if (!bin || !fs.existsSync(bin)) throw Error('Blender is not set up yet: it belongs in the tools\\blender folder.')
      fs.mkdirSync(path.dirname(linkFile), { recursive: true }); fs.rmSync(linkFile, { force: true })
      const args = [...pre, ...(file ? [file] : []), '--window-maximized', '--python', addon]
      const p = proc = spawn(bin, args, { env: clean({ TIFFANY_LINK_FILE: linkFile }), detached: true, stdio: 'ignore', windowsHide: false })
      p.unref(); let dead = null; p.once('error', e => { dead = e }); p.once('exit', () => { dead ??= Error('Blender closed before it was ready.'); if (proc === p && link) ended() })
      const until = Date.now() + wait
      for (;;) { if (dead) throw dead; const l = readLink(); if (l) { link = l; break } if (Date.now() > until) throw Error('Blender took too long to start.'); await sleep(200) }
      await connect(link); await send('ping', {}, 15e3); watchPid()
      say({ t: 'studio.app', app: 'blender', on: true, pid: link.pid })
      return 'started'
    })().finally(() => { starting = null })
  }

  /* The glowing "Tiffany is working in Blender…" while any AI command runs; it stays up a moment so a quick one still shows */
  async function working(fn) {
    busy++; clearTimeout(busyOff); say({ t: 'studio.busy', app: NAME, on: true, text: BUSY })
    try { return await fn() } finally { if (--busy === 0) busyOff = setTimeout(() => { if (!busy) say({ t: 'studio.busy', app: NAME, on: false }) }, 900) }
  }

  const open = async file => {
    if (file && !/\.blend\d*$/i.test(file)) throw Error('That is not a Blender file.')
    if (file && !fs.existsSync(file)) throw Error('That file is not there any more.')
    const how = await ready(file)
    if (file && how !== 'started') { const r = await send('open', { path: file }); if (!r.ok) throw Error(r.error) }
    say({ t: 'dock.ask', pid: link.pid, mode, name: NAME }) /* docked beside the desktop once its window is up; until the host can dock, it is just maximised */
    return link
  }

  /* Asks Blender to quit the way a person would: with unsaved changes it asks them first, and it is never killed for that unless forced */
  async function stop({ force = false } = {}) {
    if (!link) return false
    const pid = link.pid
    try { if (sock) await send('quit', {}, 5e3) } catch {}
    for (let i = 0; i < 40 && alive(pid); i++) await sleep(250)
    if (alive(pid)) { if (!force) return 'asked'; try { process.kill(pid) } catch {} await sleep(300) }
    if (link?.pid === pid) ended()
    return true
  }

  /* Tiffany's hand: the add-on shows her ring at the target and says what she is doing. Never in the way of the tool: a Blender whose add-on
     is older (open since before this) says "Unknown command" and the step just runs */
  async function point(o) { const h = { on: true, ...(hand() ?? {}) }; if (!h.on) return null; try { const r = await send('hand', { ...o, calm: !!h.calm }, 4e3); return r?.ok ? r : null } catch { return null } }

  /* The AI's tools, by name; answers are { text, bad?, image? } for the desktop's door */
  async function call(name, q = {}) {
    if (!TOOLS.some(t => t.function.name === name)) return { bad: true, text: 'There is no such Blender tool.' }
    try {
      return await working(async () => {
        if (name === 'blender_open') { const l = await open(q.path ? String(q.path) : null); return { text: `Blender is open on their screen (process ${l.pid})${q.path ? ' with ' + path.basename(String(q.path)) : ''}. Work in it with blender_run and look with blender_snapshot.` } }
        if (await ready() !== 'here') say({ t: 'dock.ask', pid: link.pid, mode, name: NAME }) /* started or found just now: show it */
        if (name === 'blender_run') { const code = String(q.python ?? ''); if (!code.trim()) return { bad: true, text: 'Give the Python to run.' }; const aim = aimOf(code, q), h = await point(aim); if (h?.lead) await sleep(Math.min(600, h.lead)); const r = await send('run', { python: code }); await point({ ...aim, after: true }); return { bad: !r.ok, text: (r.out || '').trim() || (r.ok ? 'Done (it printed nothing).' : r.error || 'It failed.') } }
        if (name === 'blender_scene') { await point({ say: 'Reading the scene', press: false, after: true }); const r = await send('scene'); if (!r.ok) return { bad: true, text: r.error }; delete r.ok; delete r.id; return { text: JSON.stringify(r) } }
        if (name === 'blender_snapshot') { await point({ say: 'Taking a look', press: false, after: true }); const r = await send('snapshot', { size: +q.size || 800 }); if (!r.ok) return { bad: true, text: r.error }; const png = fs.readFileSync(r.path); return { text: `The ${r.how === 'camera' ? 'camera view' : '3D viewport'} as it looks now (${png.length} bytes, saved at ${r.path}).`, image: png.toString('base64'), path: r.path } }
        if (name === 'blender_save') { await point({ say: 'Saving', press: false, after: true }); const r = await send('save', { path: q.path ? String(q.path) : '' }); return r.ok ? { text: 'Saved ' + r.path } : { bad: true, text: r.error } }
      })
    } catch (e) { return { bad: true, text: String(e.message || e) } }
  }

  const act = {
    'blender.open': ({ path: p }) => { toast(p ? 'Opening ' + path.basename(String(p)) + ' in Blender' : 'Opening Blender'); return open(p ? String(p) : null).catch(e => toast(e.message)) },
    'blender.stop': () => stop().then(r => { if (r === 'asked') toast('Blender is asking about unsaved changes') }),
  }
  return { tools: TOOLS, call, act, open, stop, ready, send, state: () => ({ link, connected: !!sock, inbox: !!poll }) }
}
