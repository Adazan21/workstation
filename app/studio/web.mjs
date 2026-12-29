// The web studio, engine side: a website as real files (index.html, style.css and whatever else it needs) in <data>/studio/web/<name>/, with a
// small project file beside them (.web-studio.json: the sections, the theme, who changed what) and the undo history (.web-history.json).
// The screen (looks/shared/studio/web.js) shows the site live in a sandboxed frame, served from here on 127.0.0.1 with a random port and a secret
// in every address, from the open project's folder only. Tiffany's changes arrive through the desktop's MCP door (bridge.mjs -> engine.mjs door ->
// call() here) and are played onto the page as steps, each with a target (what it is about) and a caption (what she is doing), so the person
// watches the site being built: a section's box appears, its heading types on, its words and pictures fade in, its styles settle, and the code
// streams beside it. The person's own edits (text typed into the page, code changed in the panel) come back as studio.web.edit, can be undone,
// and are what web_state shows her. Messages to the screen are all studio.web.*.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { findEdge } from '../webs.mjs'
import { TEMPLATES, THEME, BASE, FONTS } from './web/templates.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const nap = ms => new Promise(r => setTimeout(r, ms))
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
const slugOf = s => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const textOf = h => String(h ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
const TAGS = ['section', 'header', 'footer', 'nav', 'main', 'aside', 'article', 'div']
const TYPES = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.pdf': 'application/pdf' }
const TEXTY = /\.(html?|css|m?js|json|webmanifest|txt|md|xml|svg)$/i
export const DEVICES = { desktop: { w: 1440, h: 900, name: 'Desktop' }, tablet: { w: 820, h: 1180, mobile: true, name: 'Tablet' }, phone: { w: 390, h: 844, mobile: true, name: 'Phone' } }
/* what the page's player reveals, by kind, in the order they come in the section: headings, words (and buttons and links), pictures */
export const KINDS = { H: 'h1,h2,h3,h4,h5,h6', T: 'p,li,blockquote,figcaption,button,a,label,dt,dd,td,th,summary,time,cite', M: 'img,svg,picture,video,canvas' }
const KIND_RE = /<(h[1-6]|p|li|blockquote|figcaption|button|a|label|dt|dd|td|th|summary|time|cite|img|svg|picture|video|canvas)(?=[\s>/])/gi
const kindOf = t => /^h[1-6]$/i.test(t) ? 'H' : /^(img|svg|picture|video|canvas)$/i.test(t) ? 'M' : 'T'
/* a zip of the export, by hand: Node 20 has deflate but no crc32 */
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c } return t })()
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
export function zipOf(entries) {
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), parts = [], dir = []; let off = 0
  for (const e of entries) { const name = Buffer.from(e.name.replace(/\\/g, '/'), 'utf8'), raw = e.data, z = zlib.deflateRawSync(raw, { level: 9 }), use = z.length < raw.length, body = use ? z : raw, crc = crc32(raw), h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(use ? 8 : 0, 8); h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28)
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(use ? 8 : 0, 10); c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42)
    parts.push(h, name, body); dir.push(c, name); off += 30 + name.length + body.length }
  const cd = Buffer.concat(dir), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16)
  return Buffer.concat([...parts, cd, end])
}
/* Edge over --remote-debugging-pipe (fds 3 and 4, NUL between messages), as the AI browsers do: no debugging port is opened for anything else */
function pipeLink(w, r) {
  let parts = [], n = 0; const waits = new Map(), ears = new Set()
  r.on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const s = Buffer.concat(parts).toString('utf8'); parts = []; let m; try { m = JSON.parse(s) } catch { continue } if (m.id) { const x = waits.get(m.id); if (x) { waits.delete(m.id); clearTimeout(x.t); m.error ? x.no(Error(m.error.message)) : x.ok(m.result) } } else for (const f of ears) try { f(m) } catch {} } if (d.length) parts.push(d) })
  r.on('error', () => {}); w.on('error', () => {})
  const send = (method, params = {}, sessionId, ms = 30e3) => new Promise((ok, no) => { if (w.destroyed) return no(Error('Edge closed.')); const id = ++n, t = setTimeout(() => { waits.delete(id); no(Error('Edge did not answer in time.')) }, ms); waits.set(id, { ok, no, t }); w.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
  const end = why => { for (const [, x] of waits) { clearTimeout(x.t); x.no(Error(why)) } waits.clear() }
  return { send, on: f => { ears.add(f); return () => ears.delete(f) }, end }
}

const P_ = { type: 'string' }
export const TOOLS = [
  { name: 'web_state', description: "The person's Web studio: the open site's sections (id, name, tag, html, css), its theme (CSS variables) and site-wide CSS, its other files, what is on their screen now (device, the section they chose, the one in view, the code panel), and the edits THEY made by hand since you last looked (keep those). Also lists their other sites. Call it first; it opens the studio on their screen. open: the folder name of another site to open instead.", parameters: { type: 'object', properties: { open: { type: 'string', description: 'Open another of their sites by its folder name (from projects)' } } } },
  { name: 'web_new', description: 'Starts a new site in its own folder and opens it on their screen. template: landing, portfolio, business, event or links (a link-in-bio page) builds that template in front of them, section by section; leave it out for a blank page and build it yourself with web_style and web_section. name: a short name for the site (also its folder). title and description: the page title and the search-engine description.', parameters: { type: 'object', properties: { name: P_, template: { type: 'string', enum: ['landing', 'portfolio', 'business', 'event', 'links'] }, prompt: { type: 'string', description: 'What the site is for, in their words (kept with the project)' }, title: P_, description: P_, caption: { type: 'string', description: 'What you say on screen while it starts' } } } },
  { name: 'web_section', description: 'Adds, changes, moves or removes one section of the page, played live: the box appears, headings type on, words and pictures fade in, the styles settle, and the code streams beside it. op: add, edit, move or remove. html: the inside of the section (it is wrapped in <tag id="ID" data-section="ID">); use .wrap for the centred column. css: this section\'s own CSS, every rule starting with #ID; use the theme variables (var(--accent), var(--surface), var(--space)...). Built in: .wrap, .btn (.btn.ghost), .eyebrow, .muted, .grid (auto columns; set --min), .card. caption: what you are doing, shown on screen, such as "Adding a pricing table with three plans…". For move: before or after another section id, or at (0 = first). Pictures: inline SVG, or files you brought in with web_file (images/...). No external links to scripts, fonts or pictures.', parameters: { type: 'object', properties: { op: { type: 'string', enum: ['add', 'edit', 'move', 'remove'] }, id: { type: 'string', description: 'The section id (letters, numbers and dashes). For add, made from name if left out.' }, name: { type: 'string', description: 'A short name for the outline, like Pricing' }, tag: { type: 'string', enum: TAGS }, class: { type: 'string' }, html: P_, css: P_, before: P_, after: P_, at: { type: 'number' }, caption: P_ }, required: ['op'] } },
  { name: 'web_style', description: 'Sets the look of the whole site as CSS variables, played live as the page settles into it. colours: { bg, surface, text, muted, accent, accent2, onAccent, line }. fonts: { head, body, mono }: a CSS font stack, or one of the built-in system stacks: modern, text, geometric, serif, classic, rounded, mono (no web fonts are fetched). spacing: { space (section padding), gutter, max (column width), radius }. vars: any other --name: value pairs. css: site-wide CSS (replaces the old site-wide CSS). title and description: the page title and its description.', parameters: { type: 'object', properties: { colours: { type: 'object' }, fonts: { type: 'object' }, spacing: { type: 'object' }, vars: { type: 'object' }, css: P_, title: P_, description: P_, caption: P_ } } },
  { name: 'web_file', description: 'Writes any other file of the site, such as script.js (it is added to the page by itself), another page, or a picture copied from this PC. path: where it goes in the site, like images/team.jpg. text: its contents, or from: the full path of a file on this PC to copy in. remove: true deletes it. index.html and style.css are made from the sections and the theme: change those with web_section and web_style.', parameters: { type: 'object', properties: { path: P_, text: P_, from: P_, remove: { type: 'boolean' }, caption: P_ }, required: ['path'] } },
  { name: 'web_preview_shot', description: "A PNG of the site as a visitor would see it, at a device size: desktop (1440 wide), tablet (820) or phone (390). full: the whole page (default) or just the first screen. section: scroll to that section first. Returns the picture and its path. Use it to check your own work, on desktop and on phone.", parameters: { type: 'object', properties: { device: { type: 'string', enum: ['desktop', 'tablet', 'phone'] }, full: { type: 'boolean' }, section: P_ } } },
  { name: 'web_export', description: 'Saves the site as a folder of plain static files that works offline or on any web host, plus a .zip of it beside the folder. path: the folder to make (new or empty, or an earlier export of this site); default Documents\\Websites\\<name>.', parameters: { type: 'object', properties: { path: P_, zip: { type: 'boolean' } } } },
].map(f => ({ type: 'function', function: f }))
const NAMES = new Set(TOOLS.map(t => t.function.name))

/// o: { data, say, toast?, track?, pace? (1 = normal speed of playback; smaller is quicker), edge? (msedge.exe), live? (the page's player script) }
export function webStudio(o) {
  const say = o.say, toast = o.toast ?? (() => {}), track = o.track ?? (p => p), PACE = o.pace ?? 1
  const DIR = path.join(o.data, 'studio', 'web'), SHOTS = path.join(DIR, '.shots'), LIVE = o.live ?? path.join(HERE, 'web', 'live.js'), DATA = path.resolve(o.data)
  fs.mkdirSync(SHOTS, { recursive: true })
  const blank = (name = 'My site') => ({ v: 1, id: crypto.randomBytes(4).toString('hex'), name, slug: '', title: name, description: '', prompt: '', lang: 'en-GB', theme: { ...THEME }, css: '', sections: [], log: [], seen: 0, exports: {}, made: Date.now(), at: Date.now() })
  const projDir = (p = P) => path.join(DIR, p.slug)
  const inside = (root, f) => { const a = path.resolve(root).toLowerCase(), b = path.resolve(f).toLowerCase(); return b === a || b.startsWith(a.endsWith(path.sep) ? a : a + path.sep) }
  const freeSlug = name => { const s = slugOf(name) || 'site'; let x = s, n = 2; while (fs.existsSync(path.join(DIR, x))) x = `${s}-${n++}`; return x }
  const load = slug => { const d = path.join(DIR, slug), j = JSON.parse(fs.readFileSync(path.join(d, '.web-studio.json'), 'utf8')); const p = { ...blank(), ...j, slug }; let h = { undo: [], redo: [] }; try { h = { undo: [], redo: [], ...JSON.parse(fs.readFileSync(path.join(d, '.web-history.json'), 'utf8')) } } catch {} return { p, h } }
  let P, H = { undo: [], redo: [] }
  try { const cur = JSON.parse(fs.readFileSync(path.join(DIR, 'current.json'), 'utf8')); ({ p: P, h: H } = load(cur.slug)) } catch { P = null }
  const ensure = () => { if (!P) { P = blank(); P.slug = freeSlug(P.name) } return P } /* a blank page lives only here until something changes on it: no empty folder is left behind */
  const saved = () => !!P && fs.existsSync(path.join(projDir(), '.web-studio.json')), keep = () => { if (saved()) writeAll() }
  let busy = Promise.resolve(), ai = 0, plays = 0, rev = 0, seen = { open: false }
  const serial = f => (busy = busy.then(f, f))

  // ---- the files: index.html and style.css made from the project, written on every change
  const wrapOpen = s => `<${s.tag} id="${s.id}" data-section="${s.id}"${s.cls ? ` class="${esc(s.cls)}"` : ''}>`
  const rootCss = theme => ':root {\n' + Object.entries(theme).map(([k, v]) => `  ${k}: ${v};`).join('\n') + '\n}'
  const sectionCss = s => s.css?.trim() ? `/* section: ${s.name} (#${s.id}) */\n${s.css.trim()}\n` : ''
  function cssOf(p = P, { without } = {}) { return `/* Made in Workstation's Web studio. Change the variables below to restyle the whole site. */\n${rootCss(p.theme)}\n\n/* base */\n${BASE}\n` + (p.css?.trim() ? `\n/* site */\n${p.css.trim()}\n` : '') + p.sections.filter(s => s.id !== without).map(s => '\n' + sectionCss(s)).join('') }
  const has = f => { try { return fs.statSync(path.join(projDir(), f)).isFile() } catch { return false } }
  const headOf = (p = P) => `<!doctype html>\n<html lang="${esc(p.lang || 'en-GB')}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(p.title || p.name)}</title>\n` + (p.description ? `<meta name="description" content="${esc(p.description)}">\n` : '') + `<meta name="generator" content="Workstation Web studio">\n` + (has('favicon.svg') ? '<link rel="icon" href="favicon.svg">\n' : has('favicon.ico') ? '<link rel="icon" href="favicon.ico">\n' : '')
  let liveJs = null, liveAt = 0
  const live = () => { try { const t = fs.statSync(LIVE).mtimeMs; if (!liveJs || t !== liveAt) { liveJs = fs.readFileSync(LIVE, 'utf8'); liveAt = t } } catch { liveJs = '' } return liveJs }
  /* live: the studio's player and inline editing ride along (only in the preview, never in the files); empty: the bare page a new site's build starts from */
  function htmlOf(p = P, { live: lv = false, empty = false } = {}) {
    const style = empty ? `<style id="__ws_css">\n${cssOf({ ...p, sections: [] })}</style>\n` : '<link rel="stylesheet" href="style.css">\n'
    const body = empty ? '' : p.sections.map(s => `${wrapOpen(s)}\n${s.html.trim()}\n</${s.tag}>\n`).join('\n')
    return headOf(p) + style + '</head>\n<body>\n' + body + (has('script.js') && !empty ? '<script src="script.js" defer></script>\n' : '') + (lv ? `<script>\n${live()}\n</script>\n` : '') + '</body>\n</html>\n'
  }
  function writeAll() {
    const d = projDir(); fs.mkdirSync(d, { recursive: true }); P.at = Date.now()
    const put = (f, t) => { fs.writeFileSync(path.join(d, f + '.tmp'), t); fs.renameSync(path.join(d, f + '.tmp'), path.join(d, f)) }
    try { put('index.html', htmlOf()); put('style.css', cssOf()); put('.web-studio.json', JSON.stringify(P, null, 1)); put('.web-history.json', JSON.stringify({ undo: H.undo.slice(-40), redo: H.redo.slice(-40) })); fs.writeFileSync(path.join(DIR, 'current.json'), JSON.stringify({ slug: P.slug })) } catch (e) { console.error('studio.web save', e.message) }
  }
  function walk(d, rel = '', out = []) { let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }) } catch {} for (const e of l) { if (e.name.startsWith('.') || e.isSymbolicLink()) continue; const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) { if (rel.split('/').length < 8) walk(path.join(d, e.name), r, out) } else if (e.isFile()) out.push(r); if (out.length > 3000) break } return out }
  const files = () => walk(projDir()).sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a === 'style.css' ? -1 : b === 'style.css' ? 1 : a.localeCompare(b))).map(f => { let size = 0; try { size = fs.statSync(path.join(projDir(), f)).size } catch {} return { path: f, size } })
  const projects = () => { let l = []; try { l = fs.readdirSync(DIR, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.') && fs.existsSync(path.join(DIR, e.name, '.web-studio.json'))) } catch {} return l.map(e => { try { const j = JSON.parse(fs.readFileSync(path.join(DIR, e.name, '.web-studio.json'), 'utf8')); return { slug: e.name, name: j.name, at: j.at, sections: j.sections?.length ?? 0 } } catch { return null } }).filter(Boolean).sort((a, b) => b.at - a.at) }

  // ---- the preview: this project's folder only, on 127.0.0.1, behind a secret in every address
  const TOKEN = crypto.randomBytes(18).toString('hex'), server = http.createServer((q, s) => { try { serve(q, s) } catch (e) { s.writeHead(500); s.end() } })
  server.on('error', e => console.error('studio.web preview', e.message)); server.listen(0, '127.0.0.1'); server.unref?.()
  const port = () => server.address()?.port ?? 0, ORIGIN = () => `http://127.0.0.1:${port()}`
  const base = (p = P) => p ? `${ORIGIN()}/${TOKEN}/${p.id}/` : null
  const sameSecret = s => { const a = Buffer.from(String(s ?? '')), b = Buffer.from(TOKEN); return a.length === b.length && crypto.timingSafeEqual(a, b) }
  function serve(q, s) {
    const head = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }, no = (c, t = 'Not here.') => { s.writeHead(c, { ...head, 'Content-Type': 'text/plain; charset=utf-8' }); s.end(t) }
    if (q.method !== 'GET' && q.method !== 'HEAD') return no(405, 'Only reading.')
    if (q.headers.host !== `127.0.0.1:${port()}`) return no(403, 'No.') /* another name for this address (a DNS trick) is not this preview */
    if (/\.\.|%2e%2e|%5c|\\|%00/i.test(q.url)) return no(403, 'No.')
    let u; try { u = new URL(q.url, ORIGIN()) } catch { return no(400, 'Bad address.') }
    const seg = u.pathname.split('/'); if (!sameSecret(seg[1])) return no(403, 'No.')
    if (!P || seg[2] !== P.id) return no(404)
    let rel; try { rel = seg.slice(3).map(decodeURIComponent) } catch { return no(400, 'Bad address.') }
    if (rel.some(x => x.startsWith('.') || /[\\/:\0*?"<>|]/.test(x))) return no(403, 'No.')
    let r = rel.join('/'); if (!r || r.endsWith('/')) r += 'index.html'
    const dir = projDir(); let f = path.resolve(dir, ...r.split('/')); if (!inside(dir, f) || f === path.resolve(dir)) return no(403, 'No.')
    const csp = `default-src 'self' ${ORIGIN()}; script-src 'self' 'unsafe-inline' ${ORIGIN()}; style-src 'self' 'unsafe-inline' ${ORIGIN()}; img-src 'self' data: blob: ${ORIGIN()}; font-src 'self' data: ${ORIGIN()}; media-src 'self' data: blob: ${ORIGIN()}; connect-src 'self' ${ORIGIN()}; object-src 'none'; base-uri 'self'; form-action 'none'`
    const send = (type, body) => { s.writeHead(200, { ...head, 'Content-Type': type, 'Content-Length': body.length, 'Access-Control-Allow-Origin': '*', ...(/html/.test(type) ? { 'Content-Security-Policy': csp } : {}) }); s.end(q.method === 'HEAD' ? undefined : body) }
    if (r === 'index.html') return send(TYPES['.html'], Buffer.from(htmlOf(P, { live: u.searchParams.has('live'), empty: u.searchParams.has('empty') })))
    let st; try { st = fs.statSync(f); if (st.isDirectory()) { f = path.join(f, 'index.html'); st = fs.statSync(f) } } catch { return no(404) }
    let real; try { real = fs.realpathSync.native(f) } catch { return no(404) } if (!inside(fs.realpathSync.native(dir), real) || !st.isFile()) return no(403, 'No.') /* a link out of the folder goes nowhere */
    send(TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream', fs.readFileSync(real))
  }

  // ---- telling the screen
  const view = () => { ensure(); return { id: P.id, name: P.name, slug: P.slug, title: P.title, description: P.description, theme: P.theme, css: P.css, sections: P.sections, style: cssOf(), files: files(), url: base() + '?live=1', rev, dir: projDir(), projects: projects(), undo: { n: H.undo.length, label: H.undo.at(-1)?.label ?? '' }, redo: { n: H.redo.length, label: H.redo.at(-1)?.label ?? '' }, templates: Object.entries(TEMPLATES).map(([k, t]) => ({ k, name: t.name, does: t.does })), devices: DEVICES, base: BASE, fonts: FONTS } }
  let telling = null
  function tell(extra = {}) { const go = () => say({ t: 'studio.web.state', p: view(), ...extra }); clearTimeout(telling); if (extra.playing || extra.played || extra.now) return go(); telling = setTimeout(go, 40) }
  const aiOn = (on, text) => { ai = Math.max(0, ai + (on ? 1 : -1)); say({ t: 'studio.web.ai', on: ai > 0, text: text ?? 'Tiffany is building…' }) }
  const open = () => say({ t: 'studio.web.show' })

  // ---- the steps a change plays as, in the order they show on the page; each has a target (k, section, and which element) and a caption
  function groups(html) {
    const s = String(html).replace(/<!--[\s\S]*?-->|<(script|style|template|textarea)\b[\s\S]*?<\/\1\s*>/gi, m => ' '.repeat(m.length)), count = { H: 0, T: 0, M: 0 }, out = []; let m, last = null; KIND_RE.lastIndex = 0
    while ((m = KIND_RE.exec(s))) {
      const tag = m[1].toLowerCase(), k = kindOf(tag), n = count[k]++, at = m.index, void_ = tag === 'img', close = void_ ? s.indexOf('>', at) + 1 : (() => { const c = s.toLowerCase().indexOf('</' + tag, at); return c < 0 ? s.indexOf('>', at) + 1 : s.indexOf('>', c) + 1 })()
      if (tag === 'svg') KIND_RE.lastIndex = Math.max(KIND_RE.lastIndex, close) /* what is drawn inside a picture is the picture */
      if (last && at < last.end) { (last.r[k] ??= [n, n + 1])[1] = n + 1; last.end = Math.max(last.end, close); continue } /* inside the one before: it comes in with it */
      const kind = k === 'H' ? 'heading' : k === 'M' ? 'media' : 'text'
      if (last && kind !== 'heading' && last.kind === kind) { (last.r[k] ??= [n, n + 1])[1] = n + 1; last.end = Math.max(last.end, close); last.count++; continue } /* words after words, pictures after pictures: one step */
      last = { kind, r: { [k]: [n, n + 1] }, start: at, end: close, count: 1, tag, text: kind === 'heading' ? textOf(html.slice(at, close)) : '' }; out.push(last)
    }
    while (out.length > 7) { const i = out.findIndex((g, j) => j > 0 && g.kind !== 'heading' && out[j - 1].kind !== 'heading') ; const j = i > 0 ? i : out.length - 1, a = out[j - 1], b = out[j]; for (const k in b.r) { a.r[k] = a.r[k] ? [Math.min(a.r[k][0], b.r[k][0]), Math.max(a.r[k][1], b.r[k][1])] : b.r[k] } a.end = b.end; a.count += b.count; if (a.kind !== b.kind && a.kind !== 'heading') a.kind = 'text'; out.splice(j, 1) }
    return out
  }
  const sel = (id, k, n) => `[data-section="${id}"] :is(${KINDS[k]})` + (n != null ? ` #${n}` : '') /* the nth match in the section, for the screen and Tiffany's hand */
  const ms = n => Math.round(n * PACE)
  function addSteps(s, caption, { before } = {}) {
    const html = s.html.trim(), g = groups(html), steps = [], open_ = wrapOpen(s) + '\n'
    steps.push({ k: 'box', target: { section: s.id, sel: `[data-section="${s.id}"]` }, caption: caption || `Adding the ${s.name.toLowerCase()} section…`, section: { id: s.id, name: s.name, tag: s.tag, cls: s.cls, html }, before: before ?? null, css: cssOf(P, { without: s.id }), code: { tab: 'html', section: s.id, reset: true, text: open_ }, ms: ms(560) })
    let from = 0
    g.forEach((x, i) => { const upto = i === g.length - 1 ? html.length : g[i + 1].start, chunk = html.slice(from, upto) + (i === g.length - 1 ? `\n</${s.tag}>` : ''); from = upto
      const first = Object.entries(x.r)[0], what = x.kind === 'heading' ? `Writing the heading: “${short(x.text, 60)}”` : x.kind === 'media' ? (x.tag === 'svg' ? (x.count > 1 ? `Drawing ${x.count} small pictures…` : 'Drawing the picture…') : x.count > 1 ? `Bringing in ${x.count} pictures…` : 'Bringing in the picture…') : /^(li|dt|dd|td|th)$/.test(x.tag) ? `Filling in ${x.count > 1 ? x.count + ' items' : 'the list'}…` : /^(a|button)$/.test(x.tag) ? (x.count > 1 ? 'Adding the buttons…' : 'Adding a button…') : x.count > 2 ? 'Writing the words…' : 'Writing a line…'
      steps.push({ k: x.kind, target: { section: s.id, sel: sel(s.id, first[0], first[1][0]), kind: first[0], n: first[1][0] }, reveal: x.r, text: x.text || undefined, caption: what, code: { tab: 'html', section: s.id, text: chunk }, ms: ms(x.kind === 'heading' ? clamp(320 + x.text.length * 28, 500, 1500) : x.kind === 'media' ? 720 : clamp(480 + x.count * 70, 520, 1300)) }) })
    if (!g.length) steps.push({ k: 'text', target: { section: s.id, sel: `[data-section="${s.id}"]` }, reveal: {}, caption: 'Filling it in…', code: { tab: 'html', section: s.id, text: html + `\n</${s.tag}>` }, ms: ms(500) })
    steps.push({ k: 'style', target: { section: s.id, sel: `[data-section="${s.id}"]` }, caption: s.css?.trim() ? `Styling the ${s.name.toLowerCase()}: layout, colour and spacing…` : `Letting the ${s.name.toLowerCase()} take the site’s style…`, css: cssOf(), code: { tab: 'css', section: s.id, reset: true, text: sectionCss(s) || `/* #${s.id} uses the site’s base styles */` }, ms: ms(clamp(500 + (s.css?.length ?? 0) * 0.6, 700, 1600)) })
    return steps
  }
  async function play(steps) {
    if (!steps.length) return 0; const id = ++plays; open(); tell({ playing: id }); aiOn(true, steps[0].caption)
    try { for (const [i, s] of steps.entries()) { const m = { t: 'studio.web.step', play: id, i, n: steps.length, ...s }; say(m); o.onStep?.(m); await nap(s.ms ?? 0) } }
    finally { say({ t: 'studio.web.played', play: id }); aiOn(false); tell({ played: id }) }
    return id
  }

  // ---- changes: the same for Tiffany and the person; hers play, theirs are already on the page
  const SNAP = () => JSON.stringify({ title: P.title, description: P.description, theme: P.theme, css: P.css, sections: P.sections })
  const remember = (label, who) => { H.undo.push({ label, who, at: Date.now(), snap: SNAP() }); if (H.undo.length > 60) H.undo.shift(); H.redo = [] }
  const note = (by, what, section) => { P.log.push({ by, what, section, at: Date.now() }); if (P.log.length > 60) P.log.splice(0, P.log.length - 60) }
  const section = id => P.sections.find(s => s.id === id)
  const need = id => { const s = section(String(id ?? '')); if (!s) throw Error(`There is no section "${id}". Call web_state to see the ids: ${P.sections.map(s => s.id).join(', ') || 'there are none yet'}.`); return s }
  const freeId = (want, name) => { const s = slugOf(want || name || 'section').replace(/^(\d)/, 's$1') || 'section'; let x = s, n = 2; while (section(x)) x = `${s}-${n++}`; return x }
  const outside = t => { const w = []; if (/<(?:img|script|iframe|source|video|audio)\b[^>]*\b(?:src|srcset|poster)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(t) || /<link\b[^>]*href\s*=\s*["']?\s*(?:https?:)?\/\//i.test(t)) w.push('it loads something from the internet (a picture, script or font), which the preview blocks and which will not work offline: bring files in with web_file instead'); if (/url\(\s*["']?\s*(?:https?:)?\/\//i.test(t) || /@import/i.test(t)) w.push('its CSS fetches from the internet (url(https:...) or @import), which is blocked: use system fonts and local files'); if (/(?:src|href)\s*=\s*["']?\s*(?:file:|[a-z]:[\\/])/i.test(t)) w.push('it points at a file on this PC by its full path, which will not be in the site: copy it in with web_file and use its path in the site'); return w }
  const cleanHtml = h => { h = String(h ?? ''); if (h.length > 250e3) throw Error('That section is too big (over 250 KB). Split it in two.'); return h.replace(/\r\n/g, '\n') }
  const cleanCss = c => { c = String(c ?? ''); if (c.length > 150e3) throw Error('That CSS is too big (over 150 KB).'); if (/<\/style/i.test(c)) throw Error('CSS cannot contain </style>.'); return c.replace(/\r\n/g, '\n') }
  const placeAt = (x, id) => { const l = P.sections.filter(s => s.id !== id); if (x.before && section(x.before)) return l.findIndex(s => s.id === x.before); if (x.after && section(x.after)) return l.findIndex(s => s.id === x.after) + 1; if (Number.isFinite(+x.at) && x.at !== null && x.at !== '') return clamp(Math.round(+x.at), 0, l.length); const f = l.findIndex(s => s.tag === 'footer'); return f >= 0 && x.tag !== 'footer' ? f : l.length } /* new sections go before the footer */
  function apply(x, who) {
    const op = String(x?.op ?? '').toLowerCase(), steps = [], warn = []
    if (op === 'add') {
      if (P.sections.length >= 60) throw Error('A page can have 60 sections at most.')
      const name = short(x.name || x.id || 'Section', 40), s = { id: freeId(x.id, name), name, tag: TAGS.includes(x.tag) ? x.tag : 'section', cls: short(x.class ?? '', 80), html: cleanHtml(x.html), css: cleanCss(x.css) }
      if (!s.html.trim()) throw Error('A new section needs its html.'); warn.push(...outside(s.html + s.css)); const at = placeAt(x); P.sections.splice(at, 0, s)
      steps.push(...addSteps(s, x.caption, { before: P.sections[at + 1]?.id ?? null })); return { did: `added ${s.id}`, id: s.id, steps, warn, what: `added the ${s.name} section` }
    }
    if (op === 'page') { if (x.title != null) P.title = short(x.title, 120); if (x.description != null) P.description = short(x.description, 300); return { did: 'changed the page title', steps, warn, what: 'changed the page title or description' } }
    if (op === 'theme' || op === 'css') return style(x, who)
    const s = need(x.id)
    if (op === 'edit' || op === 'text') {
      const before = { html: s.html, css: s.css }; if (x.html != null) s.html = cleanHtml(x.html); if (x.css != null) s.css = cleanCss(x.css); if (x.name) s.name = short(x.name, 40); if (TAGS.includes(x.tag)) s.tag = x.tag; if (x.class != null) s.cls = short(x.class, 80)
      if (!s.html.trim()) throw Error('A section needs some html. To take it away, remove it.'); warn.push(...outside(s.html + s.css))
      const htmlChanged = s.html !== before.html, cssChanged = s.css !== before.css
      if (htmlChanged || x.tag || x.class != null) steps.push({ k: 'swap', target: { section: s.id, sel: `[data-section="${s.id}"]` }, caption: x.caption || `Changing the ${s.name.toLowerCase()}…`, section: { id: s.id, name: s.name, tag: s.tag, cls: s.cls, html: s.html.trim() }, code: { tab: 'html', section: s.id, reset: true, text: wrapOpen(s) + '\n' + s.html.trim() + `\n</${s.tag}>` }, ms: ms(clamp(600 + s.html.length * 0.15, 700, 1600)) })
      if (cssChanged) steps.push({ k: 'style', target: { section: s.id, sel: `[data-section="${s.id}"]` }, caption: htmlChanged ? `Restyling the ${s.name.toLowerCase()}…` : x.caption || `Restyling the ${s.name.toLowerCase()}…`, css: cssOf(), code: { tab: 'css', section: s.id, reset: true, text: sectionCss(s) }, ms: ms(clamp(500 + s.css.length * 0.5, 700, 1500)) })
      return { did: `changed ${s.id}`, id: s.id, steps, warn, what: op === 'text' ? `changed the words in ${s.name}` : `changed the ${htmlChanged && cssChanged ? 'html and css' : htmlChanged ? 'html' : 'css'} of ${s.name}` }
    }
    if (op === 'move') { const from = P.sections.indexOf(s), at = placeAt({ ...x, tag: s.tag === 'footer' ? 'footer' : x.tag ?? 'x' }, s.id); P.sections.splice(from, 1); P.sections.splice(at, 0, s); const after = P.sections[at + 1]?.id ?? null
      steps.push({ k: 'move', target: { section: s.id, sel: `[data-section="${s.id}"]` }, caption: x.caption || `Moving the ${s.name.toLowerCase()} ${after ? 'above the ' + section(after).name.toLowerCase() : 'to the end'}…`, before: after, order: P.sections.map(y => y.id), ms: ms(800) }); return { did: `moved ${s.id} to place ${at + 1}`, id: s.id, steps, warn, what: `moved ${s.name}` } }
    if (op === 'remove' || op === 'delete') { P.sections = P.sections.filter(y => y !== s); steps.push({ k: 'remove', target: { section: s.id, sel: `[data-section="${s.id}"]` }, caption: x.caption || `Taking out the ${s.name.toLowerCase()}…`, css: cssOf(), ms: ms(650) }); return { did: `removed ${s.id}`, id: s.id, steps, warn, what: `removed ${s.name}` } }
    throw Error(`Unknown op "${x?.op}". Use add, edit, move or remove.`)
  }
  const VAR = /^--[a-z][a-z0-9-]{0,40}$/i, MAPS = { colours: { bg: '--bg', background: '--bg', surface: '--surface', text: '--text', muted: '--muted', accent: '--accent', accent2: '--accent-2', 'accent-2': '--accent-2', onAccent: '--on-accent', 'on-accent': '--on-accent', line: '--line', border: '--line' }, fonts: { head: '--font-head', heading: '--font-head', headings: '--font-head', body: '--font-body', text: '--font-body', mono: '--font-mono' }, spacing: { space: '--space', section: '--space', gutter: '--gutter', max: '--max', width: '--max', radius: '--radius' } }
  const obj = v => { if (typeof v === 'string') try { v = JSON.parse(v) } catch { return {} } return v && typeof v === 'object' && !Array.isArray(v) ? v : {} }
  function style(x, who) {
    const set = {}, steps = [], warn = [], bad = []
    for (const [group, map] of Object.entries(MAPS)) for (const [k, v] of Object.entries(obj(x[group] ?? (group === 'colours' ? x.colors : undefined)))) { const name = map[k] ?? (VAR.test(k) ? k : VAR.test('--' + k) ? '--' + k : null); if (name) set[name] = group === 'fonts' && FONTS[String(v).toLowerCase()] ? FONTS[String(v).toLowerCase()] : v; else bad.push(k) }
    for (const [k, v] of Object.entries(obj(x.vars))) { const name = VAR.test(k) ? k : VAR.test('--' + k) ? '--' + k : null; if (name) set[name] = FONTS[String(v).toLowerCase()] && /font/.test(name) ? FONTS[String(v).toLowerCase()] : v; else bad.push(k) }
    for (const [k, v] of Object.entries(set)) { const t = String(v ?? '').trim(); if (!t || t.length > 300 || /[;{}<>]/.test(t)) { bad.push(k); delete set[k]; continue } set[k] = t; if (/url\(|@import|https?:/i.test(t)) warn.push(`${k} fetches from the internet, which is blocked`) }
    const before = SNAP(); Object.assign(P.theme, set); if (x.css != null) { P.css = cleanCss(x.css); warn.push(...outside(P.css)) } if (x.title != null) P.title = short(x.title, 120); if (x.description != null) P.description = short(x.description, 300)
    if (SNAP() === before) return { did: 'nothing changed', steps, warn, bad, what: '' }
    const names = Object.keys(set), cap = x.caption || (names.some(n => /--(bg|surface|text|accent|muted|line)/.test(n)) ? 'Setting the colours…' : names.some(n => /font/.test(n)) ? 'Choosing the fonts…' : names.length ? 'Adjusting the spacing…' : x.css != null ? 'Writing the site-wide styles…' : 'Naming the page…')
    steps.push({ k: 'theme', target: { page: true, sel: ':root' }, caption: cap, css: cssOf(), theme: { ...P.theme }, code: { tab: 'theme', reset: true, text: rootCss(P.theme) + (P.css ? '\n\n' + P.css : '') }, ms: ms(clamp(700 + names.length * 60, 800, 1600)) })
    return { did: `set ${names.length ? names.join(', ') : x.css != null ? 'the site-wide css' : 'the page title'}`, steps, warn, bad, what: 'changed the theme' + (x.css != null ? ' and site-wide css' : '') }
  }
  async function change(x, who, label) {
    ensure(); const snap = SNAP(), r = apply(x, who); if (SNAP() === snap && !r.steps.length) return r
    H.undo.push({ label: label ?? r.what, who, at: Date.now(), snap }); if (H.undo.length > 60) H.undo.shift(); H.redo = []
    note(who, r.what, r.id); writeAll(); if (who === 'ai') await play(r.steps); else tell({ now: true, by: who, touched: r.id }); return r
  }
  function undo(back = true) {
    const from = back ? H.undo : H.redo, to = back ? H.redo : H.undo, e = from.pop(); if (!e) return null
    to.push({ label: e.label, who: e.who, at: Date.now(), snap: SNAP() }); Object.assign(P, JSON.parse(e.snap)); note('you', (back ? 'undid: ' : 'redid: ') + e.label); writeAll(); tell({ now: true, undone: true }); return e
  }

  // ---- a new site: blank, or a template built in front of them
  async function create(q, who) {
    const t = TEMPLATES[String(q.template ?? '').toLowerCase()], name = short(q.name || (t ? t.title.split(/[:—-]/)[0] : '') || (q.prompt ? String(q.prompt).split(/\s+/).slice(0, 4).join(' ') : '') || 'My site', 60)
    if (P && saved() && !P.sections.length && !H.undo.length && files().every(f => /^(index\.html|style\.css)$/.test(f.path))) { try { fs.rmSync(projDir(), { recursive: true, force: true }) } catch {} } else keep() /* an empty page nobody touched gives way to the new one */
    P = blank(name); H = { undo: [], redo: [] }; P.slug = freeSlug(name); P.prompt = short(q.prompt ?? '', 1000); P.template = t ? q.template : null
    if (t) { P.theme = { ...THEME, ...t.theme }; P.css = t.css ?? ''; P.title = t.title; P.description = t.description } if (q.title) P.title = short(q.title, 120); if (q.description) P.description = short(q.description, 300)
    const d = projDir(); fs.mkdirSync(d, { recursive: true }); for (const [f, body] of Object.entries(t?.files ?? {})) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), body) }
    writeAll(); note(who, t ? `started from the ${t.name.toLowerCase()} template` : 'started a blank site'); rev++
    const steps = [{ k: 'new', target: { page: true, sel: 'body' }, caption: q.caption || (t ? `Laying out a ${t.name.toLowerCase()} for ${name}…` : `Starting ${name}…`), url: base() + '?live=1&empty=1', css: cssOf({ ...P, sections: [] }), code: { tab: 'html', file: 'index.html', reset: true, text: headOf() + '<link rel="stylesheet" href="style.css">\n</head>\n<body>\n' }, ms: ms(900) }]
    for (const s0 of t?.sections ?? []) { const s = { id: s0.id, name: s0.name, tag: s0.tag ?? 'section', cls: s0.cls ?? '', html: s0.html, css: s0.css ?? '' }; P.sections.push(s); steps.push(...addSteps(s, `Adding the ${s.name.toLowerCase()}…`)) }
    writeAll(); await play(steps); return { name, slug: P.slug, sections: P.sections.map(s => s.id) }
  }
  function openProject(slug) { const l = projects(), hit = l.find(p => p.slug === slug) ?? l.find(p => p.slug === slugOf(slug)) ?? l.find(p => p.name?.toLowerCase() === String(slug ?? '').toLowerCase()); if (!hit) throw Error(`There is no site called "${slug}". These are there: ${l.map(p => p.slug).join(', ') || 'none'}.`); keep(); ({ p: P, h: H } = load(hit.slug)); rev++; writeAll(); return P }

  // ---- other files: written into the folder, never outside it, and never copied in from the desktop's own data
  const OKEXT = /\.(html?|css|m?js|json|webmanifest|txt|md|xml|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm|mp3|ogg|wav|pdf)$/i
  function relOf(p) {
    const r = String(p ?? '').trim().replace(/\\/g, '/').replace(/^\.?\//, ''), seg = r.split('/')
    if (!r || seg.length > 6 || seg.some(x => !x || x === '.' || x === '..' || x.startsWith('.') || !/^[\p{L}\p{N} _\-.()+,@]+$/u.test(x) || x.length > 80)) throw Error(`"${p}" is not a path inside the site. Use something like images/photo.jpg (letters, numbers, dashes; no .. and no names starting with a dot).`)
    if (!OKEXT.test(r)) throw Error(`${path.extname(r) || 'That kind of file'} is not a web file. Use pictures, fonts, sounds, videos, html, css, js, json or svg.`)
    if (/^(index\.html|style\.css)$/i.test(r)) throw Error(`${r} is made from the sections and the theme. Change it with web_section and web_style.`)
    return r
  }
  async function file(q, who) {
    ensure(); const r = relOf(q.path), to = path.join(projDir(), ...r.split('/')); if (!inside(projDir(), to)) throw Error('That is outside the site.')
    if (q.remove) { if (!fs.existsSync(to)) throw Error(`There is no ${r} in the site.`); fs.rmSync(to); note(who, `removed ${r}`); rev++; writeAll(); if (who === 'ai') await play([{ k: 'file', target: { panel: 'files', file: r }, caption: q.caption || `Removing ${r}…`, code: { tab: 'file', file: r, reset: true, text: '' }, reload: true, ms: ms(500) }]); else tell({ now: true }); return { did: 'removed ' + r } }
    let body, from = null
    if (q.from) { from = path.resolve(String(q.from).replace(/^["']|["']$/g, '')); if (inside(DATA, from)) throw Error("Files from Workstation's own data folder cannot go into a site."); let st; try { st = fs.statSync(from) } catch { throw Error('There is no file at ' + from) } if (!st.isFile()) throw Error(from + ' is not a file.'); if (st.size > 50e6) throw Error('That file is over 50 MB, too big for a web page.'); body = fs.readFileSync(from) }
    else { if (q.text == null) throw Error('Give the file its text, or from: the path of a file on this PC to copy in.'); body = Buffer.from(String(q.text)); if (body.length > 2e6) throw Error('That text is over 2 MB.') }
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, body); note(who, `${from ? 'brought in' : 'wrote'} ${r}`); rev++; writeAll()
    const warn = TEXTY.test(r) && !from ? outside(String(q.text)) : [], txt = TEXTY.test(r) ? body.toString('utf8') : ''
    if (who === 'ai') await play([{ k: 'file', target: { panel: 'files', file: r }, caption: q.caption || (from ? `Bringing in ${path.basename(from)} from your PC…` : `Writing ${r}…`), code: { tab: 'file', file: r, reset: true, text: txt ? txt.slice(0, 8000) : `/* ${r}: ${body.length.toLocaleString('en-GB')} bytes */` }, reload: true, ms: ms(txt ? clamp(400 + txt.length * 0.8, 600, 2200) : 700) }])
    else tell({ now: true }); return { did: `${from ? 'copied' : 'wrote'} ${r} (${body.length} bytes)`, warn }
  }

  // ---- photographs of the page: headless Edge on a fresh profile, kept for a minute between shots, then closed
  let edge = null, edgeIdle = null
  async function browser() {
    clearTimeout(edgeIdle); edgeIdle = setTimeout(shutEdge, 60e3); edgeIdle.unref?.()
    if (edge && edge.proc.exitCode === null && !edge.dead) return edge
    const f = o.edge ?? findEdge(); if (!f) throw Error('Microsoft Edge was not found on this PC, so the page cannot be photographed.')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-webshot-')); fs.mkdirSync(path.join(dir, 'Default'), { recursive: true }); fs.writeFileSync(path.join(dir, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
    const proc = track(spawn(f, ['--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-features=msImplicitSignin', '--mute-audio', '--disable-background-networking', '--hide-scrollbars', '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true }))
    const cdp = pipeLink(proc.stdio[3], proc.stdio[4]), e = { proc, cdp, dir, dead: false }; edge = e
    proc.on('exit', () => { e.dead = true; cdp.end('Edge closed.'); if (edge === e) edge = null; setTimeout(() => fs.rm(dir, { recursive: true, force: true }, () => {}), 500) }); proc.on('error', () => { e.dead = true })
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }); e.s = sessionId
    await cdp.send('Page.enable', {}, e.s); return e
  }
  function shutEdge() { const e = edge; if (!e) return; edge = null; e.cdp.send('Browser.close', {}, undefined, 3000).catch(() => {}); setTimeout(() => { try { if (e.proc.exitCode === null) e.proc.kill() } catch {} }, 1500) }
  async function shot(q = {}) {
    ensure(); const dev = DEVICES[q.device] ? q.device : 'desktop', d = DEVICES[dev], full = q.full !== false && q.full !== 'false', b = await browser(), s = (m, p, t) => b.cdp.send(m, p, b.s, t)
    await s('Emulation.setDeviceMetricsOverride', { width: d.w, height: d.h, deviceScaleFactor: dev === 'phone' ? 2 : 1, mobile: !!d.mobile })
    const loaded = new Promise(r => { const off = b.cdp.on(m => { if (m.sessionId === b.s && m.method === 'Page.loadEventFired') { off(); r() } }); setTimeout(() => { off(); r() }, 15e3) })
    await s('Page.navigate', { url: base() + '?shot=' + Date.now() }); await loaded
    await s('Runtime.evaluate', { expression: `document.fonts.ready.then(() => new Promise(r => setTimeout(r, 120)))${q.section ? `.then(() => { const n = document.querySelector('[data-section="${String(q.section).replace(/[^\w-]/g, '')}"]'); if (n) n.scrollIntoView({ block: 'start', behavior: 'instant' }) })` : ''}`, awaitPromise: true }, 10e3)
    let clip; if (full && !q.section) { const m = await s('Page.getLayoutMetrics'), h = Math.ceil(Math.min(dev === 'phone' ? 3800 : 5000, Math.max(d.h, m.cssContentSize?.height ?? d.h))); clip = { x: 0, y: 0, width: d.w, height: h, scale: 1 } }
    const r = await s('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) }, 40e3)
    const to = path.join(SHOTS, `${P.slug}-${dev}-${Date.now().toString(36)}.png`); fs.writeFileSync(to, Buffer.from(r.data, 'base64'))
    return { path: to, device: dev, w: d.w, h: clip?.height ?? d.h, data: r.data }
  }

  // ---- export: plain files, from this project's folder only, into a folder of the person's (never inside the desktop's data), and a zip
  const docs = () => path.join(os.homedir(), 'Documents', 'Websites')
  async function exportTo(dest, { zip = true } = {}) {
    ensure(); dest = path.resolve(String(dest || path.join(docs(), P.slug)).replace(/^["']|["']$/g, ''))
    if (inside(DATA, dest)) throw Error("A site cannot be exported inside Workstation's own data folder. Pick another folder.")
    if (/^[a-z]:\\?$/i.test(dest) || dest.toLowerCase() === os.homedir().toLowerCase()) throw Error('Pick a folder for the site, not a whole drive or your home folder.')
    const key = dest.toLowerCase(), before = P.exports?.[key] ?? null
    if (fs.existsSync(dest)) { if (!fs.statSync(dest).isDirectory()) throw Error(dest + ' is a file, not a folder.'); const l = fs.readdirSync(dest); if (l.length && !before) { const idx = path.join(dest, 'index.html'); if (!(fs.existsSync(idx) && /<meta name="generator" content="Workstation Web studio">/.test(fs.readFileSync(idx, 'utf8').slice(0, 4000)))) throw Error(`${dest} already has other files in it. Pick an empty folder or a new one.`) } }
    for (const f of before ?? []) { const p = path.join(dest, ...f.split('/')); if (inside(dest, p)) try { fs.rmSync(p, { force: true }) } catch {} } /* what this site put there last time, and nothing else */
    const src = projDir(), list = walk(src).filter(f => !/^(index\.html|style\.css)$/.test(f)), out = [{ name: 'index.html', data: Buffer.from(htmlOf()) }, { name: 'style.css', data: Buffer.from(cssOf()) }]
    for (const f of list) { const p = path.join(src, ...f.split('/')), real = fs.realpathSync.native(p); if (!inside(fs.realpathSync.native(src), real)) continue; out.push({ name: f, data: fs.readFileSync(real) }) }
    let bytes = 0; for (const f of out) { const p = path.join(dest, ...f.name.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.data); bytes += f.data.length }
    for (const d of [...new Set((before ?? []).map(f => path.dirname(path.join(dest, ...f.split('/')))))].sort((a, b) => b.length - a.length)) if (d !== dest && inside(dest, d)) try { fs.rmdirSync(d) } catch {} /* folders left empty */
    let z = null; if (zip) { z = dest.replace(/[\\/]+$/, '') + '.zip'; const top = path.basename(dest); fs.writeFileSync(z, zipOf(out.map(f => ({ name: top + '/' + f.name, data: f.data })))) }
    P.exports = { ...(P.exports ?? {}), [key]: out.map(f => f.name) }; writeAll()
    const names = new Set(out.map(f => f.name)), missing = [...new Set([...htmlOf().matchAll(/\b(?:src|href)\s*=\s*"([^"#?:]+)(?:[?#][^"]*)?"/gi), ...cssOf().matchAll(/url\(\s*["']?([^"')#?:]+)/gi)].map(m => { try { return decodeURI(m[1]) } catch { return m[1] } }).map(m => m.replace(/^\.\//, '')).filter(r => r && !/^(mailto|tel|data|https?|#)/i.test(r) && !r.startsWith('/') && !names.has(r)))]
    return { dest, files: out.length, bytes, zip: z, missing }
  }
  function pickFolder() {
    const ps = "Add-Type -AssemblyName System.Windows.Forms; $o = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false; WindowState='Minimized'}; $d = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{Description='Choose where to save the website'; ShowNewFolderButton=$true}; if ($d.ShowDialog($o) -eq 'OK') { $d.SelectedPath }"
    return new Promise(ok => { const p = track(spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', ps], { cwd: os.homedir(), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })); let out = ''; p.stdout.on('data', d => { out += d }); p.on('close', () => ok(out.trim() || null)); p.on('error', () => ok(null)) })
  }

  // ---- what Tiffany reads: the site, what is on their screen, and what they changed by hand since she last looked
  function brief() {
    ensure(); const since = P.seen ?? 0, mine = P.log.filter(e => e.by === 'you' && e.at > since).map(e => ({ what: e.what, section: e.section, ago: Math.round((Date.now() - e.at) / 1000) + 's' }))
    P.seen = Date.now(); keep()
    return { site: P.name, folder: projDir(), title: P.title, description: P.description, prompt: P.prompt || undefined, theme: P.theme, site_css: P.css, sections: P.sections.map(s => ({ id: s.id, name: s.name, tag: s.tag, ...(s.cls ? { class: s.cls } : {}), html: s.html.length > 9000 ? s.html.slice(0, 9000) + '\n<!-- … cut here: ' + s.html.length + ' characters in all -->' : s.html, css: s.css })), files: files().filter(f => !/^(index\.html|style\.css)$/.test(f.path)), on_screen: seen.open ? { device: seen.device ?? 'desktop', chosen_section: seen.sel ?? null, in_view: seen.top ?? null, code_panel: seen.code ? { open: true, showing: seen.tab ?? 'html' } : { open: false } } : { open: false }, edits_by_the_person_since_you_last_looked: mine, undo: H.undo.length ? 'They can undo: ' + H.undo.at(-1).label : undefined, projects: projects().map(p => p.slug), built_in_classes: '.wrap .btn .btn.ghost .eyebrow .muted .grid (--min) .card', templates: Object.keys(TEMPLATES) }
  }

  // ---- the AI's tools, through the desktop's MCP door
  async function call(name, q) {
    try {
      if (name === 'web_state') { open(); if (q.open) await serial(() => openProject(q.open)); tell({ now: true }); return { text: JSON.stringify(brief()) } }
      if (name === 'web_new') return await serial(async () => { const r = await create(q, 'ai'); return { text: JSON.stringify({ made: r.name, folder: r.slug, sections: r.sections, next: r.sections.length ? 'It is on their screen. Change it with web_style and web_section, then check it with web_preview_shot.' : 'A blank page is open. Set the look with web_style, then add sections one by one with web_section.' }) } })
      if (name === 'web_section') return await serial(async () => { const r = await change(q, 'ai'); return { text: JSON.stringify({ done: r.did, id: r.id, sections: P.sections.map(s => s.id), ...(r.warn?.length ? { warning: r.warn } : {}) }) } })
      if (name === 'web_style') return await serial(async () => { const r = await change({ ...q, op: 'theme' }, 'ai'); return { bad: r.did === 'nothing changed' && !!r.bad?.length, text: JSON.stringify({ done: r.did, theme: P.theme, ...(r.bad?.length ? { ignored: r.bad.map(k => `${k} (not a known name, or a value with ; { } < >)`) } : {}), ...(r.warn?.length ? { warning: r.warn } : {}) }) } })
      if (name === 'web_file') return await serial(async () => { const r = await file(q, 'ai'); return { text: JSON.stringify({ done: r.did, files: files().map(f => f.path), ...(r.warn?.length ? { warning: r.warn } : {}) }) } })
      if (name === 'web_preview_shot') { open(); aiOn(true, `Checking the ${DEVICES[q.device]?.name.toLowerCase() ?? 'desktop'} view…`); try { const r = await serial(() => shot(q)); return { text: `The ${r.device} view (${r.w}x${r.h} css pixels${q.full === false ? ', the first screen' : ', the whole page'}) is ${r.path}.`, ...(r.data.length < 4.5e6 ? { image: { data: r.data, type: 'image/png' } } : {}) } } finally { aiOn(false) } }
      if (name === 'web_export') return await serial(async () => { open(); aiOn(true, 'Exporting the site…'); try { const r = await exportTo(q.path, { zip: q.zip !== false }); say({ t: 'studio.web.step', play: ++plays, i: 0, n: 1, k: 'export', target: { panel: 'files' }, caption: `Saved ${r.files} files to ${r.dest}`, ms: 0 }); toast('Website saved to ' + r.dest); return { text: JSON.stringify({ folder: r.dest, files: r.files, bytes: r.bytes, zip: r.zip, ...(r.missing.length ? { missing: r.missing, note: 'The page points at these files, but they are not in the site.' } : {}) }) } } finally { aiOn(false) } })
      return { bad: true, text: 'There is no such web studio tool.' }
    } catch (e) { return { bad: true, text: e.message } }
  }

  // ---- the screen's messages
  const you = f => serial(async () => { try { return await f() } catch (e) { toast(e.message) } })
  const act = {
    'studio.web.hello': () => tell({ now: true }),
    'studio.web.open': ({ slug }) => you(() => { if (slug) openProject(slug); ensure(); open(); tell({ now: true }) }),
    'studio.web.new': ({ template, name, prompt }) => you(() => create({ template, name, prompt }, 'you')),
    'studio.web.edit': x => you(() => change(x, 'you')),
    'studio.web.file': x => you(() => file(x, 'you')),
    'studio.web.undo': () => you(() => { if (!undo(true)) toast('Nothing to undo.') }),
    'studio.web.redo': () => you(() => { if (!undo(false)) toast('Nothing to redo.') }),
    'studio.web.rename': ({ name }) => you(() => { ensure(); P.name = short(name, 60) || P.name; writeAll(); tell({ now: true }) }),
    'studio.web.read': ({ path: p }) => { try { ensure(); const r = String(p ?? '').replace(/\\/g, '/'); if (/^(index\.html|style\.css)$/.test(r)) return say({ t: 'studio.web.text', path: r, text: r === 'style.css' ? cssOf() : htmlOf() }); const ok = relOf(r), f = path.join(projDir(), ...ok.split('/')); if (!TEXTY.test(ok)) return say({ t: 'studio.web.text', path: ok, text: null, size: fs.statSync(f).size }); say({ t: 'studio.web.text', path: ok, text: fs.readFileSync(f, 'utf8').slice(0, 400e3) }) } catch (e) { say({ t: 'studio.web.text', path: p, text: null, err: e.message }) } },
    'studio.web.view': m => { seen = { open: !!m.open, device: DEVICES[m.device] ? m.device : 'desktop', sel: m.sel ?? null, top: m.top ?? null, code: !!m.code, tab: m.tab ?? null } },
    'studio.web.export': ({ path: p }) => you(async () => { ensure(); let to = p; if (!to) { const d = await pickFolder(); if (!d) return; to = fs.existsSync(d) && fs.readdirSync(d).length ? path.join(d, P.slug) : d } const r = await exportTo(to); toast(`Saved the site to ${r.dest}${r.zip ? ' (and a zip beside it)' : ''}`); say({ t: 'studio.web.exported', ...r }) }),
  }
  return { TOOLS, call, act, tool: n => NAMES.has(String(n)), dir: () => saved() ? projDir() : null, state: () => P, brief, url: () => base(), token: () => TOKEN, port, exportTo, shot, cssOf: () => cssOf(), htmlOf: (x) => htmlOf(P, x), close: () => { try { keep() } catch {} shutEdge(); server.close() } }
}
