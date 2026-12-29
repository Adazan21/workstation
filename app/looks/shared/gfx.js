// Graphics: Auto, Full or Light (Settings > Look). Light draws the film with fewer frames at a lower resolution and a simpler finish, blurs the glass
// less and drops the 3D bar's reflection (body.lite in app.css, pace.js, jarvis/look.js and world.js). Auto picks Light by itself on basic graphics,
// on battery or with Energy saver on (laptops), or when the film ran slowly in its first seconds on built-in graphics; a separate graphics card on mains power stays Full.
export const GFX = { auto: ['Auto', 'Full on a strong PC. Light on basic graphics, on battery or in Energy saver'], full: ['Full', 'Every effect, as smooth as your screen allows'], light: ['Light', 'Fewer frames, softer glass and a simpler film. Easier on a laptop'], lean: ['Lean', 'The lightest: no 3D scene and no glass blur, so the whole desktop stays under 10% graphics, 5% processor and 5% memory. Chats, panels and Tiffany work as usual'] }
const KEY = 'gfxProbe'
export function graphics({ S, on, changed = () => {} }) {
  const st = { renderer: '', apiBattery: false, host: null, why: '' }
  /* which graphics chip draws the page: a throwaway context, closed again at once */
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) st.renderer = 'none'; else { const x = g.getExtension('WEBGL_debug_renderer_info'); st.renderer = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) || ''); g.getExtension('WEBGL_lose_context')?.loseContext() } } catch {}
  const basic = () => st.renderer === 'none' || /SwiftShader|llvmpipe|softpipe|software|Basic Render|Microsoft Basic/i.test(st.renderer) || /Intel/i.test(st.renderer) && /\bU?HD Graphics\b/i.test(st.renderer)
  /* a separate graphics card (GeForce, Radeon RX, Arc A/B...) is trusted with Full and never timed, so a busy moment at start cannot turn it Light; Intel's built-in Arc graphics is timed like any other */
  const strong = () => /RTX|GTX|Quadro|Radeon(\(TM\))? (RX|Pro|VII)|\bRX \d{3,4}|\bArc(\(TM\))? [AB]\d{3}/i.test(st.renderer)
  let probe = null; try { probe = JSON.parse(localStorage[KEY] || 'null') } catch {} if (probe && (probe.r !== st.renderer || Date.now() - probe.at > 30 * 864e5)) probe = null
  const mode = () => GFX[S.forceGfx] ? S.forceGfx /* a mode for one self-test run only */ : GFX[S.prefs?.gfx] ? S.prefs.gfx : 'auto'
  const battery = () => st.host ? !!st.host.battery : st.apiBattery
  const reason = () => basic() ? 'this PC has basic graphics' : st.host?.saver ? 'Energy saver is on' : battery() ? 'this PC is on battery' : probe?.slow && !strong() ? 'the film ran slowly here' : ''
  function apply() { const m = mode(), why = m === 'auto' ? reason() : '', lean = m === 'lean', lite = lean || m === 'light' || !!why; st.why = why; if (lean !== !!S.lean) { S.lean = lean; document.body.classList.toggle('lean', lean); dispatchEvent(new CustomEvent('wslean', { detail: lean })) } /* Lean: the film is let go (app.js), blur and loops stop (app.css) */ if (lite === !!S.lite) return; S.lite = lite; document.body.classList.toggle('lite', lite); dispatchEvent(new Event('resize')) /* the film picks its new size */; changed() }
  /* the host says when the PC is on battery or in Energy saver (Workstation.cs); the browser's own battery reading covers an older host */
  on('power', m => { st.host = { battery: !!m.battery, saver: !!m.saver }; apply() })
  navigator.getBattery?.().then(b => { const f = () => { st.apiBattery = !b.charging; apply() }; b.addEventListener('chargingchange', f); f() }).catch(() => {})
  /* a quick look at how smoothly the film runs, a few seconds after start and only while it is drawing at full quality: kept for this graphics chip for a month */
  setTimeout(() => { if (mode() !== 'auto' || S.lite || probe || basic() || strong()) return; const gaps = [], t0 = performance.now(); let last = 0
    const look = now => { const drawing = !document.hidden && !S.covered && now - (window.__ran ?? -1e9) < 50; if (last && drawing) gaps.push(now - last); last = drawing ? now : 0
      if (now - t0 < 7000 && !S.lite) return requestAnimationFrame(look); if (gaps.length < 60 || S.lite) return /* the film was resting or covered: look again next time */
      gaps.sort((a, b) => a - b); const p50 = gaps[gaps.length >> 1], p75 = gaps[Math.floor(gaps.length * .75)], slow = p75 > 34 || p50 > 28
      probe = { r: st.renderer, slow, p50: +p50.toFixed(1), p75: +p75.toFixed(1), at: Date.now() }; try { localStorage[KEY] = JSON.stringify(probe) } catch {} apply() }
    requestAnimationFrame(look) }, 3000)
  apply(); window.__gfx = { st, mode, reason, apply, probe: () => probe }
  return { apply, mode, lite: () => !!S.lite, why: () => st.why,
    /// one plain line for Settings: what Auto chose and why
    note() { const m = mode(); return m === 'light' ? 'Light, as you chose.' : m === 'full' ? 'Full, as you chose.' : st.why ? 'Auto is using Light: ' + st.why + '.' : 'Auto is using Full on this PC.' } }
}
