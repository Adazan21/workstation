// Tiffany's hand (app/looks/shared/studio/hand.js and its hooks in the Video, Photo, Blender and Godot studios).
// 1. the engine side: every AI step in Video says where it lands and what she is doing, before it lands; results are the same with the hand off
// 2. the Blender and Godot links carry the target (stand-ins speak each add-on's protocol; no Blender or Godot is started)
// 3. the whole chain: the real engine with the stand-in Claude (tests/fake-claude.mjs, "hand tour") through the real bridge
// 4. the screen, in headless Edge: the hand goes to the right clip, layer or button before each step, shows the caption, never takes a click,
//    steps aside from your mouse, jumps with Less motion, hides when switched off, and runs no animation frame at all once she rests
// node tests/hand-test.mjs            (needs Microsoft Edge for part 4; frames of the hand moving go to D:\Workstation\done\hand)
// node tests/hand-test.mjs --real     also one short real check of each overlay in tools\blender and tools\godot, with screenshots
import { spawn, spawnSync, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import net from 'node:net'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), REAL = process.argv.includes('--real'), url = p => 'file:///' + p.replace(/\\/g, '/')
const { videoStudio } = await import(url(path.join(APP, 'studio', 'video.mjs'))), { motionStudio } = await import(url(path.join(APP, 'studio', 'motion.mjs'))), { blender, aimOf } = await import(url(path.join(APP, 'studio', 'blender.mjs'))), { godot, aimOp } = await import(url(path.join(APP, 'studio', 'godot.mjs')))
const OUT = process.env.HAND_OUT || 'D:\\Workstation\\done\\hand', FF = [process.env.WORKSTATION_FFMPEG, path.join(APP, '..', 'tools', 'ffmpeg', 'ffmpeg.exe'), 'D:\\Workstation\\tools\\ffmpeg\\ffmpeg.exe'].find(p => p && fs.existsSync(p))
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ws-hand-'))), kids = new Set()
fs.mkdirSync(OUT, { recursive: true })

