// Reads what the cursor means to do. It watches speed, direction and braking, predicts where the hand will stop,
// and gathers evidence for each place. Passing through leaves almost none; aiming at a place, or resting there, leaves plenty.
export function intent(zone, { width = () => innerWidth, home = 'core' } = {}) {
  let x = 0, y = 0, vx = 0, vy = 0, peak = 0, at = 0, seen = false, last = 0, moved = 0; const score = new Map()
  const api = {
    speed: 0, end: [0, 0], score,
    move(nx, ny, t) { if (!seen) { seen = true; x = nx; y = ny; at = moved = t; return } const dt = Math.max(.004, (t - at) / 1000), k = 1 - Math.exp(-dt / .035); if (dt > .25) vx = vy = 0; vx += ((nx - x) / dt - vx) * k; vy += ((ny - y) / dt - vy) * k; x = nx; y = ny; at = moved = t },
    // call every frame; returns a place when the evidence is strong enough, otherwise null
    tick(t, current) {
      if (!seen) return null; const dt = Math.min(.05, Math.max(0, (t - (last || t)) / 1000)); last = t; if (t - at > 45) { const f = Math.exp(-dt / .04); vx *= f; vy *= f }
      const s = Math.hypot(vx, vy) / width(); api.speed = s; peak = Math.max(s, peak * Math.exp(-dt / .5)) // screens per second
      const braking = peak > .35 && s < peak * .72, reach = braking ? .15 : .05, ex = x + vx * reach, ey = y + vy * reach, to = zone(ex, ey), here = zone(x, y); api.end = [ex, ey]
      const calm = Math.exp(-s / .22); let gain = calm * 5 + (braking ? 6.5 * (1 - s / peak) : 0); if (to !== here && !braking) gain *= .2
      for (const [k, v] of score) { const n = v - dt * (k === to ? 0 : 3.2); n > 0 ? score.set(k, n) : score.delete(k) }
      if (to == null || to === current) { score.forEach((v, k) => score.set(k, v * Math.exp(-dt * 5))); return null }
      // near a border the hand may only be wobbling, and home is crossed on the way to other places: both need more proof
      const edge = .014 * width(), shaky = s < .5 && [[edge, 0], [-edge, 0], [0, edge], [0, -edge]].some(([a, b]) => zone(ex + a, ey + b) === current); if (shaky) gain *= .3
      const v = (score.get(to) ?? 0) + dt * gain; score.set(to, v); if (v < (to === home ? 1.5 : 1)) return null; score.clear(); return to
    },
    gone() { seen = false; vx = vy = peak = 0; score.clear() }, still: (t, ms) => seen && t - moved > ms, reset() { score.clear() },
  }
  return api
}

// The rest of hands-off steering, shared by both modes: where the cursor heads picks the scene; a part opens only on a click.
export function steer({ S, zone, current, go, focus, title, left, inside = (a, b) => a >= left() - 24 || b >= innerHeight - 150, within = a => a > left() }) {
  let over = null, entered = false, held = 0, was = 0, on = null, x = 0, y = 0; const off = () => { on?.classList.remove('opening'); on = null; held = 0 }
  /* menus that float over the scene (the music pill) are somewhere you go to use, not a scene to open: aiming at one changes nothing */
  const menu = (a, b) => { const p = document.querySelector('#pill:not(.gone) .pcard'); if (!p) return false; const r = p.getBoundingClientRect(); return r.width > 0 && a > r.left - 40 && a < r.right + 40 && b > r.top - 40 && b < r.bottom + 40 }
  const I = intent((a, b) => menu(a, b) ? (S.focus === 'core' ? current() : 'in') : S.focus === 'core' ? zone(a, b) : inside(a, b) ? 'in' : 'out')
  addEventListener('pointermove', e => { x = e.clientX; y = e.clientY; over = e.target; I.move(x, y, performance.now()); if (S.focus !== 'core' && within(x, y)) entered = true })
  // the cursor left for another monitor: that is not resting at the edge
  document.documentElement.addEventListener('pointerleave', () => { I.gone(); over = null })
  const typing = () => { const a = document.activeElement; return S.file?.dirty || a?.closest?.('.panel') && /INPUT|TEXTAREA/.test(a.tagName) && a.value }
  return { I, opened() { entered = within(x, y); I.reset(); off() }, tick(now, age) {
    if (document.body.classList.contains('building')) { off(); I.reset(); return } /* the setup is building the desktop: it moves the camera itself, and parts not shown yet never pull it */
    const dt = Math.min(100, now - (was || now)); was = now
    if (S.focus !== 'core') { off(); I.tick(now, 'in'); return }
    const to = over?.closest?.('#bar') || over?.closest?.('.more') || over?.closest?.('#pill') ? null : I.tick(now, current()); if (to) go(to)
    off() // resting on a title only shows its scene; opening it takes a click
  } }
}
