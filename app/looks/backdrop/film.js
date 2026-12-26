// Shows one picture or video as a place with depth: near things move more than far ones, and it breaks into blocks while the camera flies.
const VS = `#version 300 es
void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(p, 0, 1); }`
const FS = `#version 300 es
precision highp float; precision highp int; out vec4 o;
uniform sampler2D pic, deep, pic0, deep0; uniform vec2 size, lean; uniform vec4 view, span; uniform float t, push, blocks, par, swap, dim, lod, gpu, veil; uniform vec3 accent, state;
uniform int kinds[4]; uniform vec4 areas[4]; uniform float powers[4];
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float inside(vec2 u, vec4 a){ vec2 e = max(a.zw * .18, .004), l = smoothstep(a.xy - e, a.xy + e, u), h = 1. - smoothstep(a.xy + a.zw - e, a.xy + a.zw + e, u); return l.x * l.y * h.x * h.y; }
void main(){
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size, asp = vec2(size.x / size.y, 1), q = p; float edge = 0., lift = 0.;
  // while flying, tiles rise and settle with the speed of the camera
  if (blocks > .002) { vec2 n = floor(asp * 34.), c = floor(p * n), f = fract(p * n) - .5; lift = blocks * (.35 + .65 * noise(c * .23 + t * .5)); q = (c + .5 + f * (1. - lift * .34)) / n; vec2 g = abs(f); edge = smoothstep(.5 - .1 * lift, .5, max(g.x, g.y)) * lift; q += (vec2(hash(c), hash(c + 7.)) - .5) * lift * .012; }
  vec2 base = view.xy + (q - .5) * span.xy / view.z, u = base;
  for (int i = 0; i < 4; i++) { float d = textureLod(deep, clamp(u, 0., 1.), 0.).r - .45; u = base + lean * d * par / view.z - (q - .5) * span.xy / view.z * d * push; }
  for (int i = 0; i < 4; i++) if (kinds[i] == 2) { float w = inside(u, areas[i]) * powers[i]; u += vec2(noise(vec2(u.x * 38., u.y * 150. - t * 1.1)) - .5, noise(vec2(u.x * 60. + 9., u.y * 190. - t * 1.5)) - .5) * vec2(.0075, .0035) * w; }
  u = clamp(u, .0005, .9995); vec3 c = texture(pic, u).rgb; if (swap < 1.) { vec2 v = clamp(.5 + (q - .5) * span.zw / view.w, 0., 1.); float s = smoothstep(0., 1., clamp(swap * 1.6 - noise(floor(p * asp * 34.) * .31) * .6, 0., 1.)); c = mix(texture(pic0, v).rgb, c, s); }
  // its own bright spots breathe with the graphics card
  if (lod > 0.) { vec3 b = textureLod(pic, u, lod).rgb; float l = smoothstep(.55, .95, max(b.r, max(b.g, b.b))); c += b * l * (.05 + .22 * gpu) * (.8 + .2 * sin(t * 1.3)); }
  for (int i = 0; i < 4; i++) { int k = kinds[i]; if (k == 0 || k == 2) continue; float w = inside(u, areas[i]) * powers[i]; if (w < .002) continue; vec2 s = p * asp;
    if (k == 1) c += (c * 1.3 + accent * .1) * w * (.55 + .45 * sin(t * 1.7 + noise(vec2(t * .6)) * 4.)) * smoothstep(.15, .8, max(c.r, max(c.g, c.b)));
    else if (k == 6) c = mix(c, mix(c, vec3(.72, .78, .86), .55), w * smoothstep(.35, .85, noise(u * vec2(3., 6.) + vec2(t * .05, 0)) * .65 + noise(u * vec2(8., 14.) - vec2(t * .07, 0)) * .35));
    else for (int j = 0; j < 3; j++) { float z = 1. + float(j) * .7; vec2 g; float a = 0.;
      if (k == 5) { g = (s + lean * z * .4) * vec2(46., 2.6) * z + vec2(s.y * 3., -t * (5.5 + z)); vec2 id = floor(g), f = fract(g) - .5; if (hash(id) > .72) a = smoothstep(.09, .0, abs(f.x + (hash(id + 3.) - .5) * .6)) * smoothstep(.5, .1, abs(f.y)) * .3; c += vec3(.7, .8, .95) * a * w; }
      else { float v = k == 4 ? -.42 : .06; g = (s + lean * z * .5) * 9. * z + vec2(sin(t * .3 + z * 2.) * .5, t * v * (1. + z * .4)); vec2 id = floor(g), f = fract(g) - .5 - (vec2(hash(id), hash(id + 5.)) - .5) * .7; float r = k == 4 ? .055 : .024; if (hash(id + 11.) > .55) a = smoothstep(r, 0., length(f)) * (.45 + .55 * sin(t * (.6 + hash(id)) + hash(id) * 6.28)); c += mix(accent, vec3(1), k == 4 ? .9 : .45) * max(a, 0.) * w * .9; } } }
  c *= 1. - edge * .55; c += accent * edge * .1;
  // quiet the picture where words sit
  float side = smoothstep(.30, .0, min(p.x, 1. - p.x)), low = smoothstep(.56, .98, p.y), high = smoothstep(.16, 0., p.y); c *= (1. - dim) * (1. - veil * .3) * (1. - .42 * max(side, max(low, high * .8)));
  c = mix(c, c * .5 + state * .16, smoothstep(.75, 1.1, p.y) * .5); o = vec4(c + (hash(gl_FragCoord.xy + fract(t)) - .5) / 255., 1); }`
