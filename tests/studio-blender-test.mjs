// The Blender link (app/studio/blender.mjs) against a stand-in Blender: a small node server that speaks the add-on's protocol.
// Checks starting, the token, every AI tool, the glowing status, docking, finding a Blender started before a restart, and stopping.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import { fileURLToPath } from 'node:url'
const W = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app'), { blender, findBlender, TOOLS } = await import('file:///' + path.join(W, 'studio', 'blender.mjs').replace(/\\/g, '/'))
const here = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-blender-')), fake = path.join(here, 'fake-blender.mjs')
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + x)) }
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
fs.writeFileSync(fake, `import net from 'node:net'; import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import os from 'node:os'
const token = crypto.randomBytes(32).toString('hex'), f = process.env.TIFFANY_LINK_FILE, args = process.argv.slice(2); let file = args.find(a => a.endsWith('.blend')) || null, names = []
const png = path.join(os.tmpdir(), 'fake-blender-' + process.pid + '.png'); fs.writeFileSync(png, Buffer.from('${PNG}', 'base64'))
const srv = net.createServer(s => { let b = ''; s.setEncoding('utf8'); s.on('error', () => {}); s.on('data', d => { b += d; let n; while ((n = b.indexOf('\\n')) >= 0) { const q = JSON.parse(b.slice(0, n)); b = b.slice(n + 1); if (q.token !== token) return s.destroy()
  const r = q.cmd === 'ping' ? { ok: true, pid: process.pid, args } : q.cmd === 'run' ? (q.python.includes('raise') ? { ok: false, out: 'Traceback: boom' } : (names.push(q.python), { ok: true, out: 'ran ' + q.python.length })) : q.cmd === 'scene' ? { ok: true, objects: names.map((n, i) => ({ name: 'Obj' + i })), file } : q.cmd === 'snapshot' ? { ok: true, path: png, how: 'viewport' } : q.cmd === 'save' ? (q.path || file ? { ok: true, path: file = q.path || file } : { ok: false, error: 'never saved' }) : q.cmd === 'open' ? { ok: true, path: file = q.path } : q.cmd === 'quit' ? { ok: true } : { ok: false, error: 'Unknown command.' }
  s.write(JSON.stringify({ ...r, id: q.id }) + '\\n'); if (q.cmd === 'quit') setTimeout(() => process.exit(0), 100) } }) })
srv.listen(0, '127.0.0.1', () => setTimeout(() => { fs.writeFileSync(f + '.tmp', JSON.stringify({ port: srv.address().port, token, pid: process.pid })); fs.renameSync(f + '.tmp', f) }, 300))
`)
const said = [], say = m => said.push(m), toasts = []
const mk = () => blender({ here: W, data: path.join(here, 'data'), say, toast: t => toasts.push(t), exe: process.execPath, pre: [fake], wait: 10e3 })
const B = mk()

check('five tools, each with a name, words and a schema', TOOLS.length === 5 && TOOLS.every(t => t.function.name.startsWith('blender_') && t.function.description.length > 40 && t.function.parameters.type === 'object'))
const r1 = await B.call('blender_run', { python: 'bpy.ops.mesh.primitive_cube_add()' })
check('blender_run starts Blender and runs the code', !r1.bad && /ran 33/.test(r1.text), JSON.stringify(r1))
const link = JSON.parse(fs.readFileSync(path.join(here, 'data', 'studio', 'blender-link.json'), 'utf8'))
check('the link file holds a port, a token and the pid', link.port > 0 && link.token.length === 64 && link.pid > 0)
check('a Blender started by an AI tool is docked too', said.some(m => m.t === 'dock.ask' && m.pid === link.pid && m.mode === 'side'))
check('it was started with the add-on and maximised', said.some(m => m.t === 'studio.app' && m.on) && (await B.send('ping')).args.join(' ').includes('--window-maximized --python ' + path.join(W, 'studio', 'blender', 'tiffany_link.py')))
check('the glowing status came on while it worked', said.some(m => m.t === 'studio.busy' && m.on && m.text === 'Tiffany is working in Blender…'))
await new Promise(r => setTimeout(r, 1100))
check('and went off after', said.filter(m => m.t === 'studio.busy').at(-1).on === false)
const err = await B.call('blender_run', { python: 'raise Exception("boom")' })
check('a Python error comes back as an error with its traceback', err.bad && /boom/.test(err.text))
check('empty code is refused', (await B.call('blender_run', { python: '  ' })).bad)
const sc = await B.call('blender_scene'); check('blender_scene describes the scene', !sc.bad && JSON.parse(sc.text).objects.length === 1, sc.text)
const sn = await B.call('blender_snapshot'); check('blender_snapshot returns the PNG itself', !sn.bad && sn.image === PNG && fs.existsSync(sn.path))
check('saving an unsaved scene with no path says so', (await B.call('blender_save', {})).bad)
const sv = await B.call('blender_save', { path: path.join(here, 'a.blend') }); check('blender_save saves to a path', !sv.bad && sv.text.includes('a.blend'))
check('a wrong token gets no answer', await new Promise(ok => { const s = net.connect(link.port, '127.0.0.1', () => s.write(JSON.stringify({ token: 'x', id: 1, cmd: 'ping' }) + '\n')); let got = ''; s.on('data', d => { got += d }); s.on('close', () => ok(got === '')); s.on('error', () => ok(true)) }))
const op = await B.call('blender_open', {}); check('blender_open on a running Blender asks to dock it beside the desktop', !op.bad && said.filter(m => m.t === 'dock.ask' && m.pid === link.pid && m.mode === 'side' && m.name === 'Blender').length >= 1)
const bf = path.join(here, 'b.blend'); fs.writeFileSync(bf, 'BLENDER')
await B.act['blender.open']({ path: bf }); check('a .blend from Files opens in the running Blender', JSON.parse((await B.call('blender_scene')).text).file === bf)
check('a file that is not a .blend is refused', (await B.call('blender_open', { path: path.join(here, 'x.txt') })).bad)

const B2 = mk() /* the desktop restarted: the same Blender is found again, not a second one */
const r2 = await B2.call('blender_run', { python: 'print(1)' }); check('after a restart it finds the Blender already open', !r2.bad && B2.state().link.pid === link.pid)
said.length = 0; await B2.stop({ force: true }); await new Promise(r => setTimeout(r, 300))
let gone = true; try { process.kill(link.pid, 0); gone = false } catch {}
check('stop closes Blender, undocks it and clears the link', gone && said.some(m => m.t === 'dock.ask' && m.mode === 'off') && !fs.existsSync(path.join(here, 'data', 'studio', 'blender-link.json')))
const none = blender({ here: W, data: path.join(here, 'data2'), say, exe: path.join(here, 'nope.exe') })
check('no Blender set up gives a clear answer', /not set up/.test((await none.call('blender_run', { python: 'x' })).text))
check('findBlender finds blender.exe in a version folder', (fs.mkdirSync(path.join(here, 'tb', 'blender-5.3.1-windows-x64'), { recursive: true }), fs.writeFileSync(path.join(here, 'tb', 'blender-5.3.1-windows-x64', 'blender.exe'), ''), findBlender(path.join(here, 'tb'))) === path.join(here, 'tb', 'blender-5.3.1-windows-x64', 'blender.exe'))
await B.stop({ force: true }); fs.rmSync(here, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
