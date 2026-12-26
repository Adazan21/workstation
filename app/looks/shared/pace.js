// How often to draw. Full smoothness whenever you are here or something is moving; a calmer rate once you have left it alone.
export const LEVELS = { max: ['144', 'Up to 144 frames a second, on screens that can show it'], full: ['Full', '60 frames a second, up to 120 while a scene changes'], balanced: ['Balanced', 'Smooth while you use it, calmer when left alone'], saver: ['Saver', 'Half the frames, for when you play or render'], custom: ['Custom', 'Pick your own number of frames a second'] }
export function pace(S) {
  let touched = performance.now(), step = 16.7, seen = []; { let p = 0, n = 0; const f = t => { if (p) seen.push(t - p); p = t; if (++n < 24) requestAnimationFrame(f); else { seen.sort((a, b) => a - b); step = Math.min(16.7, Math.max(2, seen[8])) } }; requestAnimationFrame(f) } // how long one refresh of this screen takes
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now() }, { passive: true, capture: true })
  const level = () => LEVELS[S.prefs?.detail] ? S.prefs.detail : 'balanced'
  const more = []; let told = 0
  return {
    /// fn(now) runs in the same frame as whatever is being drawn, so small extras never cause frames of their own
    also(fn) { more.push(fn) },
    /// a hand moved over something inside the page that keeps its events to itself
    touch() { touched = performance.now() },
    /// frames a second now. moving: a flight or change is under way. load: how busy the graphics card is, 0 to 100
    fps(now, moving, load) { const l = level(), here = moving || now - touched < 5000; if (l === 'custom') return Math.max(10, Math.min(240, +S.prefs?.fps || 60)); if (l === 'max') return load > 95 && !moving ? 60 : Math.min(144, Math.round(1000 / step)); if (l === 'saver') return here ? 30 : 15; if (load > 90 && !moving) return 30; if (l === 'full' && moving && load < 60 && step < 8.8) return 120; return l === 'full' || here ? 60 : 30 },
    /// Calls draw(now) when a frame is due and sleeps in between, instead of waking at every refresh of a fast monitor. draw returns the rate it wants next; 0 stops until wake().
    run(draw) { let asleep = false, drew = -1e9, want = 60; const tick = now => { if (now - drew < 1000 / want - step / 2) return requestAnimationFrame(tick) /* woke a refresh early: one more, or 60 turns into 80 on a fast screen */; drew = now; let f; if (now - told > 5) { told = now; for (const fn of more) try { fn(now) } catch (e) { console.error(e); S.sceneError = String(e?.stack ?? e).slice(0, 400) } } try { f = draw(now) } catch (e) { console.error(e); S.sceneError = String(e?.stack ?? e).slice(0, 400); f = 4 } if (!f) { asleep = true; return } want = f; const spare = 1000 / f - Math.min(3.2, step * .65) - (performance.now() - now); /* measured: no late frames, and the fewest early ones */ if (spare > 1) setTimeout(() => requestAnimationFrame(tick), spare); else requestAnimationFrame(tick) }, wake = () => { if (asleep) { asleep = false; drew = -1e9; requestAnimationFrame(tick) } }; document.addEventListener('visibilitychange', wake); requestAnimationFrame(tick); return wake },
    level,
  }
}
