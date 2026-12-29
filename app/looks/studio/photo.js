// The Photo studio: Photopea, a free Photoshop-like editor, docked on the right of the desktop or filling the screen.
// Tiffany edits in it live through Photopea's own messages (photopea.com/api/live): a script or a file goes in, and Photopea answers
// with what the script echoed, any exported file, then "done". One message at a time, so every answer belongs to its question.
// The engine asks with {t:'studio.photo.*', id} and gets {t:'studio.photo.done', id, ...} back (app/studio/photo.mjs).
import { on, engine, el } from '../shared/link.js'
import { aiPanel } from '../shared/studio/ai.js' /* Tiffany inside the studio: its own conversation */
/* Photopea's own start-up settings (photopea.com/api/environment): theme 3 is its darkest, English, no intro, and only the Layers, History and Properties panels */
const PP = 'https://www.photopea.com', CFG = { environment: { theme: 3, lang: 'en', vmode: 0, intro: false, panels: [2, 0, 5] } }
const KIND = /\.(png|jpe?g|jfif|gif|webp|bmp|ico|avif|heic|psd|psb|tiff?|svg|xcf|pdf|tga|dds|raw|cr2|cr3|nef|arw|dng|orf|rw2|sketch|xd|ai|eps|emf|wmf)$/i
const WORDS = ['photo', 'photos', 'photoshop', 'photopea', 'photo editor', 'edit photo', 'edit a photo', 'edit picture', 'edit a picture', 'edit image', 'edit an image', 'image editor', 'picture editor']
/* Photopea's scripts cannot eval, their catch blocks never run, and a script that hits an error sends no "done" at all. So each script is
   wrapped to end with a marked echo of its return value, and followed by a ping: "done" before the ping means it ran; no marker means a
   syntax error; the ping alone means it stopped partway. */
const RET = '\u0001ret:', PING = '\u0001ping', PINGS = `app.echoToOE(${JSON.stringify(PING)})`
const wrap = s => `var __r=(function(){\n${s}\n})();app.echoToOE(${JSON.stringify(RET)}+(__r===undefined||__r===null?"":typeof __r=="object"&&(__r instanceof Array||__r.constructor==Object)?JSON.stringify(__r):String(__r)))`
const LAYERS = `if(app.documents.length==0)return "{}";var d=app.activeDocument;function n(v){var u=v!==null&&v!==undefined&&v.value!==undefined?v.value:v;var x=parseFloat(String(u));return isNaN(x)?null:Math.round(x)}function L(ls){var o=[];for(var i=0;i<ls.length;i++){var l=ls[i],g=l.typename=="LayerSet",x={name:l.name,kind:g?"group":"layer",visible:l.visible,opacity:n(l.opacity),blend:String(l.blendMode)},b=l.bounds;if(b)x.bounds=[n(b[0]),n(b[1]),n(b[2]),n(b[3])];if(!g&&l.kind==LayerKind.TEXT){x.kind="text";x.text=l.textItem.contents}if(g)x.layers=L(l.layers);o.push(x)}return o}return JSON.stringify({name:d.name,width:n(d.width),height:n(d.height),resolution:n(d.resolution),open:app.documents.length,active:d.activeLayer?d.activeLayer.name:"",layers:L(d.layers)})`
const bytes = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer }
const b64 = buf => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).slice(String(r.result).indexOf(',') + 1)); r.onerror = () => no(Error('The picture could not be read.')); r.readAsDataURL(new Blob([buf])) })

