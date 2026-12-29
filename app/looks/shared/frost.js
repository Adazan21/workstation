// Frosted glass at low resolution. The browser's own backdrop blur works at full size and runs again every time the film draws, which on a
// 2560-wide screen was most of what the glass cost. Here the film is copied, right after it draws, into a canvas an eighth of its size and
// softened there (cheap at that size); scaled back up it reads as frost. It sits just above the film, cut to the shapes of the glass panels,
// whose own blur is then switched off (body.frost in app.css). Full graphics only: Light and Lean keep their own simpler glass.
const GLASS = ['section.panel.focus:not([data-id=core])' /* the home centre is clear, never glass */, '#nav', '#webs .wstrip', '#webs .wpill', '#pill .pcard', '#setup .su-glass'], EVERY = 33
export function frost({ S }) {
  const view = document.createElement('canvas'), g = view.getContext('2d', { alpha: false })
  view.id = 'frost'; view.setAttribute('aria-hidden', 'true')
  let placed = false, at = 0, shapesAt = 0, w = 0, h = 0
  const on = () => !S.lite && !S.lean && !document.body.classList.contains('still')
  function shapes(now) {
    shapesAt = now; let d = ''
    for (const q of GLASS) for (const n of document.querySelectorAll(q)) {
      const r = n.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) continue
      const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue
      const k = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2), x = r.left, y = r.top, X = r.right, Y = r.bottom
      d += `M${x + k},${y}H${X - k}A${k},${k} 0 0 1 ${X},${y + k}V${Y - k}A${k},${k} 0 0 1 ${X - k},${Y}H${x + k}A${k},${k} 0 0 1 ${x},${Y - k}V${y + k}A${k},${k} 0 0 1 ${x + k},${y}Z`
    }
    view.style.clipPath = d ? `path('${d}')` : 'inset(50%)'
  }
  /* called by the film right after it draws, in the same frame, while its picture is still there to copy */
  window.__frost = (film, now) => {
    const want = on(); if (document.body.classList.contains('frost') !== want) document.body.classList.toggle('frost', want)
    view.hidden = !want; if (!want || now - at < EVERY) return; at = now
    if (!placed) { film.after(view); placed = true }
    const K = 6 /* a sixth: big enough (over 256x256 in area) that the browser keeps the canvas on the graphics card, so copying the film never goes through the processor */, W = Math.max(1, Math.round(film.width / K)), H = Math.max(1, Math.round(film.height / K))
    if (W !== w || H !== h) { w = view.width = W; h = view.height = H }
    g.filter = 'blur(2px) saturate(1.4)'; g.drawImage(film, 0, 0, W, H)
    if (now - shapesAt > 120) shapes(now)
  }
  addEventListener('resize', () => { shapesAt = 0 })
}