/* test clips: a few seconds of ffmpeg's test pictures, made once */
const CL = path.join(os.tmpdir(), 'wsp', 'hand-clips'); fs.mkdirSync(CL, { recursive: true })
for (const [f, src] of [['a.mp4', 'testsrc2=size=640x360:rate=30:duration=4'], ['b.mp4', 'smptebars=size=640x360:rate=30:duration=5'], ['c.mp4', 'mandelbrot=size=640x360:rate=30:end_scale=0.02:inner=convergence:outer=normalized_iteration_count'], ['tone.mp3', 'sine=frequency=330:duration=6']]) { const p = path.join(CL, f); if (!fs.existsSync(p)) execFileSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', src, ...(f.endsWith('.mp3') ? [] : ['-t', f === 'c.mp4' ? '5' : '4', '-pix_fmt', 'yuv420p', '-an']), p]) }
const A = path.join(CL, 'a.mp4'), B = path.join(CL, 'b.mp4'), C = path.join(CL, 'c.mp4')

/* ---- 1. Video, engine side */
{
  const said = [], V = videoStudio({ data: path.join(tmp, 'v1'), say: m => said.push({ ...m, when: Date.now() }), track: p => (kids.add(p), p), pace: 60, lead: 200 })
  const a = JSON.parse((await V.call('video_add', { path: A, track: 'video' })).text), b = JSON.parse((await V.call('video_add', { path: B })).text)
  const r = JSON.parse((await V.call('video_edit', { ops: [{ op: 'trim', id: a.id, len: 1.5 }, { op: 'split', id: b.id, t: b.at + 1 }, { op: 'title', text: 'Hi there', at: 0.5, len: 2 }, { op: 'fade', id: b.id, in: 0.4 }, { op: 'volume', id: a.id, vol: 0.5 }, { op: 'move', id: b.id, at: 2 }, { op: 'delete', id: a.id, ripple: true }, { op: 'nonsense', id: 'x' }] })).text)
  const hands = said.filter(m => m.t === 'studio.video.hand'), states = said.filter(m => m.t === 'studio.video.state' && m.ai && m.touched?.length), says = hands.map(m => m.say)
  check('video: one hand message before each AI step (2 adds, 8 ops)', hands.length === 10, JSON.stringify(says))
  check('video: captions say what she does, in a few words', JSON.stringify(says.slice(2)) === JSON.stringify(['Trimming a to 1.5 s', 'Splitting b at 5 s', 'Adding the title “Hi there”', 'Fading b in', 'Setting a to 50%', 'Moving b to 2 s', 'Deleting a and closing the gap', 'Editing the timeline']) && says[0] === 'Adding a.mp4 to video' && says[1] === 'Adding b.mp4', JSON.stringify(says))
  const order = states.every(s => { const h = [...hands].reverse().find(m => m.when <= s.when); return h && s.when - h.when >= 180 && (!h.id || h.op === 'split' || s.touched.includes(h.id)) }) /* a split lights its new second half */
  check('video: each change lands after her hand was sent there, with time to get there (lead 200 ms)', order, JSON.stringify(states.map(s => s.touched)))
  const t = hands.find(m => m.op === 'trim'), sp = hands.find(m => m.op === 'split'), ad = hands[1]
  check('video: the target is precise (clip id, the trimmed end, the split point; the spot on the track for a new clip)', t.id === a.id && t.spot === 1 && sp.id === b.id && Math.abs(sp.spot - 0.25) < 0.01 && ad.track === 'video' && ad.at === 4 && !ad.id, JSON.stringify([t, sp, ad]))
  const off = [], W = videoStudio({ data: path.join(tmp, 'v2'), say: m => off.push(m), track: p => (kids.add(p), p), pace: 60, lead: 400, hand: () => false })
  const a2 = JSON.parse((await W.call('video_add', { path: A, track: 'video' })).text), b2 = JSON.parse((await W.call('video_add', { path: B })).text), t0 = Date.now()
  const r2 = JSON.parse((await W.call('video_edit', { ops: [{ op: 'trim', id: a2.id, len: 1.5 }, { op: 'split', id: b2.id, t: b2.at + 1 }, { op: 'title', text: 'Hi there', at: 0.5, len: 2 }, { op: 'fade', id: b2.id, in: 0.4 }, { op: 'volume', id: a2.id, vol: 0.5 }, { op: 'move', id: b2.id, at: 2 }, { op: 'delete', id: a2.id, ripple: true }, { op: 'nonsense', id: 'x' }] })).text), took = Date.now() - t0
  check('video: switched off, no waiting for the hand (8 ops with lead 400 took ' + took + ' ms)', took < 1600, took)
  check('video: the tools give exactly the same results with the hand on or off', JSON.stringify(r) === JSON.stringify(r2) && JSON.stringify(V.brief().clips) === JSON.stringify(W.brief().clips), JSON.stringify([r, r2]))
  V.close(); W.close()
}

/* ---- 1b. Motion, engine side: the step player points at each new layer's spot and at each key before it drops */
{
  const run = async (o = {}) => { const said = [], M = motionStudio({ data: path.join(tmp, 'm' + Math.random().toString(36).slice(2)), say: m => said.push({ ...m, when: Date.now() }), track: p => (kids.add(p), p), pace: 200, lead: 150, ...o })
    await M.call('motion_scene', { new: true, name: 'Hand', dur: 3 }); const t0 = Date.now(), r = JSON.parse((await M.call('motion_layer', { ops: [{ op: 'add', type: 'text', text: 'HELLO', x: 400, y: 300 }] })).text), id = r.ids[0]
    const k = JSON.parse((await M.call('motion_keys', { keys: [{ id, prop: 'opacity', list: [{ t: 0, v: 0 }, { t: 0.5, v: 1 }, { t: 1.2, v: 1 }] }] })).text); M.close?.(); return { said, id, r, k, ms: Date.now() - t0 } }
  const { said, id, r, k } = await run(), hands = said.filter(m => m.t === 'studio.motion.hand'), adds = said.filter(m => m.t === 'studio.motion.state' && m.fade?.length), drops = said.filter(m => m.t === 'studio.motion.state' && m.drop?.length)
  check('motion: the hand goes to the new layer\'s spot on the stage first, with its words, in time', hands[0]?.x === 400 && hands[0].y === 300 && /HELLO/.test(hands[0].say) && adds[0] && adds[0].when - hands[0].when >= 140, JSON.stringify([hands[0], adds[0]?.when - hands[0]?.when]))
  const keyH = hands.filter(m => m.key != null)
  check('motion: then to each keyframe\'s place on its row, before that key drops (the first with time to get there)', keyH.length === 3 && keyH.every((m, i) => m.id === id && m.prop === 'opacity' && m.key === [0, 0.5, 1.2][i] && drops[i] && drops[i].when >= m.when && drops[i].drop[0].t === m.key) && drops[0].when - keyH[0].when >= 140, JSON.stringify([keyH, drops.map(d => d.drop)]))
  const off = await run({ hand: () => false, lead: 600 })
  check('motion: switched off, no waiting; the same results either way', off.ms < 2000 && JSON.stringify([off.r, off.k]) === JSON.stringify([r, k]), JSON.stringify([off.ms, off.r, r]))
}

/* ---- 2a. Blender: a stand-in that speaks the add-on's protocol and records every command */
{
  const fake = path.join(tmp, 'fake-blender.mjs'), PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  fs.writeFileSync(fake, `import net from 'node:net'; import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import os from 'node:os'
const token = crypto.randomBytes(16).toString('hex'), f = process.env.TIFFANY_LINK_FILE, old = process.env.FAKE_OLD === '1', log = f + '.log', png = path.join(os.tmpdir(), 'fake-blender-hand-' + process.pid + '.png'); fs.writeFileSync(png, Buffer.from('${PNG}', 'base64'))
const srv = net.createServer(s => { let b = ''; s.setEncoding('utf8'); s.on('error', () => {}); s.on('data', d => { b += d; let n; while ((n = b.indexOf('\\n')) >= 0) { const q = JSON.parse(b.slice(0, n)); b = b.slice(n + 1); if (q.token !== token) return s.destroy(); if (q.cmd !== 'inbox') fs.appendFileSync(log, JSON.stringify({ ...q, token: undefined, python: q.python && q.python.slice(0, 80) }) + '\\n')
  const r = q.cmd === 'ping' ? { ok: true, pid: process.pid } : q.cmd === 'hand' && !old ? { ok: true, found: !!q.target, target: q.target ?? null, lead: q.after ? 0 : 120 } : q.cmd === 'run' ? { ok: true, out: 'ran' } : q.cmd === 'scene' ? { ok: true, objects: [] } : q.cmd === 'snapshot' ? { ok: true, path: png, how: 'viewport' } : q.cmd === 'save' ? { ok: true, path: 'x.blend' } : q.cmd === 'quit' ? { ok: true } : q.cmd === 'inbox' ? { ok: true, items: [] } : { ok: false, error: 'Unknown command.' }
  s.write(JSON.stringify({ ...r, id: q.id }) + '\\n'); if (q.cmd === 'quit') setTimeout(() => process.exit(0), 100) } }) })
srv.listen(0, '127.0.0.1', () => setTimeout(() => { fs.writeFileSync(f + '.tmp', JSON.stringify({ port: srv.address().port, token, pid: process.pid })); fs.renameSync(f + '.tmp', f) }, 200))
`)
  const one = async (name, o = {}) => { const data = path.join(tmp, name), lf = path.join(data, 'studio', 'blender-link.json.log'); const Bl = blender({ here: APP, data, say: () => {}, clean: x => ({ ...process.env, ...x, FAKE_OLD: o.old ? '1' : '0' }), exe: process.execPath, pre: [fake], wait: 10e3, hand: o.hand }); const res = []
    res.push(await Bl.call('blender_open')); res.push(await Bl.call('blender_run', { python: 'bpy.ops.mesh.primitive_cube_add(size=1)\no = bpy.context.active_object\no.name = "Trunk"' })); res.push(await Bl.call('blender_run', { python: 'print(1)', target: 'Tree:Leaves', about: 'Thinning the leaves' })); res.push(await Bl.call('blender_scene')); res.push(await Bl.call('blender_snapshot')); res.push(await Bl.call('blender_save', { path: 'C:\\x.blend' }))
    await Bl.stop({ force: true }); const cmds = fs.readFileSync(lf, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(q => q.cmd !== 'ping' && q.cmd !== 'quit'); return { res: res.map(r => ({ ...r, path: undefined, image: undefined, text: r.text.replace(/\(process \d+\)|\d+ bytes, saved at .*\)/g, '') })), cmds }
  }
  const on = await one('b-on'), seq = on.cmds.map(q => q.cmd + (q.cmd === 'hand' ? (q.after ? '+' : '') + ':' + (q.target ?? '') + ':' + q.say : '')).join(' | ')
  check('blender: the hand is sent to the target before each run, and again after (to what the code made)', seq.startsWith('hand:Trunk:Adding a cube | run | hand+:Trunk:Adding a cube | hand:Tree:Leaves:Thinning the leaves | run | hand+:Tree:Leaves:Thinning the leaves'), seq)
  check('blender: reading, looking and saving say so without pressing', /hand\+::Reading the scene \| scene \| hand\+::Taking a look \| snapshot \| hand\+::Saving \| save$/.test(seq) && on.cmds.filter(q => q.cmd === 'hand' && /Reading|look|Saving/.test(q.say)).every(q => q.press === false), seq)
  check('blender: the run itself is unchanged (same python, no extra fields)', on.cmds.filter(q => q.cmd === 'run').every(q => Object.keys(q).sort().join() === 'cmd,id,python'), JSON.stringify(on.cmds.filter(q => q.cmd === 'run')))
  const calm = await one('b-calm', { hand: () => ({ on: true, calm: true }) }), off = await one('b-off', { hand: () => ({ on: false }) }), old = await one('b-old', { old: true })
  check('blender: Less motion is passed on (calm: the ring jumps, the view stays)', calm.cmds.filter(q => q.cmd === 'hand').every(q => q.calm === true) && on.cmds.filter(q => q.cmd === 'hand').every(q => q.calm === false))
  check('blender: switched off, no hand command at all', !off.cmds.some(q => q.cmd === 'hand') && off.cmds.length === 5, off.cmds.map(q => q.cmd).join())
  check('blender: an older add-on (no hand) and the hand off give the same results as with it', JSON.stringify(old.res) === JSON.stringify(on.res) && JSON.stringify(off.res) === JSON.stringify(on.res), JSON.stringify([on.res, old.res]))
  check('blender: targets and captions worked out from the code', JSON.stringify(aimOf('o = bpy.data.objects["Tree"]\no.vertex_groups.new(name="Leaves")')) === '{"target":"Tree:Leaves","say":"Working on Tree"}' && aimOf('m = bpy.data.materials.new("Bark")\nbpy.data.objects.get("Trunk").data.materials.append(m)').say === 'Painting Trunk')
}

/* ---- 2b. Godot: the stand-in spawn of tests/godot-test.mjs, recording each command */
{
  const one = async (name, hand) => {
    const data = path.join(tmp, name), got = [], socks = new Set(); let server = null
    const fakeSpawn = (exe, args, opts) => { server = net.createServer(s => { socks.add(s); let b = ''; s.setEncoding('utf8'); s.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const q = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); got.push(q); s.write(JSON.stringify({ id: q.id, ok: true, ...(q.cmd === 'hello' ? { version: '4.8-fake', pid: process.pid } : q.cmd === 'edit' ? { done: q.ops.map(o => ({ op: o.op, path: o.name ?? o.node })) } : {}) }) + '\n') } }) }); server.listen(0, '127.0.0.1', () => fs.writeFileSync(opts.env.TIFFANY_LINK, JSON.stringify({ port: server.address().port, token: 't', pid: process.pid, project: args[2] }))); return { pid: 1, exitCode: null, on() {}, unref() {} } }
    const exe = path.join(data, 'Godot_v4.8-stable_win64.exe'); fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(exe, '')
    const g = godot({ data, exe, spawn: fakeSpawn, waitMs: 5000, hand }), res = []
    res.push(await g.call('godot_new', { name: 'Hand Game' })); res.push(await g.call('godot_edit', { ops: [{ op: 'add', type: 'Sprite2D', name: 'Player', props: { position: [100, 80] } }, { op: 'set', node: 'Player', props: { position: [300, 200] } }, { op: 'attach', node: 'Player', script: 'res://player.gd' }, { op: 'remove', node: 'Enemy' }] }))
    res.push(await g.call('godot_script', { path: 'res://player.gd', code: 'extends Sprite2D\n', attach: 'Player' })); res.push(await g.call('godot_scene')); res.push(await g.call('godot_save')); res.push(await g.call('godot_run'))
    for (const s of socks) s.destroy(); server?.close(); return { res: res.map(r => r.text.replace(/in .*? in Godot/, '')), got: got.filter(q => q.cmd !== 'hello' && q.cmd !== 'inbox') }
  }
  const on = await one('g-on'), e = on.got.find(q => q.cmd === 'edit'), sc = on.got.find(q => q.cmd === 'script')
  check('godot: the edit carries the hand for every op: the node and what she is doing', JSON.stringify(e?.hand?.steps) === JSON.stringify([{ node: '.', say: 'Adding Player' }, { node: 'Player', say: 'Changing Player position' }, { node: 'Player', say: 'Putting player.gd on Player' }, { node: 'Enemy', say: 'Removing Enemy' }]) && e.hand.calm === false, JSON.stringify(e))
  check('godot: the ops themselves are unchanged', JSON.stringify(e.ops) === JSON.stringify([{ op: 'add', type: 'Sprite2D', name: 'Player', props: { position: [100, 80] } }, { op: 'set', node: 'Player', props: { position: [300, 200] } }, { op: 'attach', node: 'Player', script: 'res://player.gd' }, { op: 'remove', node: 'Enemy' }]))
  check('godot: a script goes to the node it is attached to; reading, saving and playing say so without pressing', sc?.hand?.node === 'Player' && sc.hand.say === 'Writing player.gd' && ['scene', 'save', 'run'].every(c => { const q = on.got.find(x => x.cmd === c); return q?.hand?.press === false && q.hand.say }), JSON.stringify(on.got.map(q => [q.cmd, q.hand])))
  const calm = await one('g-calm', () => ({ on: true, calm: true })), off = await one('g-off', () => ({ on: false }))
  check('godot: Less motion is passed on; switched off, nothing is added to any command', calm.got.filter(q => q.hand).every(q => q.hand.calm === true) && calm.got.some(q => q.hand) && !off.got.some(q => 'hand' in q), JSON.stringify(off.got.map(q => Object.keys(q))))
  check('godot: the same results with the hand on or off', JSON.stringify(on.res) === JSON.stringify(off.res), JSON.stringify([on.res, off.res]))
  check('godot: an added node is aimed at its parent first (the plugin moves to the new node once it exists)', aimOp({ op: 'add', parent: 'World', type: 'Node2D' }).node === 'World' && aimOp({ op: 'new_scene', path: 'res://l.tscn' }).node === null)
}

