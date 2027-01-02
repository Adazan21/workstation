// The whole-desktop edition's own Calculator. With no Explorer running, Windows' own Calculator app cannot show (Windows draws it with a
// piece of Explorer), so Workstation brings its own: Standard, Scientific and Programmer. It sits in one of the desktop's floating glass
// windows (tools.js makes the window and its title bar) or fills a small window of its own; either way this file makes what is inside.
// Two halves:
//   - calcMath: the sums themselves, with no screen at all, so the tests can run every key in node. Numbers are kept as exact fractions
//     of two whole numbers (BigInt), never as a computer's rounded "floating" numbers, so 0.1 + 0.2 is 0.3 and 1 ÷ 3 × 3 is exactly 1.
//     Square roots, sin, log, e^x and the like (which have no exact answer) are worked out to 60 digits with whole numbers and 40 kept, so
//     sin 30° shows 0.5 and tan 45° shows 1 (whole quarter turns are exact: sin 180° is 0, tan 90° "Not defined"). Only n! of a number
//     that is not whole uses the computer's own rounded maths (14 digits). Programmer mode works in 64-bit whole numbers, wrapping round
//     at the ends as a computer's own do.
//   - calculator({ S, engine, copy }): the window's content: the sum so far, the big answer (shrinking to fit), the keys, memory and
//     history (kept in the saved settings, S.prefs.calc). It fills whatever it is put in, and lays its keys out for the room it has.
// This file touches no screen until calculator() is called, so node can import it for the tests (that is also why it does not import
// link.js, which looks for the window as soon as it loads, and has its own small element maker instead).

// ---- what goes wrong, in plain words
const ZERO = "Can't divide by zero", NAN = "That isn't a number", BIG = 'Too big to show', UNDEF = 'Not defined', PART = "That isn't complete", PAIRS = "The brackets don't match", WIDE = 'That angle is too big to work out'
class Oops extends Error {}
const oops = m => new Oops(m)
const msgOf = x => x instanceof Oops ? x.message : x instanceof RangeError ? BIG : NAN /* BigInt's own "too big" is a RangeError */
const MAXE = 10000 /* numbers run from 1e-10000 to 1e10000, as far as Windows' own goes */, SHOW = 32 /* digits on show */
export const MODES = ['standard', 'scientific', 'programmer']
const SIZES = { standard: { w: 344, h: 560 }, scientific: { w: 620, h: 560 }, programmer: { w: 620, h: 600 } }
const WIDE_AT = 560 /* from this width on, scientific and programmer spread their keys over more columns */

// ---- exact numbers: a fraction n/d of two BigInts, d always above 0, always in lowest terms.
// p is how many digits of it can be trusted: Infinity when it is exact (typed, or made by + - × ÷ and whole powers), 40 after a square
// root, 15 after sin, log and the like. An inexact number is rounded to a few digits more than it can be trusted, so it never grows huge.
const ab = x => x < 0n ? -x : x
const gcd = (a, b) => { a = ab(a); b = ab(b); while (b) [a, b] = [b, a % b]; return a }
const dl = x => x === 0n ? 0 : ab(x).toString().length /* how many digits */
const T = k => 10n ** BigInt(k)
const mag = r => dl(r.n) - dl(r.d) /* roughly how many digits before the point (give or take one) */
function Q(n, d = 1n, p = Infinity) {
  if (d === 0n) throw oops(n === 0n ? UNDEF : ZERO)
  if (d < 0n) { n = -n; d = -d }
  if (n === 0n) return { n, d: 1n, p }
  const g = gcd(n, d); if (g !== 1n) { n /= g; d /= g }
  const m = dl(n) - dl(d); if (m > MAXE) throw oops(BIG); if (m < -MAXE) return { n: 0n, d: 1n, p: Math.min(p, 15) } /* far too small to matter: nought */
  const r = { n, d, p }; return p < Infinity && Math.min(dl(n), dl(d)) > p + 30 ? fromSig(sig(r, p + 10), p) : r
}
// the first N digits of a number, rounded (half away from nought): its digits, and where the point goes (e: 10^e is the first digit's place)
function sig(r, N) {
  if (r.n === 0n) return { neg: false, ds: '0', e: 0 }
  const a = ab(r.n), b = r.d; let e = dl(a) - dl(b)
  if (e >= 0 ? a < b * T(e) : a * T(-e) < b) e--
  const k = N - 1 - e, top = k >= 0 ? a * T(k) : a, bot = k >= 0 ? b : b * T(-k)
  let ds = ((2n * top + bot) / (2n * bot)).toString()
  if (ds.length > N) { e++; ds = ds.slice(0, N) } /* 9.99... rounded up to 10 */
  return { neg: r.n < 0n, ds: ds.replace(/0+$/, '') || '0', e }
}
const fromSig = ({ neg, ds, e }, p) => { const sh = e - (ds.length - 1); let n = BigInt(ds); if (neg) n = -n; return sh >= 0 ? Q(n * T(sh), 1n, p) : Q(n, T(-sh), p) }
// a number written in ordinary decimals ('-12.5', '.5', '3e-7'), exactly
function dec(s, p = Infinity) {
  const m = /^([+-]?)(\d*)(?:[.,](\d*))?(?:e([+-]?\d+))?$/i.exec(String(s).trim()); if (!m || !(m[2] || m[3])) throw oops(NAN)
  const f = m[3] ?? '', whole = ((m[2] || '') + f).replace(/^0+/, ''), ex = Number(m[4] ?? 0) - f.length
  if (!whole) return Q(0n, 1n, p)
  if (whole.length + ex > MAXE + 1) throw oops(BIG); if (whole.length + ex < -MAXE) return Q(0n, 1n, Math.min(p, 15))
  const n = BigInt(whole) * (m[1] === '-' ? -1n : 1n); return ex >= 0 ? Q(n * T(ex), 1n, p) : Q(n, T(-ex), p)
}
// to and from the computer's own rounded numbers (for sin, log...): 15 digits kept, so 0.49999999999999994 comes back as 0.5
const fl = (x, p = 15) => { if (Number.isNaN(x)) throw oops(NAN); if (!Number.isFinite(x)) throw oops(BIG); return x === 0 ? Q(0n, 1n, p) : dec(x.toPrecision(Math.min(p, 15)), p) }
const toF = r => { if (dl(r.n) < 300 && dl(r.d) < 300) return Number(r.n) / Number(r.d); const s = sig(r, 17); return +((s.neg ? '-' : '') + s.ds[0] + '.' + (s.ds.slice(1) || '0') + 'e' + s.e) }
const lg10 = r => { if (dl(r.n) < 300 && dl(r.d) < 300) return Math.log10(ab(toF(r))); const s = sig(r, 17); return s.e + Math.log10(+(s.ds[0] + '.' + (s.ds.slice(1) || '0'))) } /* of the size, sign left out */
const pow10f = L => { if (L > MAXE) throw oops(BIG); if (L < -MAXE) return Q(0n, 1n, 15); const e = Math.floor(L); return dec((10 ** (L - e)).toPrecision(15) + 'e' + e, 15) }

const neg = a => ({ ...a, n: -a.n })
const isInt = a => a.d === 1n
const floorQ = r => { let q = r.n / r.d; if (r.n % r.d !== 0n && r.n < 0n) q -= 1n; return q }
const truncQ = r => r.n / r.d
const roundQ = r => floorQ({ n: 2n * r.n + r.d, d: 2n * r.d })
// adding: when two inexact numbers all but cancel, what is left is only their rounding, so it is nought (sqrt 2 squared, less 2, is 0)
function add(a, b) {
  const p = Math.min(a.p, b.p), r = Q(a.n * b.d + b.n * a.d, a.d * b.d, p)
  if (p === Infinity || r.n === 0n || a.n === 0n || b.n === 0n) return r
  return Math.max(mag(a), mag(b)) - mag(r) > p - 2 ? Q(0n, 1n, p) : r
}
const sub = (a, b) => add(a, neg(b))
const mul = (a, b) => Q(a.n * b.n, a.d * b.d, Math.min(a.p, b.p))
const div = (a, b) => { if (b.n === 0n) throw oops(a.n === 0n ? UNDEF : ZERO); return Q(a.n * b.d, a.d * b.n, Math.min(a.p, b.p)) }
const modQ = (a, m) => sub(a, mul(m, Q(floorQ(div(a, m))))) /* what is left after taking away whole m's, always 0 up to m */
const modT = (a, b) => { if (b.n === 0n) throw oops(ZERO); return sub(a, mul(b, Q(truncQ(div(a, b))))) } /* the remainder, with the sign of the number divided (as Windows' own mod) */

