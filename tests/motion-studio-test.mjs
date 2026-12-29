// Motion (app/studio/motion.mjs, looks/shared/studio/motion.js and motion-draw.js): the tools; Tiffany's steps played one by one (layers fade in, keys drop, the new bit plays);
// the person's hand edits seen by motion_state; undo and redo; every preset and template; stills that are not blank and match the stage; exports (MP4 of the right size and
// length, WebM, ProRes 4444 and PNG frames with real see-through); Send to Video landing on the video timeline. Then the real screen in headless Edge, wired to the engine part:
// the stage matches the still, how fast it plays, that nothing is drawn while it rests, a drag on the stage and Ctrl+Z. Then the real engine with the stand-in Claude.
//   node tests/motion-studio-test.mjs      (needs Microsoft Edge and tools\ffmpeg; no tokens are used)
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import readline from 'node:readline'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { motionStudio, TOOLS, PRESETS, TEMPLATES } from '../app/studio/motion.mjs'
import { videoStudio } from '../app/studio/video.mjs'
import { FLAGS, EDGE, link } from '../app/studio/edge.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), FF = 'D:\\Workstation\\tools\\ffmpeg\\ffmpeg.exe', PROBE = FF.replace('ffmpeg.exe', 'ffprobe.exe')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 700))) }
const nap = ms => new Promise(r => setTimeout(r, ms))
const probe = f => JSON.parse(execFileSync(PROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f]).toString())
const rgba = (f, extra = []) => execFileSync(FF, ['-v', 'error', ...extra, '-i', f, '-frames:v', '1', '-vf', 'scale=320:-1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64e6 })
const alphaOf = b => { let clear = 0, solid = 0; for (let i = 3; i < b.length; i += 4) { if (b[i] < 8) clear++; else if (b[i] > 247) solid++ } return { clear: clear / (b.length / 4), solid: solid / (b.length / 4) } }
const litOf = b => { let n = 0; for (let i = 0; i < b.length; i += 4) if (b[i] + b[i + 1] + b[i + 2] > 90) n++; return n / (b.length / 4) }

// ---- A. the engine part, with a stand-in screen
const DATA = path.join(os.tmpdir(), 'motion-studio-test'); fs.rmSync(DATA, { recursive: true, force: true })
const msgs = [], kids = new Set(), track = p => { kids.add(p); return p }, ears = new Set()
const vs = videoStudio({ data: DATA, say: () => {}, track, pace: 10 })
const s = motionStudio({ data: DATA, say: m => { msgs.push({ ...m, ts: Date.now() }); for (const f of ears) f(m) }, track, pace: 60, video: vs })
const call = async (n, q = {}) => { const r = await s.call(n, q); if (r.bad) console.log('  (bad)', n, r.text.slice(0, 240)); return r }
check('eight motion tools are declared, each with words for the caption', TOOLS.length === 8 && TOOLS.every(t => t.function.name.startsWith('motion_') && t.function.parameters.properties.about), TOOLS.map(t => t.function.name).join())
let r = await call('motion_scene', { new: true, name: 'Test scene', dur: 4, bg: '#05070d', about: 'Setting up' })
check('a new wide scene', !r.bad && s.state().w === 1920 && s.state().h === 1080 && s.state().dur === 4)
let mark = msgs.length; r = await call('motion_layer', { ops: [{ op: 'add', type: 'text', text: 'HELLO THERE', fill: '#4cc9ff', glow: 24, size: 140 }, { op: 'add', type: 'rect', w: 500, h: 12, y: 640, fill: '#ff5d73' }, { op: 'add', type: 'circle', r: 280, fill: '', stroke: '#ffd166', strokeW: 10 }], about: 'Adding the title' })
const ids = JSON.parse(r.text).ids, adds = msgs.slice(mark).filter(m => m.t === 'studio.motion.state' && m.fade?.length)
check('each new layer is told to the screen on its own, to fade in where it goes', ids.length === 3 && adds.length === 3 && adds.every((m, i) => m.fade[0] === ids[i] && m.ai) && adds[2].ts - adds[0].ts >= 100, JSON.stringify(adds.map(m => [m.fade, m.ts - adds[0].ts])))
check('the caption says what she is doing', msgs.slice(mark).some(m => m.t === 'studio.motion.ai' && m.on && m.text === 'Adding the title'))
mark = msgs.length; r = await call('motion_keys', { keys: [{ id: ids[0], prop: 'scale', list: [{ t: 0, v: 0 }, { t: .6, v: 1, ease: 'overshoot' }] }, { id: ids[0], prop: 'opacity', list: [{ t: 0, v: 0 }, { t: .3, v: 1 }] }, { id: ids[2], prop: 'trim', list: [{ t: .2, v: 0 }, { t: 1.4, v: 1 }] }] })
const drops = msgs.slice(mark).filter(m => m.drop?.length), plays = msgs.slice(mark).filter(m => m.play)
check('the keys drop onto the timeline one by one', drops.length === 6 && drops.every(m => m.drop.length === 1) && drops.at(-1).ts > drops[0].ts, drops.length)
check('then the playhead runs the new bit', plays.length === 1 && plays[0].play.from <= .05 && plays[0].play.to >= 1.4 && plays[0].ts >= drops.at(-1).ts, JSON.stringify(plays.map(m => m.play)))
r = await call('motion_keys', { keys: [{ id: ids[0], prop: 'wobble', list: [{ t: 0, v: 1 }] }] }); check('a property that cannot move is refused, saying which can', r.bad && /cannot be animated/.test(r.text))
for (const p of PRESETS) { const q = { preset: p, at: 1 }; if (p === 'draw-on') q.id = ids[2]; if (p === 'slide-up') q.lines = ['One', 'Two']; if (p === 'typewriter' || p === 'pop-in' || p === 'word-pop' || p === 'logo-reveal') q.text = 'Hi ' + p; if (p === 'counter') Object.assign(q, { to: 2500, suffix: '+' })
  r = await call('motion_preset', q); const j = r.bad ? null : JSON.parse(r.text); check(`preset ${p} builds`, j && !j.failed.length && j.done > 0, r.text) }
const cnt = s.state().layers.find(l => l.count); check('the counter counts with commas and its suffix', cnt?.count.to === 2500 && cnt.keys.value.length === 2)
const lt = s.state().layers.find(l => l.type === 'group' && l.name === 'Lower third'); check('the lower third is a group its parts belong to, fading out at the end', lt && s.state().layers.filter(l => l.parent === lt.id).length === 4 && lt.keys.opacity.at(-1).v === 0)

// the person's hands: a move, a keyed change at the playhead, then undo and redo; motion_state tells Tiffany
await s.act['studio.motion.edit']({ ops: [{ op: 'edit', id: ids[1], set: { x: 300, fill: '#00ff88' } }] })
await s.act['studio.motion.edit']({ ops: [{ op: 'edit', id: ids[0], set: { scale: 1.5 }, at: 2 }] })
let st = JSON.parse((await call('motion_state')).text)
const L1 = st.layers.find(l => l.id === ids[1]), L0 = st.layers.find(l => l.id === ids[0])
check('a hand edit is seen by motion_state', L1.x === 300 && L1.fill === '#00ff88' && st.changed_by_the_person?.some(x => x.includes(ids[1])), JSON.stringify(st.changed_by_the_person))
check('changing an animated value by hand makes a key at the playhead', L0.keys.scale.some(k => k.t === 2 && k.v === 1.5) && L0.scale !== 1.5)
check('what the person changed is told once', !JSON.parse((await call('motion_state')).text).changed_by_the_person)
await s.act['studio.motion.undo'](); check('undo takes back the last hand edit', !s.state().layers.find(l => l.id === ids[0]).keys.scale.some(k => k.t === 2) && s.state().layers.find(l => l.id === ids[1]).x === 300)
await s.act['studio.motion.undo'](); check('and the one before', s.state().layers.find(l => l.id === ids[1]).x === 960)
await s.act['studio.motion.redo'](); check('redo puts it back', s.state().layers.find(l => l.id === ids[1]).x === 300)
await s.act['studio.motion.edit']({ ops: [{ op: 'movekey', id: ids[2], prop: 'trim', from: 2.2, to: 2.6 }, { op: 'unkey', id: ids[0], prop: 'opacity', t: 0 }] })
check('keys can be moved and removed by hand', s.state().layers.find(l => l.id === ids[2]).keys.trim[1].t === 2.6 && s.state().layers.find(l => l.id === ids[0]).keys.opacity.length === 1)
check('the scene is saved as JSON in data\\studio\\motion', fs.readdirSync(path.join(DATA, 'studio', 'motion')).some(f => /^Test scene-.*\.json$/.test(f)))

// a still, then the exports
let t0 = Date.now(); r = await call('motion_preview_frame', { t: 1.5 }); const png = /is (.+\.png)/.exec(r.text)?.[1], stillMs = Date.now() - t0
check(`a still at 1.5s, not blank (${stillMs} ms)`, png && litOf(rgba(png)) > .02, r.text)
check('the screen is told to move its playhead there', msgs.some(m => m.t === 'studio.motion.frame' && m.at === 1.5))
const out = path.join(DATA, 'out'), mp4 = path.join(out, 'test.mp4'); t0 = Date.now(); r = await call('motion_export', { path: mp4 }); const expMs = Date.now() - t0
let pj = probe(mp4), v = pj.streams[0]; check(`MP4: H.264 1920x1080, as long as the scene (${(expMs / 1000).toFixed(1)}s, ${/h264_amf/.test(r.text) ? 'AMD card' : 'software'})`, v.codec_name === 'h264' && v.width === 1920 && v.height === 1080 && Math.abs(+pj.format.duration - 4) < .05, `${v.width}x${v.height} ${pj.format.duration} ${r.text}`)
check('progress was shown', msgs.filter(m => m.t === 'studio.motion.progress').length >= 3 && msgs.some(m => m.t === 'studio.motion.progress' && m.done && !m.err))
await call('motion_scene', { bg: '' })
r = await call('motion_export', { kind: 'webm', path: path.join(out, 'test.webm') }); const wa = alphaOf(rgba(path.join(out, 'test.webm'), ['-ss', '2', '-c:v', 'libvpx-vp9']))
check(`WebM has real see-through (${Math.round(wa.clear * 100)}% clear, ${Math.round(wa.solid * 100)}% solid)`, !r.bad && probe(path.join(out, 'test.webm')).streams[0].codec_name === 'vp9' && wa.clear > .3 && wa.solid > .005, JSON.stringify(wa) + r.text)
r = await call('motion_export', { kind: 'mov', path: path.join(out, 'test.mov') }); const pm = probe(path.join(out, 'test.mov')).streams[0], ma = alphaOf(rgba(path.join(out, 'test.mov'), ['-ss', '2']))
check('ProRes 4444 with alpha', !r.bad && pm.codec_name === 'prores' && /yuva444/.test(pm.pix_fmt) && ma.clear > .3 && ma.solid > .005, `${pm.pix_fmt} ${JSON.stringify(ma)}`)
r = await call('motion_export', { kind: 'png', path: path.join(out, 'frames') }); const pngs = fs.existsSync(path.join(out, 'frames')) ? fs.readdirSync(path.join(out, 'frames')) : [], pa = pngs.length ? alphaOf(rgba(path.join(out, 'frames', pngs[60]))) : {}
check('a PNG for every frame, see-through', pngs.length === 120 && pa.clear > .3, `${pngs.length} ${JSON.stringify(pa)}`)
await call('motion_scene', { bg: '#05070d' })
r = await call('motion_to_video'); const vc = vs.state().clips.filter(c => c.track === 'video')
check('Send to Video puts the export on the video timeline', !r.bad && vc.length === 1 && Math.abs(vc[0].len - 4) < .1 && /\.mp4$/.test(vs.state().media[0].path), r.text)
for (const k of Object.keys(TEMPLATES)) { await s.act['studio.motion.template']({ k }); const P = s.state(); check(`template ${k} builds (${P.layers.length} layers)`, P.name === TEMPLATES[k] && P.layers.length >= 2 && P.layers.some(l => Object.keys(l.keys ?? {}).length), JSON.stringify(P.layers.map(l => l.name))) }

// ---- B. the real screen, in headless Edge, wired to the engine part above
const ROOT = path.join(HERE, '..', 'app', 'looks'), TYPES = { '.js': 'text/javascript', '.css': 'text/css' }
const HARNESS = `<!doctype html><html><head><style>:root{--text:#eef;--soft:#bcc;--dim:#889}body{margin:0;background:#123;color:var(--text);font-family:'Segoe UI';width:1920px;height:1080px;overflow:hidden}</style></head><body><script type="module">
import { el, on, emit } from '/shared/link.js'; import { motionStudio } from '/shared/studio/motion.js'
window.emitM = emit; window.studio = motionStudio({ el, engine: o => window.toEngine(JSON.stringify(o)), on, toast: () => {} }); window.done = true
</script></body></html>`
const srv = http.createServer((q, w) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/h.html') return w.writeHead(200, { 'content-type': 'text/html' }).end(HARNESS); const f = path.join(ROOT, u); if (!f.startsWith(ROOT)) return w.writeHead(403).end(); fs.readFile(f, (e, b) => e ? w.writeHead(404).end() : w.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }).end(b)) })
await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mst-')), E = spawn(EDGE(), [...FLAGS, '--user-data-dir=' + prof, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true })
const cdp = link(E.stdio[3], E.stdio[4], 'test browser'), errs = []
try {
  await cdp.send('Browser.getVersion', {}, undefined, 25000)
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }), x = (m, p) => cdp.send(m, p, sessionId)
  const ev = async e => { const q = await x('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (q.exceptionDetails) throw Error(q.exceptionDetails.exception?.description ?? q.exceptionDetails.text); return q.result.value }
  await x('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }); await x('Runtime.enable'); await x('Page.enable');
  /* the page's messages go to the engine part; the engine part's go to the page */
  const fromPage = [], pageSay = m => x('Runtime.evaluate', { expression: `window.emitM && emitM(${JSON.stringify(m)})` }).catch(() => {}); ears.add(pageSay)
  await x('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/h.html` })
  for (let i = 0; i < 100 && !(await ev('window.done === true').catch(() => false)); i++) await nap(100)
  await ev(`window.sent = []; window.toEngine = s => { window.sent.push(s) }; true`) /* the page's messages wait in a queue the test empties into the engine part */
  const pump = async () => { const l = await ev('window.sent.splice(0)'); for (const sx of l) { const m = JSON.parse(sx); fromPage.push(m); await s.act[m.t]?.(m) } return l.length }
  await s.act['studio.motion.template']({ k: 'intro' }); await ev(`studio.open(); true`); await nap(300); await pump(); await nap(900)
  const shown = await ev(`({ hidden: document.getElementById('mstudio').hidden, layers: document.querySelectorAll('.msitem').length, diamonds: document.querySelectorAll('.msdia').length, w: document.querySelector('.mscanvas').width, h: document.querySelector('.mscanvas').height })`)
  check('the screen opens Motion with the scene, its layers and keyframes', !shown.hidden && shown.layers === s.state().layers.length && shown.diamonds >= 6 && shown.w > 300, JSON.stringify(shown))
  /* the stage at 1.8s against the engine's still at 1.8s, both shrunk to the same size */
  await pageSay({ t: 'studio.motion.frame', at: 1.8 }); await nap(400)
  const stageUrl = await ev(`document.querySelector('.mscanvas').toDataURL('image/png')`), stagePng = path.join(DATA, 'stage.png'); fs.writeFileSync(stagePng, Buffer.from(stageUrl.split(',')[1], 'base64'))
  const still = await s.frame(1.8), A = rgba(stagePng), B = rgba(still); let diff = 0; for (let i = 0; i < Math.min(A.length, B.length); i++) if (i % 4 !== 3) diff += Math.abs(A[i] - B[i]); diff /= Math.min(A.length, B.length) * .75
  check(`the stage matches the still the export draws (mean difference ${diff.toFixed(1)} of 255)`, A.length === B.length && diff < 6 && litOf(A) > .02, `${A.length} ${B.length} ${diff}`)
  /* playing: frames counted for two seconds; then resting: none at all */
  const f0 = await ev('window.__motionStats.frames'), m0 = await ev('window.__motionStats.total'); await ev(`document.querySelector('.msplay').click(); true`); await nap(2000); const f1 = await ev('window.__motionStats.frames'), drawMs = (await ev('window.__motionStats.total') - m0) / Math.max(1, f1 - f0)
  await ev(`document.querySelector('.msplay').click(); true`); await nap(300); const r0 = await ev('window.__motionStats.frames'); await nap(2500); const r1 = await ev('window.__motionStats.frames')
  const fps = (f1 - f0) / 2; check(`it plays at ${fps.toFixed(0)} frames a second headless, where frames are not held to a screen refresh (${drawMs.toFixed(2)} ms to draw each)`, fps >= 50, fps)
  check(`resting, nothing is drawn (${r1 - r0} frames in 2.5 s)`, r1 - r0 === 0, r1 - r0)
  /* a drag on the stage moves the chosen layer; the engine gets one edit; Ctrl+Z takes it back */
  const logo = s.state().layers.find(l => l.name === 'Logo'), before = logo.x, rect = await ev(`(() => { const r = document.querySelector('.mscanvas').getBoundingClientRect(); return { x: r.left, y: r.top, s: r.width / ${s.state().w} } })()`)
  const px = rect.x + logo.x * rect.s, py = rect.y + logo.y * rect.s
  await ev(`window.__err = []; addEventListener('error', e => window.__err.push(e.message + ' @' + e.lineno)); true`) /* page errors, for the message if the drag fails */
  for (const [type, dx] of [['mousePressed', 0], ['mouseMoved', 40], ['mouseMoved', 80], ['mouseReleased', 80]]) { await x('Input.dispatchMouseEvent', { type, x: px + dx, y: py, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }); await nap(60) }
  const dbg = await ev(`({ under: document.elementFromPoint(${px}, ${py})?.className, sent: window.sent.slice(), sel: document.querySelector('.msinsp h3')?.textContent, errors: window.__err, T: document.querySelector('.mstime').textContent })`)
  await nap(200); await pump(); await nap(300); const moved = s.state().layers.find(l => l.id === logo.id), st2 = JSON.parse((await call('motion_state')).text)
  check('dragging a layer on the stage moves it, and Tiffany sees it', Math.abs(moved.x - (before + 80 / rect.s)) < 3 && st2.changed_by_the_person?.some(q => q.includes(logo.id)), `${before} -> ${moved.x} ${JSON.stringify(dbg)} ${JSON.stringify({ px, py, rect })}`)
  await ev(`document.getElementById('mstudio').focus(); true`); await x('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 }); await x('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 }); await nap(200); await pump(); await nap(200)
  check('Ctrl+Z on the screen undoes it', Math.abs(s.state().layers.find(l => l.id === logo.id).x - before) < .01, s.state().layers.find(l => l.id === logo.id).x)
  ears.delete(pageSay)
} catch (e) { check('screen: ' + e.message, false, e.stack) }
try { E.kill() } catch {} srv.close(); s.close(); vs.close(); for (const p of kids) if (p.exitCode === null) try { p.kill() } catch {}

// ---- C. the real engine and the stand-in Claude: Tiffany in Motion builds through the MCP door
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'mot-'))), at = (...p) => path.join(tmp, ...p), data = at('data')
for (const d of [data, at('home', 'Desktop'), at('home', '.claude', 'projects'), at('pf'), at('pd')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_BRAIN: at('brain'), APPDATA: tmp, USERPROFILE: at('home'), ProgramFiles: at('pf'), ProgramW6432: at('pf'), 'ProgramFiles(x86)': at('pf'), ProgramData: at('pd') }
const EN = spawn(process.execPath, [path.join(HERE, '../app/engine.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] }), hear = new Set(), log = []; let eerr = ''
EN.stderr.on('data', d => { eerr += d }); readline.createInterface({ input: EN.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of hear) f(m) })
const tell = q => EN.stdin.write(JSON.stringify(q) + '\n'), wait = (f, what, ms = 20000) => new Promise((ok, no) => { const t = setTimeout(() => { hear.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); hear.delete(h); ok(m) } }; hear.add(h) })
try {
  const hi = wait(m => m.t === 'engine', 'hello'); tell({ t: 'hello' }); await hi
  const got = [], h = m => { if (m.t === 'studio.reply' && m.app === 'motion') got.push(m) }; hear.add(h)
  const done = wait(m => m.t === 'studio.reply' && m.app === 'motion' && m.done, 'the motion answer', 120000); tell({ t: 'studio.ask', app: 'motion', text: 'motion test: a short intro' }); await done; hear.delete(h)
  const last = got.at(-1), labels = last.steps.map(q => q.label + ':' + q.state).join(' | ')
  check('asked in Motion, Tiffany builds through the tools', /^Motion ready: l1/.test(last.text) && /\.png/.test(last.text), last.text.slice(0, 300))
  check('her steps show what each call did', /Setting up the intro:ok \| Adding the name:ok \| A ready-made move:ok \| Looking at a frame:ok/.test(labels), labels)
  const ms = log.filter(m => m.t === 'studio.motion.state').at(-1)?.p
  check('the screen got the scene she built', ms?.name === 'Fake intro' && ms.layers[0]?.keys?.scale?.length === 2 && log.some(m => m.t === 'studio.motion.state' && m.drop?.length) && log.some(m => m.t === 'studio.motion.show'), JSON.stringify(ms?.layers?.[0]))
  check('Motion has its own conversation, in data\\studio\\motion', JSON.parse(fs.readFileSync(path.join(data, 'studio', 'ai.json'), 'utf8')).motion && [...log].reverse().find(m => m.t === 'chat.meta' && m.chat.title === 'Tiffany in Motion')?.chat.cwd === path.join(data, 'studio', 'motion'))
  check('the engine said nothing went wrong', !/TypeError|ReferenceError|motion/i.test(eerr), eerr.slice(-600))
} catch (e) { check('engine: ' + e.message, false, JSON.stringify(log.slice(-4)).slice(0, 600)) }
await new Promise(ok => { EN.once('exit', ok); EN.stdin.end(); setTimeout(ok, 8000) }); fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
