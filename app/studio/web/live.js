/* Workstation Web studio: the player and the inline editing, inside the preview only (never in the saved or exported files). It speaks to the studio
   by postMessage with its parent and nothing else: the frame is sandboxed, with no way to the desktop or to the top window. Nothing here loops:
   it moves only while a step plays (a box growing, a heading typing on, words and pictures fading in, styles settling), then rests. */
(() => {
  if (window.__wsLive) return; window.__wsLive = true
  const K = { H: 'h1,h2,h3,h4,h5,h6', T: 'p,li,blockquote,figcaption,button,a,label,dt,dd,td,th,summary,time,cite', M: 'img,svg,picture,video,canvas' }
  const me = document.currentScript, up = m => { try { parent.postMessage({ ws: 1, ...m }, '*') } catch {} }
  const ui = document.createElement('style'); ui.id = '__ws_ui'
  ui.textContent = `.__ws-h{opacity:0!important;transform:translateY(10px)!important}
.__ws-in{transition:opacity .45s ease,transform .5s cubic-bezier(.2,.8,.2,1)!important}
[data-section].__ws-box{background-image:linear-gradient(rgba(91,155,255,.06),rgba(91,155,255,.06))!important;outline:2px dashed rgba(91,155,255,.75);outline-offset:-6px;transition:opacity .4s ease,transform .5s cubic-bezier(.2,.8,.2,1),outline-color .4s}
[data-section].__ws-grow{opacity:0;transform:scaleY(.55);transform-origin:top center}
.__ws-at{outline:2px solid rgba(91,155,255,.95)!important;outline-offset:5px!important;border-radius:4px}
[data-section].__ws-sel{outline:2px solid rgba(53,211,153,.9);outline-offset:-3px}
[data-section].__ws-over:not(.__ws-sel){outline:1px dashed rgba(53,211,153,.55);outline-offset:-2px}
.__ws-settle,.__ws-settle *{transition:color .7s,background-color .7s,border-color .7s,padding .7s,margin .7s,gap .7s,border-radius .7s,box-shadow .7s,font-size .7s,letter-spacing .7s,width .7s,max-width .7s,opacity .5s,transform .7s!important}
.__ws-type::after{content:"";display:inline-block;width:.07em;height:.95em;margin-left:.06em;vertical-align:-.08em;background:currentColor}
.__ws-gone{transition:opacity .4s,transform .4s!important;opacity:0!important;transform:scale(.97)!important}
.__ws-sel [contenteditable]{cursor:text;outline:none}.__ws-sel [contenteditable]:hover{box-shadow:0 0 0 1px rgba(53,211,153,.35)}.__ws-sel [contenteditable]:focus{box-shadow:0 0 0 2px rgba(53,211,153,.7);border-radius:3px}`
  document.head.append(ui)
  const sec = id => document.querySelector(`[data-section="${CSS.escape(String(id ?? ''))}"]`), all = () => [...document.querySelectorAll('[data-section]')]
  const pick = (root, k) => [...root.querySelectorAll(K[k])]
  const timers = new Set(), later = (f, ms) => { const t = setTimeout(() => { timers.delete(t); f() }, ms); timers.add(t); return t }
  const anchor = () => [...document.body.children].find(n => n.tagName === 'SCRIPT') ?? me ?? null
  function cssIs(text) { if (text == null) return; let s = document.getElementById('__ws_css'); if (!s) { s = document.createElement('style'); s.id = '__ws_css'; document.head.insertBefore(s, ui) } if (s.textContent !== text) s.textContent = text; for (const l of document.querySelectorAll('link[rel="stylesheet"][href="style.css"]')) l.remove() }
  function make(s) { const t = document.createElement('template'); t.innerHTML = `<${s.tag || 'section'}></${s.tag || 'section'}>`; const n = t.content.firstElementChild; n.id = s.id; n.dataset.section = s.id; if (s.cls) n.className = s.cls; n.innerHTML = s.html ?? ''; return n }
  const place = (n, before) => { const b = before && sec(before); if (b && b !== n) b.before(n); else if (!b) { const a = anchor(); a ? a.before(n) : document.body.append(n) } }
  function clean(el) { const c = el.cloneNode(true); for (const n of [c, ...c.querySelectorAll('*')]) { n.removeAttribute('contenteditable'); n.removeAttribute('spellcheck'); if (n.classList?.length) { for (const k of [...n.classList]) if (k.startsWith('__ws')) n.classList.remove(k); if (!n.classList.length) n.removeAttribute('class') } } return c.innerHTML }
  const norm = h => { const t = document.createElement('template'); t.innerHTML = h ?? ''; return t.innerHTML }
  /* the step's target: a section, the whole page, or the nth heading, words or picture in a section */
  function targetOf(t) { if (!t) return null; if (t.page) return document.body; const s = sec(t.section); if (!s) return null; if (t.kind && t.n != null) return pick(s, t.kind)[t.n] ?? s; return s }
  /* where a step's target is, before it plays, for Tiffany's hand: brought into view at once (no scrolling under the hand), then measured. A new section's
     place is the top of the section it goes before, or the end of the page */
  function whereOf(m) { const t = m.target ?? {}, R = r => ({ x: r.x, y: r.y, w: r.width ?? r.w, h: r.height ?? r.h })
    if (m.k === 'box') { const b = m.before && sec(m.before), l = all(), last = l[l.length - 1]; if (b) { b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { rect: { x: r.x, y: r.y - 24, w: r.width, h: 72 }, id: t.section } } if (last) { last.scrollIntoView({ block: 'end', behavior: 'instant' }); const r = last.getBoundingClientRect(); return { rect: { x: r.x, y: r.bottom - 36, w: r.width, h: 72 }, id: t.section } } return { rect: { x: 0, y: 0, w: innerWidth, h: 140 }, id: t.section } }
    const n = targetOf(t); if (!n) return { rect: null, id: null }; if (n === document.body) return { rect: { x: 0, y: 0, w: innerWidth, h: Math.min(innerHeight, 220) }, id: 'page' }
    const r0 = n.getBoundingClientRect(); if (r0.top < 40 || r0.bottom > innerHeight - 40) n.scrollIntoView({ block: r0.height > innerHeight * .8 ? 'start' : 'center', behavior: 'instant' }); return { rect: R(n.getBoundingClientRect()), id: t.section ?? null } }
  function show(n, play, i, ms) { if (!n || n === document.body) return; const r = n.getBoundingClientRect(); if (r.top < 40 || r.bottom > innerHeight - 40) n.scrollIntoView({ block: r.height > innerHeight * .8 ? 'start' : 'center', behavior: 'smooth' }); n.classList.add('__ws-at'); later(() => n.classList.remove('__ws-at'), Math.max(300, ms)) }
  function reveal(s, r, ms) { const l = []; for (const k of Object.keys(r ?? {})) { const [a, b] = r[k]; l.push(...pick(s, k).slice(a, b)) } l.sort((x, y) => x.compareDocumentPosition(y) & 2 ? 1 : -1); const gap = Math.min(90, (ms * .6) / Math.max(1, l.length)); l.forEach((n, j) => later(() => { n.classList.add('__ws-in'); n.classList.remove('__ws-h'); later(() => n.classList.remove('__ws-in'), 600) }, j * gap)) }
  function typeOn(n, ms) { if (!n) return; const html = n.innerHTML, text = n.textContent; n.classList.remove('__ws-h'); n.classList.add('__ws-type'); n.textContent = ''; const each = Math.max(14, (ms * .8) / Math.max(1, text.length)); let k = 0; const go = () => { k = Math.min(text.length, k + Math.max(1, Math.round(28 / each))); n.textContent = text.slice(0, k); if (k < text.length) later(go, Math.max(16, each * Math.max(1, Math.round(28 / each)))); else { n.innerHTML = html; n.classList.remove('__ws-type') } }; later(go, 60) }
  const settle = (n, ms) => { n.classList.add('__ws-settle'); later(() => n.classList.remove('__ws-settle'), Math.max(500, ms) + 200) }
  const hideIn = s => { for (const k of ['H', 'T', 'M']) for (const n of pick(s, k)) n.classList.add('__ws-h') }
  function step(m) {
    const ms = m.ms ?? 600
    if (m.k === 'box') { cssIs(m.css); let s = sec(m.section.id); if (s) s.remove(); s = make(m.section); hideIn(s); s.classList.add('__ws-box', '__ws-grow'); place(s, m.before); void s.offsetWidth; requestAnimationFrame(() => s.classList.remove('__ws-grow')); show(s, m.play, m.i, ms); return }
    const s = m.target?.section ? sec(m.target.section) : null, n = targetOf(m.target)
    if (m.k === 'heading' && s) { const h = pick(s, 'H')[m.target.n]; reveal(s, Object.fromEntries(Object.entries(m.reveal ?? {}).filter(([k]) => k !== 'H')), ms); typeOn(h, ms); for (const x of pick(s, 'H').slice(...(m.reveal?.H ?? [0, 0]))) if (x !== h) x.classList.remove('__ws-h'); show(h ?? s, m.play, m.i, ms); return }
    if ((m.k === 'text' || m.k === 'media') && s) { reveal(s, m.reveal, ms); show(n, m.play, m.i, ms); return }
    if (m.k === 'style' && s) { settle(s, ms); cssIs(m.css); show(s, m.play, m.i, ms); later(() => { s.classList.remove('__ws-box'); for (const x of s.querySelectorAll('.__ws-h')) x.classList.remove('__ws-h') }, ms) ; return }
    if (m.k === 'swap' && m.section) { let old = sec(m.section.id); const nu = make(m.section); hideIn(nu); if (old) { old.replaceWith(nu) } else place(nu, null); show(nu, m.play, m.i, ms); reveal(nu, { H: [0, 99], T: [0, 999], M: [0, 99] }, ms); return }
    if (m.k === 'move' && s) { const before = new Map(all().map(x => [x, x.getBoundingClientRect().top])); for (const id of m.order ?? []) { const x = sec(id); if (x) place(x, null) } for (const [x, t] of before) { const d = t - x.getBoundingClientRect().top; if (Math.abs(d) > 1) { x.style.transform = `translateY(${d}px)`; x.style.transition = 'none' } } void document.body.offsetWidth; for (const [x] of before) if (x.style.transform) { x.style.transition = 'transform .7s cubic-bezier(.2,.8,.2,1)'; x.style.transform = ''; later(() => { x.style.transition = ''; if (!x.getAttribute('style')) x.removeAttribute('style') }, 760) } show(s, m.play, m.i, ms); return }
    if (m.k === 'remove' && s) { s.classList.add('__ws-gone'); later(() => { s.remove(); cssIs(m.css) }, 420); return }
    if (m.k === 'theme') { settle(document.documentElement, ms); settle(document.body, ms); cssIs(m.css); show(document.body, m.play, m.i, ms); return }
  }
  /* the whole page as it is now: after a play ends, after the person's edit, and after undo; what is being typed in is left alone */
  function sync(m) {
    cssIs(m.css); const want = m.sections ?? [], keep = new Set(want.map(s => s.id)), typing = document.activeElement?.closest?.('[data-section]')
    for (const x of all()) if (!keep.has(x.dataset.section)) x.remove()
    let prev = null
    for (const s of want) { let n = sec(s.id); if (n && n.tagName.toLowerCase() !== (s.tag || 'section')) { n.remove(); n = null }
      if (!n) n = make(s); else if (n !== typing && clean(n) !== norm(s.html)) n.innerHTML = s.html; if ((n.getAttribute('class') ?? '').split(/\s+/).filter(c => c && !c.startsWith('__ws')).join(' ') !== (s.cls ?? '')) { const mine = [...n.classList].filter(c => c.startsWith('__ws')); n.className = [s.cls, ...mine].filter(Boolean).join(' ') }
      if (prev ? prev.nextElementSibling !== n : document.body.firstElementChild !== n) { if (prev) prev.after(n); else document.body.prepend(n) } prev = n }
    for (const x of document.querySelectorAll('.__ws-h,.__ws-box,.__ws-grow,.__ws-type,.__ws-gone')) x.classList.remove('__ws-h', '__ws-box', '__ws-grow', '__ws-type', '__ws-gone')
    if (chosen) choose(chosen, false)
  }
  /* ---- the person's own edits: click a section to choose it, then its words can be typed into; they go back to the studio as they settle */
  let chosen = null, due = null, sent = new Map()
  const outer = s => [...s.querySelectorAll(K.H + ',' + K.T)].filter(n => !n.parentElement.closest(K.H + ',' + K.T) || !s.contains(n.parentElement.closest(K.H + ',' + K.T)))
  function choose(id, tellUp = true) {
    for (const x of document.querySelectorAll('.__ws-sel')) { x.classList.remove('__ws-sel'); for (const e of x.querySelectorAll('[contenteditable]')) { e.removeAttribute('contenteditable'); e.removeAttribute('spellcheck') } }
    chosen = id && sec(id) ? id : null; if (!chosen) { if (tellUp) up({ t: 'pick', id: null }); return }
    const s = sec(chosen); s.classList.add('__ws-sel'); for (const e of outer(s)) { e.setAttribute('contenteditable', 'plaintext-only'); e.setAttribute('spellcheck', 'true') } if (tellUp) up({ t: 'pick', id: chosen })
  }
  function commit(s) { clearTimeout(due); due = null; if (!s) return; const h = clean(s); if (sent.get(s.dataset.section) === h) return; sent.set(s.dataset.section, h); up({ t: 'edit', id: s.dataset.section, html: h }) }
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href]'), s = e.target.closest?.('[data-section]')
    if (a && !(s && s.dataset.section === chosen)) { const h = a.getAttribute('href') ?? ''; if (h.startsWith('#') && !e.altKey) return; e.preventDefault(); up({ t: 'link', href: h }); return }
    if (a || e.target.closest?.('button,summary,label')) e.preventDefault()
    if (s && s.dataset.section !== chosen) choose(s.dataset.section); else if (!s) choose(null)
  }, true)
  document.addEventListener('submit', e => e.preventDefault(), true)
  document.addEventListener('input', e => { const s = e.target.closest?.('[data-section]'); if (!s) return; clearTimeout(due); due = setTimeout(() => commit(s), 700) })
  document.addEventListener('focusout', e => { const s = e.target.closest?.('[data-section]'); if (s && e.target.hasAttribute?.('contenteditable')) commit(s) })
  document.addEventListener('keydown', e => {
    const ed = e.target.closest?.('[contenteditable]')
    if (ed && e.key === 'Enter' && !e.shiftKey && /^(H[1-6]|A|BUTTON|SUMMARY|LABEL|TIME|CITE|TD|TH|DT)$/.test(ed.tagName)) { e.preventDefault(); ed.blur(); return }
    if (e.key === 'Escape') { if (ed) ed.blur(); else choose(null); return }
    if (!ed && (e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); up({ t: 'key', k: e.key.toLowerCase() === 'y' || e.shiftKey ? 'redo' : 'undo' }) }
  })
  let lastOver = null; document.addEventListener('mouseover', e => { const s = e.target.closest?.('[data-section]') ?? null; if (s === lastOver) return; lastOver?.classList.remove('__ws-over'); s?.classList.add('__ws-over'); lastOver = s })
  let seeing = null; addEventListener('scroll', () => { if (seeing) return; seeing = setTimeout(() => { seeing = null; const s = all().find(x => x.getBoundingClientRect().bottom > 80); up({ t: 'view', top: s?.dataset.section ?? null }) }, 300) }, { passive: true })
  addEventListener('message', e => { if (e.source !== parent) return; const m = e.data; if (!m || m.ws !== 1) return
    if (m.t === 'step') step(m.step); else if (m.t === 'sync') sync(m); else if (m.t === 'choose') { choose(m.id, false); const s = m.id && sec(m.id); if (s && m.scroll) s.scrollIntoView({ block: 'start', behavior: 'smooth' }) } else if (m.t === 'where') up({ t: 'where', key: m.key, ...whereOf(m) }); else if (m.t === 'rest') { for (const t of timers) clearTimeout(t); timers.clear() } })
  up({ t: 'ready', ids: all().map(x => x.dataset.section) })
})()