// the whole k-th root of a whole number, rounded down (Newton's way, from above)
function iroot(n, k) { if (n < 2n) return n; const b = n.toString(2).length; let x = 1n << BigInt(Math.ceil(b / Number(k))); for (;;) { const y = ((k - 1n) * x + n / x ** (k - 1n)) / k; if (y >= x) return x; x = y } }
// square roots: exact when both halves are perfect squares (sqrt 9/4 is 3/2); otherwise worked out to 48 digits and 40 kept
function sqrtQ(a) {
  if (a.n < 0n) throw oops(NAN); if (a.n === 0n) return Q(0n)
  const rn = iroot(a.n, 2n), rd = iroot(a.d, 2n); if (rn * rn === a.n && rd * rd === a.d) return Q(rn, rd, a.p)
  const N = a.n * a.d, k = Math.max(0, Math.ceil((96 - dl(N)) / 2))
  return Q(iroot(N * T(2 * k), 2n), a.d * T(k), Math.min(a.p, 40))
}
// the k-th root: exact when it comes out whole or a neat fraction; null when only an exact answer was asked for and there is none
function root(a, k, exactOnly) {
  if (k === 1n) return a
  if (a.n < 0n && k % 2n === 0n) throw oops(NAN)
  if (a.n === 0n) return Q(0n)
  const s = a.n < 0n, n = ab(a.n)
  if (k <= 64n) { const rn = iroot(n, k), rd = iroot(a.d, k); if (rn ** k === n && rd ** k === a.d) return Q(s ? -rn : rn, rd, a.p) }
  if (exactOnly) return null
  if (k === 2n) return sqrtQ(a)
  const r = powf({ n, d: a.d, p: a.p }, Q(1n, k)); return s ? neg(r) : r
}
// the size of a to any power (sign left out): e^(y · ln a), worked out to 60 digits (see "worked out to 60 digits" below)
function powf(a, y) { const A = { n: ab(a.n), d: a.d, p: a.p }; return expQ(mul(y, Q(lnFix(A), F, Math.min(a.p, 50)))) }
// a whole power: exact (2^100 is every digit of 1267650600228229401496703205376), refused plainly past 1e10000
function ipow(a, k) {
  if (k === 0n) return Q(1n)
  if (a.n === 0n) { if (k < 0n) throw oops(ZERO); return Q(0n) }
  const e = ab(k); if (ab(a.n) === 1n && a.d === 1n) return Q(a.n < 0n && e % 2n ? -1n : 1n, 1n, a.p)
  const L = lg10(a) * Number(k); if (L > MAXE) throw oops(BIG); if (L < -MAXE) return Q(0n, 1n, 15)
  if (Number(e) * (dl(a.n) + dl(a.d)) > 60000) { const r = powf(a, Q(k)); return a.n < 0n && e % 2n ? neg(r) : r } /* a number a hair from 1 to a huge power */
  const p = a.p === Infinity ? Infinity : Math.max(6, a.p - Math.ceil(Math.log10(Number(e) + 1)))
  const r = Q(a.n ** e, a.d ** e, p); return k < 0n ? div(Q(1n), r) : r
}
// any power: whole ones exactly; neat fractions exactly when they come out (8^(2/3) is 4); a negative number only to a fraction with an odd bottom
function pow(a, b) {
  if (isInt(b)) return ipow(a, b.n)
  if (a.n === 0n) { if (b.n < 0n) throw oops(ZERO); return Q(0n) }
  if (b.p === Infinity && b.d <= 64n) { const r = root(a, b.d, true); if (r) return ipow(r, b.n) }
  let s = false; if (a.n < 0n) { if (b.p < Infinity || b.d % 2n === 0n) throw oops(NAN); s = b.n % 2n !== 0n }
  const r = powf(a, b); return s ? neg(r) : r
}
const yroot = (a, b) => { if (b.n === 0n) throw oops(NAN); if (isInt(b) && ab(b.n) <= 1000n) { const r = root(a, ab(b.n)); return b.n < 0n ? div(Q(1n), r) : r } return pow(a, div(Q(1n), b)) }
// n!: every digit for whole numbers up to 3248 (3249! is past 1e10000); other numbers through the gamma function (Lanczos, 15 digits)
function fact(a) {
  if (isInt(a)) { if (a.n < 0n) throw oops(NAN); if (a.n > 3248n) throw oops(BIG); let r = 1n; for (let i = 2n; i <= a.n; i++) r *= i; return Q(r, 1n, a.p) }
  return gamma(toF(a) + 1)
}
const LZ = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
const lanczos = z => { z -= 1; let x = LZ[0]; for (let i = 1; i < 9; i++) x += LZ[i] / (z + i); return { t: z + 7.5, x, z } }
function gamma(z) {
  if (z <= 0 && Number.isInteger(z)) throw oops(NAN)
  if (z < 0.5) { const s = Math.sin(Math.PI * z), g = gamma(1 - z); return div(Q(1n), mul(fl(s / Math.PI, 14), g)) } /* Γ(z) = π ÷ (sin πz · Γ(1−z)) */
  const { t, x, z: w } = lanczos(z)
  if (z < 170) { const h = t ** ((w + 0.5) / 2); return fl(Math.sqrt(2 * Math.PI) * h * Math.exp(-t) * h * x, 14) } /* Lanczos promises 14 digits, so 14 are kept */
  return pow10f((0.5 * Math.log(2 * Math.PI) + (w + 0.5) * Math.log(t) - t + Math.log(x)) / Math.LN10)
}
// pi and e to 75 digits (more than enough: 32 are shown)
const PI = dec('3.14159265358979323846264338327950288419716939937510582097494459230781640628620899', 75)
const E = dec('2.71828182845904523536028747135266249775724709369995957496696762772407663035354759', 75)
const HALFPI = div(PI, Q(2n)), TWOPI = mul(PI, Q(2n))
// ---- sin, log and the rest, worked out to 60 digits with whole numbers ("fixed point": a BigInt x stands for x ÷ 10^60), and 40 kept.
// Every one is a series that shrinks fast once its number is made small first (an angle brought to −π..π, a logarithm's number to near 1).
const F = T(60), fix = r => r.n * F / r.d, fmul = (a, b) => a * b / F, fdiv = (a, b) => a * F / b, fsqrt = y => iroot(y * F, 2n)
const LN2 = dec('0.693147180559945309417232121458176568075500134360255254120680009493393621969694715605863326996418687542', 90)
const LN10 = dec('2.302585092994045684017991454684364207601101488628772976033327900967572609677352480235997205089598298341967784042286', 90)
const kept = a => Math.min(a.p, 40)
function fsin(x) { const x2 = fmul(x, x); let t = x, s = x; for (let k = 1n; t !== 0n; k++) { t = -fmul(t, x2) / ((2n * k) * (2n * k + 1n)); s += t } return s }
function fcos(x) { const x2 = fmul(x, x); let t = F, s = F; for (let k = 1n; t !== 0n; k++) { t = -fmul(t, x2) / ((2n * k - 1n) * (2n * k)); s += t } return s }
// atan: past 1 it is a right angle less atan(1/x); halved (atan x = 2 atan(x ÷ (1 + √(1+x²)))) until under ¼, then its series
function fatan(x) {
  const neg = x < 0n; if (neg) x = -x
  let inv = false, times = 1n; if (x > F) { x = fdiv(F, x); inv = true }
  while (x > F / 4n) { x = fdiv(x, F + fsqrt(F + fmul(x, x))); times *= 2n }
  const x2 = fmul(x, x); let t = x, s = x; for (let k = 1n; t !== 0n; k++) { t = -fmul(t, x2); s += t / (2n * k + 1n) }
  let r = s * times; if (inv) r = fix(HALFPI) - r; return neg ? -r : r
}
// ln: the number is a power of two times something between ½ and 2 (m); ln m = 2·atanh((m−1)/(m+1)), whose series is quick
function lnFix(a) {
  const k = BigInt(a.n.toString(2).length - a.d.toString(2).length), m = fix(k >= 0n ? Q(a.n, a.d * 2n ** k) : Q(a.n * 2n ** -k, a.d))
  const z = fdiv(m - F, m + F), z2 = fmul(z, z); let t = z, s = z; for (let i = 3n; t !== 0n; i += 2n) { t = fmul(t, z2); s += t / i }
  return 2n * s + k * fix(LN2)
}
// sin, cos, tan: whole quarter turns come out exactly (sin 180° is 0, cos 90° is 0, tan 90° "Not defined")
function trig(f, a, o) {
  let q = null, r
  if (o.angle === 'deg') { const t = modQ(a, Q(360n)), u = div(t, Q(90n)); if (isInt(u)) q = Number(u.n); r = div(mul(t, PI), Q(180n)) }
  else { if (mag(a) > 40) throw oops(WIDE); const u = div(a, HALFPI), k = roundQ(u), off = sub(u, Q(k)); if (off.n === 0n || mag(off) < -30) q = Number(((k % 4n) + 4n) % 4n); r = modQ(a, TWOPI) }
  if (q !== null) { const sn = [0n, 1n, 0n, -1n][q], c = [1n, 0n, -1n, 0n][q]; if (f === 'sin') return Q(sn); if (f === 'cos') return Q(c); if (c === 0n) throw oops(UNDEF); return Q(sn * c) }
  let x = fix(r); if (x > fix(PI)) x -= fix(TWOPI) /* into −π..π, where the series is quickest */
  const sn = fsin(x), c = fcos(x)
  if (f === 'sin') return Q(sn, F, kept(a)); if (f === 'cos') return Q(c, F, kept(a)); if (c === 0n) throw oops(UNDEF); return Q(fdiv(sn, c), F, kept(a))
}
// the angles that come out neatly, as fractions of pi (so in radians sin(sin⁻¹ 1) is exactly 1 again)
const NEAT = { asin: { '0/1': [0n, 1n], '1/1': [1n, 2n], '-1/1': [-1n, 2n], '1/2': [1n, 6n], '-1/2': [-1n, 6n] }, acos: { '1/1': [0n, 1n], '-1/1': [1n, 1n], '0/1': [1n, 2n], '1/2': [1n, 3n], '-1/2': [2n, 3n] }, atan: { '0/1': [0n, 1n], '1/1': [1n, 4n], '-1/1': [-1n, 4n] } }
function atrig(f, a, o) {
  if (f !== 'atan' && ab(a.n) > a.d) throw oops(NAN)
  const neat = NEAT[f][a.n + '/' + a.d]; if (neat) return o.angle === 'deg' ? Q(neat[0] * 180n, neat[1]) : mul(PI, Q(neat[0], neat[1]))
  const x = fix(a); let r
  if (f === 'atan') r = fatan(x)
  else { const rest = F - fmul(x, x), as = rest <= 0n ? (x < 0n ? -fix(HALFPI) : fix(HALFPI)) : fatan(fdiv(x, fsqrt(rest))); r = f === 'asin' ? as : fix(HALFPI) - as }
  return Q(o.angle === 'deg' ? fdiv(r * 180n, fix(PI)) : r, F, kept(a))
}
const tens = s => /^10*$/.test(s)
function log10Q(a) { if (a.n <= 0n) throw oops(NAN); if (a.d === 1n && tens(a.n.toString())) return Q(BigInt(dl(a.n) - 1)); if (a.n === 1n && tens(a.d.toString())) return Q(BigInt(1 - dl(a.d))); return Q(fdiv(lnFix(a), fix(LN10)), F, kept(a)) }
function lnQ(a) { if (a.n <= 0n) throw oops(NAN); if (a.n === a.d) return Q(0n); return Q(lnFix(a), F, kept(a)) }
// e^x: x is whole halvings of two (k) plus a little (r); e^r by its series, then doubled k times exactly
function expQ(a) {
  if (a.n === 0n) return Q(1n)
  const L = toF(a) / Math.LN10; if (L > MAXE) throw oops(BIG); if (L < -MAXE) return Q(0n, 1n, 15)
  const k = roundQ(div(a, LN2)), r = fix(sub(a, mul(Q(k), LN2))); let t = F, s = F; for (let i = 1n; t !== 0n; i++) { t = fmul(t, r) / i; s += t }
  const e = Q(s, F, kept(a)); return k >= 0n ? mul(e, Q(2n ** k)) : div(e, Q(2n ** -k))
}
// sinh, cosh, tanh: by their own series when small (no cancelling), from e^x when not
function hyper(f, a) {
  if (f === 'tanh' && ab(a.n) > 100n * a.d) return Q(a.n < 0n ? -1n : 1n, 1n, 40)
  if (ab(a.n) < a.d) { const x = fix(a), x2 = fmul(x, x); let ts = x, sh = x, tc = F, ch = F; for (let k = 1n; ts !== 0n || tc !== 0n; k++) { tc = fmul(tc, x2) / ((2n * k - 1n) * (2n * k)); ch += tc; ts = fmul(ts, x2) / ((2n * k) * (2n * k + 1n)); sh += ts } return Q(f === 'sinh' ? sh : f === 'cosh' ? ch : fdiv(sh, ch), F, kept(a)) }
  const e = expQ(a), ei = div(Q(1n), e); return f === 'sinh' ? div(sub(e, ei), Q(2n)) : f === 'cosh' ? div(add(e, ei), Q(2n)) : div(sub(e, ei), add(e, ei))
}

// ---- programmer mode: 64-bit whole numbers, as a computer keeps them (they wrap round: the biggest plus one is the most negative)
const W = x => BigInt.asIntN(64, x)
const shift = (a, n) => n >= 64n ? 0n : n <= -64n ? (a < 0n ? -1n : 0n) : n >= 0n ? W(a << n) : a >> -n
function pbin(op, a, b) {
  switch (op) {
    case '+': return W(a + b); case '-': return W(a - b); case '*': return W(a * b)
    case '/': if (!b) throw oops(ZERO); return W(a / b)
    case 'mod': if (!b) throw oops(ZERO); return W(a % b)
    case 'and': return a & b; case 'or': return a | b; case 'xor': return a ^ b
    case '<<': return shift(a, b); case '>>': return shift(a, -b)
  }
  throw oops(NAN)
}
const digitsOf = { 2: /^[01]*$/, 8: /^[0-7]*$/, 10: /^[0-9]*$/, 16: /^[0-9a-f]*$/i }
const pre = { 2: '0b', 8: '0o', 10: '', 16: '0x' }
const unsigned = (body, b) => body ? BigInt(pre[b] + body) : 0n
function parseBase(s, b) { const neg = s.startsWith('-'), body = s.replace(/^-/, ''); if (!digitsOf[b].test(body)) throw oops(NAN); const v = unsigned(body, b); return W(neg ? -v : v) }

