// The web studio, screen side: the site live and big in a sandboxed frame (desktop, tablet or phone), its outline of sections and files, a code
// panel that folds away, and Tiffany building it in front of you. The engine (app/studio/web.mjs) owns the files and serves the preview on
// 127.0.0.1 behind a secret; its steps arrive as studio.web.step, each with a target and a caption, and are played in the frame by its player
// (app/studio/web/live.js) while the code panel streams the same code. You click a section to choose it and type into its words, or change its
// code in the panel; both go back as studio.web.edit and can be undone. Nothing here loops while it rests: it moves only while a step plays.
import { aiPanel } from './ai.js' /* Tiffany inside the studio: its own conversation (ai.js, app/studio/ai.mjs) */
import { tokens } from '../code.js' /* the code panel's quiet colours */
import { hand as HAND } from './hand.js' /* Tiffany's hand: it goes to each spot she builds, just before the change lands there (hand.js) */
const DEV = { desktop: { w: 1440, n: 'Desktop' }, tablet: { w: 820, n: 'Tablet' }, phone: { w: 390, n: 'Phone' } }
const LANG = f => /\.css$/i.test(f) ? 'css' : /\.m?js$/i.test(f) ? 'js' : /\.json$/i.test(f) ? 'json' : /\.(html?|svg|xml)$/i.test(f) ? 'html' : /\.md$/i.test(f) ? 'md' : ''
const WORDS = ['web', 'website', 'web studio', 'web page', 'webpage', 'make a website', 'build a website', 'make a web page', 'landing page', 'portfolio site', 'link in bio']
const ICONS = { desktop: '<rect x="2.5" y="3.5" width="15" height="10" rx="1.6"/><path d="M7 17h6M10 13.5V17"/>', tablet: '<rect x="4.5" y="2.5" width="11" height="15" rx="1.8"/><path d="M9 15h2"/>', phone: '<rect x="6" y="2.5" width="8" height="15" rx="1.8"/><path d="M9.2 15h1.6"/>' }
const svgIco = d => { const n = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`, 'image/svg+xml').documentElement; return document.importNode(n, true) }

/// el, engine, on: from link.js; toast(text); S: the desktop's state (the bar's studio hints go in S.studios)
export function webStudio({ el, engine, on, toast = () => {}, S = {} }) {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./web.css', import.meta.url).href; document.head.append(css)
  let P = null, sel = null, device = 'desktop', codeOpen = (() => { try { return localStorage.getItem('webCode') === '1' } catch { return false } })(), tab = 'html', fileSel = null, fileText = null, dirty = false
  let ready = false, frameId = null, frameRev = -1, queue = [], playing = 0, top = null, capWait = 0, linkTold = false
  const btn = (label, fn, cls = '', title) => el('button', { type: 'button', class: 'wsb ' + cls, title, onclick: e => { e.stopPropagation(); fn(e) } }, label)
  // ---- the frame of the panel
  const name = el('b', { class: 'wsname', title: 'Double-click to rename', ondblclick: () => { const n = prompt('Name this site', P?.name ?? ''); if (n?.trim()) engine({ t: 'studio.web.rename', name: n.trim() }) } }, 'Web')
  const chip = el('div', { class: 'wschip', hidden: true }, el('i'), el('span', {}, 'Tiffany is building…'))
  const devs = el('div', { class: 'wsdevs', role: 'group', 'aria-label': 'Device' }, Object.entries(DEV).map(([k, d]) => el('button', { type: 'button', class: 'wsdev' + (k === device ? ' on' : ''), 'data-dev': k, title: `${d.n} (${d.w} wide)`, 'aria-label': d.n, onclick: () => setDevice(k) }, svgIco(ICONS[k]))))
  const undoB = btn('Undo', () => engine({ t: 'studio.web.undo' }), '', 'Undo (Ctrl+Z)'), redoB = btn('Redo', () => engine({ t: 'studio.web.redo' }), '', 'Redo (Ctrl+Y)')
  const codeB = btn('Code', () => setCode(!codeOpen), 'code', 'Show or hide the code (Ctrl+E)')
  const sites = el('select', { class: 'wssel', 'aria-label': 'Your sites', onchange: e => { const v = e.target.value; if (v && v !== P?.slug) engine({ t: 'studio.web.open', slug: v }) } })
  const full = btn('Full screen', () => { box.classList.toggle('full'); layout() }, '', 'Full screen (F)')
  const head = el('header', {}, el('i', { class: 'wscube' }), name, chip, el('div', { class: 'wsgap' }), devs, undoB, redoB, codeB, btn('New', () => showNew(true), '', 'A new site: from a template, or from your words'), sites, btn('Export', () => engine({ t: 'studio.web.export' }), 'main', 'Save the site as a folder of files and a zip'), full, btn('Close', () => close(), 'x', 'Close (Esc)'))
  // ---- the outline: the page's sections, top to bottom, and the site's files
  const outline = el('ol', { class: 'wsout', 'aria-label': 'Sections' }), fileList = el('ul', { class: 'wsfiles', 'aria-label': 'Files' })
  const side = el('aside', { class: 'wsside' }, el('h3', {}, 'Page'), outline, el('h3', {}, 'Files'), fileList, el('p', { class: 'wshint' }, 'Click a section on the page to choose it, then type into its words.'))
  // ---- the stage: the site, scaled to fit, with Tiffany's caption under it
  const frame = el('iframe', { class: 'wsframe', title: 'Your site', sandbox: 'allow-scripts', referrerPolicy: 'no-referrer', loading: 'eager' })
  const dev = el('div', { class: 'wsdevice desktop' }, frame), cap = el('div', { class: 'wscap', hidden: true, 'aria-live': 'polite' }, el('i'), el('b', {}, 'Tiffany'), el('span', {}, ''))
  const empty = el('div', { class: 'wsempty', hidden: true }, el('b', {}, 'A blank page'), el('span', {}, 'Ask Tiffany to build a site, or start from a template.'), el('div', { class: 'wsrow' }, btn('Start from a template', () => showNew(true), 'main'), btn('Ask Tiffany', () => sai.focus())))
  const stage = el('div', { class: 'wsstage' }, dev, empty, cap)
  // ---- the code: the chosen section's HTML and CSS, the theme, or a file; Tiffany's code streams here as she writes it
  const tabs = el('div', { class: 'wstabs', role: 'tablist' }, [['html', 'HTML'], ['css', 'CSS'], ['theme', 'Theme'], ['file', 'File']].map(([k, n]) => el('button', { type: 'button', role: 'tab', class: 'wstab', 'data-tab': k, onclick: () => { if (dirty && !confirm('Leave the change you have not applied?')) return; dirty = false; tab = k; if (k === 'file' && !fileSel) fileSel = P?.files?.find(f => !/^(index\.html|style\.css)$/.test(f.path))?.path ?? 'index.html'; if (k === 'file') readFile(fileSel); drawCode(); report() } }, n)))
  const hl = el('pre', { class: 'wshl', 'aria-hidden': 'true' }), ed = el('textarea', { class: 'wsed', spellcheck: false, 'aria-label': 'Code', wrap: 'off', oninput: () => { dirty = true; paint(ed.value); mark() }, onscroll: () => { hl.scrollTop = ed.scrollTop; hl.scrollLeft = ed.scrollLeft }, onkeydown: e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); applyCode() } else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); ed.setRangeText('  ', ed.selectionStart, ed.selectionEnd, 'end'); ed.dispatchEvent(new Event('input')) } else if (e.key === 'Escape') { e.stopPropagation(); ed.blur() } } })
  const what = el('small', { class: 'wswhat' }, ''), applyB = btn('Apply', () => applyCode(), 'main', 'Apply your change (Ctrl+S)'), revertB = btn('Revert', () => { dirty = false; drawCode() }, '', 'Put it back as it was')
  const code = el('aside', { class: 'wscode', 'aria-label': 'Code' }, tabs, el('div', { class: 'wsedbox' }, hl, ed), el('div', { class: 'wscodefoot' }, what, el('div', { class: 'wsgap' }), revertB, applyB))
  const sai = aiPanel({ el, engine, on, app: 'web' })
  // ---- a new site: five templates, a blank page, or Tiffany from your words
  const ask = el('textarea', { class: 'wsask', rows: 2, placeholder: 'A landing page for my dog-walking business in Leeds, friendly and green', 'aria-label': 'Describe the site', onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askNew() } else if (e.key === 'Escape') { e.stopPropagation(); showNew(false) } } })
  const tpls = el('div', { class: 'wstpls' }), newBox = el('div', { class: 'wsnew', hidden: true, role: 'dialog', 'aria-label': 'A new site' }, el('h3', {}, 'A new site'), el('p', { class: 'wshint' }, 'Say what it is for and Tiffany builds it in front of you, section by section. Or start from a template and change anything after.'), el('div', { class: 'wsrow' }, ask, btn('Build it', () => askNew(), 'main')), tpls, el('div', { class: 'wsrow' }, btn('Blank page', () => { showNew(false); engine({ t: 'studio.web.new', name: 'My site' }) }), el('div', { class: 'wsgap' }), btn('Cancel', () => showNew(false))))
  const mid = el('div', { class: 'wsmid' }, side, stage, code)
  const box = el('section', { id: 'wstudio', hidden: true, tabindex: -1, 'aria-label': 'Web studio' }, head, mid, sai.node, newBox)
  document.body.append(box)

  function showNew(v) { newBox.hidden = !v; if (v) { tpls.replaceChildren(...(P?.templates ?? []).map(t => el('button', { type: 'button', class: 'wstpl', 'data-k': t.k, onclick: () => { showNew(false); engine({ t: 'studio.web.new', template: t.k }) } }, el('i', { class: 'wsswatch ' + t.k }), el('b', {}, t.name), el('small', {}, t.does)))); requestAnimationFrame(() => ask.focus()) } }
  function askNew() { const t = ask.value.trim(); if (!t) return ask.focus(); showNew(false); ask.value = ''; sai.ask(`Build me a website: ${t}. Start with web_new, set the look with web_style, then add the sections one at a time with web_section, and check it on desktop and phone with web_preview_shot.`) }
  const setCode = v => { codeOpen = v; try { localStorage.setItem('webCode', v ? '1' : '0') } catch {} box.classList.toggle('coding', v); codeB.classList.toggle('on', v); if (v) drawCode(); layout(); report() }
  function setDevice(k) { device = k; for (const b of devs.children) b.classList.toggle('on', b.dataset.dev === k); dev.className = 'wsdevice ' + k; layout(); report() }
  /* the site at its real width, scaled down to fit the stage: worked out only when the stage changes size */
  function layout() { if (box.hidden) return; const W = stage.clientWidth - (device === 'desktop' ? 24 : 60), H = stage.clientHeight - (device === 'desktop' ? 24 : 48), w = DEV[device].w, k = Math.min(1, W / w); frame.style.width = w + 'px'; frame.style.height = Math.max(200, H / k) + 'px'; frame.style.transform = `scale(${k})`; dev.style.width = w * k + 'px'; dev.style.height = Math.max(200, H / k) * k + 'px'; dev.dataset.k = k }
  new ResizeObserver(() => layout()).observe(stage)

  // ---- the outline and the files
  function drawSide() {
    const l = P?.sections ?? []; outline.replaceChildren(...l.map((s, i) => el('li', { class: 'wsitem' + (s.id === sel ? ' on' : ''), 'data-id': s.id, onclick: () => choose(s.id, true) },
      el('span', { class: 'wsn' }, String(i + 1).padStart(2, '0')), el('b', {}, s.name), el('small', {}, s.tag === 'section' ? '#' + s.id : `<${s.tag}>`),
      el('span', { class: 'wsacts' }, btn('↑', () => i > 0 && engine({ t: 'studio.web.edit', op: 'move', id: s.id, before: l[i - 1].id }), 'mini', 'Move up'), btn('↓', () => i < l.length - 1 && engine({ t: 'studio.web.edit', op: 'move', id: s.id, after: l[i + 1].id }), 'mini', 'Move down'), btn('×', () => engine({ t: 'studio.web.edit', op: 'remove', id: s.id }), 'mini bad', 'Remove (Undo brings it back)')))))
    if (!l.length) outline.append(el('li', { class: 'wsnone' }, 'No sections yet'))
    fileList.replaceChildren(...(P?.files ?? []).map(f => el('li', { class: 'wsfile' + (tab === 'file' && fileSel === f.path ? ' on' : ''), 'data-file': f.path, title: f.path, onclick: () => { fileSel = f.path; tab = 'file'; if (!codeOpen) setCode(true); readFile(f.path); drawCode(); drawSide() } }, el('b', {}, f.path), el('small', {}, f.size < 1024 ? f.size + ' B' : Math.round(f.size / 1024) + ' KB'))))
    sites.replaceChildren(); for (const p of P?.projects ?? []) sites.append(el('option', { value: p.slug, selected: p.slug === P.slug }, p.name || p.slug))
    undoB.disabled = !P?.undo?.n; redoB.disabled = !P?.redo?.n; undoB.title = P?.undo?.n ? 'Undo: ' + P.undo.label + ' (Ctrl+Z)' : 'Nothing to undo'; redoB.title = P?.redo?.n ? 'Redo: ' + P.redo.label + ' (Ctrl+Y)' : 'Nothing to redo'
    name.textContent = P?.name ?? 'Web'; empty.hidden = !!l.length || !!playing || !P
  }
  const readFile = f => { fileText = null; if (f) engine({ t: 'studio.web.read', path: f }) }

  // ---- the code panel: quietly coloured under a plain text box you can type in
  const paint = t => { const l = tab === 'file' ? LANG(fileSel ?? '') : tab === 'html' ? 'html' : 'css'; hl.replaceChildren(...(l ? tokens(t + '\n', l).map(([k, x]) => k ? el('span', { class: 'h' + k }, x) : x) : [t + '\n'])) }
  const theme = () => ':root {\n' + Object.entries(P?.theme ?? {}).map(([k, v]) => `  ${k}: ${v};`).join('\n') + '\n}' + (P?.css ? '\n\n' + P.css : '')
  function codeNow() { const s = P?.sections.find(x => x.id === sel) ?? P?.sections[0]; if (tab === 'html') return { text: s?.html ?? '', what: s ? `${s.name} · inside <${s.tag} id="${s.id}">` : 'No section chosen', can: !!s }; if (tab === 'css') return { text: s?.css ?? '', what: s ? `${s.name} · its own CSS (#${s.id})` : 'No section chosen', can: !!s }; if (tab === 'theme') return { text: theme(), what: 'The theme (CSS variables) and site-wide CSS', can: true }; return { text: fileText ?? '', what: fileSel ? fileSel + (fileText == null ? ' · not text' : '') : 'No file chosen', can: fileText != null && !/^(index\.html|style\.css)$/.test(fileSel ?? '') } }
  const mark = () => { applyB.disabled = !dirty || !!playing; revertB.disabled = !dirty; for (const b of tabs.children) b.classList.toggle('on', b.dataset.tab === tab) }
  function drawCode() { if (stream) return; const c = codeNow(); if (!dirty) { ed.value = c.text; paint(c.text) } ed.readOnly = !c.can || !!playing; what.textContent = c.what; mark() }
  function applyCode() {
    if (!dirty || playing) return; const v = ed.value, s = P?.sections.find(x => x.id === sel) ?? P?.sections[0]; dirty = false
    if (tab === 'html' && s) engine({ t: 'studio.web.edit', op: 'edit', id: s.id, html: v }); else if (tab === 'css' && s) engine({ t: 'studio.web.edit', op: 'edit', id: s.id, css: v })
    else if (tab === 'theme') { const m = /^\s*:root\s*\{([^}]*)\}\s*/.exec(v), vars = {}; for (const x of (m?.[1] ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) vars[x[1]] = x[2].trim(); engine({ t: 'studio.web.edit', op: 'theme', vars, css: m ? v.slice(m[0].length) : v }) }
    else if (tab === 'file' && fileSel) engine({ t: 'studio.web.file', path: fileSel, text: v }); mark()
  }
  /* Tiffany's code, arriving a little at a time while the page shows the same thing being built */
  let stream = null, streamTo = '', buf = ''
  function streamCode(c, ms) {
    endStream(); if (c.reset) buf = ''; tab = c.tab === 'file' ? 'file' : c.tab; if (c.tab === 'file') fileSel = c.file ?? fileSel; if (c.section) sel = c.section; dirty = false
    const from = buf.length, to = buf + (c.text ?? ''), t0 = performance.now(), D = Math.max(120, ms * .85); ed.readOnly = true; what.textContent = c.tab === 'theme' ? 'Tiffany is writing the theme' : c.tab === 'file' ? 'Tiffany is writing ' + (c.file ?? 'a file') : `Tiffany is writing ${c.tab === 'css' ? 'the CSS' : 'the HTML'}${c.section ? ' for #' + c.section : ''}`; mark()
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / D), n = Math.round(from + (to.length - from) * k); buf = to.slice(0, n); if (codeOpen) { ed.value = buf; paint(buf); ed.scrollTop = ed.scrollHeight; hl.scrollTop = ed.scrollTop } if (k < 1) stream = setTimeout(tick, 40); else { stream = null; buf = to } }
    streamTo = to; stream = setTimeout(tick, 0)
  }
  function endStream() { if (!stream) return; clearTimeout(stream); buf = streamTo; stream = null; if (codeOpen) { ed.value = buf; paint(buf) } }

  // ---- the frame: loaded once per site (and again when its files change), then kept in step by messages
  const post = m => { try { frame.contentWindow?.postMessage({ ws: 1, ...m }, '*') } catch {} }
  const load = (url, id, r) => { ready = false; frameId = id; frameRev = r; frame.src = url }
  const idOf = url => String(url ?? '').split('/')[4] ?? null
  function ensureFrame() { if (!P) return; if (frameId !== P.id || frameRev !== P.rev) load(P.url + '&r=' + P.rev, P.id, P.rev) }
  const syncFrame = () => { if (ready && P && frameId === P.id) post({ t: 'sync', sections: P.sections.map(({ id, tag, cls, html }) => ({ id, tag, cls, html })), css: P.style }) }
  addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return; const m = e.data; if (!m || m.ws !== 1) return
    if (m.t === 'ready') { ready = true; if (queue.length) { const q = queue; queue = []; for (const s of q) post({ t: 'step', step: s }) } else if (!playing) syncFrame(); if (sel) post({ t: 'choose', id: sel }) }
    else if (m.t === 'pick') { sel = m.id; if (!dirty && sel && tab !== 'css') tab = 'html'; drawSide(); if (!dirty) drawCode(); report() } /* choosing a section shows its code */
    else if (m.t === 'edit') { if (P?.sections.some(s => s.id === m.id)) engine({ t: 'studio.web.edit', op: 'text', id: m.id, html: String(m.html ?? '') }) }
    else if (m.t === 'where') { const f = whereWait.get(m.key); if (f) { whereWait.delete(m.key); f(m.rect ? m : null) } }
    else if (m.t === 'view') { top = m.top; report() }
    else if (m.t === 'key') engine({ t: m.k === 'redo' ? 'studio.web.redo' : 'studio.web.undo' })
    else if (m.t === 'link' && !linkTold) { linkTold = true; toast('Links to other pages and sites work in the exported site. Here, click a section to edit it.') }
  })
  function choose(id, scroll) { sel = id; post({ t: 'choose', id, scroll }); if (!dirty && tab !== 'css') tab = 'html'; drawSide(); if (!dirty) drawCode(); report() }

  /* ---- Tiffany's hand: before each step lands, the frame says where its target is (for a new section, where it will appear); the hand glides there
     with the caption and presses as the change lands. Steps, the state after a play and its end all go through one queue, so nothing overtakes */
  let chain = Promise.resolve(), asks = 0; const whereWait = new Map(), later = f => { chain = chain.then(f).catch(e => console.warn('studio.web', e?.message ?? e)) }
  const whenReady = ms => new Promise(ok => { const t0 = Date.now(), f = () => ready || Date.now() - t0 > ms ? ok() : setTimeout(f, 30); f() }) /* only while a new site's page loads */
  const where = m => new Promise(ok => { if (!ready) return ok(null); const key = ++asks; whereWait.set(key, ok); post({ t: 'where', key, k: m.k, target: m.target, before: m.before ?? null }); setTimeout(() => { if (whereWait.delete(key)) ok(null) }, 300) })
  const inPage = r => { const f = frame.getBoundingClientRect(), k = +dev.dataset.k || 1, y = Math.max(0, r.y), b = Math.max(y + 4, Math.min(r.y + r.h, f.height / k)); return { x: f.left + r.x * k, y: f.top + y * k, w: Math.max(4, r.w * k), h: Math.max(4, (b - y) * k) } }
  const rectOf = n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
  async function aim(r, m, id) { if (!r || !HAND.on || box.hidden) return; box.dataset.aim = JSON.stringify({ ...r, id: id ?? null, say: m.caption, step: m.play + ':' + m.i }); await Promise.race([HAND.to(r, m.caption, { home: box }), new Promise(ok => setTimeout(ok, 650)) /* a glide is 560 ms at most: this only guards against a hand that never answers */]); HAND.press() }
  const landed = m => { box.dataset.step = m.play + ':' + m.i }

  // ---- the engine's messages
  on('studio.web.state', m => { if (m.playing) playing = m.playing; later(() => {
    const first = !P; P = m.p; if (sel && !P.sections.some(s => s.id === sel)) sel = null; if (m.touched && m.by !== 'you') sel = m.touched
    if (m.playing) { drawSide(); return }
    if (m.played || !playing) { playing = 0; endStream(); ensureFrame(); syncFrame() }
    drawSide(); if (!stream) drawCode(); if (first) { layout(); report() } if (tab === 'file' && fileSel && (m.undone || m.now)) readFile(fileSel)
  }) })
  on('studio.web.step', m => later(async () => {
    if (!HAND.on) HAND.hide() /* Settings, Comfort, Tiffany's hand: off */
    clearTimeout(capWait); cap.hidden = false; cap.lastChild.textContent = m.caption; chip.hidden = false; chip.lastChild.textContent = m.caption; box.classList.add('ai')
    if (m.target?.section) { const n = outline.querySelector(`[data-id="${CSS.escape(m.target.section)}"]`); for (const x of outline.querySelectorAll('.building')) x.classList.remove('building'); n?.classList.add('building'); n?.scrollIntoView({ block: 'nearest' }) }
    if (m.k === 'new') { await aim(rectOf(dev), m, 'page'); if (m.code) streamCode(m.code, m.ms ?? 600); landed(m); load(m.url, idOf(m.url), -2); empty.hidden = true; return }
    if (m.k === 'file' || m.k === 'export') { const n = m.target?.file ? fileList.querySelector(`[data-file="${CSS.escape(m.target.file)}"]`) : fileList; await aim(rectOf(n ?? fileList), m, m.target?.file ?? 'files'); if (m.code) streamCode(m.code, m.ms ?? 600); landed(m); n?.classList.add('lit'); setTimeout(() => n?.classList.remove('lit'), 1400); if (m.k === 'export') setTimeout(() => { cap.hidden = true; chip.hidden = true; box.classList.remove('ai') }, 2000); return }
    if (HAND.on && !box.hidden) { if (!ready) await whenReady(1500); const w = await where(m); if (w) await aim(inPage(w.rect), m, w.id) }
    if (m.code) streamCode(m.code, m.ms ?? 600); landed(m)
    if (ready) post({ t: 'step', step: m }); else queue.push(m)
  }))
  on('studio.web.played', () => later(() => { for (const x of outline.querySelectorAll('.building')) x.classList.remove('building'); capWait = setTimeout(() => { cap.hidden = true; chip.hidden = true; box.classList.remove('ai') }, 1400) }))
  on('studio.web.ai', m => { if (m.on && !playing) { chip.hidden = false; chip.lastChild.textContent = m.text || 'Tiffany is working…'; box.classList.add('ai') } else if (!m.on && !playing) { chip.hidden = true; box.classList.remove('ai') } })
  on('studio.web.text', m => { if (m.path !== fileSel) return; fileText = m.text; if (!dirty) drawCode() })
  on('studio.web.show', () => open())

  // ---- keys, what is on screen, open and close
  box.addEventListener('keydown', e => { if (e.target.closest('input,select,textarea')) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey
    if (c && k === 'z') { e.preventDefault(); engine({ t: e.shiftKey ? 'studio.web.redo' : 'studio.web.undo' }) } else if (c && k === 'y') { e.preventDefault(); engine({ t: 'studio.web.redo' }) } else if (c && k === 'e') { e.preventDefault(); setCode(!codeOpen) }
    else if (k === 'escape') { e.stopPropagation(); if (!newBox.hidden) showNew(false); else if (box.classList.contains('full')) { box.classList.remove('full'); layout() } else close() } else if (k === 'f' && !c) full.click(); else if (k === '1' || k === '2' || k === '3') setDevice(['desktop', 'tablet', 'phone'][+k - 1]) })
  let rep = 0; function report() { clearTimeout(rep); rep = setTimeout(() => engine({ t: 'studio.web.view', open: !box.hidden, device, sel, top, code: codeOpen, tab }), 200) }
  function open(p) { const was = box.hidden; box.hidden = false; sai.recall(); const slug = p && /[\\/]studio[\\/]web[\\/][^\\/]+[\\/]?$/i.test(p) ? p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() : null; if (was || slug) engine({ t: 'studio.web.open', slug }); if (was) box.focus({ preventScroll: true }); requestAnimationFrame(() => { layout(); ensureFrame() }); report() }
  function close() { endStream(); post({ t: 'rest' }); HAND.hide() /* her hand goes with the studio */; if (!box.hidden) engine({ t: 'studio.stop', app: 'web', closed: true }) /* closed: its Tiffany stops too */; box.hidden = true; box.classList.remove('full'); showNew(false); report() }
  sai.node.addEventListener('fold', () => requestAnimationFrame(() => layout()))
  setCode(codeOpen)
  /* the bar: "web", "website", "landing page"... open it */
  ;(S.studios ??= []).push({ t: 'Web', s: 'Build a website with Tiffany, live', i: '◇', fits: l => l.length > 2 && WORDS.some(w => w.startsWith(l) || l === w), go: () => open() })
  const api = { open, close, ask: () => { open(); sai.focus() }, now: () => ({ open: !box.hidden, busy: playing || !chip.hidden ? (chip.lastChild.textContent || 'Tiffany is building…') : '', what: !box.hidden ? (P?.name ?? 'Open') : '', edit: P ? `${P.name}${P.sections.length ? ` · ${P.sections.length} section${P.sections.length === 1 ? '' : 's'}` : ''}` : '' }), recent: () => (P?.projects ?? []).slice(0, 4).map(p => ({ k: 'web', name: p.name || p.slug, path: P.dir.replace(/[\\/][^\\/]+$/, '') + '\\' + p.slug, at: p.at, where: p.sections + ' section' + (p.sections === 1 ? '' : 's') })), get open_() { return !box.hidden } }
  window.__studio = { ...(window.__studio ?? {}), web: api }
  return api
}