export function photo(S) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('photo.css', import.meta.url).href }))
  const st = S.photo = { on: false, full: false, up: false, name: '' }
  let frame = null, ready = null, up = null, job = null, queue = Promise.resolve(), live = 0, calm = 0
  const btn = (text, title, fn, cls = '') => el('button', { type: 'button', class: cls, title, 'aria-label': title, onclick: fn }, text)
  const pick = el('input', { type: 'file', hidden: true, accept: 'image/*,.psd,.psb,.xcf,.tif,.tiff,.svg,.pdf,.raw,.cr2,.cr3,.nef,.arw,.dng', onchange: e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) f.arrayBuffer().then(b => { named(f.name); post(b) }) } })
  /* the frame: the video editor's glass header and buttons; Photopea in the middle (its free ad column stays on its right, untouched); Tiffany beside it */
  const fill = btn('Full screen', 'Fill the screen', () => show(true, !st.full), 'ppb'), name = el('b', { class: 'ppname' }, 'Photo'), sai = aiPanel({ el, engine, on, app: 'photo' })
  const head = el('header', { class: 'pphead' }, el('i', { class: 'ppcube' }), name, el('div', { class: 'ppgap' }), btn('Open picture', 'Open a picture from this PC', () => pick.click(), 'ppb'), btn('Ask Tiffany', 'Ask Tiffany to edit it', () => sai.focus(), 'ppb main'), fill, btn('Close', 'Close Photo. Your picture stays open for next time', () => show(false), 'ppb x'))
  const veil = el('div', { class: 'ppveil' }, el('b', {}, 'Photo'), el('span', {}, 'Loading Photopea…'))
  const step = el('span', { class: 'ppstep' }), chip = el('div', { class: 'ppchip', role: 'status', 'aria-live': 'polite' }, el('b', {}, 'Tiffany is editing…'), step)
  const box = el('div', { class: 'ppbox' }, veil, chip), pane = el('section', { id: 'photo', 'aria-label': 'Photo studio', hidden: true }, head, box, sai.node, pick)
  document.body.append(pane)
  const named = n => { st.name = n || 'Photo'; name.textContent = st.name; name.title = st.name }

  addEventListener('message', e => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== PP) return; const d = e.data
    if (d === 'done') { if (!st.up) { st.up = true; veil.hidden = true; up?.() } else if (job?.ping && !job.pinged) job.ran = true; else { const j = job; job = null; j?.end() } return }
    if (!job) return; if (d === PING) job.pinged = true; else if (d instanceof ArrayBuffer) job.files.push(d); else if (typeof d === 'string') job.said.push(d)
  })
  function load() {
    if (ready) return ready; veil.hidden = false
    frame = el('iframe', { src: PP + '#' + encodeURIComponent(JSON.stringify(CFG)), title: 'Photopea photo editor', allow: 'clipboard-read; clipboard-write; fullscreen', referrerPolicy: 'no-referrer' }); box.prepend(frame)
    return ready = new Promise((ok, no) => { up = ok; setTimeout(() => { if (st.up) return; no(Error('Photopea did not load. Is this PC online?')); frame.remove(); frame = ready = null; veil.lastChild.textContent = 'Photopea did not load. Is this PC online?' }, 60000) })
  }
  /* one message to Photopea; resolves with what it said and sent before its "done" */
  const post = (msg, ping, ms = 90000) => (queue = queue.catch(() => {}).then(async () => {
    await load(); const j = { said: [], files: [], ping }
    return new Promise(ok => { const t = setTimeout(() => { if (job === j) job = null; j.late = true; ok(j) }, ms); j.end = () => { clearTimeout(t); ok(j) }; job = j; frame.contentWindow.postMessage(msg, PP); if (ping) frame.contentWindow.postMessage(PINGS, PP) })
  }))
  const script = async s => { const j = await post(wrap(s), true); let ret; const said = j.said.filter(x => x.startsWith(RET) ? (ret = x.slice(RET.length), false) : true)
    const err = j.late ? null : !j.ran ? 'it stopped partway with an error (Photopea does not say which: check names and the order of steps)' : ret === undefined ? 'it has a syntax error, so nothing ran' : null
    return { said, ret: ret || undefined, err, late: j.late, files: j.files } }
  const layers = async () => { const r = await script(LAYERS); try { return JSON.parse(r.ret || '{}') } catch { return {} } }
  const exported = async fmt => { const r = await script(`if(app.documents.length==0)return "none";app.activeDocument.saveToOE(${JSON.stringify(fmt)})`); if (r.ret === 'none') throw Error('No picture is open in the Photo studio.'); if (r.err || !r.files[0]) throw Error('Photopea could not export it as ' + fmt + (r.err ? ': ' + r.err : '.')); return r.files.at(-1) }
  async function small(buf, max) {
    const b = await createImageBitmap(new Blob([buf], { type: 'image/png' })), k = Math.min(1, max / Math.max(b.width, b.height)), v = document.createElement('canvas'); v.width = Math.max(1, Math.round(b.width * k)); v.height = Math.max(1, Math.round(b.height * k))
    v.getContext('2d').drawImage(b, 0, 0, v.width, v.height); let d = v.toDataURL('image/png'), type = 'image/png'; if (d.length > 1.6e6) { d = v.toDataURL('image/jpeg', .86); type = 'image/jpeg' }
    const r = { w: b.width, h: b.height, sw: v.width, sh: v.height, type, data: d.slice(d.indexOf(',') + 1) }; b.close(); return r
  }

  /* on screen while Tiffany works: the chip over the canvas and a soft glow round the editor */
  const busy = m => { if (!m.by) return; live++; clearTimeout(calm); step.textContent = m.say || ''; pane.classList.add('ai') }
  const idle = m => { if (!m.by) return; live = Math.max(0, live - 1); if (!live) calm = setTimeout(() => pane.classList.remove('ai'), 1600) }
  const work = (m, fn) => { show(true); busy(m); return Promise.resolve().then(fn).then(o => o, e => ({ bad: true, text: String(e?.message ?? e) })).then(o => { if (m.id) engine({ t: 'studio.photo.done', id: m.id, ...o }) }).finally(() => idle(m)) }
  on('studio.photo.open', m => work(m, async () => {
    const r = await post(bytes(m.data), false, 120000); if (r.late) throw Error('Photopea took too long to open ' + m.name + '.'); named(m.name); const i = await layers()
    return { text: `${m.name} is open in the Photo studio on their screen${i.width ? `: ${i.width} × ${i.height} px, ${i.layers?.length ?? 0} layer${i.layers?.length === 1 ? '' : 's'}` : ''}.` }
  }))
  on('studio.photo.run', m => work(m, async () => {
    const r = await script(m.script); if (r.err) return { bad: true, text: 'The script did not finish: ' + r.err + '.' + (r.said.length ? '\nBefore that it said:\n' + r.said.join('\n') : '') }
    return { text: [...r.said, r.ret !== undefined ? 'Result: ' + r.ret : '', r.files.length ? r.files.length + ' file(s) were exported; use photo_save to keep one.' : '', r.late ? 'Photopea had not finished after 90 seconds; check with photo_layers or photo_snapshot.' : ''].filter(Boolean).join('\n') || 'Done.' }
  }))
  on('studio.photo.layers', m => work(m, async () => { const i = await layers(); return i.width ? { text: JSON.stringify(i) } : { bad: true, text: 'No picture is open in the Photo studio. Open one with photo_open, or make one with photo_run and app.documents.add(width, height).' } }))
  on('studio.photo.snap', m => work(m, async () => { const s = await small(await exported('png'), m.max || 768); return { text: `The picture is ${s.w} × ${s.h} px; this view is ${s.sw} × ${s.sh}.`, image: { data: s.data, type: s.type } } }))
  on('studio.photo.save', m => work(m, async () => ({ data: await b64(await exported(m.format || 'png')) })))
  on('studio.photo.show', m => show(m.on !== false, !!m.full))

  function show(want, full = st.full) {
    if (!want && st.on) engine({ t: 'studio.stop', app: 'photo', closed: true }) /* closed: its Tiffany stops too */
    if (want) { load().catch(() => {}); sai.recall() } st.on = want; st.full = want && full; pane.hidden = !want; pane.classList.toggle('full', st.full)
    document.body.classList.toggle('photoed', want && !st.full); document.body.classList.toggle('photofull', st.full); fill.textContent = st.full ? 'Beside desktop' : 'Full screen'; fill.title = fill.ariaLabel = st.full ? 'Back beside the desktop' : 'Fill the screen'
  }
  /* the bar: typing photo, photoshop or edit photo offers the studio */
  ;(S.studios ??= []).push({ t: 'Photo', s: 'Edit pictures, like Photoshop', i: '◐', fits: l => l.length > 2 && WORDS.some(w => w.startsWith(l) || l === w), go: () => show(true) })
  /* Files: Edit in Photo, on any picture */
  ;(S.fileActs ??= []).push({ t: 'Edit in Photo', fits: f => KIND.test(f.path ?? ''), go: f => { show(true); named(f.name); engine({ t: 'studio.photo.load', path: f.path }) } })
  window.__studio = { ...(window.__studio ?? {}), photo: { open: () => show(true), ask: () => { show(true); sai.focus() }, get open_() { return st.on } } }
  return { show, st }
}