export function film(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) throw Error('This PC cannot draw the background')
  const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(pr, h) } gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr); gl.bindVertexArray(gl.createVertexArray())
  const at = {}, u = n => at[n] ??= gl.getUniformLocation(pr, n), most = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE))
  const tex = (src, mip) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); if (mip) gl.generateMipmap(gl.TEXTURE_2D); return x }
  const dot = document.createElement('canvas'); dot.width = dot.height = 1; const blank = tex(dot), KIND = { glow: 1, water: 2, dust: 3, snow: 4, rain: 5, mist: 6 }; let now = null, old = null
  const free = s => { if (s) { gl.deleteTexture(s.pic); gl.deleteTexture(s.deep) } }
  return {
    most, /// a new picture takes over from the one showing, block by block
    show({ image, video, deep, w, h }) { free(old); old = now; now = { pic: tex(video ?? image, !video), deep: tex(deep), w, h, video, mip: !video } },
    draw(s) { if (!now) { gl.clearColor(.03, .04, .07, 1); gl.clear(gl.COLOR_BUFFER_BIT); return } const W = canvas.width, H = canvas.height; gl.viewport(0, 0, W, H)
      if (now.video && now.video.readyState >= 2 && s.fresh) { gl.bindTexture(gl.TEXTURE_2D, now.pic); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, now.video) }
      const sp = i => { const a = W / H / (i.w / i.h); return a < 1 ? [a, 1] : [1, 1 / a] }; [now.pic, now.deep, old?.pic ?? blank].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x) }); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u('pic'), 0); gl.uniform1i(u('deep'), 1); gl.uniform1i(u('pic0'), 2)
      gl.uniform2f(u('size'), W, H); gl.uniform2f(u('lean'), s.lean[0], s.lean[1]); gl.uniform4f(u('view'), s.x, s.y, s.zoom, 1.06); gl.uniform4f(u('span'), ...sp(now), ...sp(old ?? now)); for (const k of ['t', 'push', 'blocks', 'par', 'swap', 'dim', 'gpu', 'veil']) gl.uniform1f(u(k), s[k]); gl.uniform1f(u('lod'), now.mip ? 4.5 : 0); gl.uniform3f(u('accent'), ...s.accent); gl.uniform3f(u('state'), ...s.state)
      const k = new Int32Array(4), a = new Float32Array(16), p = new Float32Array(4); s.effects.forEach((e, i) => { k[i] = KIND[e.kind]; a.set(e.area, i * 4); p[i] = e.power }); gl.uniform1iv(u('kinds'), k); gl.uniform4fv(u('areas'), a); gl.uniform1fv(u('powers'), p); gl.drawArrays(gl.TRIANGLES, 0, 3) },
    settled() { free(old); old = null }, get size() { return now },
  }
}
