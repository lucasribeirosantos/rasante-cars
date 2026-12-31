import * as THREE from 'three';
/* Labareda do escape nos estouros. Cada boca solta um jato curto preso ao carro: base azulada e quase
   transparente, miolo amarelo claro, ponta laranja rasgada por ruído, que se descola e some em um décimo
   de segundo. São bolas de gás enfileiradas no eixo do escape, então o volume vale de qualquer ângulo. */
const MAX = 16, BOLAS = 11, FAISCAS = 14, N = MAX * BOLAS + FAISCAS + MAX, a = new THREE.Vector3(), rnd = (x = 1) => (Math.random() - .5) * x;
export class Fogo {
  constructor(cena) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.p = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage); this.q = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('pp', this.p); g.setAttribute('qq', this.q); this.g = g;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'attribute vec4 pp,qq;varying vec2 u;varying vec4 q;void main(){u=position.xy;q=qq;vec4 v=viewMatrix*vec4(pp.xyz,1.);v.xy+=position.xy*pp.w;gl_Position=projectionMatrix*v;}',
      // q: x = lugar no jato (0 boca, 1 ponta; 2 faísca; 3 clarão), y = idade, z = semente, w = força
      fragmentShader: `varying vec2 u;varying vec4 q;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float r(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){ float d=length(u); if(d>1.)discard; float m=1.-d; vec3 c;
  if(q.x>2.5) c=vec3(1.,.42,.12)*m*m*m*q.w;
  else if(q.x>1.5) c=vec3(1.,.55,.18)*smoothstep(0.,.7,m)*q.w;
  else { vec2 s=u*1.7+q.z; float n=r(s+q.y*2.)*.62+r(s*2.6-q.y*3.)*.38, corte=mix(.12,.5,q.x)+q.y*.38, f=smoothstep(corte,corte+.34,m*.95+n*.42-.14)*smoothstep(0.,.28,m), t=clamp(f*1.15-q.x*.5-q.y*.35,0.,1.);
    vec3 quente=mix(vec3(.62,.1,.015),mix(vec3(1.,.34,.05),vec3(1.,.78,.4),smoothstep(.35,.9,t)),smoothstep(0.,.45,t));
    c=mix(vec3(.13,.24,.75),quente,smoothstep(.08,.5,q.x+n*.12))*f*q.w; }
  gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}` }));
    this.m.frustumCulled = false; this.m.renderOrder = 6; this.m.layers.set(1); this.m.visible = false; cena.add(this.m); this.jatos = []; this.fa = [];
  }
  soltar(boca, forca) {
    if (this.jatos.length >= MAX) this.jatos.shift(); const k = Math.min(1.15, forca) * (.8 + Math.random() * .35);
    this.jatos.push({ boca, k, t: 0, dur: .075 + .07 * k, compr: .12 + .36 * k, sem: Math.random() * 90, dx: rnd(.12), dy: rnd(.08) + .05, on: Array.from({ length: BOLAS }, () => [rnd(), rnd(), .8 + Math.random() * .4]) });
    if (k > .7) for (let i = 0; i < 3 && this.fa.length < FAISCAS; i++) this.fa.push({ novo: boca, t: 0, dur: .12 + Math.random() * .16, x: 0, y: 0, z: 0, vx: rnd(1.1), vy: .2 + Math.random() * .7, vz: -(1.6 + Math.random() * 2.4) });
  }
  limpar() { this.jatos.length = this.fa.length = 0; this.m.visible = false; }
  passo(dt, carro, kmh = 0) {
    let n = 0; const poe = (x, y, z, s, k, i, sem, w) => { this.p.setXYZW(n, x, y, z, s); this.q.setXYZW(n++, k, i, sem, w); };
    if (!this.jatos.length && !this.fa.length) { this.m.visible = false; return false; } const ch = carro.chassi; ch.updateWorldMatrix(true, false);
    for (let j = this.jatos.length; j--;) { const f = this.jatos[j], i = f.t / f.dur; if (i >= 1) { this.jatos.splice(j, 1); continue; } // o gás sai rápido, a base apaga primeiro e a ponta some por último
      const L = f.compr * (1 - Math.exp(-(i + .12) * 5)) * (1 + Math.min(.5, kmh / 400)), solta = Math.max(0, i - .45) * .75, brilho = Math.min(1, (1 - i) * 2.4);
      for (let k = 0; k < BOLAS; k++) { const c = k / (BOLAS - 1), z = solta + (1 - solta) * c, [ox, oy, os] = f.on[k], larg = (.022 + .05 * Math.min(1, .55 + c * 2) * Math.sin(Math.min(1, c * 1.25 + .12) * 2.6)) * (.65 + .55 * f.k) * os * (1 + i * .5), tr = c * c * L;
        a.set(f.boca[0] + f.dx * tr + ox * .05 * c * L, f.boca[1] + f.dy * tr + oy * .05 * c * L, f.boca[2] - .01 - z * L); ch.localToWorld(a); poe(a.x, a.y, a.z, larg, c, i, f.sem + k * 1.7, brilho * (.3 + .16 * f.k) * (1 - c * .3) * Math.min(1, .35 + c * 2.6)); }
      a.set(f.boca[0], f.boca[1], f.boca[2] - L * .5); ch.localToWorld(a); poe(a.x, a.y, a.z, .22 + .3 * f.k, 3, i, 0, .13 * f.k * brilho * brilho); f.t += dt; }
    for (let j = this.fa.length; j--;) { const f = this.fa[j]; if (f.novo) { [f.x, f.y, f.z] = f.novo; f.novo = null; } f.t += dt; if (f.t >= f.dur) { this.fa.splice(j, 1); continue; } f.vy -= 6 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; a.set(f.x, f.y, f.z); ch.localToWorld(a); poe(a.x, Math.max(.02, a.y), a.z, .009, 2, 0, 0, 1 - f.t / f.dur); }
    this.g.instanceCount = n; this.m.visible = n > 0; this.p.needsUpdate = this.q.needsUpdate = true; return n > 0;
  }
}
