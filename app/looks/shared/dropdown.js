// Every dropdown on the desktop opens as a glass menu that matches the rest, instead of the plain Windows list.
// The real <select> stays in the page (hidden), so whatever listens to it keeps working.
export function dropdowns(el) {
  const made = new WeakSet(); let menu = null, from = null
  const close = () => { menu?.remove(); menu = null; from?.setAttribute('aria-expanded', 'false'); from = null }
  function pick(sel, v) { if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })) } close() }
  function open(b, sel) {
    if (from === b) return close(); close(); from = b; b.setAttribute('aria-expanded', 'true')
    const items = [...sel.options].map(o => el('li', { role: 'option', 'aria-selected': o.value === sel.value, tabindex: -1, onclick: e => { e.stopPropagation(); pick(sel, o.value) } }, o.textContent))
    menu = el('ul', { class: 'dd-menu', role: 'listbox' }, items); document.body.append(menu)
    const r = b.getBoundingClientRect(), h = menu.offsetHeight, up = r.bottom + h + 12 > innerHeight && r.top > h + 12
    menu.style.minWidth = Math.max(r.width, 180) + 'px'; menu.style.left = Math.min(r.left, innerWidth - menu.offsetWidth - 10) + 'px'; menu.style.top = (up ? r.top - h - 6 : r.bottom + 6) + 'px'
    menu.classList.toggle('up', up); (items.find(i => i.getAttribute('aria-selected') === 'true') ?? items[0])?.focus()
    menu.onkeydown = e => { const l = [...menu.children], i = l.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus() } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement?.click() } else if (e.key === 'Tab') close() }
  }
  function make(sel) { if (made.has(sel) || sel.closest('.dd-keep')) return; made.add(sel)
    const b = el('button', { type: 'button', class: 'dd ' + (sel.className || ''), 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': sel.getAttribute('aria-label') || '' }), label = () => { b.textContent = sel.selectedOptions[0]?.textContent ?? '' }
    label(); sel.style.display = 'none'; sel.after(b); sel.addEventListener('change', label); b.onclick = e => { e.stopPropagation(); open(b, sel) } }
  addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !from?.contains(e.target)) close() }, true)
  addEventListener('keydown', e => { if (menu && e.key === 'Escape') { e.stopImmediatePropagation(); const b = from; close(); b?.focus() } }, true)
  addEventListener('resize', close); addEventListener('scroll', e => { if (menu && !menu.contains(e.target)) close() }, true)
  const all = () => document.querySelectorAll('select').forEach(make); new MutationObserver(all).observe(document.body, { childList: true, subtree: true }); all()
}
