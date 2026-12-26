// A miniature table drawn with hand-written WebGL2: blocks with sunlight, real shadows, lamp light, bloom and tilt-shift depth.
const BOX = `const vec3 P[8]=vec3[8](vec3(-1,-1,-1),vec3(1,-1,-1),vec3(1,1,-1),vec3(-1,1,-1),vec3(-1,-1,1),vec3(1,-1,1),vec3(1,1,1),vec3(-1,1,1));
const int I[36]=int[36](4,5,6,4,6,7,1,0,3,1,3,2,3,7,6,3,6,2,0,1,5,0,5,4,5,1,2,5,2,6,0,4,7,0,7,3);const vec3 F[6]=vec3[6](vec3(0,0,1),vec3(0,0,-1),vec3(0,1,0),vec3(0,-1,0),vec3(1,0,0),vec3(-1,0,0));const vec2 Q[6]=vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));`
const VS = `#version 300 es
precision highp float;layout(location=0)in vec4 a;layout(location=1)in vec4 b;layout(location=2)in vec4 c;uniform mat4 uV,uS;uniform int uShadow;out vec3 vP,vN,vC;out vec4 vL;out vec2 vU,vZ;out float vE;${BOX}
void main(){vec3 v=P[I[gl_VertexID]]*.5,n=F[gl_VertexID/6];vU=Q[gl_VertexID%6];vec3 s=b.xyz;int f=gl_VertexID/6;vZ=f<2?s.xy:f<4?s.xz:s.zy;v*=s;float q=sin(a.w),k=cos(a.w);mat3 m=mat3(k,0,-q,0,1,0,q,0,k);vec3 p=a.xyz+m*v;vP=p;vN=m*n;vC=c.rgb;vE=c.a;vL=uS*vec4(p+vN*.05,1.);gl_Position=uShadow==1?uS*vec4(p,1.):uV*vec4(p,1.);}`
const FS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2DShadow;in vec3 vP,vN,vC;in vec4 vL;in vec2 vU,vZ;in float vE;uniform int uShadow;uniform sampler2DShadow uM;uniform vec3 uSun,uSunC,uSky,uEye;uniform vec4 uLp[10];uniform vec3 uLc[10];out vec4 o;
void main(){if(uShadow==1){o=vec4(1);return;}vec3 N=normalize(vN),V=normalize(uEye-vP);vec3 col=vC*vC;
 vec3 l=vL.xyz/vL.w*.5+.5;float sh=0.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)sh+=texture(uM,vec3(l.xy+vec2(x,y)*1.3/2048.,l.z-.0011));sh/=9.;if(l.x<0.||l.x>1.||l.y<0.||l.y>1.)sh=1.;
 float d=max(dot(N,uSun),0.)*sh;vec3 amb=uSky*(.62+.38*N.y);float ao=mix(.62,1.,smoothstep(0.,.9,vP.y+max(N.y,0.)*.9));vec3 li=uSunC*d+amb*ao;
 for(int i=0;i<10;i++){vec3 q=uLp[i].xyz-vP;float r=dot(q,q);li+=uLc[i]*uLp[i].w*(.25+.75*max(dot(N,normalize(q)),0.))/(1.+r*.55);}
 vec2 e=min(vU,1.-vU)*vZ;float ed=min(e.x,e.y),w=fwidth(ed)+.012;float bev=1.-smoothstep(.0,w*1.6,ed);
 vec3 H=normalize(uSun+V);float sp=pow(max(dot(N,H),0.),38.)*sh*.22;vec3 c=col*li*(1.+bev*.32)+uSunC*sp+col*vE*3.;o=vec4(c,1.);}`
const BV = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,.9999,1.);}`
const PF = `#version 300 es
precision highp float;uniform sampler2D uA,uB,uC;uniform vec2 uD;uniform int uM;uniform float uT,uFy,uSoft,uNight;uniform vec3 uTop,uLow;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uD;if(uM==5){float g=length((u-vec2(.5,.55))*vec2(1.3,1.));o=vec4(mix(uTop,uLow,smoothstep(.1,.95,g)),1.);return;}
 if(uM==0){vec3 c=texture(uA,u).rgb;float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(1.05,2.2,l),1.);}
 else if(uM==1||uM==2){vec2 t=(uM==1?vec2(1,0):vec2(0,1))/vec2(textureSize(uA,0));vec3 c=texture(uA,u).rgb*.227;c+=(texture(uA,u+t*1.385).rgb+texture(uA,u-t*1.385).rgb)*.316;c+=(texture(uA,u+t*3.231).rgb+texture(uA,u-t*3.231).rgb)*.0703;o=vec4(c,1.);}
 else if(uM==3)o=vec4(texture(uA,u).rgb,1.);
 else{float k=smoothstep(.2,.56,abs(u.y-uFy))*uSoft;vec3 c=mix(texture(uA,u).rgb,texture(uC,u).rgb,k)+texture(uB,u).rgb*.17;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));vec2 q=u-.5;c*=1.-dot(q,q)*mix(.22,.5,uNight);c+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.98,78.23)))*43758.5)-.5)/200.;o=vec4(c,1.);}}`
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o }
const sub = (a, b) => a.map((x, i) => x - b[i]), nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l) }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const lookAt = (e, t) => { const z = nrm(sub(e, t)), x = nrm(crs([0, 1, 0], z)), y = crs(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]) }
const persp = (f, a, n, r) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]) }
const ortho = (s, n, r) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (r - n), 0, 0, 0, -(r + n) / (r - n), 1])
export const YAW = .62, FOV = .34
export function world(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw Error('This PC cannot draw the 3D scene.')
  const make = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x) } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n) } return { p, u } }
  let box, post, vao, vbo, sm, buf; const MAX = 2400, data = new Float32Array(MAX * 12)
  const init = () => {
    gl.getExtension('EXT_color_buffer_float'); box = make(VS, FS); post = make(BV, PF); buf = null; vao = gl.createVertexArray(); vbo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1) }
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); sm = { t, f }
  }; init(); canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', init)
  const target = (w, h) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R11F_G11F_B10F, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h } }
  const targets = (W, H) => { if (buf) { for (const b of [buf.scene, ...buf.a, ...buf.b, buf.sum, ...buf.d]) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f) } gl.deleteFramebuffer(buf.ms); buf.rb.forEach(x => gl.deleteRenderbuffer(x)) } const ms = gl.createFramebuffer(), rb = [gl.createRenderbuffer(), gl.createRenderbuffer()]; gl.bindFramebuffer(gl.FRAMEBUFFER, ms); [[gl.R11F_G11F_B10F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([fmt, at], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, fmt, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb[i]) }); const z = [4, 8, 16]; buf = { W, H, ms, rb, scene: target(W, H), a: z.map(d => target(W / d | 0, H / d | 0)), b: z.map(d => target(W / d | 0, H / d | 0)), sum: target(W / 4 | 0, H / 4 | 0), d: [0, 1].map(() => target(W / 3 | 0, H / 3 | 0)) } }
  const tex = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t) }
  const pass = (m, dst, a) => { const w = dst?.w ?? canvas.width, h = dst?.h ?? canvas.height; gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.f ?? null); gl.viewport(0, 0, w, h); if (a) tex(0, a.t); gl.uniform1i(post.u.uM, m); gl.uniform2f(post.u.uD, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  let VP = null; const cam = { eye: [0, 0, 0] }
  return {
    data, MAX,
    // eye position for a point on the table, seen from a distance, shifted so the point lands at (sx, sy) on screen
    view(t, dist, pitch, sx, sy, sway = 0) { const W = canvas.width, H = canvas.height, y = YAW + sway, e = [t[0] + Math.sin(y) * Math.cos(pitch) * dist, t[1] + Math.sin(pitch) * dist, t[2] + Math.cos(y) * Math.cos(pitch) * dist], p = persp(FOV, W / H, 4, 160); p[8] = -sx; p[9] = -sy; cam.eye = e; VP = mul(p, lookAt(e, t)) },
    project(p) { const c = [0, 1, 3].map(r => VP[r] * p[0] + VP[4 + r] * p[1] + VP[8 + r] * p[2] + VP[12 + r]); return [(c[0] / c[2] + 1) / 2 * canvas.width, (1 - c[1] / c[2]) / 2 * canvas.height] },
    draw(n, q) {
      const W = canvas.width, H = canvas.height; if (!buf || buf.W !== W || buf.H !== H) targets(W, H); const c = q.centre, S = mul(ortho(q.reach, 1, 120), lookAt([c[0] + q.sun[0] * 60, q.sun[1] * 60, c[2] + q.sun[2] * 60], [c[0], 0, c[2]]))
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * 12); const u = box.u
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.useProgram(box.p); tex(0, null); gl.uniform1i(u.uM, 0); gl.uniformMatrix4fv(u.uS, false, S); gl.uniform1i(u.uShadow, 1); gl.bindFramebuffer(gl.FRAMEBUFFER, sm.f); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n)
      gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.useProgram(post.p); gl.uniform1i(post.u.uA, 0); gl.uniform1i(post.u.uB, 1); gl.uniform1i(post.u.uC, 2); gl.uniform3fv(post.u.uTop, q.top); gl.uniform3fv(post.u.uLow, q.low); pass(5, { f: buf.ms, w: W, h: H })
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(box.p); tex(0, sm.t); gl.uniform1i(u.uShadow, 0); gl.uniformMatrix4fv(u.uV, false, VP); gl.uniform3fv(u.uSun, q.sun); gl.uniform3fv(u.uSunC, q.sunC); gl.uniform3fv(u.uSky, q.sky); gl.uniform3fv(u.uEye, cam.eye); gl.uniform4fv(u.uLp, q.lp); gl.uniform3fv(u.uLc, q.lc); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n); gl.disable(gl.CULL_FACE)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buf.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, buf.scene.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])
      gl.disable(gl.DEPTH_TEST); gl.useProgram(post.p); pass(3, buf.d[0], buf.scene); for (let i = 0; i < 2; i++) { pass(1, buf.d[1], buf.d[0]); pass(2, buf.d[0], buf.d[1]) }
      buf.a.forEach((a, i) => { pass(i ? 3 : 0, a, i ? buf.a[i - 1] : buf.scene); pass(1, buf.b[i], a); pass(2, a, buf.b[i]) }); gl.bindFramebuffer(gl.FRAMEBUFFER, buf.sum.f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); buf.a.forEach(a => pass(3, buf.sum, a)); gl.disable(gl.BLEND)
      tex(1, buf.sum.t); tex(2, buf.d[0].t); gl.uniform1f(post.u.uT, q.t % 10); gl.uniform1f(post.u.uFy, q.fy); gl.uniform1f(post.u.uSoft, q.soft); gl.uniform1f(post.u.uNight, q.night); pass(4, null, buf.scene); tex(1, null); tex(2, null); tex(0, null)
    },
  }
}
