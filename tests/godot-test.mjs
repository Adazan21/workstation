// The Godot studio module against a fake editor: no Godot is started. A stand-in "spawn" opens a local server that speaks the plugin's protocol
// and writes the link file, the way the real plugin does. node tests/godot-test.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import assert from 'node:assert/strict'
import { godot, patchProject, unpatchProject, folderName, TOOLS } from '../app/studio/godot.mjs'

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-test-')), seen = [], toasts = [], got = [], spawned = []
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c40000000049454e44ae426082', 'hex').toString('base64')
const socks = new Set(); let server = null, answer = q => ({ ok: true })
function fakeSpawn(exe, args, opts) {
  spawned.push({ exe, args, link: opts.env.TIFFANY_LINK, detached: opts.detached })
  const token = 'tok' + spawned.length
  server = net.createServer(s => { socks.add(s); s.on('close', () => socks.delete(s)); let b = ''; s.setEncoding('utf8'); s.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const q = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); got.push(q); if (q.token !== token) { s.destroy(); continue } s.write(JSON.stringify({ id: q.id, ...(q.cmd === 'hello' ? { ok: true, version: '4.8-fake', pid: process.pid } : answer(q)) }) + '\n') } }) })
  server.listen(0, '127.0.0.1', () => setTimeout(() => fs.writeFileSync(opts.env.TIFFANY_LINK, JSON.stringify({ port: server.address().port, token, pid: process.pid, project: args[2] })), 300))
  return { pid: 4242, exitCode: null, on() {}, unref() {} }
}
const exe = path.join(data, 'Godot_v4.8-stable_win64.exe'); fs.writeFileSync(exe, '')
const g = godot({ data, exe, say: m => seen.push(m), toast: t => toasts.push(t), spawn: fakeSpawn, waitMs: 5000 })
let n = 0; const ok = (name, f) => f().then(() => { n++; console.log('ok  ', name) }, e => { console.log('FAIL', name, '\n', e); process.exitCode = 1 })

