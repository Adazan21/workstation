// Tiffany's voice out of the speakers. With her own voice installed and chosen (app/tts.mjs, Kokoro on this PC), the engine makes the words a
// sentence at a time and they play here back to back, with no gaps, through her studio sound (sound.js); her loudness is read as it plays so
// the ring can pulse. Without it, or should it fail, Windows' voice says it (the window, Voice.cs). While she talks the microphone hears nothing.
//   speak(text, { onLevel, voice, speed, tier }) her own voice only: resolves true once said, false if stopped; rejects if it cannot
//   talk(text, { onLevel })                       one voice everywhere: her own when ready, else Windows' (the voice chosen in Settings)
//   stop(), level() (0 to 1), ready(), state(), onState(fn), preview(choice), rateOf(speed), recorded() (do the setup's recordings match her voice now)
import { engine, host, on } from './link.js'
import { studio } from './sound.js'
let ac = null, chain = null, an = null, wave = null, cur = null, lvl = 0, n = 0, st = null
const jobs = new Map(), fans = new Set()
on('voice.state', m => { st = m; fans.forEach(f => { try { f(m) } catch {} }) })
on('tts.chunk', m => jobs.get(m.id)?.chunk(m))
export const state = () => st
export const onState = f => { fans.add(f); if (st) f(st); return () => fans.delete(f) }
export const ready = () => !!(st && st.engine === 'kokoro' && st.ready)
export const level = () => lvl
/* her speed (0.85 to 1.2) as Windows' rate (-10 to 10; the desktop has always used 1) */
export const rateOf = s => Math.round(((+s || 1) - 1) * 10) + 1
engine({ t: 'voice.state' })

function context() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return ac }
  ac = new AudioContext({ latencyHint: 'playback' }); an = ac.createAnalyser(); an.fftSize = 512; wave = new Float32Array(an.fftSize)
  chain = studio(ac); chain.out.connect(an); an.connect(ac.destination); return ac
}
/* a WAV from the engine (16-bit mono) as a buffer to play */
function buffer(b64, rate) {
  const bin = atob(b64), len = bin.length, u8 = new Uint8Array(len); for (let i = 0; i < len; i++) u8[i] = bin.charCodeAt(i)
  const dv = new DataView(u8.buffer), sr = dv.getUint32(24, true) || rate || 24000, count = Math.max(0, (len - 44) >> 1), b = ac.createBuffer(1, Math.max(1, count), sr), d = b.getChannelData(0)
  for (let i = 0; i < count; i++) d[i] = dv.getInt16(44 + i * 2, true) / 32768
  return b
}
function quiet(on) { host({ t: 'speaking', on }); engine({ t: 'voice.quiet', on }) }

export function speak(text, { onLevel, voice, speed, tier, wait = 12000 } = {}) {
  stop(); const id = 'v' + Date.now().toString(36) + (++n), my = { id, stopped: false }
  return new Promise((ok, no) => {
    let next = 0, got = new Map(), want = 0, live = 0, done = false, started = false, raf = 0, timer = 0
    const end = (v, e) => { if (done) return; done = true; clearTimeout(timer); cancelAnimationFrame(raf); jobs.delete(id); if (cur === my) cur = null; lvl = 0; try { onLevel?.(0) } catch {} if (started) quiet(false); if (e) { e.started = started; no(e) } else ok(v) }
    const meter = () => { if (done) return; an.getFloatTimeDomainData(wave); let e = 0; for (let i = 0; i < wave.length; i++) e += wave[i] * wave[i]; const x = Math.min(1, Math.sqrt(e / wave.length) * 4.5); lvl += (x - lvl) * (x > lvl ? .6 : .25); try { onLevel?.(lvl) } catch {} raf = requestAnimationFrame(meter) }
    const play = m => {
      if (!m.b64) return; const b = buffer(m.b64, m.rate), s = ac.createBufferSource(); s.buffer = b; s.connect(chain.in)
      const t = Math.max(next, ac.currentTime + .04); s.start(t); next = t + b.duration; live++; (my.srcs ??= []).push(s)
      if (!started) { started = true; quiet(true); meter() }
      s.onended = () => { live--; if (my.stopped || live) return; if (my.lastIn) end(true); else { clearTimeout(timer); timer = setTimeout(() => end(null, Error('Her voice took too long.')), wait) } }
    }
    my.chunk = m => {
      if (done || my.stopped) return; clearTimeout(timer)
      if (m.error) return end(null, Error(m.error))
      got.set(m.seq, m); while (got.has(want)) { const c = got.get(want); got.delete(want); want++; try { play(c) } catch (e) { return end(null, e) } if (c.last) { my.lastIn = true; if (!live) end(true) } }
      if (!my.lastIn) timer = setTimeout(() => { if (!live) end(null, Error('Her voice took too long.')) }, wait)
    }
    my.halt = () => { my.stopped = true; for (const s of my.srcs ?? []) try { s.stop() } catch {} engine({ t: 'tts.stop', id }); end(false) }
    try { context() } catch (e) { return end(null, e) }
    jobs.set(id, my); cur = my; timer = setTimeout(() => end(null, Error('Her voice took too long.')), wait)
    engine({ t: 'tts.say', id, text: String(text ?? ''), ...(speed != null ? { speed } : {}), ...(voice ? { voice } : {}), ...(tier ? { tier } : {}) })
  })
}
export function stop() { cur?.halt() }
/** one voice everywhere: her own when it is ready, otherwise (or if it fails) Windows' voice */
export function talk(text, { onLevel } = {}) {
  const win = () => { host({ t: 'speak', text, ...(st?.windowsVoice ? { voice: st.windowsVoice } : {}), rate: rateOf(st?.speed) }); return Promise.resolve(true) }
  if (!ready()) return win()
  return speak(text, { onLevel }).catch(e => e.started ? false : win()) /* she had begun: the rest is not said twice in another voice */
}
/** Settings' Preview: { engine: 'kokoro', voice, speed, tier } or { engine: 'windows', voice, speed } */
export const PREVIEW = 'Hi, I’m Tiffany. This is my voice.', OTHER = 'This is how I’d sound in this voice.' /* only her own voice says she is Tiffany */
const lineFor = c => c.engine === 'kokoro' && (!c.voice || c.voice === 'af_heart') ? (st?.preview ?? PREVIEW) : OTHER
export function preview(c = {}, { onLevel } = {}) {
  stop(); host({ t: 'hush' })
  if (c.engine === 'windows') { host({ t: 'speak', text: lineFor(c), preview: true, ...(c.voice ? { voice: c.voice } : {}), rate: rateOf(c.speed ?? st?.speed) }); return Promise.resolve(true) }
  return speak(lineFor(c), { onLevel, voice: c.voice, speed: c.speed, tier: c.tier })
}
/** the setup's recordings are Tiffany (af_heart) at her usual pace: true while they match what she sounds like now, so they play; false once another
    of her voices or another speed is chosen and ready, so the setup speaks its lines live with speak() instead */
export const recorded = () => !(ready() && (st.name !== 'af_heart' || Math.abs((st.speed ?? 1) - 1) > .02))
export const voiceOut = { speak, talk, stop, level, ready, state, onState, preview, rateOf, recorded }
