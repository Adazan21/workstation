// The living wallpaper: a landscape made of the PC's last minutes of load (CPU left, GPU right), and the cube that shows Claude's state.
// The second colour each state drifts toward, for light with depth.
const DEBRIS = 46
const PAIR = { idle: '#8b6bff', busy: '#2fd0e8', waiting: '#ff6f91' }
const ROWS = 46, COLS = 84, N = 5
const VS = `#version 300 es
precision highp float;
uniform float uT,uWork,uWait,uScroll,uAsp,uSpin,uTilt,uScale;uniform vec2 uC,uCam;uniform int uKind;uniform vec2 uH[${ROWS}];uniform vec3 uCol,uCol2;uniform float uDim;uniform vec4 uSat[6];uniform vec3 uSatCol[6];
out vec3 vC,vP,vN;out float vFog,vE;out vec2 vUV;
const vec2 Q[6]=vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));
const vec3 P[8]=vec3[8](vec3(-1,-1,-1),vec3(1,-1,-1),vec3(1,1,-1),vec3(-1,1,-1),vec3(-1,-1,1),vec3(1,-1,1),vec3(1,1,1),vec3(-1,1,1));
const int I[36]=int[36](4,5,6,4,6,7,1,0,3,1,3,2,3,7,6,3,6,2,0,1,5,0,5,4,5,1,2,5,2,6,0,4,7,0,7,3);
const vec3 F[6]=vec3[6](vec3(0,0,1),vec3(0,0,-1),vec3(0,1,0),vec3(0,-1,0),vec3(1,0,0),vec3(-1,0,0));
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
mat3 ry(float a){float s=sin(a),c=cos(a);return mat3(c,0,-s,0,1,0,s,0,c);}mat3 rx(float a){float s=sin(a),c=cos(a);return mat3(1,0,0,0,c,s,0,-s,c);}
float ease(float x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
void main(){vec3 v=P[I[gl_VertexID]],n=F[gl_VertexID/6];vFog=0.;vE=0.;vP=vec3(0);vUV=Q[gl_VertexID%6];
 if(uKind==0){int c=gl_InstanceID%${COLS},r=gl_InstanceID/${COLS};float x=(float(c)-${((COLS - 1) / 2).toFixed(1)})*.62,id=float(r)-uScroll;
  vec2 s=uH[r];float side=smoothstep(-3.,3.,x);float load=mix(s.x,s.y,side);float seed=n2(vec2(x*.55,float(r)*.35-floor(uT/2.)*.35+uT*0.));
  float hgt=.06+pow(load,1.15)*3.5*(.16+.84*seed)*smoothstep(1.2,6.,abs(x));float z=-id*.62+5.6;
  vec3 p=vec3(x,v.y>0.?hgt:0.,z)+vec3(v.x,0,v.z)*.27;p.x-=uCam.x*.5;p.y-=2.5+uCam.y*.25;p.z-=7.4;
  gl_Position=vec4(p.x*1.55/uAsp,p.y*1.55-p.z*.0,(-p.z-.1)*1.002-.2,-p.z);gl_Position.y+=.12*-p.z;
  float l=n.y>.5?1.:n.z>.5?.5:.32;float k=clamp(hgt/3.2,0.,1.);vec3 base=mix(vec3(.085,.105,.165),vec3(.16,.42,1.),smoothstep(0.,.55,k)*.75);base=mix(base,vec3(.3,.85,1.),smoothstep(.45,1.,k)*.7);base+=vec3(.12,.3,.6)*exp(-abs(id-3.)*.9)*load;vC=base*l;vP=p;vN=n;vE=-1.;vFog=max(smoothstep(6.,29.,-p.z),(1.-smoothstep(2.6,7.5,-p.z))*.82);vFog=max(vFog,uDim);
 }else{vec3 col=uCol;vec3 p;float s;
  if(uKind==1){int i=gl_InstanceID;vec3 g=vec3(i%${N},(i/${N})%${N},i/${N * N})-2.;float r=h(g.xy+g.z*7.);
   float cyc=fract(uT/5.2-(2.-g.y)*.022-r*.03);float b=ease(cyc/.34-.18)*(1.-ease((cyc-.62)/.2));b=mix(b,b*b*(3.-2.*b),.5)*uWork;
   p=g*(1.+b*(.55+.5*r));p+=normalize(g+.001)*b*.5*r;p.y+=uWait*.32*sin(uT*3.2+g.x*.5+g.z*.5);
   mat3 self=ry(b*3.14159*(r>.5?1.:-1.));s=.462;v=self*(v*s);n=self*n;p=p+v;col=mix(uCol,uCol2,clamp(.5+(g.x*.5-g.y*.8+g.z*.3)/4.2,0.,1.))*(.82+.34*r);vE=.16+b*.5+uWait*.25*(.5+.5*sin(uT*3.2));
   mat3 m=rx(.52+uTilt)*ry(.7854+uSpin);p=m*p;n=m*n;
   float w=1.-p.z*.045;gl_Position=vec4(uC+p.xy*vec2(1./uAsp,1.)*uScale,-p.z*.02,w);gl_Position.xy=uC*w+p.xy*vec2(1./uAsp,1.)*uScale;
  }else if(uKind==3){float i=float(gl_InstanceID);vec3 q=vec3(h(vec2(i,1.)),h(vec2(i,2.)),h(vec2(i,3.)));float z=mix(3.,15.,q.z),t=uT*(.02+.03*q.x);vec3 c=vec3((q.x*2.-1.)*z*uAsp*.7,mix(-1.2,6.,fract(q.y+t*.35)),-z);c.x+=sin(uT*.2+i)*.3-uCam.x*2.4/z;c.y-=uCam.y*1./z;mat3 m=ry(uT*.3*(q.x+.3)+i)*rx(uT*.22+i);float f=smoothstep(-1.2,0.,c.y)*(1.-smoothstep(4.,6.,c.y));p=c+m*(v*(.03+.075*q.y)*f);n=m*n;col=mix(uCol,uCol2,q.y);gl_Position=vec4(p.x*1.55/uAsp,p.y*1.55+.12*z,(z-.1)*1.002-.2,-p.z);vE=.12;if(abs(c.x*1.55/uAsp/z)<.36)gl_Position=vec4(2,2,2,1);col*=1.-smoothstep(8.,16.,z)*.6;
  }else{vec4 q=uSat[gl_InstanceID];col=uSatCol[gl_InstanceID];mat3 m=rx(.52)*ry(uT*.5+float(gl_InstanceID));p=m*(v*q.w);n=m*n;gl_Position=vec4(q.x+p.x/uAsp,q.y+p.y,q.z*.1-p.z,1.);}
  float d=max(dot(n,normalize(vec3(-.42,.72,.62))),0.);float rim=pow(1.-abs(n.z),2.);vC=col*(.26+.84*d)+vec3(1.)*pow(d,6.)*.28+col*rim*.16;}
}`
const FS = `#version 300 es
precision highp float;in vec3 vC,vP,vN;in float vFog,vE;in vec2 vUV;uniform vec3 uLit;uniform vec3 uL;uniform float uPow;uniform vec4 uRing;out vec4 o;
void main(){vec2 e=min(vUV,1.-vUV);float w=fwidth(vUV.x)+fwidth(vUV.y);
 if(vE<0.){vec3 d=uL-vP;float r2=dot(d,d);float lam=max(dot(normalize(vN),normalize(d)),0.)*.8+.2;vec3 c=vC+uLit*lam*uPow*9./(4.+r2*1.6);
  float dist=length((vP-uL).xz);for(int i=0;i<4;i++){float a=uRing[i];if(a<0.)continue;float q=dist-a*11.;c+=uLit*exp(-q*q*1.6)*(1.-a/2.2)*.95*(vN.y>.5?1.:.45);}
  c+=vC*(1.-smoothstep(0.,.035+w,min(e.x,e.y)))*.55;o=vec4(mix(c,vec3(.03,.036,.055),vFog),1.);
 }else{float edge=1.-smoothstep(0.,.05+w,min(e.x,e.y));o=vec4(vC*(1.+vE)+vC*edge*(.35+vE),1.);}}`
