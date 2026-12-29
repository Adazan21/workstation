// The desktop's own web browser, the page's half (src/Browser.cs keeps the pages, one per tab; this draws everything round them, on dock.js's panel()):
// tabs in the header; back, forward, reload and the address bar (padlock, bookmark star, the blocker's shield) under them; find and zoom; the downloads
// strip under the page; Tiffany's confirm card; and the start view a new tab shows, which is no page at all: your top sites and bookmarks, drawn here
// in the hole. While you type in the address bar the page steps aside for the suggestions, with a frosted picture of it behind them.
// Out: {t:'browser', ...} to the window (Browser.cs Use). In: browser.dock (the panel's place), browser.tabs, browser.dl, browser.find, browser.peek,
// browser.confirm, browser.key, browser.note; with the engine: browser.suggest, browser.home, browser.mark/ismark/marked, browser.did(.all).
// Settings' Browser tab (browserRows, below) holds Open links in, the search engine, the blocker and Import from Brave or Chrome.
const CSS = () => { if (document.querySelector('link[data-brw]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./browser.css', import.meta.url).href; l.dataset.brw = '1'; document.head.append(l) }
export const SEARCH = { brave: ['Brave Search', 'https://search.brave.com/search?q=%s'], google: ['Google', 'https://www.google.com/search?q=%s'], duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q=%s'], bing: ['Bing', 'https://www.bing.com/search?q=%s'], startpage: ['Startpage', 'https://www.startpage.com/do/search?q=%s'], ecosia: ['Ecosia', 'https://www.ecosia.org/search?q=%s'] }
const searchOf = p => SEARCH[p?.search] ? { name: SEARCH[p.search][0], url: SEARCH[p.search][1] } : p?.search === 'own' && /^https:\/\/.+%s/.test(p?.searchUrl ?? '') ? { name: p.searchName || 'your search engine', url: p.searchUrl } : { name: 'Brave Search', url: SEARCH.brave[1] }
/* Settings that the window needs: where links go, the search engine, the blocker. Sent when the page starts and whenever one changes */
export const prefsToHost = (host, p = {}) => host({ t: 'browser', set: { links: /^(tiffany|brave|default)$/.test(p.links ?? '') ? p.links : null, search: searchOf(p).url, block: p.blocker !== false } })
const I = { back: 'M9.6 3.6L5.2 8l4.4 4.4', fwd: 'M6.4 3.6L10.8 8l-4.4 4.4', reload: 'M12.9 8.6A4.9 4.9 0 1 1 11.5 4.6|M12.2 2.6v2.6H9.6', stop: 'M4.6 4.6l6.8 6.8|M11.4 4.6l-6.8 6.8', plus: 'M8 3.4v9.2|M3.4 8h9.2', x: 'M5 5l6 6|M11 5l-6 6',
  lock: 'M5.3 7.1V5.6a2.7 2.7 0 0 1 5.4 0v1.5|M4.3 7.1h7.4v5.7H4.3z', warn: 'M8 2.9l5.4 9.6H2.6z|M8 6.6v2.6|M8 11h.01', star: 'M8 2.5l1.7 3.5 3.8.5-2.8 2.6.7 3.8L8 11.1l-3.4 1.8.7-3.8-2.8-2.6 3.8-.5z', shield: 'M8 2.3l5 1.9v3.7c0 2.9-2 5.1-5 6.1-3-1-5-3.2-5-6.1V4.2z',
  find: 'M7.1 3a4.1 4.1 0 1 1 0 8.2 4.1 4.1 0 0 1 0-8.2z|M10.2 10.2l3.1 3.1', up: 'M4.2 10l3.8-3.8 3.8 3.8', down: 'M4.2 6l3.8 3.8L11.8 6', dl: 'M8 2.6v7.6|M4.9 7.4L8 10.5l3.1-3.1|M3.2 13.1h9.6', sound: 'M2.9 6.2h2.2l3.2-2.6v8.8L5.1 9.8H2.9z|M10.6 5.7a3.3 3.3 0 0 1 0 4.6',
  muted: 'M2.9 6.2h2.2l3.2-2.6v8.8L5.1 9.8H2.9z|M10.4 6.2l3 3|M13.4 6.2l-3 3', compass: 'M8 1.8a6.2 6.2 0 1 1 0 12.4A6.2 6.2 0 0 1 8 1.8z|M10.6 5.4L9.2 9.2 5.4 10.6 6.8 6.8z', search: 'M7.1 3a4.1 4.1 0 1 1 0 8.2 4.1 4.1 0 0 1 0-8.2z|M10.2 10.2l3.1 3.1', clock: 'M8 2.4a5.6 5.6 0 1 1 0 11.2A5.6 5.6 0 0 1 8 2.4z|M8 5v3.2l2 1.4',
  folder: 'M2.6 4.4h3.9l1.4 1.5h5.5v6.6H2.6z', open: 'M9.2 3h3.8v3.8|M13 3L7.6 8.4|M11.4 9.6v3.4H3V4.6h3.4', pause: 'M5.6 4v8|M10.4 4v8', play: 'M5.4 3.8l6.6 4.2-6.6 4.2z', go: 'M3.4 8h9.2|M9 4.4L12.6 8 9 11.6' }
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
const nice = u => !u || u === 'about:blank' ? '' : /^https:\/\//i.test(u) ? u.replace(/^https:\/\/(www\.)?/i, '').replace(/^([^/?#]+)\/$/, '$1') : u
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
const looksLikeAddress = s => !/\s/.test(s) && (/^[a-z][\w+.-]*:\/\//i.test(s) || /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(s) || /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(s) && /\.[a-z]{2,}([:/?#]|$)/i.test(s))
const size = b => !b ? '' : b < 1024 ? b + ' B' : b < 2 ** 20 ? Math.round(b / 1024) + ' KB' : b < 2 ** 30 ? (b / 2 ** 20).toFixed(1) + ' MB' : (b / 2 ** 30).toFixed(2) + ' GB'
const hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export function browserPane({ S, panel, ico, el, on, emit, host, engine }) {
  CSS()
  const st = S.web ??= {}; st.tabs ??= []; let tabs = { tabs: [], active: 0 }, dock = { on: false }, dl = { strip: false, list: [] }, home = null, peeking = '', typed = '', pick = -1, hits = [], fill = '', marked = false, findQ = '', dt = 0, dragged = 0
  const btn = (k, title, d, fn) => el('button', { type: 'button', class: 'bb ' + k, title, 'aria-label': title, onclick: fn }, ico(d))
  const ask = o => host({ t: 'browser', ...o })

  /* ---- the tabs, in the header */
  const strip = el('div', { class: 'btabs', role: 'tablist', 'aria-label': 'Tabs', ondragover: e => { if (dragged) { e.preventDefault(); e.dataTransfer.dropEffect = 'move' } }, ondrop: e => { if (!dragged) return; e.preventDefault(); const all = [...strip.querySelectorAll('.btab')], i = all.findIndex(n => e.clientX < n.getBoundingClientRect().left + n.offsetWidth / 2); ask({ move: dragged, to: i < 0 ? all.length : i }); dragged = 0 } })
  const add = el('button', { type: 'button', class: 'bnew', title: 'New tab (Ctrl+T)', 'aria-label': 'New tab', onclick: () => ask({ newtab: true }) }, ico(I.plus))
  const title = el('div', { class: 'btitle' }, strip, add), nodes = new Map()
  function tabNode(id) {
    const fav = el('i', { class: 'bfav', 'aria-hidden': 'true' }), tt = el('span', { class: 'btt' }), snd = el('button', { type: 'button', class: 'bsnd', tabindex: -1, onclick: e => { e.stopPropagation(); ask({ mute: id }) } }), x = el('button', { type: 'button', class: 'bx', tabindex: -1, title: 'Close tab (Ctrl+W)', 'aria-label': 'Close tab', onclick: e => { e.stopPropagation(); ask({ close: id }) } }, ico(I.x))
    return el('div', { class: 'btab', role: 'tab', tabindex: -1, draggable: 'true', onclick: () => ask({ pick: id }), onmousedown: e => { if (e.button === 1) e.preventDefault() }, onauxclick: e => { if (e.button === 1) { e.preventDefault(); ask({ close: id }) } }, ondragstart: e => { dragged = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(id)) }, ondragend: () => { dragged = 0 } }, fav, tt, snd, x)
  }
  function drawTabs() {
    const seen = new Set()
    for (const t of tabs.tabs) {
      seen.add(t.id); let n = nodes.get(t.id); if (!n) { n = tabNode(t.id); n.classList.add('fresh'); nodes.set(t.id, n); requestAnimationFrame(() => requestAnimationFrame(() => n.classList.remove('fresh'))) }
      const [fav, tt, snd] = n.children, on = t.id === tabs.active, k = (t.icon || '') + '|' + t.title
      if (fav.dataset.k !== k) { fav.dataset.k = k; fav.style.setProperty('--h', hue(hostOf(t.url) || t.title)); fav.replaceChildren(t.icon ? el('img', { src: t.icon, alt: '' }) : t.url ? el('b', {}, (hostOf(t.url) || t.title || '?')[0].toUpperCase()) : ico(I.compass)) }
      if (tt.textContent !== t.title) tt.textContent = t.title; n.title = t.title + (t.url && t.title !== nice(t.url) ? '\n' + nice(t.url) : '')
      n.setAttribute('aria-selected', on); n.classList.toggle('on', on); n.classList.toggle('busy', !!t.busy); n.classList.toggle('asleep', !!t.asleep); n.classList.toggle('sound', !!(t.audio || t.muted))
      snd.hidden = !(t.audio || t.muted); snd.title = snd.ariaLabel = t.muted ? 'Sound off in this tab: turn it on' : 'Playing sound: mute this tab'; if (snd.dataset.m !== String(!!t.muted)) { snd.dataset.m = String(!!t.muted); snd.replaceChildren(ico(t.muted ? I.muted : I.sound)) }
      strip.append(n)
    }
    for (const [id, n] of nodes) if (!seen.has(id)) { nodes.delete(id); n.remove() }
    strip.classList.toggle('many', tabs.tabs.length > 7); strip.classList.toggle('lots', tabs.tabs.length > 14)
  }

  /* ---- the address bar's row */
  const back = btn('bback', 'Back (Alt+Left)', I.back, () => ask({ nav: 'back' })), fwd = btn('bfwd', 'Forward (Alt+Right)', I.fwd, () => ask({ nav: 'forward' })), again = btn('bagain', 'Reload (Ctrl+R)', I.reload, () => ask({ nav: tabs.busy ? 'stop' : 'reload' }))
  const lock = el('span', { class: 'block', role: 'img' }), url = el('input', { class: 'burl', type: 'text', spellcheck: false, autocomplete: 'off', enterkeyhint: 'go', 'aria-label': 'Address and search' })
  const star = btn('bstar', 'Bookmark this page (Ctrl+D)', I.star, () => toggleMark()), shield = el('button', { type: 'button', class: 'bshield', onclick: () => ask({ shield: !tabs.shield }) }, ico(I.shield), el('b', { class: 'bcount' }))
  const addr = el('div', { class: 'baddr', onpointerdown: e => { if (e.target === addr) { e.preventDefault(); url.focus() } } }, lock, url, star, shield)
  const zoom = el('button', { type: 'button', class: 'bzoom', hidden: true, title: 'Back to 100% (Ctrl+0)', onclick: () => ask({ zoom: 'reset' }) })
  const fin = el('input', { class: 'bfin', type: 'text', spellcheck: false, autocomplete: 'off', placeholder: 'Find on this page', 'aria-label': 'Find on this page' }), fcount = el('span', { class: 'bfcount', role: 'status' })
  const findBox = el('div', { class: 'bfind', hidden: true }, ico(I.find), fin, fcount, btn('bfprev', 'Previous (Shift+Enter)', I.up, () => findGo(-1)), btn('bfnext', 'Next (Enter)', I.down, () => findGo(1)), btn('bfshut', 'Close find (Esc)', I.x, () => findShut(true)))
  const dlb = el('button', { type: 'button', class: 'bdlb', hidden: true, title: 'Downloads (Ctrl+J)', 'aria-label': 'Downloads', onclick: () => ask({ strip: !dl.strip }) }, ico(I.dl), el('i', { class: 'bdlring' }))
  const yes = el('button', { type: 'button', class: 'byes', onclick: () => decide(true) }), no = el('button', { type: 'button', class: 'bno', onclick: () => decide(false) }, 'No')
  const card = el('div', { class: 'bcard', role: 'alertdialog', 'aria-live': 'assertive', hidden: true, onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); decide(false) } } }, el('i', { class: 'bcorb', 'aria-hidden': 'true' }), el('div', { class: 'bctext' }, el('b'), el('span')), yes, no)
  const bar = el('div', { class: 'bbar' }, back, fwd, again, addr, zoom, findBox, dlb, card)

  /* ---- in the hole, when no page shows there: the start view, and the suggestions while you type */
  const tiles = el('div', { class: 'btiles' }), marks = el('div', { class: 'bmarks' }), bring = el('div', { class: 'bbring', hidden: true }, el('div', {}, el('b', {}, 'Bring your things over'), el('span', {}, 'Bookmarks, history and your search engine from Brave or Chrome. Passwords and sign-ins are never copied.')), el('button', { type: 'button', class: 'bbtn main', onclick: () => importNow() }, 'Import'))
  const hint = el('p', { class: 'bhint' })
  const start = el('div', { class: 'bstart', hidden: true }, el('div', { class: 'bsin' }, el('div', { class: 'bsmark', 'aria-hidden': 'true' }, ico(I.compass)), el('h2', {}, 'Where to?'), hint, tiles, marks, bring))
  const shot = el('img', { class: 'bshot', alt: '', 'aria-hidden': 'true' }), list = el('div', { class: 'bsl', role: 'listbox', 'aria-label': 'Suggestions' })
  const sug = el('div', { class: 'bsug', hidden: true, onpointerdown: e => { if (e.target.closest('.bsr')) e.preventDefault() } }, shot, el('div', { class: 'bsfrost' }), list)

  /* ---- under the page: downloads */
  const dls = el('div', { class: 'bdls' }), foot = el('div', { class: 'bstrip', hidden: true, role: 'region', 'aria-label': 'Downloads' }, dls, btn('bstripx', 'Hide downloads', I.x, () => ask({ strip: false })))

  /* ---- in Tiffany's column, above her: what she did here, every time a tool ran */
  const didList = el('ol', { class: 'bdidl' }), didCount = el('small'), side = el('div', { class: 'bdid' }, el('button', { type: 'button', class: 'bdidh', 'aria-expanded': 'true', onclick: e => { const b = e.currentTarget, v = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', v); side.classList.toggle('shut', !v) } }, el('b', {}, 'What Tiffany did'), didCount, ico(I.down)), didList)
  const didItem = i => el('li', { class: (i.ok ? '' : 'no ') + 'k-' + i.k }, el('i', { 'aria-hidden': 'true' }), el('span', {}, i.text, i.site ? el('em', {}, ' · ' + i.site) : ''), el('time', {}, hm(i.at)))
  const did = l => { didList.replaceChildren(...l.slice(-30).reverse().map(didItem)); didCount.textContent = l.length ? String(l.length) : ''; side.hidden = !l.length }
  let past = []; on('browser.did', m => { past.push(m.item); if (past.length > 40) past.shift(); did(past); if (m.item?.k === 'wait') me.open() }); on('browser.did.all', m => { past = m.list ?? []; did(past) }); did(past)

  const lay = (g, m) => {
    const p = (n, x, y, w, h) => { const s = n.style; s.left = x + 'px'; s.top = y + 'px'; s.width = Math.max(0, w) + 'px'; s.height = Math.max(0, h) + 'px' }
    p(bar, g.x, 53, g.w, Math.max(30, g.y - 53 - 5)); foot.hidden = !(g.foot > 0); if (g.foot > 0) p(foot, g.x, g.y + g.h + 8, g.w, g.foot - 8)
  }
  const me = panel({ id: 'browserpane', wide: 'browser', kind: 'browser', label: 'Browser', what: () => 'browser', mark: () => ico(I.compass),
    ask: mode => ask({ mode }), focus: () => ask({ focus: true }), room: w => ask({ room: w }), shut: () => ask({ on: false }),
    menu: [['Open in Brave', () => ask({ brave: true }), 'dout'], ['Import from Brave or Chrome', () => importNow(), 'dimp'], ['What Tiffany did', () => me.open(), 'ddid'], ['Quit browser', () => ask({ quit: true }), 'dquit']],
    words: { shut: 'Put away (your tabs stay open)', dquit: "Closes every tab's page to free memory. Your tabs come back next time.", ask: 'Ask Tiffany about this page…' },
    title, bar, foot, hole: [start, sug], side, lay })
  const braveItem = me.items.find(b => b.classList.contains('dout'))
  on('browser.dock', m => { dock = m; me.tell(m); paintHole() })
  on('browser', m => { st.on = !!m.on; st.n = m.n ?? 0 })
  on('browser.do', m => host(m)) /* one of Tiffany's browser tools (app/studio/browser.mjs): the window runs it and answers the engine itself */
  on('link', m => { if (m.url) host({ t: 'link', url: m.url }) }) /* a link for your browser, from the engine (a site asked for out loud): the window sends it where Settings says */
  on('browser.note', m => me.note(m.text, 2600))

  /* ---- what the window says about the tabs */
  on('browser.tabs', m => {
    const was = tabs.url, wasStart = tabs.start; tabs = m; st.tabs = m.tabs; drawTabs()
    back.disabled = !m.back; fwd.disabled = !m.fwd; again.replaceChildren(ico(m.busy ? I.stop : I.reload)); again.title = again.ariaLabel = m.busy ? 'Stop loading (Esc)' : 'Reload (Ctrl+R)'; bar.classList.toggle('busy', !!m.busy)
    const sec = m.secure; lock.className = 'block ' + (sec || 'none'); lock.replaceChildren(...(sec === 'https' ? [ico(I.lock)] : sec === 'http' || sec === 'bad' ? [ico(I.warn), el('span', {}, sec === 'bad' ? 'Not secure: certificate problem' : 'Not secure')] : []))
    lock.title = sec === 'https' ? 'Your connection to this site is private' : sec === 'http' ? 'This site does not use a private connection: do not type passwords or card numbers here' : sec === 'bad' ? 'This site\'s certificate is not valid: the browser stopped the page' : sec === 'local' ? 'A page on this PC' : ''
    if (document.activeElement !== url) url.value = nice(m.url)
    url.placeholder = 'Search with ' + searchOf(S.prefs).name.replace(/ Search$/, '') + ' or type an address'
    shield.hidden = !hostOf(m.url); shield.classList.toggle('on', !!m.shield); shield.lastChild.textContent = m.shield && m.blocked ? (m.blocked > 99 ? '99+' : String(m.blocked)) : ''
    shield.title = shield.ariaLabel = !m.shield ? 'Blocker off for this site. Press to block ads and trackers here again.' : m.blocked ? `Blocked ${m.blocked} ad and tracker request${m.blocked === 1 ? '' : 's'} on this page. Press to allow them on this site.` : 'Blocking ads and trackers. Press to allow them on this site.'
    star.hidden = !/^https?:/i.test(m.url ?? ''); zoom.hidden = Math.abs((m.zoom ?? 1) - 1) < .01; zoom.textContent = Math.round((m.zoom ?? 1) * 100) + '%'
    if (braveItem) { braveItem.hidden = !/^https?:/i.test(m.url ?? ''); braveItem.lastChild.textContent = m.brave ? 'Open in Brave' : 'Open in your browser' }
    if (m.url !== was) { marked = false; star.classList.remove('on'); if (/^https?:/i.test(m.url ?? '')) engine({ t: 'browser.ismark', url: m.url }); if (findQ) findShut(false) }
    if (m.start && !wasStart) engine({ t: 'browser.home' }); paintHole()
  })
  on('browser.marked', m => { if (m.url === tabs.url) { marked = !!m.on; star.classList.toggle('on', marked); star.title = star.ariaLabel = marked ? 'Bookmarked: press to remove' : 'Bookmark this page (Ctrl+D)' } })
  const toggleMark = () => { if (!/^https?:/i.test(tabs.url ?? '')) return; const t = tabs.tabs.find(x => x.id === tabs.active); engine({ t: 'browser.mark', url: tabs.url, title: t?.title ?? '', on: !marked }); me.note(marked ? 'Bookmark removed' : 'Bookmarked', 1600) }

  /* ---- the hole: the start view for a new tab, the suggestions while you type */
  function paintHole() {
    const up = !!dock.on && !dock.veil, typing = peeking !== '' && typed !== ''
    sug.hidden = !(up && typing); start.hidden = !(up && tabs.start && !typing)
    start.querySelector('h2').textContent = home?.top?.length ? 'Where to?' : 'Where to first?'
    hint.textContent = 'Search with ' + searchOf(S.prefs).name + ' or type an address above.'
  }
  const tile = (x, big) => el('button', { type: 'button', class: big ? 'btile' : 'bchip', title: x.title + '\n' + nice(x.url), style: `--h:${hue(x.host || x.url)}`, onclick: () => ask({ go: x.url }), onauxclick: e => { if (e.button === 1) ask({ newtab: true, url: x.url }) } }, el('i', {}, (x.host || hostOf(x.url) || '?')[0].toUpperCase()), el('span', {}, big ? x.host || hostOf(x.url) : x.title || x.host))
  on('browser.home', m => { home = m; tiles.replaceChildren(...(m.top ?? []).slice(0, 10).map(x => tile(x, true))); tiles.hidden = !m.top?.length; marks.replaceChildren(...(m.marks ?? []).slice(0, 18).map(x => tile(x, false))); marks.hidden = !m.marks?.length; bring.hidden = !!m.imported; paintHole() })

  function suggest() {
    const q = url.value.slice(0, url.selectionStart === url.selectionEnd ? undefined : url.selectionStart).trim()
    typed = q; pick = -1; if (!q) { endPeek(); return } if (peeking === '' && !tabs.start) { peeking = 'asked'; ask({ peek: true }) } else if (peeking === '') peeking = 'start'
    engine({ t: 'browser.suggest', q }); drawSug(); paintHole()
  }
  function drawSug() {
    const q = typed, s = searchOf(S.prefs), done = fill && fill.toLowerCase().startsWith(q.toLowerCase()) && url.value.toLowerCase() === fill.toLowerCase() ? fill : '', addr1 = done || looksLikeAddress(q) ? done || q : ''
    const first = addr1 ? { url: addr1, title: 'Go to ' + addr1, kind: 'go' } : { url: q, title: `Search ${s.name.replace(/ Search$/, '')} for “${q.length > 60 ? q.slice(0, 59) + '…' : q}”`, kind: 'search' }
    const rows = [first, ...hits.filter(h => h.url !== q)].slice(0, 8)
    list.replaceChildren(...rows.map((r, i) => el('div', { class: 'bsr' + (i === pick || pick < 0 && i === 0 ? ' on' : ''), role: 'option', 'aria-selected': i === pick, onclick: () => go(r.kind === 'search' || r.kind === 'go' ? r.url : r.url) },
      el('i', { class: 'k-' + r.kind, 'aria-hidden': 'true' }, ico(r.kind === 'mark' ? I.star : r.kind === 'seen' ? I.clock : r.kind === 'go' ? I.go : I.search)), el('span', { class: 'bst' }, r.title || nice(r.url)), r.kind === 'mark' || r.kind === 'seen' ? el('span', { class: 'bsu' }, nice(r.url)) : '')))
    list.dataset.n = rows.length; sug.rows = rows
  }
  on('browser.suggest', m => {
    if (m.q !== typed) return; hits = m.list ?? []; fill = m.fill ?? ''; drawSug()
    /* finish the address for you (a site you go to often), the rest selected so typing on replaces it */
    if (fill && document.activeElement === url && !url.dataset.del && fill.toLowerCase().startsWith(typed.toLowerCase()) && fill.length > typed.length && url.value.trim() === typed) { url.value = typed + fill.slice(typed.length); url.setSelectionRange(typed.length, url.value.length); drawSug() }
  })
  on('browser.peek', m => { if (peeking !== 'asked') return; const done = () => { if (peeking === 'asked') { peeking = 'on'; ask({ peek: 'hide' }) } }; if (m.img) { shot.src = m.img; shot.decode().then(() => requestAnimationFrame(done), done) } else { shot.removeAttribute('src'); done() } })
  function endPeek() { if (peeking === 'asked' || peeking === 'on') ask({ peek: false }); peeking = ''; typed = ''; hits = []; pick = -1; paintHole() }
  function go(text) { const t = String(text ?? '').trim(); if (!t) return; endPeek(); url.blur(); ask({ go: t }) }
  url.addEventListener('focus', () => { url.value = tabs.url && tabs.url !== 'about:blank' ? tabs.url : ''; requestAnimationFrame(() => url.select()) })
  url.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== url) { endPeek(); url.value = nice(tabs.url) } }, 0) })
  url.addEventListener('beforeinput', e => { if (/^delete/.test(e.inputType)) url.dataset.del = '1'; else delete url.dataset.del })
  url.addEventListener('input', suggest)
  url.addEventListener('keydown', e => {
    const rows = sug.rows ?? []
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const r = pick >= 0 ? rows[pick] : null; go(r ? r.url : url.value) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (peeking) { endPeek(); url.value = tabs.url ?? '' ; url.select() } else { url.value = nice(tabs.url); url.blur(); ask({ focus: true }) } }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && peeking && rows.length) { e.preventDefault(); pick = e.key === 'ArrowDown' ? (pick + 1 >= rows.length ? -1 : pick + 1) : (pick < 0 ? rows.length - 1 : pick - 1); drawSug(); url.value = pick >= 0 && /^(mark|seen)$/.test(rows[pick].kind) ? rows[pick].url : typed }
  })

  /* ---- find on the page (the window runs studio/browser/find.js) */
  const findOpen = () => { findBox.hidden = false; bar.classList.add('finding'); fin.focus(); fin.select(); if (fin.value) ask({ find: fin.value, dir: 0 }) }
  function findShut(back) { findBox.hidden = true; bar.classList.remove('finding'); if (findQ) ask({ find: '' }); findQ = ''; fcount.textContent = ''; if (back) ask({ focus: true }) }
  const findGo = d => { if (!fin.value) return; findQ = fin.value; ask({ find: fin.value, dir: d }) }
  fin.addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(() => { findQ = fin.value; ask({ find: fin.value, dir: 0 }); if (!fin.value) fcount.textContent = '' }, 120) })
  fin.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findGo(e.shiftKey ? -1 : 1) } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); findShut(true) } })
  on('browser.find', m => { if (findBox.hidden || m.q !== fin.value) return; fcount.textContent = !m.q ? '' : m.n ? `${m.i} of ${m.n >= 2000 ? '2000+' : m.n}` : 'No matches'; fcount.classList.toggle('none', !!m.q && !m.n) })

  /* ---- downloads: what is coming in, and what came; Open only for files that cannot run anything */
  on('browser.dl', m => {
    dl = m; dlb.hidden = !m.list?.length; const going = (m.list ?? []).filter(d => d.state === 'going'), p = going.length ? going.reduce((a, d) => a + (d.total ? d.got / d.total : 0), 0) / going.length : 0
    dlb.classList.toggle('going', going.length > 0); dlb.style.setProperty('--p', p); dlb.classList.toggle('on', !!m.strip)
    dls.replaceChildren(...(m.list ?? []).map(d => {
      const pc = d.total ? Math.min(1, d.got / d.total) : 0, sub = d.state === 'going' ? (d.total ? `${size(d.got)} of ${size(d.total)}` : size(d.got) || 'Starting…') : d.state === 'done' ? 'Done · ' + size(d.got || d.total) : d.state === 'paused' ? 'Paused · ' + size(d.got) : d.why || (d.state === 'cancelled' ? 'Cancelled' : 'Stopped')
      const b = (label, act, main) => el('button', { type: 'button', class: 'bbtn' + (main ? ' main' : ''), onclick: () => ask({ dl: d.id, act }) }, label)
      return el('div', { class: 'bdlit ' + d.state, style: `--p:${pc}` }, el('i', { class: 'bdlic', 'aria-hidden': 'true' }, ico(d.state === 'done' ? I.folder : I.dl)), el('div', { class: 'bdlt' }, el('b', { title: d.name }, d.name), el('small', {}, sub)),
        d.state === 'going' ? b('Pause', 'pause') : d.state === 'paused' ? b('Resume', 'resume', true) : '', d.state === 'done' && d.open ? b('Open', 'open', true) : '', d.state === 'done' ? b('Show in folder', 'show') : '', d.state === 'going' || d.state === 'paused' ? b('Cancel', 'cancel') : '', /stopped|cancelled/.test(d.state) ? b('Forget', 'forget') : '', el('i', { class: 'bdlbar', 'aria-hidden': 'true' }))
    }))
  })

  /* ---- Tiffany's confirm card: something that pays, orders or changes an account waits for your press here (Browser.cs Decide) */
  const cards = new Map()
  function showCard() {
    const last = [...cards.values()].at(-1); card.hidden = !last; bar.classList.toggle('asking', !!last); if (!last) return
    card.dataset.nonce = last.nonce; card.querySelector('b').textContent = last.kind === 'type' ? 'Tiffany wants to send this form' : `Tiffany wants to press “${last.what || 'this button'}”`
    card.querySelector('span').textContent = (last.site ? 'on ' + last.site + ' · ' : '') + (last.why === 'account' ? 'it changes your account' : 'it may spend money') + '. Only you can say yes.'
    yes.textContent = last.kind === 'type' ? 'Yes, send it' : 'Yes, press it'; requestAnimationFrame(() => no.focus({ preventScroll: true })) /* No has the keyboard: an Enter meant for something else never says yes */
  }
  const decide = ok => { const n = card.dataset.nonce; if (!n) return; cards.delete(n); showCard(); ask({ confirm: n, ok }) }
  on('browser.confirm', m => { if (m.gone) cards.delete(m.nonce); else cards.set(m.nonce, m); showCard() })

  /* ---- keys: the window sends the ones pressed inside a page (Browser.cs Key); these are the ones pressed in the bar */
  on('browser.key', ({ k }) => { if (k === 'l') { url.focus() } else if (k === 'f') findOpen(); else if (k === 'g' || k === 'F') { if (findBox.hidden) findOpen(); else findGo(k === 'g' ? 1 : -1) } else if (k === 'd') toggleMark(); else if (k === 'j') ask({ strip: !dl.strip }) })
  me.pane.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey) { if (e.key === 'F5') { e.preventDefault(); ask({ nav: e.shiftKey ? 'hard' : 'reload' }) } else if (e.key === 'F6') { e.preventDefault(); url.focus() } return }
    const k = e.key.toLowerCase(), l = tabs.tabs, i = l.findIndex(t => t.id === tabs.active), pickAt = j => { if (l.length) ask({ pick: l[(j + l.length) % l.length].id }) }
    const act = { t: () => ask(e.shiftKey ? { reopen: true } : { newtab: true }), w: () => ask({ close: tabs.active }), tab: () => pickAt(i + (e.shiftKey ? -1 : 1)), l: () => url.focus(), r: () => ask({ nav: e.shiftKey ? 'hard' : 'reload' }), f: findOpen, d: toggleMark, j: () => ask({ strip: !dl.strip }) }[k]
    if (act && !(k === 'f' && e.target === fin)) { e.preventDefault(); e.stopPropagation(); act() }
  })

  on('browser.imported', m => { if (m.ok && !m.last) { engine({ t: 'browser.home' }); me.note('Brought over from ' + (m.from?.browser ?? 'your browser'), 4000) } })
  function importNow() { if (dock.mode === 'full') ask({ mode: 'side' }); S.showSettings?.('Browser'); engine({ t: 'browser.import' }) }
  engine({ t: 'browser.did.all' }); on('engine', m => { if (m.prefs) prefsToHost(host, m.prefs) })
  if (S.prefs) prefsToHost(host, S.prefs)
  return { st, me, importNow }
}

