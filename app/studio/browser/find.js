/* Find in page: the person's own find bar in Workstation's browser (src/Browser.cs), not Tiffany. Browser.cs runs this file each time the find bar
   asks (new words, next, previous), in the same isolated world as page.js, so the page cannot see it. (q, dir) -> JSON text { n, i }: n matches (at most 2000), i the
   current one, from 1; 0, 0 when there are none.
   - Case does not matter, runs of spaces match any spaces, and only words drawn on screen count: nothing hidden, nothing in scripts, styles or the
     boxes you type in, and a match never runs from one block (a paragraph, a cell, a list item) into the next.
   - Every match is marked with the browser's own highlights (CSS.highlights 'wsfind', the current one 'wsfindnow'), coloured by one stylesheet of
     its own. Nothing in the page is changed, wrapped or moved.
   - dir 1 / -1 moves to the next / previous match (round the end and back) and scrolls it to the middle. The same words again keep your place; new
     words start at the first match from the top of the view down. q '' clears every mark and the sheet.
   - It runs only when asked: no timers, observers or listeners, no storage, no network. Its place lives on this world's globalThis.__tiffanyFind. */
(q, dir) => {
  const S = globalThis.__tiffanyFind ??= { q: '', hits: [], i: 0, sheet: null }, say = o => JSON.stringify(o)
  const reg = typeof CSS !== 'undefined' && CSS.highlights ? CSS.highlights : null
  q = typeof q === 'string' ? q.slice(0, 500) : ''
  dir = dir === 1 || dir === -1 ? dir : 0
  const unmark = () => { reg?.delete('wsfind'); reg?.delete('wsfindnow') }
  if (!q.trim()) {
    unmark(); S.q = ''; S.hits = []; S.i = 0
    if (S.sheet) { S.sheet.replaceSync(''); document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== S.sheet) }
    return say({ n: 0, i: 0 })
  }

  /* the words on screen, in order, with a mark between blocks that nothing typed can match */
  const SKIP = 'script, style, noscript, template, textarea, select, option, optgroup, datalist, title, head'
  const okp = new Map(), disp = new Map()
  const ok = p => { let v = okp.get(p); if (v === undefined) { v = !p.closest(SKIP) && (p.checkVisibility ? p.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true }) : p.getClientRects().length > 0); okp.set(p, v) } return v }
  const block = p => { for (let n = p; n; n = n.parentElement) { let d = disp.get(n); if (d === undefined) { d = getComputedStyle(n).display; disp.set(n, d) } if (!/^(inline|contents|ruby)$/.test(d)) return n } return null }
  const tw = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT), nodes = [], at = []
  let str = '', last
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const p = n.parentElement; if (!p || !ok(p)) continue
    const b = block(p); if (b !== last) { str += '\u0001'; last = b }
    nodes.push(n); at.push(str.length); str += n.nodeValue
    if (str.length > 4e6) break
  }
  const locate = k => { let lo = 0, hi = at.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (at[m] <= k) lo = m; else hi = m - 1 } return [nodes[lo], k - at[lo]] }
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'giu'), hits = []
  for (const m of str.matchAll(re)) {
    if (hits.length >= 2000) break
    const [a, x] = locate(m.index), [b, y] = locate(m.index + m[0].length - 1), r = document.createRange()
    r.setStart(a, x); r.setEnd(b, y + 1); hits.push(r)
  }

  /* where we are: the same words keep their place (and move with dir); new words start from the top of the view */
  const prev = q.toLowerCase() === S.q.toLowerCase() && S.hits.length ? S.hits[S.i - 1] : null
  let i = 0
  if (hits.length && prev?.startContainer.isConnected) {
    let k = hits.findIndex(r => r.startContainer === prev.startContainer && r.startOffset === prev.startOffset)
    if (k < 0) k = Math.max(0, hits.findIndex(r => r.compareBoundaryPoints(Range.START_TO_START, prev) >= 0))
    i = dir ? ((k + dir + hits.length) % hits.length) + 1 : k + 1
  } else if (hits.length) i = Math.max(0, hits.findIndex(r => r.getBoundingClientRect().top >= 0)) + 1
  const cur = hits[i - 1]
  if (cur) {
    const r0 = cur.getBoundingClientRect()
    if (dir || r0.top < 0 || r0.bottom > innerHeight) {
      cur.startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }) /* any box it scrolls inside */
      const r = cur.getBoundingClientRect(); scrollBy({ top: r.top + r.height / 2 - innerHeight / 2, behavior: 'instant' }) /* then the match itself in the middle */
    }
  }

  /* the marks */
  if (reg && typeof Highlight === 'function') {
    if (cur) { reg.set('wsfind', new Highlight(...hits)); const h = new Highlight(cur); h.priority = 1; reg.set('wsfindnow', h) } else unmark()
  }
  S.sheet ??= new CSSStyleSheet()
  S.sheet.replaceSync('::highlight(wsfind){background:rgba(255,214,102,.42)} ::highlight(wsfindnow){background:#ffb347;color:#000}')
  if (!document.adoptedStyleSheets.includes(S.sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, S.sheet]
  S.q = q; S.hits = hits; S.i = i
  return say({ n: hits.length, i })
}
