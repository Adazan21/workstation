/* Tiffany's hands inside Discord's own page (the panel beside the desktop, src/Discord.cs). Discord.cs reads this file afresh for each call, runs it
   once in the page and passes the answer to the engine (app/studio/discord.mjs), so a selector Discord breaks can be mended without rebuilding.
   It runs ONLY when one of her tools is called (a chat asked, or you pressed one of her buttons): nothing here stays behind, watches or repeats.
   op: 'gate' (only the checks below), 'read', 'go' or 'draft'. The answer is JSON text: { ok: true, ... } or { bad: <why>, ... }.

   HARD RULES. Discord bans accounts that post by themselves, and every message must be the person's own:
   - It never sends, reacts, joins or leaves, and never presses anything that posts. 'draft' only puts words in the message box: the person reads them
     and presses Enter. So there is no Enter key, no submit and no click anywhere near the message box. The only clicks are 'go' moving you to a text
     channel, a DM or a server (a sidebar link, a server icon, or a quick-switcher result found with #, @ or *), and never to a voice or stage channel.
   - It never reads or touches sign-in data: no tokens, cookies or storage of any kind, no network calls, nothing of Discord's own code. Only what is
     drawn on the screen, found by its roles, labels, ids and data attributes (Discord's class names change with every build).
   - On the sign-in or QR-code screen, in Settings, or with a password box or QR code on screen, every op refuses before it looks at anything else. */
