// Tiffany's hand in the real Blender (tools\blender) and Godot (tools\godot): one short look at each overlay, with screenshots.
// Run by tests/hand-test.mjs --real. Each app is started here with its own data folder and link file, and only the process started here is closed;
// a Blender or Godot the person has open is never touched.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), url = p => 'file:///' + p.replace(/\\/g, '/'), TOOLS = [path.join(HERE, '..', 'tools'), 'D:\\Workstation\\tools'].find(d => fs.existsSync(d))
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const pids = name => { try { return execFileSync('tasklist', ['/FI', `IMAGENAME eq ${name}`, '/FO', 'CSV', '/NH']).toString().split('\n').map(l => +(l.split('","')[1] ?? 0)).filter(Boolean) } catch { return [] } }

export async function real({ check, OUT, APP, tmp, nap }) {
  const { blender, findBlender } = await import(url(path.join(APP, 'studio', 'blender.mjs'))), { godot } = await import(url(path.join(APP, 'studio', 'godot.mjs')))
  const bexe = TOOLS && findBlender(path.join(TOOLS, 'blender')), gdir = TOOLS && path.join(TOOLS, 'godot'), gexe = gdir && fs.existsSync(gdir) && fs.readdirSync(gdir).find(f => /^Godot_v4.*_win64\.exe$/i.test(f) && !/console/i.test(f))
  /* ---- Blender */
  if (!bexe) console.log('skip  real Blender: tools\\blender is not there')
  else {
    const theirs = pids('blender.exe'), B = blender({ here: APP, data: path.join(tmp, 'real-b'), say: () => {}, exe: bexe, wait: 180e3 }); let pid = null
    try {
      const blend = path.join(tmp, 'hand-check.blend'); execFileSync(bexe, ['-b', '--factory-startup', '--python-expr', `import bpy; bpy.ops.wm.save_as_mainfile(filepath=r"${blend}")`], { stdio: 'ignore' }) /* started with a file, Blender shows no splash over the view */
      const o = await B.call('blender_open', { path: blend }); pid = B.state().link?.pid; check('real blender: started its own Blender with the link add-on', !o.bad && pid && !theirs.includes(pid), o.text); await nap(2500)
      const view = async () => (await B.send('run', { python: 'v = [a for a in bpy.context.screen.areas if a.type == "VIEW_3D"][0].spaces.active.region_3d\nprint(tuple(round(x, 3) for x in v.view_location))' })).out.trim()
      const v0 = await view(), r = await B.call('blender_run', { python: 'bpy.ops.mesh.primitive_cylinder_add(radius=0.35, depth=1.6, location=(3, 1.5, 0.8))\nt = bpy.context.active_object\nt.name = "Trunk"', about: 'Planting the trunk' })
      await nap(700); const peek = await B.send('hand', { peek: true }), v1 = await view()
      check('real blender: the ring is drawn at the trunk, with its caption, while she works', !r.bad && peek.drawing === true && peek.target === 'Trunk' && peek.say === 'Planting the trunk', JSON.stringify(peek))
      check('real blender: the view eased over to frame it (the person had not touched it)', v0 !== v1, v0 + ' -> ' + v1)
      const shot = async f => { const p = path.join(OUT, f); fs.rmSync(p, { force: true }); await B.send('run', { python: `bpy.ops.screen.screenshot(filepath=r"${p}", check_existing=False)` }); return fs.existsSync(p) }
      check('real blender: screenshot of the ring and caption in the viewport', await shot('blender-hand.png'))
      await B.send('run', { python: 'bpy.ops.mesh.primitive_ico_sphere_add(radius=0.9, location=(3, 1.5, 2.3))\nbpy.context.active_object.name = "Leaves"' }); const h = await B.send('hand', { target: 'Leaves', say: 'Adding the leaves' }); await nap(160)
      check('real blender: a glide to the next object, caught halfway', h.ok && h.lead === 400 && await shot('blender-hand-glide.png'), JSON.stringify(h))
      await nap(5200); const rest = await B.send('hand', { peek: true })
      check('real blender: a few seconds after her last step the draw handler is removed and no timer runs', rest.drawing === false && rest.ticking === false, JSON.stringify(rest))
    } catch (e) { check('real blender: the check ran', false, e.stack) } finally { await B.stop({ force: true }).catch(() => {}); if (pid && alive(pid)) try { process.kill(pid) } catch {} await nap(500); check('real blender: only the Blender started here was closed', !(pid && alive(pid)) && theirs.every(alive), JSON.stringify({ pid, theirs })) }
  }
  /* ---- Godot */
  if (!gexe) console.log('skip  real Godot: tools\\godot is not there')
  else {
    const theirs = pids(gexe), G = godot({ data: path.join(tmp, 'real-g'), here: APP, exe: path.join(gdir, gexe), waitMs: 180e3 }); let pid = null
    try {
      const n = await G.call('godot_new', { name: 'Hand Check' }); pid = G.state()?.pid; check('real godot: started its own Godot editor with the link plugin', !n.bad && pid && !theirs.includes(pid), n.text); await nap(4000)
      const e1 = await G.call('godot_edit', { ops: [{ op: 'add', type: 'ColorRect', name: 'Player', props: { position: [160, 140], size: [150, 100], color: '#ff7a9c' } }] }); await nap(900)
      const e2 = await G.call('godot_edit', { ops: [{ op: 'add', type: 'ColorRect', name: 'Goal', props: { position: [620, 360], size: [120, 120], color: '#35d399' } }] }); await nap(450)
      const p = path.join(OUT, 'godot-hand.png'); fs.rmSync(p, { force: true })
      const ev = await G.call('godot_eval', { code: `await RenderingServer.frame_post_draw\nvar img = EditorInterface.get_base_control().get_viewport().get_texture().get_image()\nimg.save_png("${p.replace(/\\/g, '/')}")\nvar sel = EditorInterface.get_selection().get_selected_nodes()\nreturn [plugin._hand_on, plugin._hand_say, plugin._hand_framed, sel.size(), str(sel[0].name) if sel.size() else ""]` })
      const got = (() => { try { const r = JSON.parse(ev.text).result; return typeof r === 'string' ? JSON.parse(r) : r } catch { return null } })() /* the plugin gives arrays back as Godot's text for them */
      check('real godot: the ring and caption are on the node she added, which is selected', !e1.bad && !e2.bad && got?.[0] === true && got[1] === 'Adding Goal' && got[4] === 'Goal' && fs.existsSync(p), ev.text)
      check('real godot: the 2D view was framed on it (Center Selection), the person not using the view', got?.[2] >= 1, ev.text)
      await nap(5000); const r2 = await G.call('godot_eval', { code: 'return plugin._hand_on' })
      check('real godot: a few seconds after her last step the ring is gone (overlays no longer redrawn)', /"result":false/.test(r2.text), r2.text)
    } catch (e) { check('real godot: the check ran', false, e.stack) } finally { await G.quit().catch(() => {}); for (let i = 0; i < 40 && pid && alive(pid); i++) await nap(250); if (pid && alive(pid)) try { process.kill(pid) } catch {} await nap(500); check('real godot: only the Godot started here was closed', !(pid && alive(pid)) && theirs.every(alive), JSON.stringify({ pid, theirs })) }
  }
}
