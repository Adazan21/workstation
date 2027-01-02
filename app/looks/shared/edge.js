// The way out of any open screen: an arrow on the left edge, seen only when the mouse comes near. Click it, rest on it until its ring fills, or throw the mouse into the edge.
const NEAR = 110, HOLD = 700, SLAM = { ms: 180, part: .16, min: 240 }
export function edge({ S, el, out }) {
  const b = el('button', { id: 'exit', type: 'button', 'aria-label': 'Back to the overview' }), trail = []; let held = 0
  b.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="t" cx="32" cy="32" r="27"/><circle class="r" cx="32" cy="32" r="27" pathLength="1"/><path d="M37 20 25 32l12 12"/></svg>'
  document.body.append(b)
  const open = () => S.focus !== 'core' && !S.covered
  const drop = () => { clearTimeout(held); held = 0; b.classList.remove('hold') }
  const hide = () => { drop(); b.classList.remove('near'); trail.length = 0 }
  const go = () => { hide(); if (S.focus !== 'core') out() }
  const slam = x => { if (trail.length < 2) return false; const far = trail.reduce((a, p) => p[1] > a[1] ? p : a), run = far[1] - x, last = trail.at(-1); return run > Math.max(SLAM.min, innerWidth * SLAM.part) && Math.abs(far[2] - last[2]) < run }
  b.querySelector('.r').addEventListener('transitionend', e => { if (e.propertyName === 'stroke-dashoffset' && b.classList.contains('hold') && held) go() }) /* its ring full: back, even if the page's timers are slowed (a covered page) */
  b.onclick = go; b.onpointerenter = e => { if (!open() || e.buttons || held) return; b.classList.add('hold'); held = setTimeout(go, HOLD) }; b.onpointerleave = drop
  addEventListener('pointermove', e => {
    if (!open()) return hide()
    const now = performance.now(), x = e.clientX; b.classList.toggle('near', x < NEAR && !e.buttons)
    if (e.buttons) { trail.length = 0; return drop() } // selecting text or dragging is not leaving
    trail.push([now, x, e.clientY]); while (now - trail[0][0] > SLAM.ms) trail.shift()
    if (x <= 1 && slam(x)) go()
  })
  // with a monitor to the left the mouse leaves the window instead of stopping at the edge
  document.documentElement.addEventListener('pointerleave', e => { if (open() && e.clientX <= 2 && slam(e.clientX)) return go(); hide() })
}
