import os from 'node:os'
// Node test of app/studio/video.mjs with a fake screen: builds a 3-clip edit with a title and a crossfade through the AI tools, renders a still, exports with AMF, checks with ffprobe.
import { videoStudio, TOOLS } from '../app/studio/video.mjs'
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import assert from 'node:assert/strict'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = path.join(os.tmpdir(), 'video-studio-test'), CL = path.join(os.tmpdir(), 'wsp', 'studio-video', 'clips') /* test clips made with ffmpeg testsrc */
fs.rmSync(DATA, { recursive: true, force: true })
const said = [], kids = new Set(), s = videoStudio({ data: DATA, say: m => said.push(m), toast: t => said.push({ t: 'toast', text: t }), track: p => { kids.add(p); return p }, pace: 30 })
const call = async (n, q = {}) => { const r = await s.call(n, q); if (r.bad) console.log('BAD', n, r.text); return r }
const ok = (c, m) => { assert.ok(c, m); console.log('ok -', m) }
ok(TOOLS.length === 7 && TOOLS.every(t => t.function.name.startsWith('video_')), 'seven video_ tools declared (two for paper edits)')
let r = JSON.parse((await call('video_state')).text); ok(r.clips.length === 0, 'empty timeline to start')
const a = JSON.parse((await call('video_add', { path: path.join(CL, 'a.mp4'), track: 'video' })).text)
const b = JSON.parse((await call('video_add', { path: path.join(CL, 'b.mp4') })).text)
const c = JSON.parse((await call('video_add', { path: path.join(CL, 'c.mp4'), track: 'video' })).text)
ok(a.at === 0 && b.at === 4 && c.at === 9, `clips placed end to end (${a.at}, ${b.at}, ${c.at})`)
r = await call('video_edit', { ops: [
  { op: 'trim', id: b.id, head: 1 },          /* b now 4..8 from source 1s, len 4 */
  { op: 'move', id: b.id, at: 4 },
  { op: 'fade', id: b.id, cross: 1 },          /* b slides to 3, overlapping a by 1; c follows */
  { op: 'split', id: c.id, t: 9.5 },
  { op: 'volume', id: a.id, vol: 0.5 },
  { op: 'fade', id: a.id, in: 0.5 },
  { op: 'title', text: 'Tiffany’s cut', at: 0.5, len: 2.5, pos: 'centre' },
  { op: 'add', path: path.join(CL, 'music.mp3'), track: 'music', at: 0 },
  { op: 'nonsense', id: 'x' },
] })
const er = JSON.parse(r.text); console.log(er)
ok(er.done.length === 8 && er.failed.length === 1, 'eight ops done, the unknown one reported')
r = JSON.parse((await call('video_state')).text); const byId = Object.fromEntries(r.clips.map(x => [x.id, x]))
ok(byId[b.id].at === 3 && byId[b.id].in === 1 && byId[b.id].len === 4 && byId[b.id].crossfade === 1, 'trim + crossfade moved b to overlap a')
ok(r.clips.filter(x => x.track === 'video').length === 4, 'split made four video clips')
ok(r.clips.some(x => x.track === 'title' && x.text === 'Tiffany’s cut'), 'title on the title track')
ok(r.clips.some(x => x.track === 'music'), 'music track')
ok(said.some(m => m.t === 'studio.video.ai' && m.on) && said.some(m => m.t === 'studio.video.state' && m.touched?.length), 'screen told: AI chip and touched clips')
ok(said.some(m => m.t === 'studio.video.show'), 'studio opened on the screen')
console.log('total', r.total)
let t0 = Date.now(); r = await call('video_preview_frame', { t: 3.5 }); const png = /is (.+\.png)/.exec(r.text)?.[1]; console.log(r.text, Date.now() - t0, 'ms')
ok(png && fs.statSync(png).size > 1000, 'preview frame PNG at 3.5s (mid-crossfade)')
r = await call('video_preview_frame', { t: 1.5 }); fs.copyFileSync(/is (.+\.png)/.exec(r.text)[1], path.join(os.tmpdir(), 'frame-title.png')); fs.copyFileSync(png, path.join(os.tmpdir(), 'frame-cross.png'))
const out = path.join(os.tmpdir(), 'video-studio-out', 'test-edit.mp4'); t0 = Date.now(); r = await call('video_export', { path: out, preset: '1080p' }); console.log(r.text, Date.now() - t0, 'ms')
ok(!r.bad && fs.existsSync(out), 'export finished')
const pr = JSON.parse(execFileSync('D:\\Workstation\\tools\\ffmpeg\\ffprobe.exe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', out]).toString())
const v = pr.streams.find(x => x.codec_type === 'video'), au = pr.streams.find(x => x.codec_type === 'audio'); console.log(v.codec_name, v.width + 'x' + v.height, au?.codec_name, pr.format.duration, pr.format.tags?.encoder)
ok(v.codec_name === 'h264' && v.width === 1920 && au && Math.abs(+pr.format.duration - JSON.parse((await call('video_state')).text).total) < .2, 'MP4 has H.264 1080p + audio, right length')
ok(/h264_amf/.test(r.text), 'encoded on the AMD card (h264_amf)')
execFileSync('D:\\Workstation\\tools\\ffmpeg\\ffmpeg.exe', ['-v', 'error', '-i', out, '-f', 'null', '-']); ok(true, 'decodes end to end without errors')
ok(said.filter(m => m.t === 'studio.video.progress').length >= 2, 'progress messages sent')
const files = fs.readdirSync(path.join(DATA, 'studio', 'video')).filter(f => f.endsWith('.json')); ok(files.includes('current.json') && files.length >= 2, 'project saved as JSON: ' + files.join(', '))
for (const ex of ['hevc', 'av1']) { const o2 = path.join(os.tmpdir(), 'video-studio-out', 'test-' + ex + '.mp4'); r = await call('video_export', { path: o2, preset: ex }); console.log(ex, r.text) }
s.close(); for (const p of kids) if (p.exitCode === null) p.kill(); console.log('all passed'); process.exit(0)