/* ---- 2c. the add-on and plugin keep the GPU rules: redraws only while moving, the handler removed when she rests */
{
  const py = fs.readFileSync(path.join(APP, 'studio', 'blender', 'tiffany_link.py'), 'utf8'), gd = fs.readFileSync(path.join(APP, 'studio', 'godot', 'addons', 'tiffany_link', 'plugin.gd'), 'utf8')
  check('blender add-on: draw handler added on demand and removed when she rests; the redraw timer stops by itself', /draw_handler_add\(_hand_draw/.test(py) && /draw_handler_remove\(h\["handle"\]/.test(py) && /def _hand_tick\(\):[\s\S]*?return 1 \/ 60\.0\n    h\["ticking"\] = False[\s\S]*?return None/.test(py) && /"hand": _hand_cmd/.test(py))
  check('godot plugin: overlays redrawn only while gliding or pressing, gone after she rests', /elif now < maxf\(_hand_t0 \+ _hand_dur, _hand_press \+ 0\.45\) \+ 0\.03:\n\t\tupdate_overlays\(\)/.test(gd) && /if now > _hand_until:\n\t\t_hand_on = false/.test(gd) && /set_force_draw_over_forwarding_enabled\(\)/.test(gd))
  const js = fs.readFileSync(path.join(APP, 'looks', 'shared', 'studio', 'hand.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\/\/.*$/gm, '')
  check('hand.js: no requestAnimationFrame and no endless animation anywhere in it', !/requestAnimationFrame|Infinity|infinite/.test(js) && !/ \/\/ /.test(js))
}

/* ---- 3. the whole chain: the engine, the stand-in Claude, the bridge, the video studio */
{
  const t2 = path.join(tmp, 'eng'), at = (...p) => path.join(t2, ...p), data = at('data'); for (const d of [data, at('home', 'Desktop'), at('home', '.claude', 'projects'), at('pf'), at('pd')]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', setupDone: true }))
  const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_BRAIN: at('brain'), APPDATA: t2, USERPROFILE: at('home'), ProgramFiles: at('pf'), ProgramW6432: at('pf'), 'ProgramFiles(x86)': at('pf'), ProgramData: at('pd') }
  const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] }), log = [], ears = new Set(); let errs = ''; E.stderr.on('data', d => { errs += d })
  readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } m.when = Date.now(); if (m.t?.startsWith('studio.')) log.push(m); for (const f of ears) f(m) })
  const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), wait = (f, what, ms = 30000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
  try {
    const hello = wait(m => m.t === 'engine', 'hello'); tell({ t: 'hello' }); await hello
    const done = wait(m => m.t === 'studio.reply' && m.app === 'video' && m.done, 'the hand tour', 60000); tell({ t: 'studio.ask', app: 'video', text: 'hand tour clip=' + A }); const end = await done
    const hands = log.filter(m => m.t === 'studio.video.hand'), states = log.filter(m => m.t === 'studio.video.state' && m.ai && m.touched?.length)
    check('chain: the stand-in Claude\'s video steps reach the screen with the hand first, each with its words', JSON.stringify(hands.map(m => m.say)) === JSON.stringify(['Adding a.mp4 to video', 'Trimming a to 1.5 s', 'Adding the title “Hello”', 'Moving a to 0.5 s']), JSON.stringify(hands.map(m => m.say)) + ' ' + end.text + errs.slice(-400))
    check('chain: each change lands at least 300 ms after the hand was told (the engine gives it 380)', states.length === 4 && states.every((s, i) => s.when - hands[i].when >= 300 && (!hands[i].id || s.touched.includes(hands[i].id))), JSON.stringify(states.map((s, i) => [s.touched, s.when - hands[i]?.when])))
    check('chain: the answer and its steps are as before', /toured c1/.test(end.text) && end.steps.length >= 2 && end.steps.every(s => s.state === 'ok'), JSON.stringify(end))
  } catch (e) { check('chain: the engine ran the hand tour', false, e.message + errs.slice(-600)) } finally { await new Promise(r => { E.once('exit', r); E.stdin.end(); setTimeout(() => { try { E.kill() } catch {} r() }, 8000) }) }
}

