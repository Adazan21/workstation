// Tiffany's studio sound, shared by everything that plays her voice (voice-out.js; the same chain as the setup's, in setup.js).
/* high-pass at 80 Hz, a touch of warmth, less box, presence at 3.5 kHz, a little air, a gentle compressor, and a booth a quarter of a second long, barely there */
export function studio(c) {
  const f = (type, hz, gain = 0, q = .8) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.gain.value = gain; n.Q.value = q; return n }
  const hp = f('highpass', 80, 0, .7), warm = f('lowshelf', 220, 2.5), box = f('peaking', 380, -2, 1.1), pres = f('peaking', 3500, 3, .9), air = f('highshelf', 10000, 1.5)
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -22; comp.knee.value = 8; comp.ratio.value = 3.2; comp.attack.value = .004; comp.release.value = .16
  const len = Math.round(c.sampleRate * .25), ir = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { lp = lp * .6 + (Math.random() * 2 - 1) * .4; d[i] = lp * Math.pow(1 - i / len, 3.5) * (i < c.sampleRate * .004 ? 0 : 1) } }
  const room = c.createConvolver(); room.buffer = ir; const wet = c.createGain(), out = c.createGain(); wet.gain.value = .07; out.gain.value = 1.1
  hp.connect(warm); warm.connect(box); box.connect(pres); pres.connect(air); air.connect(comp); comp.connect(out); comp.connect(room); room.connect(wet); wet.connect(out)
  return { in: hp, out }
}
