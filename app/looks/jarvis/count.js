// The Tokens scene. The number is today's total, one cube per dot, and only cubes that change turn over. The two arcs are the plan's limits, with a white mark where even use would be.
// On the ground lie the last seven days, today nearest, each half hour as tall as what Claude wrote in it. Words being written now rise from this half hour into the number.
import { ramp } from './live.js'
export const G = { 0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111', 3: '11111000100010000010000011000101110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110', 6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110', 9: '01110100011000101111000010001001100', ',': '00000000000000000000000001000010000' }
const SL = 11, DOT = .37, ARC = 120, HALF = 96, DEEP = 21, FLOW = 480, mix = (a, b, k) => a + (b - a) * k, rnd = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x) }
const st = { lit: new Float32Array(SL * 35), want: new Uint8Array(SL * 35), x: new Float32Array(SL), wx: new Float32Array(SL), w: 0, ww: 0, h: new Float32Array(336), wh: new Float32Array(336), a: [0, 0], wa: [0, 0], e: [0, 0], we: [0, 0], flow: 0, wf: 0, text: '', now: 0, kick: 0 }
export const count = st
export function read(S, total) {
  const t = S.tok; if (!t) return; const s = Math.round(total).toLocaleString('en-US').slice(-SL)
  if (s !== st.text) { st.text = s; let x = 0; for (let k = 0; k < SL; k++) { const c = s[s.length - 1 - k], g = c && G[c], w = c === ',' ? 2 : 6; for (let j = 0; j < 35; j++) st.want[k * 35 + j] = g && g[j] === '1' ? 1 : 0; st.wx[k] = x + w / 2; if (c) x += w } st.ww = x }
  const m = Math.max(1, ...t.hours.flat()); for (let d = 0; d < 7; d++) for (let h = 0; h < 48; h++) st.wh[d * 48 + h] = Math.sqrt(t.hours[d][h] / m) * 3.6
  const L = S.plan?.list ?? []; ['five_hour', 'seven_day'].forEach((k, i) => { const l = L.find(x => x.key === k); st.wa[i] = l && l.resets > Date.now() ? l.pct / 100 : 0; st.we[i] = l ? Math.min(1, Math.max(0, 1 - (l.resets - Date.now()) / l.span)) : -1 })
  const n = new Date(); st.now = n.getHours() * 2 + (n.getMinutes() >= 30); st.wf = Math.min(1, (Object.values(S.flow?.by ?? {}).some(f => f.on) ? .45 : 0) + Math.min(.55, t.rate / 9000))
}
export function step(dt) {
  const k = 1 - Math.exp(-dt * 7), s = 1 - Math.exp(-dt * 2.2); for (let i = 0; i < st.lit.length; i++) st.lit[i] = mix(st.lit[i], st.want[i], k); for (let i = 0; i < SL; i++) st.x[i] = mix(st.x[i], st.wx[i], k); st.w = mix(st.w, st.ww, k)
  for (let i = 0; i < 336; i++) st.h[i] = mix(st.h[i], st.wh[i], s); for (let i = 0; i < 2; i++) { st.a[i] = mix(st.a[i], st.wa[i], s); st.e[i] = mix(st.e[i], st.we[i], s) } st.flow = mix(st.flow, st.wf, s)
}
const ARCS = [{ r: 11.3, w: .62 }, { r: 12.45, w: .44 }], CY = -3.6; export const NUM = [1.3, -1.5]
const nowX = () => (st.now * 2 + .5 - 47.5) * .3, nowY = () => -5.3 + st.h[6 * 48 + st.now]
export function put(o, i, t, d) {
  const out = (x, y, z, w, h, e, r, g, b, l, a = 0, roll = 0) => { o[0] = x; o[1] = y; o[2] = z; o[3] = w; o[4] = h; o[5] = e; o[6] = r; o[7] = g; o[8] = b; o[9] = l; o[10] = a; o[11] = roll }
  if (i < SL * 35) { const k = i / 35 | 0, j = i % 35, l = st.lit[i], on = st.want[i], c = j % 5, r = j / 5 | 0, big = .1 + l * .23, live = k < st.text.length ? 1 : 0, turn = (on ? 1 - l : l) * Math.PI; if (!live && l < .02) return out(0, -40, 0, 0, 0, 0, 0, 0, 0, 0)
    const x = (st.w / 2 - st.x[k] + c - 2 + (st.text[st.text.length - 1 - k] === ',' ? 1 : 0)) * DOT; return out(x, NUM[0] + (3 - r) * DOT + Math.sin(t * .9 + x * .5) * .05, NUM[1] + l * .12, big, big, big, mix(.1, .82, l), mix(.16, .93, l), mix(.3, 1, l), l * (.34 + d.beat * .3 + st.flow * .12), turn) }
  i -= SL * 35
  if (i < ARC * 6) { const n = i / (ARC * 3) | 0, j = i % (ARC * 3), seg = j % ARC, row = j / ARC | 0, A = ARCS[n], u = (seg + .5) / ARC, on = u < st.a[n], tip = on && u > st.a[n] - .012, mark = Math.abs(u - st.e[n]) < .5 / ARC, r = A.r + (row - 1) * A.w * .36, th = u * Math.PI, c = ramp(Math.max(.05, st.a[n] * .95)), lift = tip ? .25 + .1 * Math.sin(t * 3) : 0; return out(-Math.cos(th) * r, CY + Math.sin(th) * r, -4 + lift, mark ? .1 : Math.PI * r / ARC * .78, A.w * (mark ? .52 : .3), on ? .5 : .16, mark ? 1 : on ? c[0] : .13, mark ? 1 : on ? c[1] : .17, mark ? 1 : on ? c[2] : .28, mark ? .6 : tip ? .8 : on ? .2 + Math.max(0, Math.sin(u * 30 - t * 2)) * .08 : .02, 0, Math.PI / 2 - th) }
  i -= ARC * 6
  if (i < HALF * DEEP) { const c = i % HALF, z = i / HALF | 0, day = 6 - (z / 3 | 0), h = c >> 1, v = st.h[day * 48 + h], tall = .12 + v * (.9 + rnd(i, 1) * .1), k = Math.min(1, v / 3), now = day === 6 && h === st.now, later = day === 6 && h > st.now, w = day === 6; return out((c - 47.5) * .3, tall / 2 - 5.4, 8.2 - z * .44 - (6 - day) * .34, .26, tall, .38, now ? .2 : w ? mix(.1, .2, k) : mix(.09, .16, k), now ? .95 : w ? mix(.2, .72, k) : mix(.13, .4, k), now ? .6 : w ? mix(.32, 1, k) : mix(.26, .85, k), now ? .35 + st.flow * .5 + Math.sin(t * 3) * .1 : later ? .01 : .015 + k * k * (w ? .22 : .1)) }
  i -= HALF * DEEP
  if (i < FLOW) { const a = rnd(i, 2); if (a > st.flow) return out(0, -40, 0, 0, 0, 0, 0, 0, 0, 0); const l = (t * (.22 + rnd(i, 3) * .2) + rnd(i, 4)) % 1, e = l * l * (3 - 2 * l), x1 = (rnd(i, 5) - .5) * st.w * DOT, side = Math.sin(e * Math.PI), s = .05 + .1 * side; return out(mix(nowX(), x1, e) + side * (rnd(i, 6) - .5) * 3, mix(nowY(), NUM[0] - 1.2, e * (.55 + .45 * e) + side * .12) + side * 1.7, mix(8.2, NUM[1], e) + side * 2, s, s * 1.4, s, mix(.2, .8, e), mix(1, .95, e), mix(.6, 1, e), .9 * side + .1, t + i) }
  out(0, -40, 0, 0, 0, 0, 0, 0, 0, 0)
}
