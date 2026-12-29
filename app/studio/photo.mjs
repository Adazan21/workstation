// The Photo studio, engine side. Photopea (a free Photoshop-like editor) runs inside the desktop page, docked on the right; these are
// the tools a desktop chat uses to edit pictures in it live, in front of the person. Each call goes to the page as {t:'studio.photo.*', id}
// and waits for the page's {t:'studio.photo.done', id}. Pictures go between this PC and the page only; nothing is uploaded.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const T = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })
const ABOUT = { type: 'string', description: 'A few words for the person about this step, shown on screen while it runs, e.g. "Adding the title"' }
export const PHOTO_TOOLS = [
  T('photo_open', "Opens a picture from this PC in the Photo studio: Photopea, a free Photoshop-like editor docked in the person's desktop, so you can edit it live while they watch. Opens the studio if it is closed. Give the full path, or just the file's name to find it in their usual folders. PNG, JPG, WebP, GIF, BMP, PSD, TIFF, SVG, XCF, PDF and camera raw files work. To start from a blank canvas instead, call photo_run with app.documents.add(width, height, 72, \"Name\").", { path: { type: 'string', description: 'Full path, or the name or part of the name to look for' }, about: ABOUT }, ['path']),
  T('photo_run', "Runs a Photopea script in the Photo studio, live on the person's screen. Scripts are JavaScript using the Photoshop scripting DOM, for example: var d = app.activeDocument; d.width; d.height; var t = d.artLayers.add(); t.kind = LayerKind.TEXT; t.textItem.contents = 'Hi'; t.textItem.size = 48; t.textItem.position = [40, 80]; var c = new SolidColor(); c.rgb.hexValue = 'FFFFFF'; t.textItem.color = c; d.activeLayer = d.layers[d.layers.length - 1]; d.activeLayer.applyGaussianBlur(4); d.resizeImage(w, h); d.crop([l, t, r, b]); d.selection.select([[x,y],...]); layer.opacity = 50; layer.duplicate(); d.flatten(); app.documents.add(w, h). End with return value (a string, number or plain data) to get it back as Result; app.echoToOE(text) sends text back too. Photopea cannot eval, its catch blocks do not run, and it does not say what went wrong when a script fails (you are told it stopped partway, or had a syntax error): keep each call to one small step so the person can follow, then check your work with photo_layers or photo_snapshot.", { script: { type: 'string', description: 'The Photopea script' }, about: ABOUT }, ['script']),
  T('photo_layers', "Describes the picture open in the Photo studio: its name, size in pixels, resolution, and every layer from the top (name, kind, visible, opacity, blend mode, bounds, and the words of text layers)."),
  T('photo_snapshot', "A small PNG of the Photo studio's picture as it is now, so you can see your work.", { size: { type: 'number', description: 'Longest side in pixels, 128 to 1024 (default 768)' } }),
  T('photo_save', "Saves the Photo studio's picture to a file on this PC. format: png, jpg, webp, gif, bmp, psd, tiff, svg or pdf, by default from the file's extension; jpg and webp take a quality, e.g. jpg:0.9. It does not replace an existing file unless overwrite is true or it is the file that was opened.", { path: { type: 'string', description: 'Full path of the file to write' }, format: { type: 'string' }, overwrite: { type: 'boolean' }, about: ABOUT }, ['path']),
]
const OPENS = /\.(png|jpe?g|jfif|gif|webp|bmp|ico|avif|heic|psd|psb|tiff?|svg|xcf|pdf|tga|dds|raw|cr2|cr3|nef|arw|dng|orf|rw2|sketch|xd|ai|eps|emf|wmf)$/i
const WRITES = { png: 'png', jpg: 'jpg', jpeg: 'jpg', webp: 'webp', gif: 'gif', bmp: 'bmp', psd: 'psd', tif: 'tiff', tiff: 'tiff', svg: 'svg', pdf: 'pdf' }
const MOST = 40 * 2 ** 20

