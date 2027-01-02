// The whole-desktop edition's Calculator (app/looks/shared/calc.js), its maths and keys with no screen: exact sums (0.1 + 0.2 is 0.3,
// 1 ÷ 3 × 3 is 1, 2^100 and 25! to the last digit), the order sums are done in, brackets, Windows' percent, square roots against known
// digits, sin and the rest in degrees and radians, logarithms, programmer mode (64 bits, wrapping, bases, bit sums), how numbers are
// written (the person's own marks, scientific notation past 32 digits), plain-words errors, and the keys pressed one by one through the
// state machine (memory, history, = again, CE, backspace, pasting). Hundreds of small checks; nothing opens and nothing is changed.
//   node tests/shell-tools-calc.mjs           (or import { calcChecks } and pass your own check(name, ok, extra))
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), FILE = path.join(HERE, '..', 'app', 'looks', 'shared', 'calc.js')

export async function calcChecks(check) {
  // the page module loaded as it is (it has no imports of its own, so a data: address is enough for node)
  const src = fs.readFileSync(FILE, 'utf8')
  const { calcMath: C } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))
  const E = C.errors
  const J = x => JSON.stringify(x, (k, v) => typeof v === 'bigint' ? String(v) : v)
  const ev = (t, o = {}) => C.evaluate(t, { locale: 'en-US', ...o })
  const is = (t, want, o) => { const r = ev(t, o); check(`${t} = ${want}${o?.angle === 'rad' ? ' (radians)' : ''}`, r.ok && r.value === want, J(r.ok ? r.value : r.error)) }
  const bad = (t, why, o) => { const r = ev(t, o); check(`${t} says "${why}"`, !r.ok && r.error === why, J(r.ok ? r.value : r.error)) }

  // ---- the file itself: loads in node, plain one-line comments, LF line endings, Tiffany not Jarvis
  check('calc.js has LF line endings only', !src.includes('\r'))
  check('calc.js has no // comment after code on a line', !src.split('\n').some(l => /\S\s+\/\/\s/.test(l) && !/^\s*\/\//.test(l)), src.split('\n').find(l => /\S\s+\/\/\s/.test(l)))
  check('nothing on show says Jarvis', !/jarvis/i.test(src))
  const css = fs.readFileSync(FILE.replace(/\.js$/, '.css'), 'utf8')
  check('calc.css has LF line endings only', !css.includes('\r'))
  check('calc.css respects Less motion (body.still)', /body\.still \.calc/.test(css))
  check('calc.css font sizes follow --z', !/font-size:\s*\d/.test(css), css.match(/font-size:\s*\d[^;}]*/)?.[0])
  { const pads = src.slice(src.indexOf('const PADS = {'), src.indexOf('const BASES')), say = src.slice(src.indexOf('const SAY = {'), src.indexOf('const BACK')), keysIn = new Set([...pads.matchAll(/\[\s*'([^']+)'/g)].map(m => m[1])), named = new Set([...say.matchAll(/(?:'([^']+)'|([\w]+)):\s*["']/g)].map(m => m[1] ?? m[2]))
    const missing = [...keysIn].filter(k => !named.has(k)); check('every key on the pads has plain words for a screen reader', keysIn.size > 50 && !missing.length, missing.join(' ')) }

  // ---- exact decimals
  for (const [t, w] of [['0.1+0.2', '0.3'], ['0.3-0.1', '0.2'], ['0.1*3', '0.3'], ['1/3*3', '1'], ['2/3+1/3', '1'], ['1.1*1.1', '1.21'], ['0.7+0.1', '0.8'], ['0.2+0.4', '0.6'], ['1-0.9', '0.1'], ['4.35*100', '435'], ['1.005*1000', '1005'], ['0.1+0.7', '0.8'],
    ['9.95-9.9', '0.05'], ['3*1.1', '3.3'], ['100*1.15', '115'], ['0.57*100', '57'], ['1/10+2/10', '0.3'], ['(1/7)*7', '1'], ['(1/3)+(1/3)+(1/3)', '1'], ['10/4', '2.5'], ['22/7*7', '22'], ['1e3', '1000'], ['2.5e-3', '0.0025'], ['.5+.5', '1'], ['5.', '5'],
    ['123456789*987654321', '121932631112635269'], ['99999999999999999+1', '100000000000000000'], ['12345678901234567890*10', '123456789012345678900'], ['2^100', '1267650600228229401496703205376'], ['2^64', '18446744073709551616'], ['2^-10', '0.0009765625'],
    ['25!', '15511210043330985984000000'], ['20!', '2432902008176640000'], ['0!', '1'], ['1!', '1'], ['5!', '120'], ['10!', '3628800'], ['3!!', '720'], ['(-2)^3', '-8'], ['(-2)^4', '16'], ['-2^2', '-4'], ['2^3^2', '512'], ['(2^3)^2', '64'], ['0^0', '1'], ['7^0', '1'],
    ['1/3', '0.33333333333333333333333333333333'], ['2/3', '0.66666666666666666666666666666667'], ['1/7', '0.14285714285714285714285714285714'], ['-1/3', '-0.33333333333333333333333333333333'], ['10/3', '3.3333333333333333333333333333333'],
    ['0.000001*0.000001', '1e-12'], ['1/1024', '0.0009765625'], ['1e31', '10000000000000000000000000000000'], ['1e32', '1e+32'], ['30!', '2.6525285981219105863630848e+32'], ['1e40*1.2345', '1.2345e+40'], ['-1e40*1.2345', '-1.2345e+40'], ['1e-10', '0.0000000001'], ['1e-11', '1e-11'],
    ['1e9999', '1e+9999'], ['1e-9999', '1e-9999'], ['(1e5000)^2/1e9000', '1e+1000'], ['0.1^3', '0.001'], ['1.5^2', '2.25'], ['(1/2)^-2', '4'], ['8^(1/3)', '2'], ['8^(2/3)', '4'], ['27^(-1/3)', '0.33333333333333333333333333333333'], ['(-8)^(1/3)', '-2'], ['(-32)^(1/5)', '-2'], ['16^0.25', '2'], ['0.25^0.5', '0.5'], ['(9/4)^0.5', '1.5']]) is(t, w)
  for (const t of ['0.1+0.2', '1/3*3', '2^100', '25!', '1.1*1.1']) check(`${t} is exact`, ev(t).exact === true)

  // ---- order of sums and brackets
  for (const [t, w] of [['2+3*4', '14'], ['2*3+4', '10'], ['(2+3)*4', '20'], ['2*(3+4)', '14'], ['10-4-3', '3'], ['100/10/2', '5'], ['2+3*4^2', '50'], ['((2+3)*(4+5))', '45'], ['2(3+4)', '14'], ['(1+2)(3+4)', '21'], ['2pi/pi', '2'], ['-3+5', '2'], ['-(3+5)', '-8'], ['3--2', '5'], ['3*-2', '-6'], ['3+-2', '1'],
    ['2^-1', '0.5'], ['-2^-2', '-0.25'], ['(((1)))', '1'], ['(2+3', '5'], ['((2+3)*2', '10'], ['1+2+3+4+5+6+7+8+9+10', '55'], ['1-2+3-4+5', '3'], ['6/2*3', '9'], ['6/(2*3)', '1'], ['2*3^2', '18'], ['(2*3)^2', '36'], ['4^0.5*2', '4'], ['7 mod 3', '1'], ['-7 mod 3', '-1'], ['7 mod -3', '1'],
    ['7.5 mod 2', '1.5'], ['10 mod 2.5', '0'], ['1+7 mod 3', '2'], ['8 yroot 3', '2'], ['81 yroot 4', '3'], ['-27 yroot 3', '-3'], ['2*3!', '12'], ['3²', '9'], ['2³', '8'], ['(1+1)²', '4'], ['-3²', '-9'], ['√9', '3'], ['√(9)+1', '4'], ['√16*2', '8'], ['∛27', '3'], ['∛-8', '-2'], ['sqrt(1/4)', '0.5'], ['abs(-5)', '5'], ['abs(5)', '5'], ['3 × 4 ÷ 2 − 1', '5']]) is(t, w)

  // ---- percent, as Windows does it
  for (const [t, w] of [['50+10%', '55'], ['50-10%', '45'], ['200-10%', '180'], ['50*10%', '5'], ['50/10%', '500'], ['10%', '0.1'], ['25%', '0.25'], ['150%', '1.5'], ['2+3*10%', '2.3'], ['100+50%+50%', '225'], ['80+12.5%', '90'], ['1000-0.5%', '995'], ['0+10%', '0'], ['33%*3', '0.99']]) is(t, w)

  // ---- errors in plain words
  for (const [t, w] of [['5/0', E.ZERO], ['1/(2-2)', E.ZERO], ['0/0', E.UNDEF], ['5 mod 0', E.ZERO], ['0^-1', E.ZERO], ['sqrt(-1)', E.NAN], ['√-4', E.NAN], ['log(0)', E.NAN], ['log(-1)', E.NAN], ['ln(0)', E.NAN], ['(-8)^(1/2)', E.NAN], ['(-2)^0.5', E.NAN], ['(-1)!', E.NAN], ['asin(2)', E.NAN], ['acos(-1.5)', E.NAN],
    ['3249!', E.BIG], ['10^10001', E.BIG], ['1e10002', E.BIG], ['(1e5001)^2', E.BIG], ['9^9^9', E.BIG], ['2^100000', E.BIG], ['tan(90)', E.UNDEF], ['tan(270)', E.UNDEF], ['tan(-90)', E.UNDEF], ['tan(450)', E.UNDEF], ['2+', E.PART], ['*3', E.PART], ['2*', E.PART], ['()', E.PART], ['2+3)', E.PAIRS], ['(2))', E.PAIRS], ['', E.PART], ['abc', E.NAN], ['2 $ 3', E.NAN], ['4 yroot 0', E.NAN]]) bad(t, w)
  check('3248! is still shown (just under 1e10000)', ev('3248!').ok && /e\+9997$/.test(ev('3248!').value), ev('3248!').value)
  check('tan(pi/2) in radians says "Not defined"', ev('tan(pi/2)', { angle: 'rad' }).error === E.UNDEF)
  check('a far too small number is nought, not an error', ev('1e-10002').value === '0' && ev('(1e-6000)^2').value === '0')

  // ---- square roots, worked out precisely (checked against known digits)
  const ROOTS = { 2: '1.4142135623730950488016887242096980785696718753769480731766797379907324784621', 3: '1.7320508075688772935274463415058723669428052538103806280558069794519330169088', 5: '2.2360679774997896964091736687312762354406183596115257242708972454105209256378', 10: '3.1622776601683793319988935444327185337195551393252168268575048527925944386392', 0.5: '0.70710678118654752440084436210484903928483593768847403658833986899536623923105' }
  const roundTo = (ds, n) => { const [i, f = ''] = ds.split('.'), all = i + f, lead = i === '0' ? f.match(/^0*/)[0].length : 0, sig = (i === '0' ? f.slice(lead) : all), keep = sig.slice(0, n), up = +sig[n] >= 5; let d = BigInt(keep) + (up ? 1n : 0n); return { d: d.toString(), int: i === '0' ? 0 : i.length, lead } }
  for (const [x, digits] of Object.entries(ROOTS)) {
    const got = ev(`sqrt(${x})`).value, r = roundTo(digits, 32), want = r.int ? r.d.slice(0, r.int) + '.' + r.d.slice(r.int).replace(/0+$/, '') : '0.' + '0'.repeat(r.lead) + r.d.replace(/0+$/, '')
    check(`sqrt(${x}) has 32 correct digits`, got === want, got + ' vs ' + want)
  }
  for (const [t, w] of [['sqrt(144)', '12'], ['sqrt(0)', '0'], ['sqrt(1e100)', '1e+50'], ['sqrt(0.0001)', '0.01'], ['sqrt(2)^2', '2'], ['sqrt(2)*sqrt(2)', '2'], ['sqrt(2)^2-2', '0'], ['sqrt(3)^2', '3'], ['sqrt(8)/sqrt(2)', '2'], ['sqrt(12345678987654321)', '111111111'], ['sqrt(2)*sqrt(8)', '4'], ['sqrt(10)^2-10', '0'], ['sqrt(1e-100)', '1e-50']]) is(t, w)
  check('sqrt(2) shows 32 significant digits', ev('sqrt(2)').value.replace(/[.-]/g, '').length === 32)

  // ---- sin, cos, tan and the rest: degrees and radians, with the neat ones exactly neat
  for (const [t, w] of [['sin(0)', '0'], ['sin(30)', '0.5'], ['sin(90)', '1'], ['sin(150)', '0.5'], ['sin(180)', '0'], ['sin(210)', '-0.5'], ['sin(270)', '-1'], ['sin(360)', '0'], ['sin(720)', '0'], ['sin(-90)', '-1'], ['sin(-30)', '-0.5'], ['sin(3600030)', '0.5'],
    ['cos(0)', '1'], ['cos(60)', '0.5'], ['cos(90)', '0'], ['cos(120)', '-0.5'], ['cos(180)', '-1'], ['cos(270)', '0'], ['cos(300)', '0.5'], ['cos(360)', '1'], ['cos(-180)', '-1'],
    ['tan(0)', '0'], ['tan(45)', '1'], ['tan(135)', '-1'], ['tan(180)', '0'], ['tan(225)', '1'], ['tan(-45)', '-1'], ['tan(60)', '1.7320508075688772935274463415059'], ['tan(30)', '0.57735026918962576450914878050196'], ['sin(45)', '0.70710678118654752440084436210485'], ['sin(1)', '0.017452406437283512819418978516316'],
    ['asin(1)', '90'], ['asin(0.5)', '30'], ['asin(-0.5)', '-30'], ['asin(0)', '0'], ['acos(0)', '90'], ['acos(0.5)', '60'], ['acos(-1)', '180'], ['acos(1)', '0'], ['atan(1)', '45'], ['atan(-1)', '-45'], ['atan(0)', '0'], ['sin(asin(0.3))', '0.3'], ['asin(sin(40))', '40'], ['atan(1e30)', '89.999999999999999999999999999943'],
    ['sin(30)+sin(30)', '1'], ['sin(30)*2', '1'], ['sin(30)^2+cos(30)^2', '1'], ['cos(45)^2', '0.5']]) is(t, w)
  for (const [t, w] of [['sin(pi)', '0'], ['sin(pi/2)', '1'], ['sin(pi/6)', '0.5'], ['sin(-pi/2)', '-1'], ['sin(2pi)', '0'], ['sin(100pi)', '0'], ['cos(pi)', '-1'], ['cos(pi/2)', '0'], ['cos(pi/3)', '0.5'], ['cos(0)', '1'], ['tan(pi/4)', '1'], ['tan(pi)', '0'], ['sin(1)', '0.8414709848078965066525023216303'], ['cos(1)', '0.54030230586813971740093660744298'],
    ['asin(1)', '1.5707963267948966192313216916398'], ['acos(-1)', '3.1415926535897932384626433832795'], ['atan(1)*4', '3.1415926535897932384626433832795'], ['sin(asin(1))', '1'], ['cos(acos(-1))', '-1'], ['asin(0.3)', '0.30469265401539750797200296122753'], ['tan(1)', '1.5574077246549022305069748074584'], ['atan(1e30)', '1.5707963267948966192313216916388']]) is(t, w, { angle: 'rad' })
  bad('sin(1e50)', E.WIDE, { angle: 'rad' })
  for (const [t, w] of [['sinh(0)', '0'], ['cosh(0)', '1'], ['tanh(0)', '0'], ['sinh(1)', '1.1752011936438014568823818505956'], ['cosh(1)', '1.5430806348152437784779056207571'], ['tanh(1)', '0.76159415595576488811945828260479'], ['sinh(-0.5)', '-0.52109530549374736162242562641149'], ['sinh(1000)', '9.8503555700852349694443967612166e+433'], ['tanh(1e6)', '1'], ['tanh(100)', '1']]) is(t, w)
  bad('sinh(30000)', E.BIG); bad('exp(30000)', E.BIG); is('exp(-30000)', '0')

  // ---- logarithms, e and powers that are not whole
  for (const [t, w] of [['log(1000)', '3'], ['log(1)', '0'], ['log(0.01)', '-2'], ['log(1e300)', '300'], ['log(1e5000)', '5000'], ['log(2)', '0.30102999566398119521373889472449'], ['log(5)+log(2)', '1'], ['ln(1)', '0'], ['ln(e)', '1'], ['ln(e^2)', '2'], ['ln(10)', '2.3025850929940456840179914546844'], ['ln(1e500)', '1151.2925464970228420089957273422'], ['ln(0.5)', '-0.69314718055994530941723212145818'],
    ['exp(0)', '1'], ['exp(1)', '2.7182818284590452353602874713527'], ['e^(1)', '2.7182818284590452353602874713527'], ['exp(ln(5))', '5'], ['exp(1000)', '1.9700711140170469938888793522433e+434'], ['exp(-1)', '0.36787944117144232159552377016146'], ['10^3', '1000'], ['10^-3', '0.001'], ['10^0.5', '3.1622776601683793319988935444327'], ['2^0.5', '1.4142135623730950488016887242097'], ['2^1.5', '2.8284271247461900976033774484194'], ['∛2', '1.2599210498948731647672106072782'], ['5 yroot 3', '1.7099759466766969893531088725439'], ['(2^(1/3))^3', '2'], ['2^(1/3)^3', '1.0260044847070385396918466232659'],
    ['e', '2.7182818284590452353602874713527'], ['pi', '3.1415926535897932384626433832795'], ['π', '3.1415926535897932384626433832795'], ['2π', '6.283185307179586476925286766559'], ['pi-pi', '0'], ['0.5!', '0.88622692545276'], ['1.5!', '1.3293403881791'], ['(-0.5)!', '1.7724538509055'], ['4.5!', '52.342777784554']]) is(t, w)

  // ---- programmer mode: 64 bits, bases, bit sums
  const P = (t, w, base = 10) => is(t, w, { mode: 'programmer', base })
  const Pbad = (t, w, base = 10) => bad(t, w, { mode: 'programmer', base })
  for (const [t, w] of [['9223372036854775807+1', '-9223372036854775808'], ['-9223372036854775808-1', '9223372036854775807'], ['9223372036854775807*2', '-2'], ['0-1', '-1'], ['7/2', '3'], ['-7/2', '-3'], ['7 mod 3', '1'], ['-7 mod 3', '-1'], ['7%3', '1'], ['2+3*4', '14'], ['(2+3)*4', '20'],
    ['5 and 3', '1'], ['5 or 3', '7'], ['5 xor 3', '6'], ['5^3', '6'], ['5&3', '1'], ['5|3', '7'], ['not 0', '-1'], ['~0', '-1'], ['not(5)', '-6'], ['1<<10', '1024'], ['1<<63', '-9223372036854775808'], ['1<<64', '0'], ['-16>>2', '-4'], ['-1>>63', '-1'], ['256>>4', '16'], ['1<<2+1', '8'], ['6 and 3 or 8', '10'], ['1 or 2 xor 3', '1'],
    ['0x10+1', '17'], ['0b1010', '10'], ['0o17', '15'], ['-9223372036854775808/-1', '-9223372036854775808'], ['100000000000000000000', '7766279631452241920'], ['-(5)', '-5'], ['--5', '5']]) P(t, w)
  for (const [t, w] of [['FF+1', '100'], ['ff+1', '100'], ['FFFFFFFFFFFFFFFF', 'FFFFFFFFFFFFFFFF'], ['FFFFFFFFFFFFFFFF+1', '0'], ['7FFFFFFFFFFFFFFF+1', '8000000000000000'], ['0-1', 'FFFFFFFFFFFFFFFF'], ['A*A', '64'], ['F0 and 3C', '30'], ['not F', 'FFFFFFFFFFFFFFF0'], ['ABC xor ABC', '0'], ['DEAD<<4', 'DEAD0'], ['10/3', '5']]) P(t, w, 16)
  for (const [t, w] of [['101+1', '110'], ['1111 and 1010', '1010'], ['1<<11', '1000'], ['0-1', '1'.repeat(64)]]) P(t, w, 2)
  for (const [t, w] of [['7+1', '10'], ['777+1', '1000'], ['0-1', '1777777777777777777777']]) P(t, w, 8)
  for (const [t, w] of [['5/0', E.ZERO], ['5 mod 0', E.ZERO], ['1.5', E.NAN], ['sin(1)', E.NAN], ['pi', E.NAN], ['2+', E.PART], ['5!', E.NAN]]) Pbad(t, w)
  Pbad('12', E.NAN, 2); Pbad('9', E.NAN, 8); Pbad('FG', E.NAN, 16); Pbad('A', E.NAN, 10)
  { const r = ev('255', { mode: 'programmer', base: 10 }); check('one number shown in all four bases', r.bases[16] === 'FF' && r.bases[10] === '255' && r.bases[8] === '377' && r.bases[2] === '11111111', J(r.bases)) }
  { const r = ev('-1', { mode: 'programmer', base: 10 }); check('a negative is two\'s complement in hex, octal and binary', r.bases[16] === 'FFFFFFFFFFFFFFFF' && r.bases[10] === '-1' && r.bases[8] === '1777777777777777777777' && r.bases[2] === '1'.repeat(64), J(r.bases)) }
  check('hex is grouped in fours', C.inBase(0xDEADBEEFn, 16, 'en-US') === 'DEAD BEEF')
  check('binary is grouped in fours', C.inBase(255n, 2, 'en-US') === '1111 1111' && C.inBase(5n, 2, 'en-US') === '101')
  check('octal is grouped in threes', C.inBase(342391n, 8, 'en-US') === '1 234 567')
  check('decimal uses the person\'s marks', C.inBase(-1234567n, 10, 'de-DE') === '-1.234.567' && C.inBase(1234567n, 10, 'en-US') === '1,234,567')

  // ---- random sums against BigInt worked the long way (exactness at scale)
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const bigRand = d => { let s = String(1 + Math.floor(rnd() * 9)); for (let i = 1; i < d; i++) s += Math.floor(rnd() * 10); return s }
  let ok = 0, n = 0, first = ''
  for (let i = 0; i < 300; i++) {
    const a = bigRand(1 + Math.floor(rnd() * 25)), b = bigRand(1 + Math.floor(rnd() * 25)), A = BigInt(a), B = BigInt(b)
    for (const [o, w] of [['+', A + B], ['-', A - B], ['*', A * B]]) { n++; const got = ev(`${a}${o}${b}`).value, want = w.toString(), fit = want.replace('-', '').length <= 32; if (!fit || got === want) ok++; else first ||= `${a}${o}${b} = ${got}, not ${want}` }
  }
  check(`${n} random whole-number sums are exact`, ok === n, first)
  ok = 0; n = 0; first = ''
  for (let i = 0; i < 300; i++) {
    const ia = bigRand(1 + Math.floor(rnd() * 8)), fa = bigRand(1 + Math.floor(rnd() * 8)), ib = bigRand(1 + Math.floor(rnd() * 8)), fb = bigRand(1 + Math.floor(rnd() * 8))
    const sc = 10n ** 8n, A = BigInt(ia) * sc + BigInt(fa.padEnd(8, '0')), B = BigInt(ib) * sc + BigInt(fb.padEnd(8, '0')), S = (A + B).toString().padStart(9, '0')
    const want = (S.slice(0, -8) + '.' + S.slice(-8)).replace(/\.?0+$/, ''); n++
    const got = ev(`${ia}.${fa}+${ib}.${fb}`).value; if (got === want) ok++; else first ||= `${ia}.${fa}+${ib}.${fb} = ${got}, not ${want}`
  }
  check(`${n} random decimal sums are exact (no 0.1 + 0.2 trouble)`, ok === n, first)
  ok = 0; n = 0; first = ''
  for (let i = 0; i < 200; i++) {
    const p = BigInt(1 + Math.floor(rnd() * 9999)), q = BigInt(1 + Math.floor(rnd() * 9999)); n++
    const got = ev(`${p}/${q}*${q}`).value; if (got === p.toString()) ok++; else first ||= `${p}/${q}*${q} = ${got}`
  }
  check(`${n} random a ÷ b × b come back to a exactly`, ok === n, first)
  ok = 0; n = 0; first = ''
  const W = x => BigInt.asIntN(64, x)
  for (let i = 0; i < 300; i++) {
    const a = W(BigInt('0x' + Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join(''))), b = W(BigInt(Math.floor(rnd() * 2 ** 31)) - 2n ** 30n) || 1n
    for (const [o, w] of [['+', W(a + b)], ['-', W(a - b)], ['*', W(a * b)], ['/', W(a / b)], [' mod ', W(a % b)], [' and ', a & b], [' or ', a | b], [' xor ', a ^ b]]) { n++; const t = `(${a})${o}(${b})`, got = ev(t, { mode: 'programmer', base: 10 }).value; if (got === w.toString()) ok++; else first ||= `${t} = ${got}, not ${w}` }
  }
  check(`${n} random 64-bit programmer sums wrap as a computer's do`, ok === n, first)

  // ---- how numbers are written
  const q = s => C.dec(s)
  for (const [x, loc, w] of [['1234567.891', 'en-US', '1,234,567.891'], ['1234567.891', 'de-DE', '1.234.567,891'], ['1234567.891', 'fr-FR', '1\u202f234\u202f567,891'], ['1234567', 'en-IN', '12,34,567'], ['-1234.5', 'en-US', '-1,234.5'], ['0.5', 'de-DE', '0,5'], ['1e40', 'en-US', '1e+40'], ['1.5e-20', 'de-DE', '1,5e-20'], ['999', 'en-US', '999'], ['1000', 'en-US', '1,000']]) {
    const got = C.shown(q(x), loc); check(`${x} is written ${w} in ${loc}`, got === w, J(got))
  }
  for (const [x, w] of [['0.1', '0.1'], ['-0', '0'], ['100', '100'], ['1.50', '1.5'], ['99999999999999999999999999999999', '99999999999999999999999999999999'], ['999999999999999999999999999999999', '1e+33'], ['99999999999999999999999999999999.6', '1e+32'], ['12345678901234567890123456789012345', '1.2345678901234567890123456789012e+34'], ['0.000123', '0.000123'], ['-0.00000000001', '-1e-11']]) check(`${x} is written ${w}`, C.plain(q(x)) === w, C.plain(q(x)))
  check('rounding to 32 digits rounds half up', C.plain(q('1.00000000000000000000000000000005')) === '1.0000000000000000000000000000001')

  // ---- the keys, one at a time (the state machine, no screen)
  const st0 = o => C.start({ locale: 'en-US', ...o })
  const keys = (list, o = {}, from) => { let s = from ?? st0(o); for (const k of list) s = C.press(s, k); return s }
  const show = (list, o) => C.view(keys(list, o))
  const K = (name, list, big, top, o) => { const v = show(list, o); check(name, v.big === big && (top === undefined || v.top === top), J({ big: v.big, top: v.top })) }
  K('nothing pressed shows 0', [], '0', '')
  K('digits are typed and grouped', ['1', '2', '3', '4', '5'], '12,345', '12,345')
  K('a leading 0 is dropped', ['0', '0', '7'], '7')
  K('the decimal point keeps what is typed', ['1', '.', '5', '0'], '1.50', '1.50')
  K('the point alone starts 0.', ['.', '5'], '0.5')
  K('a second point is ignored', ['1', '.', '2', '.', '3'], '1.23')
  K('2 + 3 shows the live answer', ['2', '+', '3'], '5', '2 + 3')
  K('2 + 3 × 4 = is 14', ['2', '+', '3', '*', '4', '='], '14', '2 + 3 × 4 =')
  K('0.1 + 0.2 = is 0.3', ['.', '1', '+', '.', '2', '='], '0.3')
  K('1 ÷ 3 × 3 = is exactly 1', ['1', '/', '3', '*', '3', '='], '1')
  K('1 ÷ 3 =, then × 3 = is exactly 1', ['1', '/', '3', '=', '*', '3', '='], '1')
  K('= again repeats the last step', ['2', '+', '3', '=', '='], '8')
  K('= again a third time', ['2', '*', '3', '=', '=', '='], '54')
  K('a second operator takes the first one\'s place', ['5', '+', '*', '2', '='], '10', '5 × 2 =')
  K('× then − is times a negative', ['5', '*', '-', '2', '='], '-10', '5 × -2 =')
  K('a sum may start with a minus', ['-', '5', '+', '2', '='], '-3')
  K('any other operator starts from 0', ['+', '5', '='], '5', '0 + 5 =')
  K('a trailing operator is dropped at =', ['5', '+', '='], '5')
  K('open brackets close themselves at =', ['(', '2', '+', '3', '*', '2', '='], '8', '(2 + 3 × 2) =')
  K('brackets change the order', ['(', '2', '+', '3', ')', '*', '4', '='], '20', '(2 + 3) × 4 =')
  K('a digit after a bracket multiplies', ['(', '2', ')', '3', '='], '6')
  K('a close bracket with nothing open is ignored', ['2', ')', '+', '1', '='], '3')
  K('√ goes round the number before it', ['9', 'sqrt'], '3', '√(9)')
  K('√ goes round a bracket', ['(', '7', '+', '9', ')', 'sqrt', '='], '4')
  K('√ with nothing before it opens a bracket', ['sqrt', '1', '6', '='], '4')
  K('x² squares the number before it', ['2', '+', '3', 'sq', '='], '11', '2 + 3² =')
  K('1/x', ['4', 'recip', '='], '0.25', '1/(4) =')
  K('n! is exact', ['2', '5', 'fact', '='], '15,511,210,043,330,985,984,000,000', undefined, { mode: 'scientific' })
  K('+/− flips the number being typed', ['5', 'neg'], '-5', '-5')
  K('+/− twice flips back', ['5', 'neg', 'neg'], '5')
  K('+/− on an answer', ['2', '+', '3', '=', 'neg'], '-5')
  K('+/− before digits starts a negative', ['neg', '4', '*', '2', '='], '-8')
  K('+/− after a bracket wraps it', ['(', '2', '+', '3', ')', 'neg', '='], '-5')
  K('percent: 50 + 10 % = 55', ['5', '0', '+', '1', '0', '%', '='], '55', '50 + 10% =')
  K('percent: 50 × 10 % = 5', ['5', '0', '*', '1', '0', '%', '='], '5')
  K('percent alone: 25 % = 0.25', ['2', '5', '%', '='], '0.25')
  K('percent: 200 − 15 % = 170', ['2', '0', '0', '-', '1', '5', '%', '='], '170')
  K('CE clears the number being typed', ['1', '2', '+', '3', '4', 'CE'], '12', '12 +')
  K('CE then a new number', ['1', '2', '+', '3', '4', 'CE', '5', '='], '17')
  K('CE clears a function it just made', ['2', '+', '9', 'sqrt', 'CE', '1', '='], '3')
  K('CE after = clears it all', ['2', '+', '3', '=', 'CE'], '0', '')
  K('C clears everything', ['1', '+', '2', 'C'], '0', '')
  K('backspace takes the last digit', ['1', '2', '3', 'back'], '12')
  K('backspace takes an operator', ['1', '2', '+', 'back', '*', '2', '='], '24')
  K('backspace on the last digit leaves nothing', ['7', 'back'], '0', '')
  K('backspace after = does nothing', ['2', '+', '3', '=', 'back'], '5', '2 + 3 =')
  K('a digit after = starts a new sum', ['2', '+', '3', '=', '7'], '7', '7')
  K('an operator after = carries on from the answer', ['2', '+', '3', '=', '*', '2', '='], '10', '5 × 2 =')
  K('dividing by zero says so', ['5', '/', '0', '='], E.ZERO, '5 ÷ 0 =')
  K('after an error a digit starts afresh', ['5', '/', '0', '=', '7'], '7', '7')
  K('after an error an operator starts from 0', ['5', '/', '0', '=', '+', '2', '='], '2')
  K('after an error C clears', ['5', '/', '0', '=', 'C'], '0', '')
  K('the live answer stays quiet while a sum can\'t be worked out yet', ['5', '/', '0'], '0', '5 ÷ 0')
  K('32 digits are the most that can be typed', [...'123456789012345678901234567890123'], '12,345,678,901,234,567,890,123,456,789,012')
  K('a huge answer is written in scientific notation', ['9', '9', '9', '9', '9', '^', '2', '0', '='], '9.9980001899886004844844963875922e+99')
  K('π then a digit multiplies', ['pi', '2', '='], '6.283185307179586476925286766559', undefined, { mode: 'scientific' })
  K('a digit then π multiplies', ['2', 'pi', '='], '6.283185307179586476925286766559', undefined, { mode: 'scientific' })
  K('sin 30 in degrees', ['3', '0', 'sin', '='], '0.5', 'sin(30) =', { mode: 'scientific' })
  K('tan 90 says Not defined', ['9', '0', 'tan', '='], E.UNDEF, undefined, { mode: 'scientific' })
  K('sin π in radians', ['pi', 'sin', '='], '0', undefined, { mode: 'scientific', angle: 'rad' })
  K('x^y', ['2', '^', '1', '0', '='], '1,024', '2^10 =', { mode: 'scientific' })
  K('y-root', ['2', '7', 'yroot', '3', '='], '3', undefined, { mode: 'scientific' })
  K('10^x on a number', ['3', 'p10', '='], '1,000', '10^(3) =', { mode: 'scientific' })
  K('log on a number', ['1', '0', '0', 'log', '='], '2', undefined, { mode: 'scientific' })
  K('mod', ['1', '7', 'mod', '5', '='], '2', '17 mod 5 =', { mode: 'scientific' })
  K('aliases: ×, ÷, − and ±', ['8', '÷', '2', '×', '3', '−', '1', '='], '11')
  K('Enter is =', ['2', '+', '2', 'Enter'], '4')
  K('a comma is the decimal point', ['1', ',', '5', '*', '2', '='], '3')
  // programmer keys
  K('hex digits A-F', ['hexF', 'hexF'], 'FF', 'FF', { mode: 'programmer', base: 16 })
  K('plain letters work as hex digits too (C alone is Clear)', ['A', 'B', 'D'], 'ABD', undefined, { mode: 'programmer', base: 16 })
  K('hex digits are ignored in decimal', ['hexA', '5'], '5', undefined, { mode: 'programmer', base: 10 })
  K('digits past the base are ignored (binary)', ['1', '2', '0', '1'], '101', undefined, { mode: 'programmer', base: 2 })
  K('digits past the base are ignored (octal)', ['7', '8', '9'], '7', undefined, { mode: 'programmer', base: 8 })
  K('the decimal point does nothing in programmer mode', ['5', '.', '5'], '55', undefined, { mode: 'programmer' })
  K('typing stops at 64 bits (hex)', [...'FFFFFFFFFFFFFFFFF'].map(c => 'hex' + c), 'FFFF FFFF FFFF FFFF', undefined, { mode: 'programmer', base: 16 })
  K('typing stops at the biggest 64-bit number (decimal)', [...'92233720368547758079'], '9,223,372,036,854,775,807', undefined, { mode: 'programmer' })
  K('the biggest plus one wraps round', [...'9223372036854775807', '+', '1', '='], '-9,223,372,036,854,775,808', undefined, { mode: 'programmer' })
  K('AND OR XOR', ['1', '2', 'and', '1', '0', 'or', '1', '='], '9', '12 AND 10 OR 1 =', { mode: 'programmer' })
  K('NOT goes round the number', ['0', 'not', '='], '-1', 'NOT(0) =', { mode: 'programmer' })
  K('^ is XOR in programmer mode', ['5', '^', '3', '='], '6', undefined, { mode: 'programmer' })
  K('% is mod in programmer mode', ['1', '7', '%', '5', '='], '2', undefined, { mode: 'programmer' })
  K('shifts', ['1', '<<', '8', '='], '256', '1 << 8 =', { mode: 'programmer' })
  K('whole-number division', ['7', '/', '2', '='], '3', undefined, { mode: 'programmer' })
  K('divide by zero in programmer mode', ['7', '/', '0', '='], E.ZERO, undefined, { mode: 'programmer' })
  K('a negative in hex', ['0', '-', '1', '='], 'FFFF FFFF FFFF FFFF', undefined, { mode: 'programmer', base: 16 })
  K('+/− in programmer mode', ['5', 'neg', '+', '2', '='], '-3', undefined, { mode: 'programmer' })
  { const v = show(['2', '5', '5'], { mode: 'programmer' }); check('all four bases show while typing', v.bases[16] === 'FF' && v.bases[10] === '255' && v.bases[8] === '377' && v.bases[2] === '1111 1111', J(v.bases)) }
  { let s = keys(['2', '5', '5'], { mode: 'programmer' }); s = C.setBase(s, 16); const v = C.view(s); check('changing base re-writes the number being typed', v.big === 'FF' && v.top === 'FF', J(v)); s = C.press(s, 'hexA'); check('and typing carries on in the new base', C.view(s).big === 'FFA' && C.view(s).bases[10] === '4,090', C.view(s).big) }
  { let s = keys(['1', '0'], { mode: 'programmer', base: 16 }); s = C.setBase(s, 2); check('16 in hex becomes 10000 in binary', C.view(s).big === '1 0000', C.view(s).big) }

  // ---- memory
  { let s = keys(['5', 'MS']); check('MS keeps a number', C.view(s).memory === '5'); s = keys(['C', '3', 'M+'], {}, s); check('M+ adds to it', C.view(s).memory === '8'); s = keys(['C', '2', 'M-'], {}, s); check('M− takes away', C.view(s).memory === '6')
    s = keys(['C', '1', '0', '+', 'MR', '='], {}, s); check('MR puts it in the sum', C.view(s).big === '16', C.view(s).big); s = keys(['MC'], {}, s); check('MC clears it', C.view(s).memory === null)
    check('MR with nothing in memory does nothing', C.press(s, 'MR') === s) }
  { let s = keys(['1', '/', '3', '=', 'MS', 'C', 'MR', '*', '3', '=']); check('memory keeps the exact value (1 ÷ 3, then × 3 is 1)', C.view(s).big === '1', C.view(s).big) }
  { let s = keys(['2', '+', '3', 'M+']); check('M+ uses the live answer while typing', C.view(s).memory === '5', C.view(s).memory) }
  { let s = keys(['7', 'MS']); s = C.setMode(s, 'programmer'); s = C.press(s, 'C'); s = C.press(s, 'MR'); check('memory crosses into programmer mode', C.view(s).big === '7', C.view(s).big) }

  // ---- history
  { let s = keys(['2', '+', '3', '=', '1', '/', '4', '=']); const h = s.hist; check('each sum = answer is kept', h.length === 2 && h[0].e === '2 + 3 =' && h[0].r === '5' && h[1].r === '0.25', J(h))
    s = C.recall(s, 0); check('picking one brings its answer back', C.view(s).big === '5' && C.view(s).top === '2 + 3 =', J(C.view(s)))
    s = C.press(s, '*'); s = C.press(s, '2'); s = C.press(s, '='); check('and you can carry on from it', C.view(s).big === '10')
    check('a lone number = is not kept', keys(['5', '=']).hist.length === 0)
    check('Clear history empties it', C.clearHistory(s).hist.length === 0)
    let t = st0(); for (let i = 0; i < 60; i++) t = keys(['1', '+', String(i % 10), '='], {}, C.press(t, 'C')); check('only the last 50 are kept', t.hist.length === 50 && t.hist[49].r === String(1 + 59 % 10), t.hist.length)
    const back = C.start({ history: t.hist, locale: 'en-US' }); check('saved history loads back', back.hist.length === 50 && C.view(C.recall(back, 49)).big === '10')
    check('broken saved history entries are dropped', C.start({ history: [{ e: 1 }, null, { e: 'x =', r: '1', v: 'q1/1' }] }).hist.length === 1)
    const third = keys(['1', '/', '3', '=']); check('history keeps the exact value, not the rounded words', C.view(keys(['*', '3', '='], {}, C.recall(third, 0))).big === '1')
    const huge = keys(['3', '0', '0', '0', 'fact', '='], { mode: 'scientific' }); check('a huge answer is kept short in history', huge.hist[0].v.length < 80, huge.hist[0].v.length); check('and comes back from it, all 32 digits shown', C.view(C.recall(huge, 0)).big === C.view(huge).big && C.view(huge).big === '4.1493596034378540855568670930866e+9130', C.view(C.recall(huge, 0)).big) }
  check('the error is not kept in history', keys(['5', '/', '0', '=']).hist.length === 0)
  check('= again is kept in history too', keys(['2', '+', '3', '=', '=']).hist.length === 2)

  // ---- modes and angles
  { let s = keys(['2', '+', '3']); s = C.setMode(s, 'scientific'); check('standard to scientific keeps the sum', C.view(s).top === '2 + 3' && C.view(s).big === '5'); s = C.setMode(s, 'programmer'); check('to programmer carries the value', C.view(s).big === '5' && s.mode === 'programmer'); s = C.setMode(s, 'standard'); check('and back', C.view(s).big === '5') }
  { let s = keys(['7', '.', '9']); s = C.setMode(s, 'programmer'); check('a fraction becomes a whole number in programmer mode', C.view(s).big === '7') }
  check('a bad mode is ignored', C.setMode(st0(), 'banana').mode === 'standard')
  check('angles default to degrees', st0().angle === 'deg' && C.start({ angle: 'rad' }).angle === 'rad')
  { let s = keys(['9', '0', 'sin'], { mode: 'scientific' }); check('sin 90° live is 1', C.view(s).big === '1'); s = C.setAngle(s, 'rad'); check('switching to radians works it out again', C.view(s).big === '0.89399666360055789051826949840421', C.view(s).big) }
  check('the saved mode and base load back', C.start({ mode: 'programmer', base: 16 }).base === 16 && C.start({ mode: 'programmer', base: 7 }).base === 10)

  // ---- typed and pasted text
  const typed = (t, o, from) => { const s = C.typeText(from ?? st0(o), t); return s && C.view(C.press(s, '=')) }
  for (const [t, w, o] of [['1,234.5', '1,234.5'], ['1 234.5', '1,234.5'], ['  42  ', '42'], ['-7', '-7'], ['2+3*4', '14'], ['2 × 3 − 1', '5'], ['10 ÷ 4', '2.5'], ['sqrt(16)+1', '5'], ['√9', '3'], ['sin(30)', '0.5'], ['sin 30 + 1', '1.5'], ['2pi', '6.283185307179586476925286766559'], ['50+10%', '55'], ['(1+2)*3', '9'], ['3!', '6'], ['2^10', '1,024'], ['1e5', '100,000'], ['1.5e3+1', '1,501'], ['8 mod 3', '2'], ['2+3=', '5'],
    ['FF and F0', 'F0', { mode: 'programmer', base: 16 }], ['0xFF + 1', '256', { mode: 'programmer' }], ['FFFF FFFF', 'FFFF FFFF', { mode: 'programmer', base: 16 }], ['5 << 2', '20', { mode: 'programmer' }], ['not 0', '-1', { mode: 'programmer' }]]) {
    const v = typed(t, o); check(`pasting "${t}" gives ${w}`, v?.big === w, J(v?.big))
  }
  for (const t of ['hello', 'rm -rf', '2 $ 3', '<script>', 'GG']) check(`pasting "${t}" is refused`, C.typeText(st0(), t) === null)
  check('pasting hex letters in decimal programmer mode is refused', C.typeText(st0({ mode: 'programmer' }), 'FF') === null)
  { const s = C.typeText(st0({ locale: 'de-DE' }), '1.234,5'); check('pasting a German number in Germany', C.view(s).big === '1.234,5', C.view(s).big) }
  { const s = C.typeText(keys(['2', '+', '3', '=']), '*2'); check('pasting an operator carries on from the answer', C.view(C.press(s, '=')).big === '10') }
  { const s = C.typeText(keys(['2', '+']), '40'); check('pasting a number puts it where the number goes', C.view(s).top === '2 + 40' && C.view(s).big === '42', J(C.view(s))) }
  { const s = C.typeText(keys(['2', '+', '3', '=']), '7'); check('pasting a number after = starts afresh', C.view(s).big === '7' && C.view(s).top === '7') }
  { const s = C.typeText(st0(), '123456789012345678901234567890123456'); check('pasting a number past 32 digits keeps it exactly', C.view(C.press(C.press(C.press(s, '-'), '1'), '=')).big === '1.2345678901234567890123456789012e+35') }
  { const s = C.typeText(keys(['5', '/', '0', '=']), '3'); check('pasting after an error starts afresh', C.view(s).big === '3' && !s.err) }

  // ---- the view and copying
  { const v = C.view(keys(['1', '2', '3', '4', '.', '5', '='])); check('copy gives the plain number', v.copy === '1234.5', v.copy) }
  { const v = C.view(keys(['1', '2', '3', '4', '.', '5', '='], { locale: 'de-DE' })); check('copy uses the person\'s decimal mark', v.copy === '1234,5', v.copy) }
  { const v = C.view(keys(['hexF', 'hexF', '='], { mode: 'programmer', base: 16 })); check('copy in programmer mode gives the base shown, no spaces', v.copy === 'FF', v.copy) }
  { const v = C.view(keys(['5', '/', '0', '='])); check('nothing to copy after an error', v.copy === '' && v.err) }
  { const v = C.view(keys(['2', '+', '3'])); check('the live answer is marked live', v.live === true && C.view(keys(['2'])).live === false) }
  { const s = st0(), p = st0({ mode: 'programmer' }); check('press with an unknown key changes nothing', C.press(s, 'banana') === s && C.press(s, 'and') === s && C.press(p, 'sin') === p && C.press(p, '.') === p && C.press(s, 'hexA') === s) }
  check('press never changes the state it was given', (() => { const s = keys(['2', '+']); const before = J(s); keys(['3', '=', 'C'], {}, s); return J(s) === before })())
  for (const v of [C.dec('1.5'), C.dec('-0.001'), 123n, -5n]) { const back = C.unpack(C.pack(v)); check(`pack and unpack ${typeof v === 'bigint' ? v : C.plain(v)}`, typeof v === 'bigint' ? back === v : C.plain(back) === C.plain(v)) }
  check('unpack refuses junk', C.unpack('zzz') === null && C.unpack(5) === null && C.unpack('q1/0') === null)
  check('sizes for the floating window', C.sizes.standard.w >= 320 && C.sizes.scientific.w > C.sizes.standard.w && C.sizes.programmer.h >= C.sizes.scientific.h)
}

// run on its own: one line a check, a count, and exit code 1 if anything failed
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  let good = 0, badN = 0
  await calcChecks((name, ok, extra = '') => { ok ? good++ : badN++; console.log((ok ? 'pass  ' : 'FAIL  ') + name + (ok ? '' : '  ' + String(extra).slice(0, 400))) })
  console.log(`${good} passed, ${badN} failed`)
  process.exit(badN ? 1 : 0)
}