const BV = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,.9999,1.);}`
const BF = `#version 300 es
precision highp float;uniform vec2 uR,uC;uniform vec3 uCol;uniform float uS,uAsp;out vec4 o;
void main(){vec2 p=gl_FragCoord.xy/uR*2.-1.;vec2 d=(p-uC)*vec2(uAsp,1.);float g=exp(-dot(d,d)/(uS*uS*20.));float hz=exp(-pow((p.y+.12)*2.6,2.));
 vec3 c=vec3(.043,.051,.071)+vec3(.02,.04,.085)*hz+uCol*g*.2;c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5)-.5)/255.;o=vec4(c,1.);}`
const LV = `#version 300 es
uniform vec2 uA,uB;uniform float uAsp,uPx;out float vU;void main(){float u=float(gl_VertexID/2)/40.;vec2 m=vec2(mix(uA.x,uB.x,.35),uB.y);vec2 p=mix(mix(uA,m,u),mix(m,uB,u),u),q=mix(m-uA,uB-m,u)*vec2(uAsp,1.);vec2 n=normalize(vec2(-q.y,q.x)+1e-5);p+=n*vec2(1./uAsp,1.)*uPx*(gl_VertexID%2==0?1.:-1.);vU=u;gl_Position=vec4(p,.5,1.);}`
const LF = `#version 300 es
precision highp float;in float vU;uniform vec3 uCol;uniform float uT,uOn,uAl;out vec4 o;void main(){float k=fract(vU-uT*.45);float g=uOn*smoothstep(.75,1.,k);float a=(.35+g*.9)*smoothstep(0.,.25,vU)*uAl;o=vec4(uCol*(1.+g),1.)*min(a,1.);}`
const QF = `#version 300 es
precision highp float;uniform sampler2D uA,uB;uniform vec2 uD;uniform int uM;uniform float uT;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uD;if(uM==0){vec2 t=1./vec2(textureSize(uA,0));vec3 c=vec3(0);for(int x=-1;x<=1;x+=2)for(int y=-1;y<=1;y+=2)c+=texture(uA,u+vec2(x,y)*t).rgb;c*=.25;float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(.35,1.15,l),1.);}
 else if(uM==1||uM==2){vec2 t=(uM==1?vec2(1,0):vec2(0,1))/vec2(textureSize(uA,0));vec3 c=texture(uA,u).rgb*.227;c+=(texture(uA,u+t*1.385).rgb+texture(uA,u-t*1.385).rgb)*.316;c+=(texture(uA,u+t*3.231).rgb+texture(uA,u-t*3.231).rgb)*.0703;o=vec4(c,1.);}
 else if(uM==3)o=vec4(texture(uA,u).rgb,1.);
 else{vec3 c=texture(uA,u).rgb,b=texture(uB,u).rgb;c+=b;c=c*1.12/(1.+c*.34);vec2 q=u-.5;c*=1.-dot(q,q)*.62;c+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.98,78.23)))*43758.5)-.5)/170.;o=vec4(c,1.);}}`
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)

export function scene(canvas, labels, onPick) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null
  const make = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x) } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n) } return { p, u } }
  let cube, back, line, post, buf; const build = () => { gl.getExtension('EXT_color_buffer_float'); post = make(BV, QF); buf = null; cube = make(VS, FS); back = make(BV, BF); line = make(LV, LF); gl.bindVertexArray(gl.createVertexArray()) }; build()
  canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', build)
  const S = { rect: { x: 0, y: 0, w: 100, h: 100 }, home: true, state: 'idle', color: '#5b9bff', load: 0, covered: false, projects: [] }
  const hist = new Float32Array(ROWS * 2), calm = matchMedia('(prefers-reduced-motion:reduce)')
  const cur = { cx: 0, cy: 0, s: .1, work: 0, wait: 0, col: hex(S.color), mx: 0, my: 0, home: 1 }; let mx = 0, my = 0, at = 0, last = 0, tick = 0, spin = 0, moving = 0; const stat = { frames: 0, ms: 0, since: performance.now(), fps: 0, cpu: 0 }
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = 1 - e.clientY / innerHeight * 2; moving = performance.now() })
  const target = (w, h) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h } }
  const targets = (W, H) => { if (buf) { for (const b of [buf.scene, ...buf.a, ...buf.b, buf.sum]) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f) } gl.deleteFramebuffer(buf.ms); buf.rb.forEach(x => gl.deleteRenderbuffer(x)) } const ms = gl.createFramebuffer(), rb = [gl.createRenderbuffer(), gl.createRenderbuffer()]; gl.bindFramebuffer(gl.FRAMEBUFFER, ms); [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([fmt, at], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, fmt, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb[i]) }); const sz = [4, 8, 16, 32]; buf = { W, H, ms, rb, scene: target(W, H), a: sz.map(d => target(W / d | 0, H / d | 0)), b: sz.map(d => target(W / d | 0, H / d | 0)), sum: target(W / 4 | 0, H / 4 | 0) } }
  const pass = (m, dst, a, b) => { const w = dst?.w ?? canvas.width, h = dst?.h ?? canvas.height; gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.f ?? null); gl.viewport(0, 0, w, h); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.t); if (b) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.t) } gl.uniform1i(post.u.uM, m); gl.uniform2f(post.u.uD, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  const rings = [-1, -1, -1, -1]; let ring = 0
  const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; gl.viewport(0, 0, canvas.width, canvas.height) }; addEventListener('resize', resize); resize()
  let sats = []
  const draw = now => {
    requestAnimationFrame(draw); if (S.covered || document.hidden) { last = now; return }
    // Quick only while something is happening; slower at rest, and slower still when another program needs the GPU.
    const lively = now - moving < 900 || S.state !== 'idle', fps = calm.matches ? 2 : S.load > 88 ? 24 : lively ? 60 : 30
    if (now - at < 1000 / fps - 2) return; const dt = Math.min(.1, (now - last) / 1000); at = last = now; const t0 = performance.now()
    const W = canvas.width, H = canvas.height, asp = W / H, k = 1 - Math.exp(-dt * 5.5), r = S.rect, go = (a, b) => a + (b - a) * k
    cur.cx = go(cur.cx, (r.x + r.w / 2) / W * 2 - 1); cur.cy = go(cur.cy, 1 - (r.y + r.h * (S.home ? .5 : .4)) / H * 2); cur.s = go(cur.s, Math.min(r.w * .52, r.h) * (S.home ? .092 : .118) / H * (S.home ? 1 : 1.05)); cur.work = go(cur.work, S.state === 'busy' ? 1 : 0); cur.wait = go(cur.wait, S.state === 'waiting' ? 1 : 0); cur.home = go(cur.home, S.home ? 1 : 0)
    const want = hex(S.color); cur.col = cur.col.map((c, i) => go(c, want[i])); cur.mx = go(cur.mx, mx); cur.my = go(cur.my, my); if (!calm.matches) spin += dt * (.12 + cur.work * .22)
    const T = calm.matches ? 0 : now / 1000
    if (!buf || buf.W !== W || buf.H !== H) targets(W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, buf.ms); gl.viewport(0, 0, W, H)
    const w2 = hex(PAIR[S.state] ?? PAIR.idle); cur.col2 = (cur.col2 ?? w2).map((c, i) => go(c, w2[i])); const ages = rings.map(t => t < 0 || now - t > 2200 ? -1 : (now - t) / 1000)
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(back.p); gl.uniform2f(back.u.uR, W, H); gl.uniform2f(back.u.uC, cur.cx, cur.cy); gl.uniform3fv(back.u.uCol, cur.col); gl.uniform1f(back.u.uS, cur.s); gl.uniform1f(back.u.uAsp, asp); gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(cube.p); const u = cube.u
    gl.uniform1f(u.uT, T); gl.uniform1f(u.uAsp, asp); gl.uniform2f(u.uCam, cur.mx, cur.my); gl.uniform2fv(u.uH, hist); gl.uniform1f(u.uScroll, calm.matches ? 0 : Math.min(1, (now - tick) / 2000)); gl.uniform3fv(u.uCol, cur.col); gl.uniform3fv(u.uCol2, cur.col2); gl.uniform3fv(u.uLit, cur.col); const lz = 6.2; gl.uniform3f(u.uL, cur.cx * asp * lz / 1.55, (cur.cy - .12) * lz / 1.55, -lz); gl.uniform1f(u.uPow, (.75 + cur.work * .55 + cur.wait * .3) * Math.min(1, .25 + cur.s * 9)); gl.uniform4f(u.uRing, ...ages); gl.uniform1f(u.uDim, .5 * (1 - cur.home)); gl.uniform1i(u.uKind, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, ROWS * COLS); gl.uniform1i(u.uKind, 3); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, DEBRIS)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    if (cur.home > .02 && sats.length) {
      const pos = new Float32Array(24), cols = new Float32Array(18), n = sats.length
      sats.forEach((s, i) => { const right = i % 2 === 0, row = i >> 1, rows = right ? Math.ceil(n / 2) : n >> 1; const x = cur.cx + (right ? 1 : -1) * Math.min(r.w * .33, r.h * .62) / W * 2 * (.4 + .6 * cur.home) + cur.mx * .006 * (row + 1), y = cur.cy + ((rows - 1) / 2 - row) * .27 + Math.sin(T * .6 + i * 1.7) * .008; s.x = x; s.y = y; pos.set([x, y, 0, .013 * cur.home], i * 4); cols.set(hex(s.color), i * 3)
        s.el.style.transform = `translate(${((x + 1) / 2 * W + (right ? 20 : -20)).toFixed(1)}px,${((1 - y) / 2 * H - 24).toFixed(1)}px)${right ? '' : ' translateX(-100%)'}`; s.el.style.opacity = cur.home > .85 ? 1 : 0; s.el.style.visibility = S.home ? 'visible' : 'hidden' })
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(line.p); gl.uniform1f(line.u.uAsp, asp); gl.uniform1f(line.u.uPx, 2 / H); gl.uniform1f(line.u.uT, T); gl.uniform1f(line.u.uAl, cur.home)
      for (const s of sats) { gl.uniform2f(line.u.uA, cur.cx, cur.cy); gl.uniform2f(line.u.uB, s.x, s.y); gl.uniform3fv(line.u.uCol, hex(s.color)); gl.uniform1f(line.u.uOn, s.busy ? 1 : 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 82) }
      gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(cube.p); gl.uniform4fv(u.uSat, pos); gl.uniform3fv(u.uSatCol, cols); gl.uniform1i(u.uKind, 2); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n)
    }
    gl.enable(gl.DEPTH_TEST); gl.uniform1i(u.uKind, 1); gl.uniform2f(u.uC, cur.cx, cur.cy); gl.uniform1f(u.uScale, cur.s); gl.uniform1f(u.uWork, cur.work); gl.uniform1f(u.uWait, cur.wait); gl.uniform1f(u.uSpin, spin + cur.mx * .35); gl.uniform1f(u.uTilt, -cur.my * .12); gl.uniform3fv(u.uCol, cur.col); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, N * N * N)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buf.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, buf.scene.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(post.p); gl.uniform1i(post.u.uA, 0); gl.uniform1i(post.u.uB, 1); gl.uniform1f(post.u.uT, T % 10)
    buf.a.forEach((a, i) => { pass(i ? 3 : 0, a, i ? buf.a[i - 1] : buf.scene); pass(1, buf.b[i], a); pass(2, a, buf.b[i]) })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindFramebuffer(gl.FRAMEBUFFER, buf.sum.f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendColor(.2, .2, .2, 1); gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE); buf.a.forEach(a => pass(3, buf.sum, a)); gl.disable(gl.BLEND)
    pass(4, null, buf.scene, buf.sum); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0)
    stat.frames++; stat.ms += performance.now() - t0; if (now - stat.since > 2000) { stat.fps = Math.round(stat.frames / (now - stat.since) * 1000); stat.cpu = +(stat.ms / stat.frames).toFixed(2); stat.frames = stat.ms = 0; stat.since = now }
  }
  requestAnimationFrame(draw)
  return {
    stat, state: S, set: o => Object.assign(S, o), pulse: () => { rings[ring++ % 4] = performance.now(); moving = performance.now() }, stir: () => { moving = performance.now() },
    sample(cpu, gpu) { hist.copyWithin(2, 0, ROWS * 2 - 2); hist[0] = cpu / 100; hist[1] = gpu / 100; S.load = gpu; tick = performance.now() },
    satellites(list) {
      const key = JSON.stringify(list); if (key === S.key) return; S.key = key; labels.replaceChildren()
      sats = list.map(p => { const el = document.createElement('button'); el.className = 'sat' + (p.busy ? ' busy' : ''); const b = document.createElement('b'), s = document.createElement('span'); b.textContent = p.name; s.textContent = p.note; el.append(b, s); el.onclick = () => onPick(p.cwd); labels.append(el); return { ...p, el, x: 0, y: 0 } })
    },
  }
}