await ok('tools are well formed and recognised', async () => {
  for (const t of TOOLS) { assert.equal(t.type, 'function'); assert.match(t.function.name, /^godot_/); assert.equal(t.function.parameters.type, 'object'); assert.ok(g.has(t.function.name)) }
  assert.ok(!g.has('show_file')); assert.ok(['godot_new', 'godot_open', 'godot_scene', 'godot_edit', 'godot_script', 'godot_run', 'godot_stop', 'godot_snapshot'].every(g.has))
})
await ok('project.godot gets the plugin and the game helper once', async () => {
  const a = patchProject('config_version=5\r\n\r\n[application]\r\n\r\nconfig/name="X"\r\n')
  assert.match(a, /\[editor_plugins\]\n\nenabled=PackedStringArray\("res:\/\/addons\/tiffany_link\/plugin.cfg"\)/); assert.match(a, /\[autoload\]\n\nTiffanyGame="\*res:\/\/addons\/tiffany_link\/game.gd"/)
  assert.equal(patchProject(a), a)
  const b = patchProject('[autoload]\n\nFoo="*res://foo.gd"\n\n[editor_plugins]\n\nenabled=PackedStringArray("res://addons/other/plugin.cfg")\n')
  assert.match(b, /PackedStringArray\("res:\/\/addons\/other\/plugin.cfg", "res:\/\/addons\/tiffany_link\/plugin.cfg"\)/); assert.match(b, /\[autoload\]\n\nTiffanyGame=.*\nFoo=/)
})
await ok('with the link built in (Workstation Engine), project.godot loses only what was ours', async () => {
  const tpl = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'app', 'studio', 'godot', 'template', 'project.godot'), 'utf8'), clean = unpatchProject(tpl)
  assert.ok(!/tiffany/i.test(clean) && !/\[autoload\]|\[editor_plugins\]/.test(clean) && clean.includes('run/main_scene'), clean)
  const mine = 'config_version=5\n\n[autoload]\n\nScore="*res://score.gd"\n\n[editor_plugins]\n\nenabled=PackedStringArray("res://addons/other/plugin.cfg")\n', back = unpatchProject(patchProject(mine))
  assert.ok(back.includes('Score="*res://score.gd"') && back.includes('PackedStringArray("res://addons/other/plugin.cfg")') && !/tiffany/i.test(back), back)
  assert.equal(unpatchProject(mine), mine)
})
await ok('folder names are safe', async () => { assert.equal(folderName('My: Game?/x'), 'My Gamex'); assert.equal(folderName('  '), 'My Game'); assert.equal(folderName('a.. '), 'a') })
await ok('no project open: a clear error, nothing started', async () => { const r = await g.call('godot_scene'); assert.ok(r.bad); assert.match(r.text, /godot_new or godot_open/); assert.equal(spawned.length, 0) })
await ok('godot_open refuses a folder without project.godot', async () => { const r = await g.call('godot_open', { path: data }); assert.ok(r.bad); assert.match(r.text, /no Godot project/i) })
let dir
await ok('godot_new makes the project, starts the editor on it, docks it and glows', async () => {
  const r = await g.call('godot_new', { name: 'Space: Run' }); assert.ok(!r.bad, r.text)
  dir = path.join(data, 'studio', 'games', 'Space Run'); assert.ok(r.text.includes(dir))
  assert.ok(fs.existsSync(path.join(dir, 'main.tscn'))); assert.ok(fs.existsSync(path.join(dir, 'addons', 'tiffany_link', 'plugin.gd')))
  assert.match(fs.readFileSync(path.join(dir, 'project.godot'), 'utf8'), /config\/name="Space: Run"/)
  assert.deepEqual(spawned[0].args, ['--editor', '--path', dir]); assert.ok(spawned[0].detached); assert.ok(spawned[0].link.startsWith(path.join(data, 'studio', 'godot')))
  assert.deepEqual(seen.find(m => m.t === 'dock.ask'), { t: 'dock.ask', pid: process.pid, mode: 'side', name: 'Godot' })
  assert.ok(seen.some(m => m.t === 'studio.busy' && m.on && m.text === 'Tiffany is building…'))
  await new Promise(r => setTimeout(r, 1700)); assert.ok(seen.some(m => m.t === 'studio.busy' && m.on === false))
})
await ok('a second project with the same name gets its own folder', async () => { const d = g.make('Space: Run'); assert.equal(path.basename(d), 'Space Run 2') })
await ok('edits, scripts and runs reach the editor with the token', async () => {
  answer = q => q.cmd === 'edit' ? { ok: true, done: q.ops.map(o => ({ op: o.op, path: o.name })) } : q.cmd === 'scene' ? { ok: true, scene: 'res://main.tscn', main: 'res://main.tscn', nodes: [{ path: '.', type: 'Node2D', depth: 0, props: {} }, { path: 'Player', type: 'Node2D', depth: 1, script: 'res://player.gd', props: { position: 'Vector2(1, 2)' } }] } : q.cmd === 'script' ? { ok: false, path: q.path, error: 'Written, but Godot could not compile it', log: ['SCRIPT ERROR: x'] } : { ok: true, playing: q.cmd === 'run' }
  const e = await g.call('godot_edit', { ops: [{ op: 'add', type: 'Node2D', name: 'Player' }] }); assert.ok(!e.bad); assert.match(e.text, /Player/)
  const last = got.at(-1); assert.equal(last.cmd, 'edit'); assert.equal(last.token, 'tok1'); assert.deepEqual(last.ops, [{ op: 'add', type: 'Node2D', name: 'Player' }])
  const s = await g.call('godot_scene'); assert.match(s.text, /  Player \(Node2D\) script res:\/\/player.gd/)
  const w = await g.call('godot_script', { path: 'res://p.gd', code: 'extends Node' }); assert.ok(w.bad); assert.match(w.text, /SCRIPT ERROR/)
  assert.match((await g.call('godot_run')).text, /playing/); assert.match((await g.call('godot_stop')).text, /Stopped/)
})
await ok('a snapshot is saved and sent back as a picture', async () => {
  answer = q => q.cmd === 'shot' ? { ok: true, what: q.what, w: 1, h: 1, png: PNG } : { ok: true }
  const r = await g.call('godot_snapshot', { what: 'game' }); assert.ok(!r.bad); assert.equal(r.image, PNG); assert.ok(fs.existsSync(r.file)); assert.equal(fs.readFileSync(r.file).subarray(1, 4).toString(), 'PNG')
})
await ok('after the link drops, the next call finds the editor again through its link file', async () => {
  for (const s of socks) s.destroy(); await new Promise(r => setTimeout(r, 100)); assert.equal(g.state(), null)
  const before = spawned.length; answer = () => ({ ok: true, playing: false })
  const r = await g.call('godot_stop'); assert.ok(!r.bad, r.text); assert.equal(spawned.length, before)
})
await ok('the page can open a project (Files, bar)', async () => { await g.act['godot.open']({ path: path.join(dir, 'project.godot') }); assert.match(toasts.at(-1), /Workstation Engine is open: Space Run/) })
console.log(`\n${n} passed`); process.exit(process.exitCode ?? 0)