/* Settings > Browser: where links go, the search engine, the blocker, and bringing things over from Brave or Chrome (never passwords or sign-ins) */
export function browserRows({ S, el, engine, host, keep, flip, choose, say }) {
  const p = S.prefs ?? {}, W = S.webSet ??= {}, go = (label, fn, main) => el('button', { class: 'btn' + (main ? ' main' : ''), type: 'button', onclick: fn }, label), set = x => { keep(x); prefsToHost(host, { ...p, ...x }) }
  if (!W.asked) { W.asked = true; engine({ t: 'browser.profiles' }); engine({ t: 'browser.import.last' }); host({ t: 'browser', exts: true }) }
  const links = /^(tiffany|brave|default)$/.test(p.links ?? '') ? p.links : ''
  const own = W.last?.search?.url && /^https:\/\/.+\{searchTerms\}/.test(W.last.search.url) && !Object.values(SEARCH).some(([, u]) => u.replace('%s', '') === W.last.search.url.replace('{searchTerms}', '')) ? W.last.search : null
  const rows = [say("The desktop's own browser: tabs, a blocker and Tiffany, on the same engine as the desktop, so it stays light."),
    el('h3', {}, 'Open links in'), choose({ tiffany: ['Tiffany browser', 'Inside the desktop, with Tiffany'], brave: ['Brave', 'Your Brave, if it is on this PC'], default: ['Default browser', 'Whatever Windows opens links with'] }, links, id => set({ links: id })),
    links ? '' : say('Until you pick one, links open just as they do now.'),
    el('div', { class: 'set', style: 'cursor:default' }, el('span', {}, el('b', {}, 'Search with'), el('small', {}, 'What the address bar searches when you type words.')),
      el('select', { 'aria-label': 'Search engine', style: 'width:200px;flex:none;margin:0', onchange: e => set(e.target.value === 'own' ? { search: 'own', searchUrl: own.url.replace('{searchTerms}', '%s'), searchName: own.name } : { search: e.target.value }) },
        Object.entries(SEARCH).map(([k, [n]]) => el('option', { value: k, selected: (p.search ?? 'brave') === k }, n)), own ? el('option', { value: 'own', selected: p.search === 'own' }, own.name + ' (from ' + (W.last?.from?.browser ?? 'your browser') + ')') : '')),
    flip('Block ads and trackers', 'A short list of the big ad and tracking networks. Sign-ins, payments and videos are left alone. Turn it off for one site with the shield in the address bar.', p.blocker !== false, v => set({ blocker: v })),
    el('h3', {}, 'Bring your things over'), say('Bookmarks, history, your search engine and home page, and a list of your extensions, from Brave or Chrome. Passwords, cards and sign-ins are never copied or read.')]
  const pr = W.profiles
  rows.push(!pr ? say('Looking for Brave and Chrome…') : !pr.length ? say('No Brave or Chrome was found on this PC.') : pr.map(x => el('div', { class: 'set conn', style: 'cursor:default' }, el('span', {}, el('b', {}, x.browser + (x.name && x.name !== x.profile ? ' · ' + x.name : x.profile !== 'Default' ? ' · ' + x.profile : '')), el('small', {}, W.going === x.dir ? 'Bringing it over…' : 'Its bookmarks, history and settings')), el('div', { class: 'btns' }, go(W.going === x.dir ? 'Importing…' : 'Import', () => { W.going = x.dir; W.err = null; engine({ t: 'browser.import', dir: x.dir }) }, true)))))
  const L = W.last
  if (W.err) rows.push(el('div', { class: 'bcardset warn' }, el('b', {}, 'That did not work'), ...W.err.map(n => el('p', {}, n))))
  if (L?.ok) {
    const c = L.counts ?? {}, n = (k, one, many) => k + ' ' + (k === 1 ? one : many)
    rows.push(el('div', { class: 'bcardset done' }, el('b', {}, `Brought over from ${L.from?.browser ?? 'your browser'}${L.from?.name ? ' · ' + L.from.name : ''}`), el('p', {}, [n(c.bookmarks ?? 0, 'bookmark', 'bookmarks') + (c.added != null && c.added !== c.bookmarks ? ` (${c.added} new)` : ''), n(c.history ?? 0, 'page of history', 'pages of history'), n(c.top ?? 0, 'top site', 'top sites')].join(' · ')),
      L.search?.name ? el('p', {}, `Its search engine: ${L.search.name}.`, own && p.search !== 'own' ? el('button', { type: 'button', class: 'btn', style: 'margin-left:8px', onclick: () => set({ search: 'own', searchUrl: own.url.replace('{searchTerms}', '%s'), searchName: own.name }) }, 'Use it here') : '') : '',
      L.home?.url ? el('p', {}, 'Its home page: ', el('a', { href: L.home.url }, L.home.url.replace(/^https?:\/\/(www\.)?/, ''))) : '', ...(L.notes ?? []).map(t => el('p', { class: 'note' }, t)),
      el('small', {}, 'Sign-ins to sites are not copied: you sign in once here, and it remembers you.')))
    const ex = (L.extensions ?? []).filter(e => !e.theme)
    if (ex.length) rows.push(el('div', { class: 'bcardset' }, el('b', {}, 'Your extensions'), el('p', {}, "This browser cannot install from the Chrome Web Store, so here are yours with their store pages. Many have a website, or a version you can add from a folder below."),
      el('ul', { class: 'bexts' }, ex.slice(0, 40).map(e => el('li', {}, el('span', {}, e.name), el('button', { type: 'button', class: 'btn', onclick: () => host({ t: 'browser', on: true, url: e.store }) }, 'Store page'))))))
  }
  rows.push(el('div', { class: 'bcardset calm' }, el('b', {}, 'Passwords'), el('p', {}, 'Export your passwords from Brave (Settings → Passwords → Export), then import them into a password manager like Bitwarden; its extension can fill them here.'), el('small', {}, 'Nothing here ever reads your passwords.')))
  const X = S.webExts
  rows.push(el('h3', {}, 'Extensions'), !X ? say('Looking…') : !X.can ? say('Adding extensions is not available on this PC yet.') : [X.cold ? say('Open the browser once to see its extensions.') : (X.list ?? []).length ? (X.list ?? []).map(e => el('div', { class: 'set', style: 'cursor:default' }, el('span', {}, el('b', {}, e.name), el('small', {}, e.on ? 'On' : 'Off')), el('div', { class: 'btns' }, go(e.on ? 'Turn off' : 'Turn on', () => host({ t: 'browser', ext: 'toggle', id: e.id, on: !e.on })), go('Remove', () => host({ t: 'browser', ext: 'remove', id: e.id }))))) : say('None yet.'),
    el('div', { class: 'btns' }, go('Add an extension from a folder', () => host({ t: 'browser', ext: 'add' }), true)), say('For an unpacked extension: the folder with its manifest.json. The Bitwarden extension can be added this way to fill your passwords.')])
  rows.push(el('h3', {}, 'History'), el('div', { class: 'set', style: 'cursor:default' }, el('span', {}, el('b', {}, 'Clear browsing history'), el('small', {}, 'What you visited, here on this PC. Bookmarks stay.')), go('Clear', () => engine({ t: 'browser.forget' }))))
  return rows
}