// say: to the page; find: a file's name to a full path in the person's usual folders (or nothing)
export function photoStudio({ say, toast = () => {}, find = async () => null }) {
  const waits = new Map(), was = { path: null }
  const ask = (t, o, ms = 90000) => new Promise(ok => {
    const id = crypto.randomUUID(), timer = setTimeout(() => { waits.delete(id); ok({ bad: true, text: 'The Photo studio did not answer in time. It may still be loading: try again in a moment.' }) }, ms)
    waits.set(id, r => { clearTimeout(timer); waits.delete(id); ok(r) }); say({ t: 'studio.photo.' + t, id, ...o })
  })
  async function where(p) {
    p = String(p ?? '').trim().replace(/^["'`]+|["'`]+$/g, ''); if (!p) return null
    if (/^[A-Za-z]:[\\/]/.test(p)) return fs.existsSync(p) && fs.statSync(p).isFile() ? p : null
    return (await find(path.basename(p))) ?? null
  }
  async function open(p, by, about) {
    const f = await where(p); if (!f) return { bad: true, text: `No file "${p}" was found. Give its full path.` }
    if (!OPENS.test(f)) return { bad: true, text: 'The Photo studio opens pictures (PNG, JPG, WebP, GIF, BMP, PSD, TIFF, SVG, XCF, PDF, raw). ' + path.basename(f) + ' is not one.' }
    const n = fs.statSync(f).size; if (n > MOST) return { bad: true, text: `${path.basename(f)} is ${Math.round(n / 2 ** 20)} MB; the Photo studio takes up to 40 MB.` }
    const r = await ask('open', { by, say: about || 'Opening ' + path.basename(f), name: path.basename(f), data: fs.readFileSync(f).toString('base64') }, 120000)
    if (!r.bad) was.path = f; return r
  }
  async function save(q) {
    const f = String(q.path ?? '').trim().replace(/^["'`]+|["'`]+$/g, '')
    if (!/^[A-Za-z]:[\\/]/.test(f)) return { bad: true, text: 'Give the full path to save to, like C:\\Users\\you\\Pictures\\edit.png.' }
    if (/^[A-Za-z]:[\\/](windows|program files|program files \(x86\)|programdata)([\\/]|$)/i.test(f)) return { bad: true, text: 'Save pictures somewhere of the person\'s own, not in a system folder.' }
    const [fmt, quality] = String(q.format || path.extname(f).slice(1)).toLowerCase().split(':'), kind = WRITES[fmt]
    if (!kind) return { bad: true, text: 'Say a format: png, jpg, webp, gif, bmp, psd, tiff, svg or pdf.' }
    if (fs.existsSync(f) && !q.overwrite && path.resolve(f) !== path.resolve(was.path ?? '')) return { bad: true, text: `${f} already exists. Pick another name, or pass overwrite: true if the person wants it replaced.` }
    const r = await ask('save', { by: 'Tiffany', say: q.about || 'Saving ' + path.basename(f), format: kind + (quality && /^(jpg|webp)$/.test(kind) && +quality > 0 && +quality <= 1 ? ':' + quality : '') }, 120000)
    if (r.bad) return r; const b = Buffer.from(String(r.data ?? ''), 'base64'); if (!b.length) return { bad: true, text: 'The Photo studio sent nothing back. Is a picture open?' }
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); return { text: `Saved ${f} (${kind}, ${Math.max(1, Math.round(b.length / 1024))} KB).` }
  }
  async function call(c, q) {
    switch (q.call) {
      case 'photo_open': return open(q.path ?? q.file, 'Tiffany', q.about)
      case 'photo_run': return String(q.script ?? '').trim() ? ask('run', { by: 'Tiffany', say: q.about || 'Running a step', script: String(q.script) }) : { bad: true, text: 'Give the script to run.' }
      case 'photo_layers': return ask('layers', { by: 'Tiffany', say: q.about || 'Looking at the layers' })
      case 'photo_snapshot': return ask('snap', { by: 'Tiffany', say: q.about || 'Taking a look', max: Math.min(1024, Math.max(128, Math.round(+q.size) || 768)) })
      case 'photo_save': return save(q)
    }
    return { bad: true, text: 'There is no such Photo tool.' }
  }
  const act = {
    'studio.photo.done': ({ id, t, ...r }) => waits.get(id)?.(r),
    /* Files: Edit in Photo */
    'studio.photo.load': ({ path: p }) => open(p).then(r => { if (r.bad) toast(r.text) }),
  }
  return { tools: PHOTO_TOOLS, owns: name => typeof name === 'string' && name.startsWith('photo_'), call, act }
}
