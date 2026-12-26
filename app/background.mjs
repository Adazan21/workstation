// Turns a picture, a video or a Wallpaper Engine folder into a background for the workstation.
//   node background.mjs add <file or folder> [name]     node background.mjs check <name>     node background.mjs list
// A background is data only: one media file, an optional depth picture and background.json. Nothing in it is ever run.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'backgrounds')
export const PARTS = ['core', 'chat', 'projects', 'files', 'term', 'pc', 'use', 'runs', 'apps', 'skills'], EFFECTS = ['glow', 'water', 'dust', 'snow', 'rain', 'mist'], FOLLOWS = ['none', 'gpu', 'cpu', 'working']
const LIMIT = 1024 ** 3
// what a file really is, from its first bytes; its name is not trusted
export function kindOf(file) {
  const b = Buffer.alloc(16), h = fs.openSync(file, 'r'); try { fs.readSync(h, b, 0, 16, 0) } finally { fs.closeSync(h) } const at = (s, i = 0) => b.toString('latin1', i, i + s.length) === s
  if (b[0] === 0xff && b[1] === 0xd8) return ['image', 'jpg']; if (at('PNG', 1)) return ['image', 'png']; if (at('GIF8')) return ['image', 'gif']; if (at('BM')) return ['image', 'bmp']; if (at('RIFF') && at('WEBP', 8)) return ['image', 'webp']
  if (at('ftypavif', 4)) return ['image', 'avif']; if (at('ftyp', 4) && !/^(hei|mif|msf|qt)/.test(b.toString('latin1', 8, 12))) return ['video', 'mp4']; if (b.readUInt32BE(0) === 0x1a45dfa3) return ['video', 'webm']; return null
}
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined
/// Keeps only known fields with sane values, and says what it dropped.
export function clean(m, dir) {
  const notes = [], out = { version: 1 }, drop = t => { notes.push(t) }, inside = f => typeof f === 'string' && f === path.basename(f) && !/[\\/:]/.test(f) && fs.existsSync(path.join(dir, f)); m = m && typeof m === 'object' && !Array.isArray(m) ? m : {}
  for (const k of Object.keys(m)) if (!['version', 'name', 'file', 'depth', 'accent', 'dim', 'motion', 'views', 'effects', 'auto', 'source'].includes(k)) drop(`"${k}" is not a known field`)
  out.name = String(m.name ?? path.basename(dir)).slice(0, 60); if (typeof m.source === 'string') out.source = m.source.slice(0, 120)
  if (inside(m.file)) { const k = kindOf(path.join(dir, m.file)); if (k) { out.file = m.file; out.kind = k[0] } else drop('"file" is not a picture or video the workstation can show') } else drop('"file" must name a picture or video inside this folder')
  if (m.depth !== undefined) if (inside(m.depth) && kindOf(path.join(dir, m.depth))?.[0] === 'image') out.depth = m.depth; else drop('"depth" must name a picture inside this folder')
  if (m.accent !== undefined) if (/^#[0-9a-f]{6}$/i.test(m.accent)) out.accent = m.accent; else drop('"accent" must look like "#5b9bff"')
  if (m.dim !== undefined) if (num(m.dim, 0, .8) !== undefined) out.dim = num(m.dim, 0, .8); else drop('"dim" must be a number from 0 to 0.8')
  if (m.motion) { out.motion = {}; for (const k of ['parallax', 'drift', 'blocks']) if (m.motion[k] !== undefined) if (num(m.motion[k], 0, 1) !== undefined) out.motion[k] = num(m.motion[k], 0, 1); else drop(`"motion.${k}" must be a number from 0 to 1`) }
  const views = (v, tell) => { const r = {}; for (const [id, w] of Object.entries(v ?? {})) { const x = num(w?.x, 0, 1), y = num(w?.y, 0, 1), z = num(w?.zoom, 1, 4); if (!PARTS.includes(id)) tell(`"views.${id}" is not a part; use ${PARTS.join(', ')}`); else if (x === undefined || y === undefined) tell(`"views.${id}" needs x and y from 0 to 1`); else r[id] = { x, y, zoom: z ?? 1.6 } } return r }
  if (m.views) out.views = views(m.views, drop)
  if (m.effects !== undefined) { out.effects = []; for (const e of Array.isArray(m.effects) ? m.effects : []) { const a = Array.isArray(e?.area) && e.area.length === 4 ? e.area.map(v => num(v, 0, 1)) : [0, 0, 1, 1]; if (!EFFECTS.includes(e?.kind)) drop(`effect "${e?.kind}" is not known; use ${EFFECTS.join(', ')}`); else if (a.includes(undefined)) drop(`effect "${e.kind}" needs an area of four numbers from 0 to 1`); else if (out.effects.length === 4) drop('only the first 4 effects are used'); else out.effects.push({ kind: e.kind, area: a, strength: num(e.strength, 0, 1) ?? .5, follows: FOLLOWS.includes(e.follows) ? e.follows : 'none' }) } }
  if (m.auto && typeof m.auto === 'object') { const a = m.auto; out.auto = { views: views(a.views, () => {}) }; if (/^#[0-9a-f]{6}$/i.test(a.accent)) out.auto.accent = a.accent; if (num(a.dim, 0, .8) !== undefined) out.auto.dim = num(a.dim, 0, .8) }
  return { m: out, notes }
}
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\ufeff/, '')) } catch { return null } }
const write = (dir, m) => { const f = path.join(dir, 'background.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(m, null, 2)); fs.renameSync(f + '.tmp', f) }
const okId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(id)
export function list(root = ROOT) {
  if (!fs.existsSync(root)) return []
  return fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && okId(d.name)).flatMap(d => { const dir = path.join(root, d.name), raw = read(path.join(dir, 'background.json')); if (!raw) return []; const { m } = clean(raw, dir); return m.file ? [{ id: d.name, stamp: Math.round(fs.statSync(path.join(dir, m.file)).mtimeMs), ...m }] : [] })
}
/// The page studied the picture once: keep its findings under "auto", never over what a person or an AI wrote.
export function learn(id, auto, root = ROOT) { if (!okId(id)) return; const dir = path.join(root, id), raw = read(path.join(dir, 'background.json')); if (raw) write(dir, { ...raw, auto: clean({ auto }, dir).m.auto }) }

// ---- Wallpaper Engine
/// scene.pkg is a plain container: a version, a table of names, then the files. Some textures hold a whole JPG or PNG; take the largest.
export function fromPackage(file) {
  if (fs.statSync(file).size > LIMIT) return null; const b = fs.readFileSync(file); let p = 0; const int = () => { const v = b.readInt32LE(p); p += 4; return v }, str = () => { const n = int(); if (n < 0 || n > 4096 || p + n > b.length) throw Error('not a package'); p += n; return b.toString('utf8', p - n, p) }
  try { if (!/^PKGV/.test(str())) return null; const n = int(), files = []; if (n < 0 || n > 20000) return null; for (let i = 0; i < n; i++) files.push({ name: str(), at: int(), size: int() }); let best = null
    for (const f of files) { if (!/\.(tex|png|jpe?g)$/i.test(f.name) || f.at < 0 || f.size < 0 || p + f.at + f.size > b.length) continue; const d = b.subarray(p + f.at, p + f.at + f.size)
      for (const [sig, end, tail, ext] of [[Buffer.from([0xff, 0xd8, 0xff]), Buffer.from([0xff, 0xd9]), 2, 'jpg'], [Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.from('IEND'), 8, 'png']]) { const i = d.indexOf(sig), j = d.lastIndexOf(end); if (i >= 0 && j > i && j + tail - i > (best?.data.length ?? 2e4)) best = { data: d.subarray(i, j + tail), ext, name: f.name } } }
    return best } catch { return null }
}
/// Finds what to show in a Wallpaper Engine folder. Programs and web pages in it are never run.
function fromEngine(dir) {
  const j = read(path.join(dir, 'project.json')); if (!j) throw Error('There is no readable project.json in that folder.'); const type = String(j.type ?? '').toLowerCase(), name = String(j.title ?? path.basename(dir)), at = f => { const p = path.resolve(dir, String(f ?? '')); return f && p.startsWith(path.resolve(dir) + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile() ? p : null }
  const still = why => { const p = at(j.preview); if (!p || kindOf(p)?.[0] !== 'image') throw Error(`${why} There is no preview picture to use instead.`); return { file: p, name, note: why + ' Its preview picture is used, which may be small. BACKGROUNDS.md tells an AI model how to rebuild more of it.' } }
  if (type === 'video') { const p = at(j.file); if (p && kindOf(p)?.[0] === 'video') return { file: p, name }; return still('Its video is in a format that cannot be shown here.') }
  if (type === 'scene') { const p = at('scene.pkg'), pic = p && fromPackage(p); if (pic) return { data: pic.data, ext: pic.ext, name, note: `The largest picture in the scene (${pic.name}) is used; its own animations are not carried over.` }; return still('Its scene is packed in a way the script cannot open.') }
  if (type === 'web') return still('It is a web page, and pages from strangers are not run on your desktop.')
  return still('It is a program, and programs are never run.')
}
export function add(from, name, root = ROOT) {
  from = path.resolve(String(from).replace(/^"|"$/g, '')); if (!fs.existsSync(from)) throw Error('There is nothing at ' + from)
  let src = fs.statSync(from).isDirectory() ? fromEngine(from) : path.basename(from).toLowerCase() === 'project.json' ? fromEngine(path.dirname(from)) : { file: from, name: path.basename(from, path.extname(from)) }
  const kind = src.data ? ['image', src.ext] : kindOf(src.file); if (!kind) throw Error('That file is not a picture or video this can show. Use JPG, PNG, WebP, AVIF, GIF, BMP, MP4 or WebM.'); if (src.file && fs.statSync(src.file).size > LIMIT) throw Error('That file is over 1 GB.')
  name = String(name || src.name).slice(0, 60); const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'background'; let id = base; for (let i = 2; fs.existsSync(path.join(root, id)); i++) id = base + '-' + i
  const dir = path.join(root, id), file = kind[0] === 'video' ? 'video.' + kind[1] : 'picture.' + kind[1]; fs.mkdirSync(dir, { recursive: true }); if (src.data) fs.writeFileSync(path.join(dir, file), src.data); else fs.copyFileSync(src.file, path.join(dir, file))
  write(dir, { version: 1, name, source: path.basename(from), file }); return { id, name, kind: kind[0], note: src.note ?? '' }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2); try {
    if (cmd === 'add' && a) { const r = add(a, b); console.log(`Added "${r.name}" as backgrounds/${r.id}.${r.note ? '\n' + r.note : ''}\nIt is in the list in Backdrop mode.`) }
    else if (cmd === 'check' && okId(a)) { const dir = path.join(ROOT, a), raw = read(path.join(dir, 'background.json')); if (!raw) throw Error('backgrounds/' + a + '/background.json is missing or is not valid JSON.'); const { m, notes } = clean(raw, dir); console.log(notes.length ? notes.map(n => 'PROBLEM: ' + n).join('\n') : 'Everything in background.json is valid.'); console.log(JSON.stringify(m, null, 2)); process.exitCode = notes.length ? 1 : 0 }
    else if (cmd === 'list') for (const m of list()) console.log(`${m.id}: ${m.name} (${m.kind})`)
    else { console.log('Use: add <picture, video or Wallpaper Engine folder> [name] | check <name> | list'); process.exitCode = 1 }
  } catch (e) { console.log(e.message); process.exitCode = 1 }
}
