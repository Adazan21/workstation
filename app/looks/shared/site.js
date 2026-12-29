// A web page inside the desktop: a link you open, or the site a chat is building. Windows' own browser view shows the page,
// docked on the right with the desktop moved over, or filling the screen. This rail sits at the seam with the way to fill, go back, reload,
// open it in your browser, or close it; filled, it stays as a strip on the left, so the desktop is always one step away.
import { on, host, el } from './link.js'
export function sites(S) {
  const st = S.site = { on: false, full: false, url: '', title: '' }, offered = new Set()
  const btn = (text, title, fn, cls = '') => el('button', { type: 'button', class: cls, title, 'aria-label': title, onclick: fn }, text)
  const fill = btn('‹', 'Fill the screen', () => host({ t: 'site', full: !st.full }), 'fill'), back = btn('←', 'Back', () => host({ t: 'site', go: 'back' })), again = btn('↻', 'Reload', () => host({ t: 'site', go: 'reload' }))
  const out = btn('↗', 'Open in your browser', () => host({ t: 'site', out: true })), shut = btn('×', 'Close the page', () => host({ t: 'site', on: false }), 'shut'), name = el('div', { class: 'sname' })
  const rail = el('nav', { id: 'siterail', 'aria-label': 'Web page', hidden: true }, shut, fill, back, again, out, name); document.body.append(rail)
  on('site', m => {
    Object.assign(st, m); rail.hidden = !m.on; rail.classList.toggle('full', !!m.full); const was = document.body.classList.contains('sited'), now = !!m.on && !m.full; if (was !== now) { document.body.classList.toggle('sited', now); dispatchEvent(new Event('resize')) }
    fill.textContent = m.full ? '›' : '‹'; fill.title = fill.ariaLabel = m.full ? 'Back beside the desktop' : 'Fill the screen'; back.disabled = !m.back
    name.textContent = m.title || m.url || ''; name.title = m.url || ''
  })
  // a chat started a site on this PC (a dev server, or a page it wrote): it opens beside the chat by itself, once
  on('site.offer', m => { if (!m.url || offered.has(m.url)) return; offered.add(m.url); if (S.focus === 'chat' && S.chat === m.id || !S.chat) host({ t: 'site', url: m.url }) })
  return { open: url => host({ t: 'site', url }), st }
}