// ---- reading a sum. Tokens (the state machine below makes the same ones as it goes, so both read alike):
//   {t:'num', s?, v?}  a number: s as typed (in programmer mode, in the base it was typed in), v its value when it is a worked-out one
//   {t:'op', v}        + - * / ^ mod yroot and or xor << >> (and 'not' or '-' alone before a number, in typed text)
//   {t:'fn', v}        a function with its opening bracket: sqrt cbrt sin cos tan asin acos atan sinh cosh tanh log ln exp p10 abs neg recip not
//   {t:'('} {t:')'}    brackets
//   {t:'post', v}      after a number: sq (²) cube (³) fact (!) pct (%)
//   {t:'const', v}     pi or e
const FNW = [['sin⁻¹', 'asin'], ['cos⁻¹', 'acos'], ['tan⁻¹', 'atan'], ['arcsin', 'asin'], ['arccos', 'acos'], ['arctan', 'atan'], ['asin', 'asin'], ['acos', 'acos'], ['atan', 'atan'], ['sinh', 'sinh'], ['cosh', 'cosh'], ['tanh', 'tanh'], ['sin', 'sin'], ['cos', 'cos'], ['tan', 'tan'], ['log', 'log'], ['ln', 'ln'], ['sqrt', 'sqrt'], ['cbrt', 'cbrt'], ['abs', 'abs'], ['exp', 'exp'], ['negate', 'neg'], ['√', 'sqrt'], ['∛', 'cbrt']]
const OPW = [['yroot', 'yroot'], ['mod', 'mod'], ['xor', 'xor'], ['and', 'and'], ['or', 'or'], ['<<', '<<'], ['>>', '>>']]
const SYM = { '+': ['op', '+'], '-': ['op', '-'], '−': ['op', '-'], '–': ['op', '-'], '*': ['op', '*'], '×': ['op', '*'], '·': ['op', '*'], x: ['op', '*'], X: ['op', '*'], '/': ['op', '/'], '÷': ['op', '/'], '^': ['op', '^'], '&': ['op', 'and'], '|': ['op', 'or'], '~': ['op', 'not'], '%': ['post', 'pct'], '!': ['post', 'fact'], '²': ['post', 'sq'], '³': ['post', 'cube'], '(': ['('], '[': ['('], ')': [')'], ']': [')'], 'π': ['const', 'pi'] }
function lex(text, o) {
  const out = [], s = String(text); let i = 0, auto = 0
  const push = t => { out.push(t); if ((t.t === 'num' || t.t === 'const') && auto) for (; auto; auto--) out.push({ t: ')' }) } /* "√9" and "sin 30" close their own bracket */
  while (i < s.length) {
    if (/\s/.test(s[i])) { i++; continue }
    const rest = s.slice(i), low = rest.toLowerCase(); let m
    if (o.prog && (m = /^(0x[0-9a-f]+|0b[01]+|0o[0-7]+)/i.exec(rest))) { push({ t: 'num', v: W(BigInt(m[1].toLowerCase())) }); i += m[1].length; continue }
    const ow = OPW.find(([w]) => low.startsWith(w)); if (ow) { out.push({ t: 'op', v: ow[1] }); i += ow[0].length; continue }
    if (o.prog && low.startsWith('not')) { i += 3; const b = /^\s*\(/.exec(s.slice(i)); if (b) { i += b[0].length; out.push({ t: 'fn', v: 'not' }) } else out.push({ t: 'op', v: 'not' }); continue }
    const fw = !o.prog && FNW.find(([w]) => low.startsWith(w))
    if (fw) { i += fw[0].length; const b = /^\s*\(/.exec(s.slice(i)); if (b) i += b[0].length; else auto++; out.push({ t: 'fn', v: fw[1] }); continue }
    if (o.prog) { if ((m = /^[0-9a-f]+/i.exec(rest))) { if (!digitsOf[o.base].test(m[0])) throw oops(NAN); push({ t: 'num', s: m[0].toUpperCase() }); i += m[0].length; continue } }
    else if ((m = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?/i.exec(rest))) { push({ t: 'num', s: m[0].replace(',', '.') }); i += m[0].length; continue }
    if (!o.prog && low.startsWith('pi')) { push({ t: 'const', v: 'pi' }); i += 2; continue }
    if (!o.prog && s[i] === 'e') { push({ t: 'const', v: 'e' }); i++; continue }
    const y = SYM[s[i]]; if (!y || (o.prog && (y[0] === 'const' || (y[0] === 'post' && y[1] !== 'pct')))) throw oops(NAN)
    let t = y[0] === 'op' || y[0] === 'post' || y[0] === 'const' ? { t: y[0], v: y[1] } : { t: y[0] }
    if (o.prog && s[i] === '^') t = { t: 'op', v: 'xor' }; if (o.prog && s[i] === '%') t = { t: 'op', v: 'mod' } /* as in Windows' own programmer mode */
    i++; if (t.t === 'const') push(t); else out.push(t)
  }
  return out
}
// the order sums are done in: brackets, then ² ! %, then powers, then × ÷ mod, then + −. Programmer mode, like C: × ÷ mod, + −, shifts, AND, XOR, OR
function parse(toks, prog) {
  let i = 0
  const peek = () => toks[i], is = (t, ...v) => t?.t === 'op' && v.includes(t.v)
  const starts = t => t && (t.t === 'num' || t.t === 'const' || t.t === 'fn' || t.t === '(') /* "2π" and "2(3)" are times */
  const lvl = (next, ...ops) => () => { let a = next(); while (is(peek(), ...ops)) { const op = toks[i++].v; a = { k: 'bin', op, a, b: next() } } return a }
  function group(f) { const a = top(); if (peek()?.t === ')') i++; else if (i < toks.length) throw oops(PART); return f ? { k: 'fn', f, a } : { k: 'grp', a } } /* a bracket left open at the end closes itself */
  function primary() {
    const t = toks[i++]; if (!t) throw oops(PART)
    if (t.t === 'num') return signOnly(t) ? { k: 'neg', a: prog ? unary() : power() } : { k: 'num', t } /* a minus typed before its number */
    if (t.t === 'const') return { k: 'const', v: t.v }
    if (t.t === 'fn' || t.t === '(') return group(t.t === 'fn' ? t.v : null)
    throw oops(t.t === ')' && toks[i - 2]?.t !== '(' && toks[i - 2]?.t !== 'fn' ? PAIRS : PART) /* "()" is unfinished; a stray ")" is a bracket too many */
  }
  function postfix() { let a = primary(); while (peek()?.t === 'post') a = { k: 'post', f: toks[i++].v, a }; return a }
  function power() { const a = postfix(); if (!prog && is(peek(), '^', 'yroot')) { const op = toks[i++].v; return { k: 'bin', op, a, b: unary() } } return a }
  function unary() { const t = peek(); if (is(t, '-', '+')) { i++; const a = unary(); return t.v === '-' ? { k: 'neg', a } : a } if (is(t, 'not')) { i++; return { k: 'fn', f: 'not', a: unary() } } return power() }
  function mul() { let a = unary(); for (;;) { const t = peek(); if (is(t, '*', '/', 'mod')) { i++; a = { k: 'bin', op: t.v, a, b: unary() } } else if (starts(t)) a = { k: 'bin', op: '*', a, b: unary() }; else return a } }
  const add = lvl(mul, '+', '-'), shifts = lvl(add, '<<', '>>'), and = lvl(shifts, 'and'), xor = lvl(and, 'xor'), or = lvl(xor, 'or'), top = prog ? or : add
  if (!toks.length) throw oops(PART)
  const ast = top(); if (i < toks.length) throw oops(toks[i].t === ')' ? PAIRS : PART); return ast
}
// working a read sum out. Percent as Windows does it: a + b% is a + (a × b ÷ 100), a × b% is a × b ÷ 100, b% alone is b ÷ 100
function run(ast, o) {
  const num = t => { if (signOnly(t)) return o.prog ? 0n : Q(0n); if (t.v !== undefined) return o.prog ? (typeof t.v === 'bigint' ? t.v : W(truncQ(t.v))) : (typeof t.v === 'bigint' ? Q(t.v) : t.v); return o.prog ? parseBase(t.s, o.base) : dec(t.s === '' || t.s === '-' ? '0' : t.s) }
  const ev = n => {
    switch (n.k) {
      case 'num': return num(n.t)
      case 'const': if (o.prog) throw oops(NAN); return n.v === 'pi' ? PI : E
      case 'grp': return ev(n.a)
      case 'neg': return o.prog ? W(-ev(n.a)) : neg(ev(n.a))
      case 'fn': return o.prog ? pfn(n.f, ev(n.a)) : sfn(n.f, ev(n.a), o)
      case 'post': if (o.prog) throw oops(NAN); return spost(n.f, ev(n.a))
      case 'bin': {
        const a = ev(n.a); if (o.prog) return pbin(n.op, a, ev(n.b))
        if ((n.op === '+' || n.op === '-') && n.b.k === 'post' && n.b.f === 'pct') { const b = div(mul(a, ev(n.b.a)), Q(100n)); return n.op === '+' ? add(a, b) : sub(a, b) }
        return sbin(n.op, a, ev(n.b))
      }
    }
    throw oops(NAN)
  }
  return ev(ast)
}
function sbin(op, a, b) { switch (op) { case '+': return add(a, b); case '-': return sub(a, b); case '*': return mul(a, b); case '/': return div(a, b); case '^': return pow(a, b); case 'yroot': return yroot(a, b); case 'mod': return modT(a, b) } throw oops(NAN) }
function sfn(f, a, o) {
  switch (f) {
    case 'sqrt': return sqrtQ(a); case 'cbrt': return root(a, 3n)
    case 'sin': case 'cos': case 'tan': return trig(f, a, o)
    case 'asin': case 'acos': case 'atan': return atrig(f, a, o)
    case 'sinh': case 'cosh': case 'tanh': return hyper(f, a)
    case 'log': return log10Q(a); case 'ln': return lnQ(a); case 'exp': return expQ(a)
    case 'p10': return isInt(a) ? ipow(Q(10n), a.n) : powf(Q(10n), a)
    case 'abs': return a.n < 0n ? neg(a) : a; case 'neg': return neg(a); case 'recip': return div(Q(1n), a)
  }
  throw oops(NAN)
}
function spost(f, a) { switch (f) { case 'sq': return mul(a, a); case 'cube': return mul(mul(a, a), a); case 'fact': return fact(a); case 'pct': return div(a, Q(100n)) } throw oops(NAN) }
function pfn(f, a) { if (f === 'not') return W(~a); if (f === 'neg') return W(-a); throw oops(NAN) }

// ---- writing numbers out. plain: '-1234.5', up to 32 digits ('0.33333333333333333333333333333333'), then '1.2345e+40' past them
function parts(r, N = SHOW) {
  const s = sig(r, Math.min(N, r.p))
  if (s.ds === '0') return { neg: false, int: '0', frac: '', exp: null }
  if (s.e >= N || s.e < -10) return { neg: s.neg, int: s.ds[0], frac: s.ds.slice(1), exp: s.e }
  if (s.e >= 0) return { neg: s.neg, int: s.ds.slice(0, s.e + 1).padEnd(s.e + 1, '0'), frac: s.ds.slice(s.e + 1), exp: null }
  return { neg: s.neg, int: '0', frac: '0'.repeat(-s.e - 1) + s.ds, exp: null }
}
const expo = e => e === null ? '' : 'e' + (e < 0 ? '-' : '+') + Math.abs(e)
const plain = r => { const p = parts(r); return (p.neg ? '-' : '') + p.int + (p.frac ? '.' + p.frac : '') + expo(p.exp) }
// the person's own marks between thousands and before decimals (Intl: 1,234.5 in the US, 1.234,5 in Germany, 1 234,5 in France)
const NF = new Map()
function seps(loc) {
  const k = loc || ''; let v = NF.get(k)
  if (!v) { let nf; try { nf = new Intl.NumberFormat(loc || undefined, { numberingSystem: 'latn' }) } catch { nf = new Intl.NumberFormat('en-US') } const ps = nf.formatToParts(1234567.5); v = { nf, group: ps.find(p => p.type === 'group')?.value ?? '', decimal: ps.find(p => p.type === 'decimal')?.value ?? '.' }; NF.set(k, v) }
  return v
}
const groupInt = (ds, loc) => seps(loc).nf.format(BigInt(ds))
function shown(r, loc) { const p = parts(r); return (p.neg ? '-' : '') + groupInt(p.int, loc) + (p.frac ? seps(loc).decimal + p.frac : '') + expo(p.exp) }
// programmer mode: decimal with the person's marks; hex, octal and binary as the computer holds them (negatives as two's complement), in fours or threes
const SPLIT = { 16: 4, 8: 3, 2: 4 }
const spaced = (s, b) => s.replace(new RegExp(`\\B(?=(?:.{${SPLIT[b]}})+$)`, 'g'), ' ')
function inBase(v, b, loc, grouped = true) {
  if (b === 10) return grouped ? (v < 0n ? '-' : '') + groupInt(ab(v).toString(), loc) : v.toString()
  const s = BigInt.asUintN(64, v).toString(b).toUpperCase(); return grouped ? spaced(s, b) : s
}
const typedIn = (s, b, loc) => { const n = s.startsWith('-'), body = s.replace(/^-/, ''); return (n ? '-' : '') + (!body ? '' : b === 10 ? groupInt(body, loc) : spaced(body, b)) }
// a number as it is being typed, with the person's marks but keeping what is typed ('12.' stays '12.', '0.50' stays '0.50')
function typedStd(s, loc) { if (/e/i.test(s)) return s; const n = s.startsWith('-'), body = s.replace(/^-/, ''); if (!body) return n ? '-' : ''; const [i, f] = body.split('.'); return (n ? '-' : '') + groupInt(i || '0', loc) + (body.includes('.') ? seps(loc).decimal + f : '') }

// ---- the keys, as a state machine with no screen: press(state, key) gives the next state, view(state) what is on show
const SAY_OP = { '+': ' + ', '-': ' − ', '*': ' × ', '/': ' ÷ ', '^': '^', mod: ' mod ', yroot: ' yroot ', and: ' AND ', or: ' OR ', xor: ' XOR ', '<<': ' << ', '>>': ' >> ', not: 'NOT ' }
const SAY_FN = { sqrt: '√(', cbrt: '∛(', sin: 'sin(', cos: 'cos(', tan: 'tan(', asin: 'sin⁻¹(', acos: 'cos⁻¹(', atan: 'tan⁻¹(', sinh: 'sinh(', cosh: 'cosh(', tanh: 'tanh(', log: 'log(', ln: 'ln(', exp: 'e^(', p10: '10^(', abs: 'abs(', neg: '−(', recip: '1/(', not: 'NOT(' }
const SAY_POST = { sq: '²', cube: '³', fact: '!', pct: '%' }
const ALIAS = { '×': '*', '÷': '/', '−': '-', '–': '-', backspace: 'back', Backspace: 'back', '⌫': 'back', Delete: 'CE', Enter: '=', '±': 'neg', '+/-': 'neg', '+/−': 'neg', negate: 'neg', '1/x': 'recip', 'x^2': 'sq', 'x²': 'sq', 'x^3': 'cube', 'x³': 'cube', 'x^y': '^', 'n!': 'fact', '!': 'fact', 'π': 'pi', '√': 'sqrt', '∛': 'cbrt', ',': '.', AND: 'and', OR: 'or', XOR: 'xor', NOT: 'not', MOD: 'mod', '10^x': 'p10', 'e^x': 'exp', '|x|': 'abs', 'M−': 'M-' }
const FNK = ['sqrt', 'cbrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'p10', 'abs', 'recip']
const SKEYS = new Set(['=', 'C', 'CE', 'back', 'MC', 'MR', 'M+', 'M-', 'MS', '.', '+', '-', '*', '/', '^', 'mod', 'yroot', '(', ')', 'neg', 'sq', 'cube', 'fact', '%', 'pi', 'e', ...FNK])
const PKEYS = new Set(['=', 'C', 'CE', 'back', 'MC', 'MR', 'M+', 'M-', 'MS', '+', '-', '*', '/', 'mod', 'and', 'or', 'xor', 'not', '<<', '>>', '(', ')', 'neg'])
const BINS = new Set(['+', '-', '*', '/', '^', 'mod', 'yroot', 'and', 'or', 'xor', '<<', '>>'])
const OK_ENTRY = x => x && typeof x.e === 'string' && typeof x.r === 'string' && typeof x.v === 'string'
const pack = v => typeof v === 'bigint' ? 'i' + v : 'q' + v.n + '/' + v.d + (v.p < Infinity ? '~' + v.p : '')
function unpack(s) { if (typeof s !== 'string') return null; let m; try { if ((m = /^i(-?\d+)$/.exec(s))) return BigInt(m[1]); if ((m = /^f(-?\d(?:\.\d+)?e[+-]?\d+)~(\d+)$/.exec(s))) return dec(m[1], +m[2]); if ((m = /^q(-?\d+)\/(\d+)(?:~(\d+))?$/.exec(s))) return Q(BigInt(m[1]), BigInt(m[2]), m[3] ? +m[3] : Infinity) } catch {} return null }
const keepable = v => { const s = pack(v); if (s.length <= 240) return s; const g = sig(v, 40); return `f${g.neg ? '-' : ''}${g.ds[0]}${g.ds.length > 1 ? '.' + g.ds.slice(1) : ''}e${g.e}~40` } /* 3000! is kept as its first 40 digits, not digit by digit */
const conv = (v, prog) => prog ? (typeof v === 'bigint' ? v : W(truncQ(v))) : (typeof v === 'bigint' ? Q(v) : v)
const isZero = v => typeof v === 'bigint' ? v === 0n : v.n === 0n
const opts = st => ({ angle: st.angle, prog: st.mode === 'programmer', base: st.base })

function start(o = {}) {
  return { mode: MODES.includes(o.mode) ? o.mode : 'standard', angle: o.angle === 'rad' ? 'rad' : 'deg', base: [2, 8, 10, 16].includes(+o.base) ? +o.base : 10, toks: [], fresh: false, top: '', err: null, last: null,
    hist: Array.isArray(o.history) ? o.history.filter(OK_ENTRY).slice(-50) : [], mem: unpack(o.memory), loc: o.locale }
}
const typedTok = t => t?.t === 'num' && t.s !== undefined
const signOnly = t => typedTok(t) && (t.s === '-' || t.s === '')
// does a token finish a number (so a key after it carries on from it)?
const done = t => !!t && ((t.t === 'num' && !signOnly(t)) || t.t === 'const' || t.t === ')' || t.t === 'post')
const opens = toks => toks.reduce((n, t) => n + (t.t === '(' || t.t === 'fn' ? 1 : t.t === ')' ? -1 : 0), 0)
// where the last finished number (or bracket, or function) starts, so √ or x² can be put round it
function span(toks) {
  let i = toks.length - 1; while (i >= 0 && toks[i].t === 'post') i--
  if (i < 0) return -1; if (toks[i].t === 'num' || toks[i].t === 'const') return i; if (toks[i].t !== ')') return -1
  for (let d = 0; i >= 0; i--) { const x = toks[i]; if (x.t === ')') d++; else if ((x.t === '(' || x.t === 'fn') && --d === 0) return i }
  return -1
}
// the sum as it stands, finished off: an operator left hanging is dropped and open brackets closed
function finish(toks) {
  const t = toks.slice()
  while (t.length) { const x = t.at(-1); if (x.t === 'op' || x.t === '(' || x.t === 'fn' || signOnly(x)) t.pop(); else break }
  for (let n = opens(t); n > 0; n--) t.push({ t: ')' })
  return t
}
const quiet = st => { const t = finish(st.toks); if (!t.length) return null; try { return run(parse(t, st.mode === 'programmer'), opts(st)) } catch { return null } } /* the live answer: nothing when it can't be worked out yet */
const current = st => st.err ? null : st.fresh ? st.toks[0]?.v ?? null : quiet(st)
const showV = (v, st) => st.mode === 'programmer' ? inBase(conv(v, true), st.base, st.loc) : shown(conv(v, false), st.loc)
const showTok = (t, st) => !typedTok(t) ? showV(t.v, st) : st.mode === 'programmer' ? typedIn(t.s, st.base, st.loc) : typedStd(t.s, st.loc)
const render = (toks, st) => toks.map(t => t.t === 'num' ? showTok(t, st) : t.t === 'op' ? SAY_OP[t.v] : t.t === 'fn' ? SAY_FN[t.v] : t.t === 'post' ? SAY_POST[t.v] : t.t === 'const' ? (t.v === 'pi' ? 'π' : 'e') : t.t).join('').replace(/\s+/g, ' ').trim()
function fits(s, st) {
  if (st.mode !== 'programmer') return s.replace(/[-.]/g, '').replace(/^0+/, '').length <= SHOW
  const n = s.startsWith('-'), body = s.replace(/^-/, ''); if (!body) return true
  const v = unsigned(body, st.base); return st.base === 10 ? v <= (n ? 2n ** 63n : 2n ** 63n - 1n) : v < 2n ** 64n
}
const mkNum = (s, st) => st.mode === 'programmer' ? { t: 'num', s, v: parseBase(s, st.base) } : { t: 'num', s }
const begin = st => { st.toks = []; st.fresh = false; st.top = ''; st.last = null }
const goOn = st => { if (st.fresh) { st.fresh = false; st.top = ''; st.last = null } } /* carry on from the answer */
const OP = v => ({ t: 'op', v })
// put a worked-out value where the number being typed goes (memory recall, pasting a number)
function put(st, v) {
  if (st.fresh) begin(st)
  if (st.toks.at(-1)?.t === 'num') st.toks.pop()
  if (done(st.toks.at(-1))) st.toks.push(OP('*'))
  st.toks.push({ t: 'num', v }); return st
}
function digit(st, ch) {
  const prog = st.mode === 'programmer'
  if (prog && parseInt(ch, 16) >= st.base) return false
  if (st.fresh) begin(st)
  let t = st.toks.at(-1)
  if (t?.t === 'num' && !typedTok(t)) { st.toks.pop(); t = st.toks.at(-1) } /* a worked-out number is replaced, not added to */
  if (typedTok(t)) { const s = (t.s + ch).replace(/^(-?)0+(?=[0-9A-F])/, '$1'); if (!fits(s, st)) return false; st.toks[st.toks.length - 1] = mkNum(s, st); return st }
  if (done(t)) st.toks.push(OP('*'))
  st.toks.push(mkNum(ch, st)); return st
}
function point(st) {
  if (st.mode === 'programmer') return false
  if (st.fresh) begin(st)
  let t = st.toks.at(-1)
  if (t?.t === 'num' && !typedTok(t)) { st.toks.pop(); t = st.toks.at(-1) }
  if (typedTok(t)) { if (t.s.includes('.') || /e/i.test(t.s)) return false; st.toks[st.toks.length - 1] = mkNum((t.s === '' || t.s === '-' ? t.s + '0' : t.s) + '.', st); return st }
  if (done(t)) st.toks.push(OP('*'))
  st.toks.push(mkNum('0.', st)); return st
}
function op(st, k) {
  goOn(st); const t = st.toks.at(-1)
  if (!t) { if (k === '-') st.toks.push(mkNum('-', st)); else st.toks.push(mkNum('0', st), OP(k)); return st } /* a sum can start with a minus; any other operator starts from 0 */
  if (signOnly(t)) { if (k === '+') { st.toks.pop(); return st } return false }
  if (t.t === 'op') { if (k === '-' && t.v !== '+' && t.v !== '-') { st.toks.push(mkNum('-', st)); return st } st.toks[st.toks.length - 1] = OP(k); return st } /* a second operator takes the first's place, but "× −" is times a negative */
  if (t.t === '(' || t.t === 'fn') { if (k === '-') { st.toks.push(mkNum('-', st)); return st } return false }
  st.toks.push(OP(k)); return st
}
function fnKey(st, f, typed) {
  goOn(st); const t = st.toks.at(-1)
  if (!typed && done(t)) { const i = span(st.toks); st.toks.splice(i, 0, { t: 'fn', v: f }); st.toks.push({ t: ')' }); return st } /* a key goes round the number before it: 9 √ is √(9) */
  if (done(t)) st.toks.push(OP('*')) /* typed text reads left to right: "2sin30" is 2 × sin(30) */
  st.toks.push({ t: 'fn', v: f }); return st
}
function negate(st) {
  goOn(st); const t = st.toks.at(-1)
  if (t?.t === 'num' && !typedTok(t)) { st.toks[st.toks.length - 1] = { t: 'num', v: st.mode === 'programmer' ? W(-conv(t.v, true)) : neg(conv(t.v, false)) }; return st }
  if (typedTok(t)) { const s = t.s.startsWith('-') ? t.s.slice(1) : '-' + t.s; if (s === '') st.toks.pop(); else st.toks[st.toks.length - 1] = mkNum(s, st); return st }
  if (done(t)) return fnKey(st, 'neg')
  st.toks.push(mkNum('-', st)); return st
}
function equals(st) {
  const prog = st.mode === 'programmer'; let toks
  if (st.fresh) { if (!st.last) return false; toks = [st.toks[0], OP(st.last.op), ...st.last.b] } /* = again does the last step again: 2 + 3 = = is 8 */
  else { toks = finish(st.toks); if (!toks.length) return false }
  const e = render(toks, st) + ' ='
  let v; try { v = run(parse(toks, prog), opts(st)) } catch (x) { st.err = msgOf(x); st.top = e; st.toks = []; st.fresh = false; st.last = null; return st }
  if (toks.length > 1) st.hist = [...st.hist, { e: e.slice(0, 400), r: showV(v, st), v: keepable(v), m: st.mode }].slice(-50)
  st.last = st.fresh ? st.last : again(toks); st.toks = [{ t: 'num', v }]; st.fresh = true; st.top = e
  return st
}
function again(toks) { let d = 0, at = -1, n = 0; toks.forEach((t, i) => { if (t.t === '(' || t.t === 'fn') d++; else if (t.t === ')') d--; else if (t.t === 'op' && !d) { n++; at = i } }); return n === 1 && at > 0 ? { op: toks[at].v, b: toks.slice(at + 1) } : null }
function memKey(st, k) {
  const prog = st.mode === 'programmer'
  if (k === 'MC') { if (st.mem == null) return false; st.mem = null; return st }
  if (k === 'MR') { if (st.mem == null) return false; return put(st, conv(st.mem, prog)) }
  const v = current(st); if (v == null) return false
  if (k === 'MS') { st.mem = v; return st }
  const m = conv(st.mem ?? 0n, prog)
  st.mem = prog ? W(k === 'M+' ? m + v : m - v) : k === 'M+' ? add(m, v) : sub(m, v); return st
}
function clearEntry(st) {
  if (st.fresh) { begin(st); return st }
  const t = st.toks.at(-1); if (!t) return false
  if (t.t === 'num') { st.toks.pop(); return st }
  if (done(t)) { const i = span(st.toks); if (i >= 0) { st.toks.splice(i); return st } }
  return false
}
function back(st) {
  if (st.fresh) return false
  const t = st.toks.at(-1); if (!t) return false
  if (typedTok(t) && t.s.length > 1) { st.toks[st.toks.length - 1] = mkNum(t.s.slice(0, -1), st); return st }
  st.toks.pop(); return st
}
function press(st0, key) {
  let k = ALIAS[key] ?? key; const prog = st0.mode === 'programmer'
  if (prog && k === '^') k = 'xor'; if (prog && k === '%') k = 'mod'
  let ch = null
  if (/^[0-9]$/.test(k)) ch = k
  else if (prog && /^hex[A-F]$/.test(k)) ch = k[3]
  else if (prog && /^[ABDEFabcdef]$/.test(k)) ch = k.toUpperCase() /* hex digits: 'A'... or 'hexA'... ('C' alone is Clear) */
  if (ch && prog && parseInt(ch, 16) >= st0.base) return st0
  if (!ch && !(prog ? PKEYS : SKEYS).has(k)) return st0
  const st = { ...st0, toks: st0.toks.slice() }
  if (st.err) { begin(st); st.err = null; if (k === 'C' || k === 'CE' || k === 'back' || k === '=') return st } /* after an error the next key starts afresh */
  let r = false
  if (ch) r = digit(st, ch)
  else if (k === '.') r = point(st)
  else if (BINS.has(k)) r = op(st, k)
  else if (k === '(') { if (st.fresh) begin(st); if (done(st.toks.at(-1))) st.toks.push(OP('*')); st.toks.push({ t: '(' }); r = st }
  else if (k === ')') r = !st.fresh && opens(st.toks) > 0 && done(st.toks.at(-1)) ? (st.toks.push({ t: ')' }), st) : false
  else if (k === '=') r = equals(st)
  else if (k === 'C') { begin(st); r = st }
  else if (k === 'CE') r = clearEntry(st)
  else if (k === 'back') r = back(st)
  else if (k === 'neg') r = negate(st)
  else if (k === 'sq' || k === 'cube' || k === 'fact' || k === '%') { goOn(st); r = done(st.toks.at(-1)) ? (st.toks.push({ t: 'post', v: k === '%' ? 'pct' : k }), st) : false }
  else if (k === 'pi' || k === 'e') { if (st.fresh) begin(st); if (st.toks.at(-1)?.t === 'num' && !typedTok(st.toks.at(-1))) st.toks.pop(); if (done(st.toks.at(-1))) st.toks.push(OP('*')); st.toks.push({ t: 'const', v: k }); r = st }
  else if (k === 'not') r = fnKey(st, 'not')
  else if (FNK.includes(k)) r = fnKey(st, k)
  else if (k[0] === 'M') r = memKey(st, k)
  return r || (st0.err ? st : st0)
}
// typed or pasted text, read left to right as keys (functions as written: "sqrt 9" or "√(9)"); null when there is something in it that isn't maths
const WORDKEYS = [...FNW, ['pi', 'pi'], ['π', 'pi'], ['yroot', 'yroot'], ['mod', 'mod']]
const PWORDS = [['and', 'and'], ['xor', 'xor'], ['or', 'or'], ['not', 'not'], ['mod', 'mod'], ['<<', '<<'], ['>>', '>>']]
const CHARKEYS = { '+': '+', '-': '-', '*': '*', x: '*', X: '*', '·': '*', '/': '/', '^': '^', '%': '%', '!': 'fact', '²': 'sq', '³': 'cube', '(': '(', '[': '(', ')': ')', ']': ')', e: 'e' }
function tidyText(t, st) {
  const { group, decimal } = seps(st.loc)
  t = String(t).replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00d7\u2715\u2716]/g, '*').replace(/\u00f7/g, '/').replace(/=\s*$/, '')
  if (st.mode === 'programmer') return t.replace(/([0-9a-f])[\s\u00a0\u202f'’_](?=[0-9a-f]{3,4}(?![0-9a-z]))/gi, '$1').trim()
  t = t.replace(/(\d)[\s\u00a0\u202f'’_](?=\d{3}(?!\d))/g, '$1')
  if (group && group !== decimal && /^[.,]$/.test(group)) t = t.replace(new RegExp(`(\\d)\\${group}(?=\\d{3}(?!\\d))`, 'g'), '$1')
  if (decimal !== '.') t = t.split(decimal).join('.')
  return t.trim()
}
function typeText(st0, text) {
  const prog = st0.mode === 'programmer', s = tidyText(text, st0); if (!s) return null
  let st = st0
  // one number on its own takes the place of the number being typed
  const one = prog ? /^-?(0x[0-9a-f]+|0b[01]+|0o[0-7]+|[0-9a-f]+)$/i.exec(s) : /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.exec(s)
  if (one) {
    let v; try { v = run(parse(lex(s.replace(/^-/, ''), opts(st)), prog), opts(st)); if (s.startsWith('-')) v = prog ? W(-v) : neg(v) } catch { return null }
    st = { ...st, toks: st.toks.slice(), err: null }; if (st0.err) begin(st)
    const typed = prog ? /^-?[0-9a-f]+$/i.test(s) && fits(s.toUpperCase(), st) : !one[2] && fits(s, st)
    if (!typed) return put(st, v)
    if (st.fresh) begin(st); if (st.toks.at(-1)?.t === 'num') st.toks.pop(); if (done(st.toks.at(-1))) st.toks.push(OP('*'))
    st.toks.push(mkNum(s.toUpperCase().replace(/^(-?)0+(?=[0-9A-F])/, '$1'), st)); return st
  }
  if (st.err || (st.fresh && !/^[+\-*/^%!²³&|]|^(mod|yroot|and|or|xor|<<|>>)/i.test(s))) st = press({ ...st, err: null }, 'C') /* a new sum, unless it carries on from the answer */
  let i = 0, auto = 0
  const key = k => { st = press(st, k) }
  const closeAuto = () => { for (; auto; auto--) st = press(st, ')') }
  const fnWord = f => { st = fnTyped(st, f); const b = /^\s*\(/.exec(s.slice(i)); if (b) i += b[0].length; else auto++ }
  while (i < s.length) {
    if (/\s/.test(s[i])) { i++; continue }
    const rest = s.slice(i), low = rest.toLowerCase(); let m
    if (prog) {
      if ((m = /^(0x[0-9a-f]+|0b[01]+|0o[0-7]+)/i.exec(rest))) { st = put({ ...st, toks: st.toks.slice() }, W(BigInt(m[1].toLowerCase()))); i += m[1].length; closeAuto(); continue }
      const w = PWORDS.find(([x]) => low.startsWith(x)); if (w) { i += w[0].length; if (w[1] === 'not') fnWord('not'); else key(w[1]); continue }
      if ((m = /^[0-9a-f]+/i.exec(rest))) { if (!digitsOf[st.base].test(m[0])) return null; for (const c of m[0].toUpperCase()) key(/[A-F]/.test(c) ? 'hex' + c : c); i += m[0].length; closeAuto(); continue }
      const c = { '+': '+', '-': '-', '*': '*', x: '*', '/': '/', '%': 'mod', '^': 'xor', '&': 'and', '|': 'or', '~': 'not', '(': '(', ')': ')' }[s[i]]
      if (!c) return null; i++; if (c === 'not') fnWord('not'); else key(c); if (c === ')') closeAuto(); continue
    }
    if ((m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(rest))) { if (/e/i.test(m[0])) st = put({ ...st, toks: st.toks.slice() }, dec(m[0])); else for (const c of m[0]) key(c); i += m[0].length; closeAuto(); continue }
    const w = WORDKEYS.find(([x]) => low.startsWith(x))
    if (w) { i += w[0].length; if (FNK.includes(w[1]) || w[1] === 'neg') fnWord(w[1]); else { key(w[1]); if (w[1] === 'pi') closeAuto() } continue }
    const c = CHARKEYS[s[i]]; if (!c) return null
    key(c); i++; if (c === ')' || c === 'e') closeAuto()
  }
  closeAuto(); return st
}
function fnTyped(st0, f) { const st = { ...st0, toks: st0.toks.slice() }; if (st.fresh) begin(st); if (f === 'neg') { if (done(st.toks.at(-1))) st.toks.push(OP('*')); st.toks.push({ t: 'fn', v: 'neg' }); return st } return fnKey(st, f, true) || st0 }
// what is on show: the sum line, the big number (the answer, or the live answer as you type, or the number being typed), the bases
function view(st) {
  const prog = st.mode === 'programmer', v = current(st)
  let big, live = false
  if (st.err) big = st.err
  else if (st.fresh) big = showV(st.toks[0].v, st)
  else if (!st.toks.length) big = '0'
  else if (st.toks.length === 1 && st.toks[0].t === 'num') big = showTok(st.toks[0], st) || '-'
  else if (v !== null) { big = showV(v, st); live = true }
  else { const t = [...st.toks].reverse().find(x => x.t === 'num' && !signOnly(x)); big = t ? showTok(t, st) : '0' }
  const b = prog ? conv(v ?? 0n, true) : null
  return { top: st.fresh || st.err ? st.top : render(st.toks, st), big, live, err: !!st.err, value: v, mode: st.mode, base: st.base, angle: st.angle,
    bases: prog ? { 16: inBase(b, 16, st.loc), 10: inBase(b, 10, st.loc), 8: inBase(b, 8, st.loc), 2: inBase(b, 2, st.loc) } : null,
    copy: v === null ? '' : prog ? inBase(conv(v, true), st.base, st.loc, false) : plain(conv(v, false)).replace('.', seps(st.loc).decimal), memory: st.mem == null ? null : showV(st.mem, st) }
}
function setMode(st0, m) {
  if (!MODES.includes(m) || m === st0.mode) return st0
  if (m !== 'programmer' && st0.mode !== 'programmer') return { ...st0, mode: m } /* standard and scientific share a sum */
  const v = current(st0), st = { ...st0, mode: m, toks: [], fresh: false, top: '', err: null, last: null }
  if (v != null) { const w = conv(v, m === 'programmer'); if (!isZero(w)) { st.toks = [{ t: 'num', v: w }]; st.fresh = true } }
  return st
}
const setAngle = (st, a) => (a === 'deg' || a === 'rad') && a !== st.angle ? { ...st, angle: a } : st
function setBase(st0, b) {
  b = +b; if (![2, 8, 10, 16].includes(b) || b === st0.base) return st0
  const re = t => signOnly(t) ? t.s : (t.v < 0n ? '-' + (-t.v).toString(b) : t.v.toString(b)).toUpperCase()
  return { ...st0, base: b, toks: st0.toks.map(t => typedTok(t) && st0.mode === 'programmer' ? { ...t, s: re(t) } : t) }
}
function recall(st0, i) { const x = st0.hist[i], v = x && unpack(x.v); if (v == null) return st0; return { ...st0, toks: [{ t: 'num', v: conv(v, st0.mode === 'programmer') }], fresh: true, top: x.e, err: null, last: null } }
const clearHistory = st => ({ ...st, hist: [] })
// a sum written as text, worked out: { ok, value (plain: '0.3', '1.2345e+40', 'FF'), shown (with the person's marks), bases?, error }
function evaluate(text, o = {}) {
  const prog = o.mode === 'programmer', op = { angle: o.angle === 'rad' ? 'rad' : 'deg', prog, base: [2, 8, 10, 16].includes(+o.base) ? +o.base : 10 }
  try {
    const v = run(parse(lex(text, op), prog), op)
    if (prog) return { ok: true, value: inBase(v, op.base, o.locale, false), shown: inBase(v, op.base, o.locale), num: v, bases: { 16: inBase(v, 16, 0, false), 10: v.toString(), 8: inBase(v, 8, 0, false), 2: inBase(v, 2, 0, false) } }
    return { ok: true, value: plain(v), shown: shown(v, o.locale), num: v, exact: v.p === Infinity }
  } catch (x) { return { ok: false, error: msgOf(x) } }
}
export const calcMath = { evaluate, start, press, typeText, view, setMode, setAngle, setBase, recall, clearHistory, plain, shown, inBase, dec, pack, unpack, sizes: SIZES, wideAt: WIDE_AT, errors: { ZERO, NAN, BIG, UNDEF, PART, PAIRS, WIDE } }

// ---- the window's content
const NS = 'http://www.w3.org/2000/svg'
const SAY = { 0: 'Zero', 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', hexA: 'Hex digit A (ten)', hexB: 'Hex digit B (eleven)', hexC: 'Hex digit C (twelve)', hexD: 'Hex digit D (thirteen)', hexE: 'Hex digit E (fourteen)', hexF: 'Hex digit F (fifteen)',
  '.': 'Decimal point', '+': 'Plus', '-': 'Minus', '*': 'Times', '/': 'Divide by', '=': 'Equals', '%': 'Percent', CE: 'Clear the number being typed', C: 'Clear everything', back: 'Delete the last digit', neg: 'Make it negative or positive',
  recip: 'One divided by the number', sq: 'Square it', cube: 'Cube it', sqrt: 'Square root', cbrt: 'Cube root', '^': 'To the power of', yroot: 'Root: the number, then which root', p10: 'Ten to the power of the number', exp: 'e to the power of the number',
  log: 'Logarithm, base ten', ln: 'Natural logarithm', sin: 'Sine', cos: 'Cosine', tan: 'Tangent', asin: 'Inverse sine', acos: 'Inverse cosine', atan: 'Inverse tangent', sinh: 'Hyperbolic sine', cosh: 'Hyperbolic cosine', tanh: 'Hyperbolic tangent',
  fact: 'Factorial', abs: 'Without its sign', mod: 'Remainder after dividing (mod)', pi: 'Pi', e: "e, Euler's number", '(': 'Open bracket', ')': 'Close bracket',
  and: 'Bitwise AND: bits on in both', or: 'Bitwise OR: bits on in either', xor: 'Bitwise XOR: bits on in one only', not: 'Bitwise NOT: flip every bit', '<<': 'Shift the bits left', '>>': 'Shift the bits right',
  '2nd': 'Second functions: inverse sin, cos and tan, cube, cube root, any root, e to the power', hyp: 'Hyperbolic sin, cos and tan',
  MC: 'Clear the memory', MR: 'Bring back the number in memory', 'M+': 'Add to the number in memory', 'M-': 'Take away from the number in memory', MS: 'Keep this number in memory' }
// each key: [key, label, kind, columns it spans, other keys it becomes: s with 2nd on, h with hyp on]. A label's {x} is written small and raised (x², 10ˣ)
const BACK = '{back}'
const SIN = ['sin', 'sin', 'fn', 1, { s: ['asin', 'sin{−1}'], h: ['sinh', 'sinh'] }], COS = ['cos', 'cos', 'fn', 1, { s: ['acos', 'cos{−1}'], h: ['cosh', 'cosh'] }], TAN = ['tan', 'tan', 'fn', 1, { s: ['atan', 'tan{−1}'], h: ['tanh', 'tanh'] }]
const PADS = {
  standard: { narrow: [[['%', '%', 'fn'], ['CE', 'CE', 'fn'], ['C', 'C', 'fn'], ['back', BACK, 'fn']], [['recip', '1/x', 'fn'], ['sq', 'x{2}', 'fn'], ['sqrt', '√x', 'fn'], ['/', '÷', 'op']], [['7'], ['8'], ['9'], ['*', '×', 'op']], [['4'], ['5'], ['6'], ['-', '−', 'op']], [['1'], ['2'], ['3'], ['+', '+', 'op']], [['neg', '+/−', 'fn'], ['0'], ['.', '.'], ['=', '=', 'eq']]] },
  scientific: {
    wide: [
      [['sin', 'sin', 'fn'], ['cos', 'cos', 'fn'], ['tan', 'tan', 'fn'], ['pi', 'π', 'fn'], ['%', '%', 'fn'], ['CE', 'CE', 'fn'], ['C', 'C', 'fn'], ['back', BACK, 'fn']],
      [['asin', 'sin{−1}', 'fn'], ['acos', 'cos{−1}', 'fn'], ['atan', 'tan{−1}', 'fn'], ['e', 'e', 'fn'], ['recip', '1/x', 'fn'], ['sq', 'x{2}', 'fn'], ['sqrt', '√x', 'fn'], ['/', '÷', 'op']],
      [['sinh', 'sinh', 'fn'], ['cosh', 'cosh', 'fn'], ['tanh', 'tanh', 'fn'], ['fact', 'n!', 'fn'], ['7'], ['8'], ['9'], ['*', '×', 'op']],
      [['^', 'x{y}', 'fn'], ['yroot', '{y}√x', 'fn'], ['cube', 'x{3}', 'fn'], ['cbrt', '∛x', 'fn'], ['4'], ['5'], ['6'], ['-', '−', 'op']],
      [['p10', '10{x}', 'fn'], ['exp', 'e{x}', 'fn'], ['log', 'log', 'fn'], ['ln', 'ln', 'fn'], ['1'], ['2'], ['3'], ['+', '+', 'op']],
      [['(', '(', 'fn'], [')', ')', 'fn'], ['mod', 'mod', 'fn'], ['abs', '|x|', 'fn'], ['neg', '+/−', 'fn'], ['0'], ['.', '.'], ['=', '=', 'eq']]],
    // a small window: five columns, with 2nd and hyp turning some keys into others (as Windows' own does when narrow)
    narrow: [
      [['2nd', '2nd', 'tog'], SIN, COS, TAN, ['hyp', 'hyp', 'tog']],
      [['pi', 'π', 'fn'], ['e', 'e', 'fn'], ['log', 'log', 'fn'], ['ln', 'ln', 'fn'], ['mod', 'mod', 'fn']],
      [['sq', 'x{2}', 'fn', 1, { s: ['cube', 'x{3}'] }], ['^', 'x{y}', 'fn', 1, { s: ['yroot', '{y}√x'] }], ['sqrt', '√x', 'fn', 1, { s: ['cbrt', '∛x'] }], ['recip', '1/x', 'fn'], ['abs', '|x|', 'fn']],
      [['(', '(', 'fn'], ['CE', 'CE', 'fn'], ['C', 'C', 'fn'], ['back', BACK, 'fn'], ['/', '÷', 'op']],
      [[')', ')', 'fn'], ['7'], ['8'], ['9'], ['*', '×', 'op']],
      [['fact', 'n!', 'fn'], ['4'], ['5'], ['6'], ['-', '−', 'op']],
      [['%', '%', 'fn'], ['1'], ['2'], ['3'], ['+', '+', 'op']],
      [['p10', '10{x}', 'fn', 1, { s: ['exp', 'e{x}'] }], ['neg', '+/−', 'fn'], ['0'], ['.', '.'], ['=', '=', 'eq']]],
  },
  programmer: {
    wide: [
      [['and', 'AND', 'fn'], ['or', 'OR', 'fn'], ['xor', 'XOR', 'fn'], ['CE', 'CE', 'fn'], ['C', 'C', 'fn'], ['back', BACK, 'fn'], ['/', '÷', 'op']],
      [['not', 'NOT', 'fn'], ['<<', '<<', 'fn'], ['>>', '>>', 'fn'], ['7'], ['8'], ['9'], ['*', '×', 'op']],
      [['hexA', 'A', 'hex'], ['hexB', 'B', 'hex'], ['mod', 'mod', 'fn'], ['4'], ['5'], ['6'], ['-', '−', 'op']],
      [['hexC', 'C', 'hex'], ['hexD', 'D', 'hex'], ['(', '(', 'fn'], ['1'], ['2'], ['3'], ['+', '+', 'op']],
      [['hexE', 'E', 'hex'], ['hexF', 'F', 'hex'], [')', ')', 'fn'], ['neg', '+/−', 'fn'], ['0'], ['=', '=', 'eq', 2]]],
    narrow: [
      [['and', 'AND', 'fn'], ['or', 'OR', 'fn'], ['xor', 'XOR', 'fn'], ['not', 'NOT', 'fn'], ['<<', '<<', 'fn'], ['>>', '>>', 'fn']],
      [['hexA', 'A', 'hex'], ['hexB', 'B', 'hex'], ['CE', 'CE', 'fn'], ['C', 'C', 'fn'], ['back', BACK, 'fn'], ['/', '÷', 'op']],
      [['hexC', 'C', 'hex'], ['hexD', 'D', 'hex'], ['7'], ['8'], ['9'], ['*', '×', 'op']],
      [['hexE', 'E', 'hex'], ['hexF', 'F', 'hex'], ['4'], ['5'], ['6'], ['-', '−', 'op']],
      [['(', '(', 'fn'], [')', ')', 'fn'], ['1'], ['2'], ['3'], ['+', '+', 'op']],
      [['mod', 'mod', 'fn'], ['neg', '+/−', 'fn'], ['0', '0', 'num', 2], ['=', '=', 'eq', 2]]],
  },
}
const BASES = [[16, 'HEX', 'Hexadecimal'], [10, 'DEC', 'Decimal'], [8, 'OCT', 'Octal'], [2, 'BIN', 'Binary']]
const NAMES = { standard: 'Standard', scientific: 'Scientific', programmer: 'Programmer' }
const ICONS = { copy: ['M6 5.5h6.5a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z', 'M3 10.5V3.5a1 1 0 0 1 1-1h6.5'], done: ['M3.5 8.5l3 3 6-7'], history: ['M2.7 8.2A5.4 5.4 0 1 0 4.3 4.3', 'M2.4 2.6v2.6H5', 'M8 5.2V8.3l2.1 1.4'], back: ['M6.2 3.5h6.6A1.7 1.7 0 0 1 14.5 5.2v5.6a1.7 1.7 0 0 1-1.7 1.7H6.2L1.8 8z', 'M8.3 6.1l3.6 3.8M11.9 6.1L8.3 9.9'] }

export function calculator({ S, engine, copy } = {}) {
  // a small element maker of its own (see the top of the file); 'on...' props become listeners
  const h = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v) } n.append(...kids.flat().filter(x => x != null && x !== false)); return n }
  const icon = name => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); for (const d of ICONS[name]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p) } return s }
  const label = s => s === BACK ? icon('back') : h('span', { class: 'ckl' }, s.split(/(\{[^}]*\})/).filter(Boolean).map(x => x[0] === '{' ? h('sup', {}, x.slice(1, -1)) : x))
  // long numbers may break onto a second line only after a thousands mark or before the e, never mid-group (a long run of decimals anywhere)
  const breakable = t => { const g = seps(st.loc).group.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return t.split(new RegExp(`(?<=[${g}\\u00a0\\u202f ])|(?=e[+-])`)).flatMap((x, i) => i ? [h('wbr'), x] : [x]) }
  const saved = S?.prefs?.calc ?? {}
  /* how many characters at the end of the big number were just typed (what was there before is still in front of them, perhaps with its
     thousands marks moved): those roll up into place; 0 when it is anything else (an answer, a clear, a whole new number) */
  const typed = (a, b) => {
    if (!a || /e/i.test(b)) return 0
    const g = seps(st.loc).group, bare = x => [...x].filter(c => c !== g && !/[\s\u00a0\u202f]/.test(c)).join(''), A = bare(a), B = bare(b)
    if (/^-?0$/.test(A) && B.length === A.length && B !== A) return 1 /* the first digit, in place of the 0 */
    if (B.length <= A.length || !B.startsWith(A)) return 0
    let n = B.length - A.length, i = b.length; while (n > 0 && i > 0) { i--; if (bare(b[i])) n-- } return b.length - i
  }
  let st = start(saved), open = false, keepT = 0, noteT = 0, copyT = 0, padFor = '', second = false, hyp = false
  // ---- weight: the springs (motion.js) and the shared small motions (own.js), loaded only here, once the calculator is on a screen,
  // so node can still import this file for the maths tests. A digit typed rolls up into its place, an answer lands with a small
  // settle, a mistake shakes and dies away, keys sink under the finger with a soft light where it pressed and pop back up
  let K = null, M = null, shownBig = '', shownErr = false, landing = false
  Promise.all([import('./own.js'), import('./motion.js')]).then(([o, m]) => { K = o; M = m; o.lightUnder(node, '.ck,.cm,.cmode') }).catch(() => {})

  // ---- the parts: the kind of calculator, the display (sum line, big number, the bases in programmer mode), memory, the keys, history
  const tabs = h('div', { class: 'cmodes', role: 'radiogroup', 'aria-label': 'Kind of calculator' }, MODES.map(m => h('button', { type: 'button', class: 'cmode', role: 'radio', 'data-m': m, 'aria-label': NAMES[m] + ' calculator', onclick: () => setM(m) }, NAMES[m])))
  const angleB = h('button', { type: 'button', class: 'cangle', onclick: () => setA(st.angle === 'deg' ? 'rad' : 'deg') })
  const bitsTag = h('span', { class: 'cbits', title: 'Whole numbers, 64 bits, signed' }, '64-bit')
  const topRow = h('div', { class: 'ctop' }, tabs, angleB, bitsTag)
  const exprEl = h('div', { class: 'cexpr', 'aria-label': 'The sum so far' })
  const bigTxt = h('span', { class: 'cbigt' }), bigEl = h('div', { class: 'cbig', role: 'status', 'aria-live': 'polite', 'aria-label': 'Answer' }, bigTxt)
  const baseBtns = BASES.map(([b, short, long]) => h('button', { type: 'button', class: 'cbase', role: 'radio', 'data-b': b, 'aria-label': long, onclick: () => setB(b) }, h('b', {}, short), h('span', { class: 'cbv' })))
  const basesEl = h('div', { class: 'cbases', role: 'radiogroup', 'aria-label': 'Type numbers in' }, baseBtns)
  const disp = h('div', { class: 'cdisp' }, exprEl, bigEl, basesEl)
  const memEl = h('div', { class: 'cmem', role: 'group', 'aria-label': 'Memory' }, ['MC', 'MR', 'M+', 'M-', 'MS'].map(k => h('button', { type: 'button', class: 'cm', 'data-k': k, 'aria-label': SAY[k], title: SAY[k], onclick: () => act(k) }, k === 'M-' ? 'M−' : k)))
  const pad = h('div', { class: 'cpad', role: 'group', 'aria-label': 'Keys' })
  const list = h('div', { class: 'chlist' })
  const clearB = h('button', { type: 'button', class: 'chclear', 'aria-label': 'Clear history: forget every sum kept here', onclick: () => { st = clearHistory(st); paint(); keep() } }, 'Clear history')
  const hist = h('div', { class: 'chist', role: 'region', 'aria-label': 'History', hidden: true }, h('div', { class: 'chhead' }, h('b', {}, 'History'), h('span', { class: 'chcount' })), list, h('div', { class: 'chfoot' }, clearB))
  const node = h('div', { class: 'calc' }, topRow, disp, memEl, pad, hist)
  // the two buttons for the window's title bar: copy the answer, and history
  const copyB = h('button', { type: 'button', class: 'calchb', 'aria-label': 'Copy the answer', title: 'Copy the answer', onclick: doCopy }, icon('copy'))
  const histB = h('button', { type: 'button', class: 'calchb', 'aria-label': 'History', title: 'History', 'aria-pressed': 'false', onclick: () => showHist() }, icon('history'))

  // the keys for the room there is: scientific and programmer spread out from WIDE_AT across, and fold into fewer columns below it
  const layout = () => st.mode !== 'standard' && node.clientWidth >= WIDE_AT ? 'wide' : 'narrow'
  function buildPad(lay, sig) {
    const had = pad.contains(document.activeElement) ? document.activeElement.dataset.k : null /* a key with the keyboard keeps it (or = does) when the keys are laid out again */
    padFor = sig; const rows = PADS[st.mode][lay] ?? PADS[st.mode].narrow, dot = seps(st.loc).decimal
    node.dataset.lay = lay; pad.style.setProperty('--cols', rows[0].reduce((n, c) => n + (c[3] ?? 1), 0)); pad.style.setProperty('--rows', rows.length)
    pad.replaceChildren(...rows.flat().map(cell => {
      let [k, l = k, kind = 'num', span = 1, alt] = cell; const swap = alt && (hyp && alt.h ? alt.h : second && alt.s ? alt.s : null); if (swap) [k, l] = swap
      const b = h('button', { type: 'button', class: 'ck ' + kind, 'data-k': k, 'aria-label': SAY[k] ?? l, title: kind === 'num' ? null : SAY[k], style: span > 1 ? `grid-column:span ${span}` : null, onclick: () => act(k) }, label(k === '.' ? dot : l))
      if (kind === 'tog') b.setAttribute('aria-pressed', String(k === '2nd' ? second : hyp))
      return b
    }))
    if (had) (pad.querySelector(`[data-k="${CSS.escape(had)}"]`) ?? pad.querySelector('[data-k="="]'))?.focus({ preventScroll: true })
  }
  function paint() {
    const v = view(st), prog = st.mode === 'programmer', sci = st.mode === 'scientific', lay = layout(), sig = st.mode + lay + (second ? 2 : '') + (hyp ? 'h' : '')
    node.dataset.mode = st.mode; if (padFor !== sig) buildPad(lay, sig)
    for (const b of tabs.children) b.setAttribute('aria-checked', String(b.dataset.m === st.mode))
    angleB.hidden = !sci; angleB.textContent = st.angle === 'deg' ? 'DEG' : 'RAD'
    angleB.setAttribute('aria-label', st.angle === 'deg' ? 'Angles are in degrees. Press for radians' : 'Angles are in radians. Press for degrees'); angleB.title = angleB.getAttribute('aria-label')
    bitsTag.hidden = !prog
    if (!noteT) { exprEl.textContent = v.top; exprEl.classList.remove('note') }
    exprEl.scrollTop = exprEl.scrollHeight
    const was = shownBig, wasErr = shownErr, tail = typed(was, v.big); shownBig = v.big; shownErr = !!v.err
    bigTxt.replaceChildren(...(tail ? [...breakable(v.big.slice(0, -tail)), h('span', { class: 'croll' }, v.big.slice(-tail))] : breakable(v.big))); bigEl.classList.toggle('live', v.live); bigEl.classList.toggle('err', v.err)
    if (K && !K.calm() && (v.big !== was || landing)) { /* = lands even when the answer was already showing as you typed */
      if (v.err && !wasErr) K.shake(bigEl, 10) /* a mistake: a shake that dies away */
      else if (landing && !v.err) bigTxt.animate([{ transform: 'translateY(9px) scale(.94)', opacity: .35 }, { transform: 'none', opacity: 1 }], { ...M.ease(340, 19), id: 'w:land' }) /* the answer lands and settles */
      else if (tail) bigTxt.lastChild.animate([{ transform: 'translateY(.5em) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { ...M.feel('key'), id: 'w:roll' }) /* a digit rolls up into its place */
    }
    landing = false
    basesEl.hidden = !prog
    if (prog) for (const b of baseBtns) { const n = +b.dataset.b; b.setAttribute('aria-checked', String(n === st.base)); b.lastChild.textContent = v.bases[n] }
    for (const b of memEl.children) if (b.dataset.k === 'MC' || b.dataset.k === 'MR') b.disabled = v.memory == null
    memEl.querySelector('[data-k=MR]').title = v.memory == null ? 'Nothing in memory yet' : 'Bring back ' + v.memory
    if (prog) for (const b of pad.children) { const k = b.dataset.k, d = /^[0-9]$/.test(k) ? +k : /^hex[A-F]$/.test(k) ? parseInt(k[3], 16) : -1; if (d >= 0) b.disabled = d >= st.base }
    copyB.disabled = !v.copy
    if (open) paintHist()
    fit()
  }
  // the big number shrinks to fit the width; past the smallest size it goes onto a second line rather than being cut
  function fit() {
    bigTxt.style.fontSize = ''; bigEl.classList.remove('wrap'); const W = bigEl.clientWidth; if (!W) return
    const w = bigTxt.getBoundingClientRect().width; if (w <= W) return
    const f = parseFloat(getComputedStyle(bigTxt).fontSize), g = Math.max(f * .5, Math.floor(f * W / w * .97)); bigTxt.style.fontSize = g + 'px'
    if (bigTxt.getBoundingClientRect().width > W) bigEl.classList.add('wrap')
  }
  function paintHist() {
    hist.style.top = memEl.offsetTop + 'px'
    hist.querySelector('.chcount').textContent = st.hist.length ? st.hist.length === 1 ? '1 sum' : st.hist.length + ' sums' : ''
    list.replaceChildren(...(st.hist.length ? st.hist.map((x, i) => h('button', { type: 'button', class: 'chi', 'aria-label': `${x.e} ${x.r}. Use this answer`, onclick: () => { st = recall(st, i); showHist(false); paint() } }, h('span', { class: 'che' }, x.e), h('span', { class: 'chr' }, breakable(x.r)))).reverse() : [h('p', { class: 'chempty' }, 'Nothing worked out yet. Each sum you finish with = is kept here.')]))
    clearB.disabled = !st.hist.length
  }
  function showHist(want = !open) {
    const had = pad.contains(document.activeElement) || memEl.contains(document.activeElement) /* a key just clicked has the keyboard: it must not be lost as the keys go inert */
    open = want; hist.hidden = !open; histB.setAttribute('aria-pressed', String(open)); pad.inert = memEl.inert = open
    if (open && had) (histB.isConnected ? histB : node).focus({ preventScroll: true })
    if (open) {
      paintHist(); list.scrollTop = 0
      /* the history rises over the keys and its sums arrive one after another, newest first */
      if (K && !K.calm()) { hist.animate([{ opacity: 0, transform: 'translateY(16px) scale(.985)' }, { opacity: 1, transform: 'none' }], { ...M.feel('pane'), id: 'w:hist' }); K.rise([...list.children], { stagger: 26, by: 12 }) }
    }
  }
  function act(k) {
    if (k === '2nd') { second = !second; paint(); return true }
    if (k === 'hyp') { hyp = !hyp; paint(); return true }
    const was = st, next = press(st, k); if (next === st) return false
    st = next; landing = k === '='; paint(); if (next.hist !== was.hist || next.mem !== was.mem) keep(); return true
  }
  function setM(m) { const n = setMode(st, m); if (n === st) return; st = n; paint(); keep(); node.dispatchEvent(new CustomEvent('twinsize', { bubbles: true, detail: size() })) }
  function setA(a) { const n = setAngle(st, a); if (n === st) return; st = n; paint(); keep() }
  function setB(b) { const n = setBase(st, b); if (n === st) return; st = n; paint(); keep() }
  // saved a moment after a change (a run of keys is saved once): the kind, angles, base, the last 50 sums, memory
  function keep(now) {
    clearTimeout(keepT); const go = () => { keepT = 0; const calc = { mode: st.mode, angle: st.angle, base: st.base, history: st.hist, memory: st.mem == null ? null : keepable(st.mem) }; if (S) S.prefs = { ...S.prefs, calc }; engine?.({ t: 'prefs', prefs: { calc } }) }
    if (now) { if (keepT) go() } else keepT = setTimeout(go, 300)
  }
  function note(text) { clearTimeout(noteT); exprEl.textContent = text; exprEl.classList.add('note'); noteT = setTimeout(() => { noteT = 0; paint() }, 2600) }
  async function doCopy() {
    const t = view(st).copy; if (!t) return
    const ok = await (copy ? copy(t) : navigator.clipboard.writeText(t).then(() => true, () => false))
    clearTimeout(copyT); copyB.classList.toggle('done', !!ok); copyB.replaceChildren(icon(ok ? 'done' : 'copy')); copyB.setAttribute('aria-label', ok ? 'Copied' : 'Could not copy')
    if (!ok) note('Could not copy the answer')
    copyT = setTimeout(() => { copyB.classList.remove('done'); copyB.replaceChildren(icon('copy')); copyB.setAttribute('aria-label', 'Copy the answer') }, 1500)
  }
  function paste(text) { const n = typeText(st, text); if (!n) { note('Only numbers and sums can be pasted here'); return false } st = n; paint(); return true }
  const onPaste = e => { const box = node.closest('.twin') ?? node; if (!node.isConnected || !(box.contains(document.activeElement) || (document.activeElement === document.body && !document.querySelector('.twin')))) return; e.preventDefault(); paste(e.clipboardData?.getData('text/plain') ?? '') }
  // a key pressed on the keyboard lights its key on the screen for a moment
  const flash = k => { const b = node.querySelector(`[data-k="${CSS.escape(k)}"]`); if (!b || document.body.classList.contains('still')) return; b.classList.add('hit'); clearTimeout(b.t); b.t = setTimeout(() => b.classList.remove('hit'), 110) }
  // the keyboard, as Windows' Calculator has it. Ctrl+V comes as a paste (onPaste), so it is left to the browser
  const SCI_LETTERS = { s: 'sin', o: 'cos', t: 'tan', l: 'log', n: 'ln', p: 'pi', e: 'e', '!': 'fact', y: 'yroot', '#': 'cube' }
  function key(e) {
    if (e.altKey || e.isComposing) return false
    const prog = st.mode === 'programmer', c = e.ctrlKey || e.metaKey, k = e.key
    if (c) {
      const l = k.toLowerCase()
      if (l === 'c') { if (String(getSelection?.() ?? '').trim()) return false; doCopy(); return true } /* words picked out with the mouse copy as usual */
      if (l === 'h') { showHist(); return true }
      const m = { l: 'MC', r: 'MR', p: 'M+', q: 'M-', m: 'MS' }[l]; if (m) { act(m); flash(m); return true }
      return false
    }
    if (k === 'Escape') { if (open) { showHist(false); return true } if (st.err || st.toks.length || st.top) { act('C'); return true } return false }
    let a = null
    if (/^Numpad[0-9]$/.test(e.code)) a = e.code.slice(6)
    else if (/^[0-9]$/.test(k)) a = k
    else if (k === '.' || k === ',' || e.code === 'NumpadDecimal') a = '.'
    else if (k === 'Enter' || k === '=') a = '='
    else if (k === 'Backspace') a = 'back'
    else if (k === 'Delete') a = 'CE'
    else if (k === 'F9') a = 'neg'
    else if (k.length === 1 && '+-*/()'.includes(k)) a = k
    else if (k === '^') a = prog ? 'xor' : '^'
    else if (k === '%') a = prog ? 'mod' : '%'
    else if (prog && /^[a-f]$/i.test(k)) a = 'hex' + k.toUpperCase()
    else if (prog) a = { '&': 'and', '|': 'or', '~': 'not', '<': '<<', '>': '>>' }[k] ?? null
    else a = { '@': 'sqrt', q: 'sq', r: 'recip', x: '*', ...(st.mode === 'scientific' ? SCI_LETTERS : {}) }[k] ?? null
    if (!a) return false
    if (open) showHist(false)
    act(a); flash(a); return true
  }
  function size() { return { ...SIZES[st.mode] } }
  function shown() { document.addEventListener('paste', onPaste); paint(); requestAnimationFrame(fit) }
  function hidden() { document.removeEventListener('paste', onPaste); if (open) showHist(false); keep(true) }
  new ResizeObserver(() => { if (layout() !== node.dataset.lay) paint(); else fit() }).observe(node)
  // for the page tests
  window.__calc = {
    press: k => { act(k); return view(st).big }, type: t => paste(t), display: () => view(st).big, expr: () => view(st).top,
    mode: m => { if (m) setM(m); return st.mode }, angle: a => { if (a) setA(a); return st.angle }, base: b => { if (b) setB(b); return st.base },
    history: () => st.hist.map(x => ({ ...x })), clearHistory: () => { st = clearHistory(st); paint(); keep() }, memory: () => view(st).memory,
    showHistory: o => { showHist(o ?? !open); return open }, copy: () => view(st).copy, view: () => view(st), node,
  }
  paint()
  return { title: 'Calculator', node, head: [copyB, histB], key, shown, hidden, size }
}