async (op, arg) => {
  arg = arg && typeof arg === 'object' ? arg : {}
  const $ = (s, n = document) => n.querySelector(s), $$ = (s, n = document) => [...n.querySelectorAll(s)]
  const wait = ms => new Promise(r => setTimeout(r, ms))
  const until = async (f, ms) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(50) } }
  const say = o => JSON.stringify(o)
  const seen = n => !!n && n.isConnected && n.getClientRects().length > 0

  /* ---- the gate: is this the signed-in app, with nothing private on screen? */
  const gate = () => {
    if (/^\/(login|register|ra\/|oauth2|reset|verify|authorize|activate|mfa)/i.test(location.pathname)) return 'signin'
    if ($('input[type="password"], input[name="password"], input[name="email"], input[autocomplete="one-time-code"], [class*="qrCode"], [class*="qrLogin"], [class*="qr-code"], [class*="authBox"], [aria-label*="QR code" i], img[alt*="QR" i], canvas[aria-label*="QR" i]')) return 'signin'
    if ($('nav[aria-label="User Settings" i], [aria-label="User Settings" i], [aria-label="Server Settings" i], [aria-label="Channel Settings" i], [class*="standardSidebarView"]')) return 'settings'
    return null
  }
  const shut = gate(); if (shut) return say({ bad: shut })

  /* ---- where you are: the server and channel, from the page's own labels (the title as a fallback) */
  const list = () => $('[data-list-id="chat-messages"]') ?? $('ol[aria-label^="Messages in" i]')
  const where = () => {
    const bits = document.title.replace(/^\(\d+\)\s*/, '').replace(/^[•·]\s*/, '').replace(/\s+-\s+Discord$/, '').split(' | ').map(s => s.trim()).filter(s => s && s !== 'Discord')
    const dm = /^\/channels\/@me/.test(location.pathname), l = list()
    const ch = (l?.getAttribute('aria-label') ?? '').replace(/^Messages in\s*/i, '').trim() || bits[0] || ''
    const nav = ($('nav[aria-label$="(server)" i]')?.getAttribute('aria-label') ?? '').replace(/\s*\(server\)\s*$/i, '').trim()
    return { server: dm ? 'Direct messages' : nav || bits[1] || '', channel: ch ? (dm || /^[#@]/.test(ch) ? ch : '#' + ch) : '' }
  }

  /* ---- text only: words, emoji names, line breaks; no hidden bits, no times, no "(edited)" */
  const words = n => {
    let s = ''
    const walk = x => { for (const c of x.childNodes) {
      if (c.nodeType === 3) { s += c.nodeValue; continue } if (c.nodeType !== 1) continue
      if (c.matches('time, script, style, [class*="edited"], [class*="timestamp"]') || (c.getAttribute('aria-hidden') === 'true' && c.tagName !== 'IMG')) continue
      if (c.tagName === 'IMG') { s += c.getAttribute('alt') || ''; continue } if (c.tagName === 'BR') { s += '\n'; continue }
      if (/spoiler/i.test(c.getAttribute('class') ?? '')) { s += '[spoiler]'; continue } /* a spoiler stays hidden */
      if (/^(DIV|P|PRE|BLOCKQUOTE|LI|H[1-6])$/.test(c.tagName) && s && !s.endsWith('\n')) s += '\n'; walk(c)
    } }
    walk(n); return s.replace(/[\u200b\ufeff]/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  }
  const own = (li, id) => $$('[id="' + CSS.escape(id) + '"]', li).find(n => !n.closest('[id^="message-reply-context-"]'))

  if (op === 'gate') return say({ ok: true, ...where() })
  /* a Discord just opened may still be drawing itself: wait a little for its servers or the channel, then check the gate again */
  if (!list() && !$('[data-list-item-id^="guildsnav___"]')) { await until(() => gate() || list() || $('[data-list-item-id^="guildsnav___"]'), 6000); const again = gate(); if (again) return say({ bad: again }) }

  if (op === 'read') {
    const l = list(); if (!l) return say({ bad: 'nochannel', ...where() })
    const max = Math.max(1, Math.min(60, +arg.max || 60)), bar = document.getElementById('---new-messages-bar') ?? $('[role="separator"][class*="isUnread"]', l) ?? $$('[role="separator"]', l).find(s => /new messages|^new$/i.test((s.getAttribute('aria-label') ?? s.textContent ?? '').trim()))
    const out = []; let who = '', unread = -1
    for (const li of $$('li[id^="chat-messages-"]', l)) {
      const mid = li.id.split('-').pop(), art = $('[role="article"]', li) ?? li
      let name = own(li, 'message-username-' + mid)
      if (!name) { const ref = (art.getAttribute('aria-labelledby') ?? '').split(/\s+/).find(x => x.startsWith('message-username-')); if (ref) name = document.getElementById(ref) } /* a message in a run by the same person names the run's first */
      if (name) who = ((name.querySelector('[data-text]')?.getAttribute('data-text')) || name.textContent || '').trim().replace(/^@/, '') || who
      const body = own(li, 'message-content-' + mid), time = own(li, 'message-timestamp-' + mid)?.getAttribute('datetime') ?? ''
      let text = body ? words(body) : ''
      const acc = own(li, 'message-accessories-' + mid), pics = acc ? $$('img', acc).filter(i => !/emoji/i.test(i.className + ' ' + (i.dataset.type ?? ''))).length : 0
      const files = acc ? $$('a[href*="/attachments/"]', acc).map(a => (a.textContent || '').trim()).filter(Boolean) : [], embed = acc ? ($('[class*="embedTitle"]', acc)?.textContent ?? '').trim() : ''
      const extra = [pics && !files.length ? (pics === 1 ? '[a picture]' : `[${pics} pictures]`) : '', ...files.slice(0, 3).map(f => `[file: ${f.slice(0, 80)}]`), embed ? `[link: ${embed.slice(0, 120)}]` : ''].filter(Boolean).join(' ')
      if (extra) text = text ? text + ' ' + extra : extra
      if (!text) continue
      const re = $('[id^="message-reply-context-"]', li), to = re ? (($('[class*="username"]', re)?.textContent) || '').trim().replace(/^@/, '') : ''
      if (bar && unread < 0 && (bar.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_FOLLOWING)) unread = out.length
      out.push({ a: who || 'someone', t: time, x: text.length > 1200 ? text.slice(0, 1199) + '…' : text, ...(to ? { re: to } : {}) })
    }
    const from = Math.max(0, out.length - max), shown = out.slice(from)
    const up = !!$('[class*="jumpToPresent"]') || $$('button, [role="button"]').some(b => /jump to present/i.test(b.textContent ?? '') && seen(b))
    return say({ ok: true, ...where(), messages: shown, unread: unread < 0 ? -1 : Math.max(0, unread - from), hidden: unread >= 0 && unread < from ? from - unread : 0, older: up })
  }

  if (op === 'go') {
    const norm = s => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/^[#@*!\s]+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    const want = norm(arg.name), kind = /^(server|channel|dm)$/.test(arg.kind) ? arg.kind : '', before = location.pathname
    if (!want) return say({ bad: 'name' })
    const VOICE = /\((voice|stage)\b|\b(voice|stage) channel\b/i /* "General (voice channel)": opening one joins the call */, score = n => { const t = norm(n); return !t ? 0 : t === want ? 3 : t.startsWith(want) ? 2 : t.includes(want) ? 1 : 0 }
    const label = n => (n.getAttribute('aria-label') || n.closest('[data-dnd-name]')?.getAttribute('data-dnd-name') || n.textContent || '').replace(/^\s*(unread|muted|\d+\s+mentions?)\s*,\s*/gi, '').replace(/\s*\([^)]*\)\s*$/, '')
    const moved = () => until(() => location.pathname !== before, 3000)
    /* 1. what the sidebars already show: text channels and DMs are links to /channels/..., servers are icons; never a voice or stage channel, never "Add a Server" */
    const outside = n => !n.closest('[data-list-id="chat-messages"], [role="article"], [role="dialog"], form')
    const links = $$('a[href^="/channels/"]').filter(a => outside(a) && /^\/channels\/(@me|\d+)(\/\d+)?$/.test(a.getAttribute('href')) && !VOICE.test(a.getAttribute('aria-label') ?? ''))
    const isDm = a => /^\/channels\/@me\/\d+$/.test(a.getAttribute('href'))
    const guilds = $$('[data-list-item-id^="guildsnav___"]').filter(n => /^guildsnav___\d+$/.test(n.dataset.listItemId) && outside(n))
    const pool = [...(kind === 'server' ? [] : links.filter(a => kind === 'dm' ? isDm(a) : kind === 'channel' ? !isDm(a) : true).map(n => ({ n, s: score(label(n)), p: isDm(n) ? 1 : 2 }))),
      ...(kind && kind !== 'server' ? [] : guilds.map(n => ({ n, s: score(label(n)), p: 0 })))].filter(x => x.s > 0).sort((a, b) => b.s - a.s || b.p - a.p)
    const top = pool[0], here = n => n.tagName === 'A' ? n.getAttribute('href') === before : before.startsWith('/channels/' + n.dataset.listItemId.slice(12) + '/')
    if (top && (top.s === 3 || pool.length === 1)) { if (here(top.n)) return say({ ok: true, how: 'here', ...where() }); top.n.click(); if (await moved()) return say({ ok: true, how: 'sidebar', ...where() }) }
    /* 2. Discord's own quick switcher (Ctrl+K): # for text channels, @ for people, * for servers, never ! (voice). Keys go only to the switcher's own box */
    const key = (t, k, code, o = {}) => { for (const type of ['keydown', 'keyup']) { const e = new KeyboardEvent(type, { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, bubbles: true, cancelable: true, ...o }); for (const p of ['keyCode', 'which']) Object.defineProperty(e, p, { get: () => code }); t.dispatchEvent(e) } }
    const swBox = () => $$('input').find(i => seen(i) && i.closest('[role="dialog"]') && !i.closest('form, [role="textbox"], [data-slate-editor], [contenteditable]') && /quick switcher|where would you like to go/i.test([i.getAttribute('aria-label'), i.placeholder, i.closest('[role="dialog"]')?.getAttribute('aria-label')].join(' ')))
    const close = i => { if (i?.isConnected) key(i, 'Escape', 27) }
    let input = swBox(); if (!input) { key(document, 'k', 75, { ctrlKey: true }); input = await until(swBox, 1500) }
    if (!input) return say({ bad: 'notfound', switcher: false, ...where() })
    const setText = v => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })) }
    for (const pre of kind === 'server' ? ['*'] : kind === 'dm' ? ['@'] : kind === 'channel' ? ['#'] : ['#', '@', '*']) {
      setText(pre + String(arg.name).replace(/^[#@*!\s]+/, '')); await wait(350)
      const dlg = input.closest('[role="dialog"]'), opts = await until(() => { const o = $$('[role="option"]', dlg).filter(seen); return o.length ? o : null }, 1200)
      const best = (opts ?? []).filter(o => !VOICE.test((o.getAttribute('aria-label') ?? '') + ' ' + (o.textContent ?? ''))).map(o => ({ o, s: Math.max(score(o.getAttribute('aria-label') ?? ''), score((o.querySelector('[class*="name"]') ?? o).textContent)) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s)[0]
      if (!best) continue
      best.o.click(); if (await moved()) return say({ ok: true, how: 'switcher', ...where() })
      for (const t of ['mouseover', 'mouseenter', 'mousemove']) best.o.dispatchEvent(new MouseEvent(t, { bubbles: t !== 'mouseenter' })); await wait(60)
      if (input.isConnected && input === swBox() && (best.o.getAttribute('aria-selected') === 'true' || best.o === opts[0])) { input.focus(); key(input, 'Enter', 13); if (await moved()) return say({ ok: true, how: 'switcher', ...where() }) } /* Enter only ever goes to the switcher's own box, never the message box, and only on the result we chose */
      break
    }
    close(input); return say({ bad: 'notfound', switcher: true, ...where() })
  }

  if (op === 'draft') {
    const text = String(arg.text ?? '').replace(/\r\n?/g, '\n').trim(); if (!text) return say({ bad: 'empty' }); if (text.length > 2000) return say({ bad: 'long' })
    const l = list(), boxes = $$('[role="textbox"][data-slate-editor="true"], form [role="textbox"][contenteditable]').filter(b => seen(b) && !b.closest('[data-list-id="chat-messages"], [role="article"], [role="dialog"]'))
    const ch = where().channel.replace(/^[#@]/, '').toLowerCase(), box = boxes.find(b => (b.getAttribute('aria-label') ?? '').toLowerCase().replace(/^message\s*[#@]?/, '') === ch) ?? boxes[0]
    if (!box) return say({ bad: l ? 'nobox' : 'nochannel', ...where() })
    if (box.getAttribute('contenteditable') !== 'true' || box.getAttribute('aria-disabled') === 'true' || box.getAttribute('aria-readonly') === 'true') return say({ bad: 'locked', ...where() })
    const now = () => { let s = ''; const walk = x => { for (const c of x.childNodes) { if (c.nodeType === 3) s += c.nodeValue; else if (c.nodeType === 1 && !c.matches('[data-slate-placeholder], [contenteditable="false"]')) { if (c.tagName === 'BR') continue; const blk = c.matches('[data-slate-node="element"], div, p'); if (blk && s && !s.endsWith('\n')) s += '\n'; walk(c) } } }; walk(box); return s.replace(/[\u200b\ufeff]/g, '').replace(/\n+$/, '') }
    const flat = s => s.replace(/\s+/g, ' ').trim(), had = flat(now())
    if (had && !arg.replace) return say({ bad: 'full', had: had.slice(0, 300), ...where() })
    const pick = () => { const r = document.createRange(); r.selectNodeContents(box); if (!had) r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r) }
    box.focus({ preventScroll: true }); pick(); await wait(40) /* the editor catches up with the selection */
    document.execCommand('insertText', false, text); await wait(80) /* the browser's own typing: the editor sees it as typed text. Never a key */
    if (flat(now()) === had && flat(text) !== had) { pick(); const dt = new DataTransfer(); dt.setData('text/plain', text); box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); await wait(150) } /* a paste instead, if the editor ignored it */
    const got = flat(now()); return say(got === flat(text) ? { ok: true, ...where() } : { bad: 'stuck', got: got.slice(0, 300), ...where() })
  }

  return say({ bad: 'op' })
}