/* ---- 4. the screen, in headless Edge */
if (!EDGE) console.log('skip  the page checks: Microsoft Edge is not installed')
else {
  const page = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/looks/shared/app.css"></head><body class="oled">
<script>window.__raf = 0; { const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = f => { window.__raf++; return r(f) } } window.sent = []; window.chrome = { webview: { postMessage: m => sent.push(m), addEventListener() {} } }</script>
<script type="module">
import * as L from '/looks/shared/link.js'; import { hand } from '/looks/shared/studio/hand.js'; import { videoStudio } from '/looks/shared/studio/video.js'; import { photo } from '/looks/studio/photo.js'; import { motionStudio } from '/looks/shared/studio/motion.js'
window.L = L; window.M = motionStudio({ el: L.el, engine: L.engine, on: L.on, toast() {}, S: {} }); window.hand = hand; window.V = videoStudio({ el: L.el, engine: L.engine, on: L.on }); window.P = photo({}); window.log = []
const say = () => document.querySelector('.tiffhand .thsay'), rect = n => n ? n.getBoundingClientRect().toJSON() : null
L.on('studio.video.hand', m => { const n = m.id && document.querySelector('.vsclip[data-id="' + m.id + '"]'); log.push({ m, h: hand.at, r: rect(n), say: say()?.textContent, on: say()?.classList.contains('on'), t: performance.now() }) })
L.on('studio.motion.hand', m => { const c = document.querySelector('.mscanvas').getBoundingClientRect(), row = m.key != null && document.querySelector('.msrowt[data-id="' + m.id + '"]'); log.push({ mo: m, h: hand.at, c: c.toJSON(), row: row ? row.getBoundingClientRect().toJSON() : null, say: say()?.textContent, t: performance.now() }) })
L.on('studio.video.state', m => { if (m.ai && m.touched?.length) log.push({ state: m.touched, r: rect(document.querySelector('.vsclip[data-id="' + m.touched[0] + '"]')), t: performance.now() }) })
window.ready = true
</script></body></html>`
  /* a stand-in Photopea, served as www.photopea.com through the browser's own request interception: it answers the way Photopea does */
  const PP = `<!doctype html><script>const P = parent, RET = '\\u0001ret:', PING = '\\u0001ping'; window.got = []
const LAYERS = JSON.stringify({ name: 'test.png', width: 800, height: 600, resolution: 72, open: 1, active: 'Sky', layers: [{ name: 'Title', kind: 'text', bounds: [100, 400, 500, 480], text: 'Hi' }, { name: 'Sky', kind: 'layer', bounds: [0, 0, 800, 300] }] })
addEventListener('message', e => { const d = e.data; if (d instanceof ArrayBuffer) return P.postMessage('done', '*'); if (typeof d !== 'string') return
  if (d.startsWith('app.echoToOE(') && d.includes('ping')) { P.postMessage(PING, '*'); P.postMessage('done', '*'); return }
  P.postMessage(RET + (d.includes('activeLayer.name') ? LAYERS : 'ok'), '*'); P.postMessage('done', '*') })
setTimeout(() => P.postMessage('done', '*'), 50)</script>`
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
  const srv = http.createServer((q, s) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u === '/') return s.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(page); const f = path.join(APP, u); if (!f.startsWith(APP) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return s.writeHead(404).end(); s.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(fs.readFileSync(f)) })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-hand-edge-')), port = 9400 + Math.floor(Math.random() * 400)
  const edge = spawn(EDGE, ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--user-data-dir=' + prof, '--no-first-run', '--disable-extensions', '--remote-debugging-port=' + port, '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' })
  let ver; for (let i = 0; i < 80 && !ver; i++) { await nap(250); try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() } catch {} }
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
  let id = 0; const waits = new Map(), frames = []; let casting = false
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) return waits.get(m.id)?.(m)
    if (m.method === 'Fetch.requestPaused') cdp('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/html' }], body: Buffer.from(PP).toString('base64') })
    if (m.method === 'Page.screencastFrame') { if (casting) frames.push({ data: m.params.data, t: m.params.metadata.timestamp }); cdp('Page.screencastFrameAck', { sessionId: m.params.sessionId }) } }
  const cdp = (method, params = {}) => new Promise(r => { waits.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async (e, by = true) => { const r = await cdp('Runtime.evaluate', { expression: e, returnByValue: by, awaitPromise: true }); if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value }
  const shot = async f => { const s = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, f), Buffer.from(s.result.data, 'base64')) }
  try {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }); await cdp('Fetch.enable', { patterns: [{ urlPattern: 'https://www.photopea.com/*' }] })
    await cdp('Page.enable'); await cdp('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/` }); for (let i = 0; i < 60; i++) { await nap(100); if (await js('!!window.ready').catch(() => false)) break }
    /* the engine's video studio, its messages played into the page in order */
    let chain = Promise.resolve(); const V = videoStudio({ data: path.join(tmp, 'v3'), say: m => { chain = chain.then(() => js('L.emit(' + JSON.stringify(m) + ')').catch(e => console.log('emit', e.message))) }, track: p => (kids.add(p), p), pace: 300, lead: 380 })
    const q = async (n, o) => { const r = await V.call(n, o); await chain; return r }
    await q('video_state', { about: 'Checking the timeline' }); await nap(600)
    await cdp('Page.startScreencast', { format: 'png', everyNthFrame: 1 }); casting = true
    const a = JSON.parse((await q('video_add', { path: A, track: 'video' })).text), b = JSON.parse((await q('video_add', { path: B, track: 'video' })).text), c = JSON.parse((await q('video_add', { path: C, track: 'video' })).text)
    await q('video_edit', { ops: [{ op: 'trim', id: b.id, head: 1 }, { op: 'title', text: 'Tiffany’s cut', at: 0.5, len: 2.5 }, { op: 'split', id: c.id, t: c.at + 2 }, { op: 'fade', id: a.id, in: 0.5 }, { op: 'move', id: b.id, at: 4.4 }, { op: 'volume', id: a.id, vol: 0.6 }] })
    await q('video_preview_frame', { t: 2 }).catch(() => {}); await nap(900); casting = false; await cdp('Page.stopScreencast')
    const L = await js('log'), hs = L.filter(x => x.m), st = L.filter(x => x.state)
    const inside = (h, r, pad = 6) => h && r && h.x >= r.left - pad && h.x <= r.right + pad && h.y >= r.top - pad && h.y <= r.bottom + pad
    check('page: the hand was sent to every step (state, 3 adds, 6 ops, the frame)', hs.length === 11, hs.map(x => x.m.op).join())
    const each = st.map(s => { const h = [...hs].reverse().find(x => x.t <= s.t); return { s: s.state, op: h?.m.op, ok: h && (h.m.id ? (s.state.includes(h.m.id) || h.m.op === 'split') && inside(h.h, h.r) : inside(h.h, s.r, 45)), lead: s.t - (h?.t ?? 0) } })
    check('page: before each change it sat on that very clip (or the spot on the track a new one went)', each.length === 9 && each.every(x => x.ok), JSON.stringify(each))
    check('page: and it got there before the change landed (at least 300 ms ahead)', each.every(x => x.lead >= 300), JSON.stringify(each.map(x => x.lead)))
    const trim = hs.find(x => x.m.op === 'trim'), split = hs.find(x => x.m.op === 'split')
    check('page: it points at the exact spot: the trimmed end, the split point', trim.h.x - trim.r.left < 12 && Math.abs(split.h.x - (split.r.left + split.r.width * 0.4)) < 8, JSON.stringify([trim.h, trim.r, split.h, split.r]))
    check('page: the caption shows what she is doing, word for word, beside her', hs.every(x => x.on && x.say === x.m.say) && hs.some(x => /^Splitting c at \d+ s$/.test(x.say)), JSON.stringify(hs.map(x => x.say)))
    const fr = hs.find(x => x.m.op === 'frame'), scr = await js(`document.querySelector('.vsscreen').getBoundingClientRect().toJSON()`), st0 = hs.find(x => x.m.op === 'state'), scroll = await js(`document.querySelector('.vsscroll').getBoundingClientRect().toJSON()`)
    check('page: buttons and views too: the preview for a frame, the timeline for a look', inside(fr?.h, scr) && inside(st0?.h, scroll), JSON.stringify([fr, scr]))
    /* frames of it moving: the screencast as PNGs, and a short MP4 */
    const pick = frames.filter((_, i) => i % Math.max(1, Math.floor(frames.length / 14)) === 0).slice(0, 14); fs.readdirSync(OUT).filter(f => /^video-frame-\d+\.png$/.test(f)).forEach(f => fs.rmSync(path.join(OUT, f)))
    pick.forEach((f, i) => fs.writeFileSync(path.join(OUT, `video-frame-${String(i + 1).padStart(2, '0')}.png`), Buffer.from(f.data, 'base64')))
    if (FF && frames.length > 10) { const fd = path.join(tmp, 'cast'); fs.mkdirSync(fd); frames.forEach((f, i) => fs.writeFileSync(path.join(fd, `f${String(i).padStart(5, '0')}.png`), Buffer.from(f.data, 'base64'))); const dur = (frames.at(-1).t - frames[0].t) || 1; try { execFileSync(FF, ['-v', 'error', '-y', '-framerate', String(Math.max(5, Math.round(frames.length / dur))), '-i', path.join(fd, 'f%05d.png'), '-vf', 'scale=1280:-2', '-pix_fmt', 'yuv420p', path.join(OUT, 'video-hand.mp4')]) } catch (e) { console.log('mp4', e.message) } }
    check('page: frames of the hand moving saved (' + frames.length + ' screencast frames)', pick.length >= 8 && fs.existsSync(path.join(OUT, 'video-frame-01.png')), frames.length)
    /* it never takes a click: everything in it lets the mouse through, and a real click where it sits lands on the clip below */
    const aim = await js(`hand.to(document.querySelector('.vsclip[data-id="${c.id}"]'), 'Looking at c').then(() => hand.at)`); await nap(100)
    const pe = await js(`[document.querySelector('.tiffhand'), ...document.querySelectorAll('.tiffhand *')].every(n => getComputedStyle(n).pointerEvents === 'none') && !document.elementFromPoint(${aim.x}, ${aim.y}).closest('.tiffhand')`)
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: aim.x, y: aim.y, button: 'left', clickCount: 1 })
    await nap(150); const picked = await js(`document.querySelector('.vsclip[data-id="${c.id}"]').classList.contains('on')`)
    check('page: it never intercepts the mouse: pointer-events none throughout, and a real click on it picks the clip beneath', pe && picked, JSON.stringify({ pe, picked, aim }))
    /* your mouse in the same spot: it points from beside it, dimmed, never under it */
    const br = await js(`document.querySelector('.vsclip[data-id="${b.id}"]').getBoundingClientRect().toJSON()`), mx = br.left + br.width / 2, my = br.top + br.height / 2
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my }); await nap(50)
    const yi = await js(`hand.to(document.querySelector('.vsclip[data-id="${b.id}"]'), 'Trimming b').then(() => ({ ...hand.at, aside: document.querySelector('.tiffhand').classList.contains('aside') }))`)
    check('page: it yields when you work in the same spot (stays ' + Math.round(Math.hypot(yi.x - mx, yi.y - my)) + ' px from your mouse, dimmed)', Math.hypot(yi.x - mx, yi.y - my) >= 55 && yi.aside, JSON.stringify(yi))
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 995 }); await nap(2700)
    /* Less motion: it jumps, nothing animates */
    const lm = await js(`(() => { document.body.classList.add('still'); const n = document.querySelector('.vsclip[data-id="${a.id}"]'), r = n.getBoundingClientRect(), p = hand.to(n, 'Fading a in'), at = hand.at, an = document.querySelector('.tiffhand').getAnimations({ subtree: true }).length; return p.then(() => hand.press()).then(() => { const an2 = document.querySelector('.tiffhand').getAnimations({ subtree: true }).length; document.body.classList.remove('still'); return { at, an, an2, x: r.left + r.width / 2, y: r.top + r.height / 2 } }) })()`)
    check('page: Less motion makes it jump straight there (no glide, no ripple animation)', Math.abs(lm.at.x - lm.x) < 1.5 && Math.abs(lm.at.y - lm.y) < 1.5 && lm.an === 0 && lm.an2 === 0, JSON.stringify(lm))
    const gl = await js(`(() => { const p = hand.to(document.querySelector('.vsclip[data-id="${c.id}"]'), 'Back to c'), n = document.querySelector('.tiffhand').getAnimations({ subtree: true }).length, w = document.querySelector('.tiffhand').style.willChange; return p.then(() => ({ n, w, after: document.querySelector('.tiffhand').style.willChange })) })()`)
    check('page: without it, it glides (a transform animation, will-change only while moving)', gl.n >= 1 && gl.w === 'transform' && gl.after === '', JSON.stringify(gl))
    /* switched off */
    const so = await js(`(() => { document.body.classList.add('nohand'); return hand.to(document.querySelector('.vsclip')).then(r => { const hid = document.querySelector('.tiffhand').hidden; document.body.classList.remove('nohand'); return { r, hid, on: hand.on } }) })()`)
    check('page: Settings can switch it off: then it does nothing and is hidden', so.r === false && so.hid === true, JSON.stringify(so))
    /* resting: it docks, and then not one animation frame or animation runs */
    await js(`hand.to(document.querySelector('.vsclip'), 'Last step').then(() => hand.press())`)
    for (let i = 0; i < 40; i++) { await nap(500); if (await js(`document.querySelector('.tiffhand').classList.contains('docked') && !document.getAnimations().some(a => a.playState === 'running')`)) break }
    await js('window.__raf = 0'); await nap(3000)
    const idle = await js(`({ raf: window.__raf, running: document.getAnimations().filter(a => a.playState === 'running').map(a => a.animationName || a.id || a.effect?.target?.className), docked: document.querySelector('.tiffhand').classList.contains('docked'), will: document.querySelector('.tiffhand').style.willChange })`)
    check(`page: idle for 3 s after she rests: ${idle.raf} animation frames, ${idle.running.length} running animations, docked, no will-change`, idle.raf === 0 && idle.running.length === 0 && idle.docked && idle.will === '', JSON.stringify(idle))
    fs.writeFileSync(path.join(OUT, 'idle-evidence.json'), JSON.stringify({ when: new Date().toISOString(), idleMs: 3000, ...idle }, null, 1))
    await js(`hand.to(document.querySelector('.vsclip[data-id="${b.id}"]'), 'Trimming the intro to 3 s')`); await nap(700); await shot('video-hand.png')
    await js('V.close()'); V.close()
    /* ---- Photo: the hand over Photopea (the stand-in), at the picture, the layer she names, the Layers panel and the name when saving */
    await js(`P.show(true); 1`); for (let i = 0; i < 50; i++) { await nap(100); if (await js(`document.querySelector('.ppveil')?.hidden`)) break }
    const zone = `(() => { const r = document.querySelector('#photo iframe').getBoundingClientRect().toJSON(), wide = r.width >= 1200, R = wide ? 311 : 219, z = { r, wide, left: r.left + 38, top: r.top + 95, width: r.width - 38 - R, height: r.height - 95 }; return z })()`
    const emit = async (m, wait = true) => { const t0 = Date.now(); const at = await js(`(() => { window.sent.length = 0; L.emit(${JSON.stringify(m)}); return { ...hand.at, say: document.querySelector('.tiffhand .thsay').textContent, z: ${zone} } })()`); if (wait) for (let i = 0; i < 60; i++) { await nap(50); if (await js(`sent.some(s => s.includes('"studio.photo.done"') && s.includes(${JSON.stringify(m.id)}))`)) break } return { ...at, ms: Date.now() - t0 } }
    const tiny = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const o1 = await emit({ t: 'studio.photo.open', id: 'o1', by: 'Tiffany', say: 'Opening test.png', name: 'test.png', data: tiny })
    const z0 = o1.z
    check('photo: opening, the hand goes to the middle of the canvas with its caption, before Photopea gets the file', Math.abs(o1.x - (z0.left + z0.width / 2)) < 2 && Math.abs(o1.y - (z0.top + z0.height / 2)) < 2 && o1.say === 'Opening test.png' && o1.ms >= 250, JSON.stringify([o1, z0]))
    const onDoc = (z, x, y) => { const k = Math.min(1, z.width * .933 / 800, z.height * .933 / 600); return { x: z.left + z.width / 2 + (x - 400) * k, y: z.top + z.height / 2 + (y - 300) * k } }
    const r1 = await emit({ t: 'studio.photo.run', id: 'r1', by: 'Tiffany', say: 'Fading the title', script: 'var l = app.activeDocument.layers.getByName("Title"); l.opacity = 50' })
    const ex = onDoc(r1.z, 300, 440)
    check('photo: a step on a named layer: the hand goes to that layer on the picture', Math.abs(r1.x - ex.x) < 2 && Math.abs(r1.y - ex.y) < 2 && r1.say === 'Fading the title', JSON.stringify([r1, ex]))
    const r2 = await emit({ t: 'studio.photo.run', id: 'r2', by: 'Tiffany', say: 'Adding a title', script: 'var t = app.activeDocument.artLayers.add(); t.kind = LayerKind.TEXT; t.textItem.position = [600, 100]' }), ex2 = onDoc(r2.z, 600, 100)
    check('photo: text placed at a point: the hand goes to that point on the picture', Math.abs(r2.x - ex2.x) < 2 && Math.abs(r2.y - ex2.y) < 2, JSON.stringify([r2, ex2]))
    const l1 = await emit({ t: 'studio.photo.layers', id: 'l1', by: 'Tiffany', say: 'Looking at the layers' }), exl = l1.z.wide ? null : { x: l1.z.r.right - 198, y: l1.z.r.top + 131 }
    check('photo: reading the layers, it goes to the Layers panel (folded to its icon at this size)', exl && Math.abs(l1.x - exl.x) < 2 && Math.abs(l1.y - exl.y) < 2, JSON.stringify([l1, z0]))
    const nm = await js(`document.querySelector('.ppname').getBoundingClientRect().toJSON()`), s1 = await emit({ t: 'studio.photo.save', id: 's1', by: 'Tiffany', say: 'Saving edit.png', format: 'png' }, false)
    check('photo: saving, it goes to the picture\'s name', s1.x >= nm.left - 2 && s1.x <= nm.right + 2 && s1.y >= nm.top - 2 && s1.y <= nm.bottom + 2 && s1.say === 'Saving edit.png', JSON.stringify([s1, nm]))
    await nap(700); await shot('photo-hand.png')
    const own = await emit({ t: 'studio.photo.run', id: 'p1', say: 'yours', script: 'return 1' }), ownAt = await js('hand.at')
    check('photo: your own steps (no "by") never move it', own.x === s1.x && own.y === s1.y && ownAt.x === s1.x, JSON.stringify([own, s1]))
    await js(`P.show(false); 1`); check('photo: closing the studio hides the hand', await js(`document.querySelector('.tiffhand').hidden`))
    /* ---- Motion: the hand on the stage at the new layer, then on each keyframe as it drops onto the timeline */
    await js('log.length = 0'); let mc = Promise.resolve(); const M = motionStudio({ data: path.join(tmp, 'm-page'), say: m => { mc = mc.then(() => js('L.emit(' + JSON.stringify(m) + ')').catch(e => console.log('emit', e.message))) }, track: p => (kids.add(p), p), pace: 300, lead: 380 })
    const mq = async (n, o) => { const r = await M.call(n, o); await mc; return r }
    await mq('motion_scene', { new: true, name: 'Hand', dur: 3 }); await nap(500)
    const lid = JSON.parse((await mq('motion_layer', { ops: [{ op: 'add', type: 'circle', r: 90, fill: '#ff7a9c', x: 1400, y: 300 }], about: 'Adding a pink circle' })).text).ids[0]
    await mq('motion_keys', { keys: [{ id: lid, prop: 'x', list: [{ t: 0.4, v: 1400 }, { t: 1.6, v: 500 }] }], about: 'Sliding the circle left' }); await nap(300)
    const ml = (await js('log')).filter(x => x.mo), ad = ml.find(x => x.mo.x != null), k = Math.max(1, 1) && ad ? ad.c.width / 1920 : 0
    check('motion page: the hand sat on the stage where the new layer appears, with its caption', ad && Math.abs(ad.h.x - (ad.c.left + 1400 * k)) < 3 && Math.abs(ad.h.y - (ad.c.top + 300 * k)) < 3 && ad.say === 'Adding a pink circle', JSON.stringify(ad))
    const ks = ml.filter(x => x.mo.key != null)
    check('motion page: then on each keyframe\'s place on that layer\'s timeline row', ks.length === 2 && ks.every(x => x.row && Math.abs(x.h.x - (x.row.left + x.mo.key * 120)) < 3 && x.h.y > x.row.top && x.h.y < x.row.bottom && x.say === 'Sliding the circle left'), JSON.stringify(ks))
    await nap(250); await shot('motion-hand.png'); await js('M && document.querySelector("#mstudio") && 1')
  } catch (e) { check('page checks ran to the end', false, e.stack) } finally { ws.close(); edge.kill(); srv.close(); await nap(400); try { fs.rmSync(prof, { recursive: true, force: true }) } catch {} }
}

/* ---- 5. --real: one short look at each overlay in the real Blender and Godot (only ones started here, closed again after) */
if (REAL) await import(url(path.join(HERE, 'hand-real.mjs'))).then(m => m.real({ check, OUT, APP, tmp, nap })).catch(e => check('real Blender and Godot checks ran', false, e.stack))

for (const p of kids) if (p.exitCode === null) try { p.kill() } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
