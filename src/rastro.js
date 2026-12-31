import * as THREE from 'three';
/* Rastro das lanternas em alta velocidade: uma fita de luz por lanterna que segue o caminho do carro,
   sempre virada para a câmera. E as marcas de pneu quando a traseira escorrega. */
const N = 36, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _l = new THREE.Vector3();
class Fita {
  constructor(cena) {
    this.p = Array.from({ length: N }, () => new THREE.Vector3()); this.n = 0; const g = new THREE.BufferGeometry(), ix = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage); this.k = new THREE.BufferAttribute(new Float32Array(N * 4), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('k', this.k);
    for (let i = 0; i < N - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
    this.forca = { value: 0 }; this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { f: this.forca },
      vertexShader: 'attribute vec2 k;varying vec2 u;varying float d;void main(){u=k;vec4 v=modelViewMatrix*vec4(position,1.);d=-v.z;gl_Position=projectionMatrix*v;}',
      fragmentShader: 'uniform float f;varying vec2 u;varying float d;void main(){float l=u.y*u.y,t=1.-u.x;float a=f*pow(t,1.6)*smoothstep(.8,3.5,d);vec3 c=vec3(1.7,.06,.025)*exp(-l*5.5)*(1.-l)*.8+vec3(1.2,.5,.36)*exp(-l*70.)*t*t*.8;gl_FragColor=vec4(c*a,1.);\n#include <colorspace_fragment>\n}' }));
    this.m.frustumCulled = false; this.m.renderOrder = 7; this.m.visible = false; cena.add(this.m); }
  passo(x, y, z, forca, compr, camera) {
    this.forca.value = forca; const p = this.p, vis = (this.m.visible = forca > .01); _c.set(x, y, z);
    if (!this.n || p[0].distanceTo(_c) > 6) { p.forEach((q) => q.copy(_c)); this.n = 1; } p[0].copy(_c); const passo = compr / (N - 2);
    if (p[1].distanceTo(_c) > passo) { const u = p.pop(); p.splice(1, 0, u.copy(_c)); } if (!vis) return;
    let s = 0; for (let i = 0; i < N; i++) { if (i) s += p[i].distanceTo(p[i - 1]); _a.subVectors(p[Math.max(0, i - 1)], p[Math.min(N - 1, i + 1)]); _b.subVectors(camera.position, p[i]); _l.crossVectors(_a, _b); const q = _l.length(); _l.multiplyScalar(q > 1e-5 ? .12 / q : 0); const t = Math.min(1, s / compr);
      this.pos.setXYZ(i * 2, p[i].x + _l.x, p[i].y + _l.y, p[i].z + _l.z); this.pos.setXYZ(i * 2 + 1, p[i].x - _l.x, p[i].y - _l.y, p[i].z - _l.z); this.k.setXY(i * 2, t, 1); this.k.setXY(i * 2 + 1, t, -1); }
    this.pos.needsUpdate = this.k.needsUpdate = true; }
}
const M = 420;
export class Rastro {
  constructor(cena) { this.fitas = [new Fita(cena), new Fita(cena)]; const g = new THREE.BufferGeometry(); this.mp = new THREE.BufferAttribute(new Float32Array(M * 18), 3); this.ma = new THREE.BufferAttribute(new Float32Array(M * 6), 1); g.setAttribute('position', this.mp); g.setAttribute('a', this.ma);
    this.marcas = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float a;varying float o;void main(){o=a;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float o;void main(){gl_FragColor=vec4(.006,.006,.008,o);}' })); this.marcas.frustumCulled = false; this.marcas.renderOrder = 4; cena.add(this.marcas); this.i = 0; this.ant = [null, null]; this.limpar(); }
  limpar() { this.mp.array.fill(0); this.ma.array.fill(0); this.mp.needsUpdate = this.ma.needsUpdate = true; this.ant = [null, null]; this.fitas.forEach((f) => { f.n = 0; f.m.visible = false; }); this.marcas.visible = false; }
  passo(carro, v, freio, desliza, camera, dentro) {
    const luz = carro.molde.luzT, k = THREE.MathUtils.smoothstep(Math.abs(v), 17, 52), f = dentro || v < 4 ? 0 : Math.min(1, k * (.8 + freio * .5)), c = carro.chassi; c.updateWorldMatrix(true, false);
    this.fitas.forEach((q, i) => { _a.set(i ? -luz.x : luz.x, luz.y, luz.z); c.localToWorld(_a); q.passo(_a.x, _a.y, _a.z, f, 4 + 15 * k, camera); });
    const r = carro.raiz, y = r.rotation.y, sx = Math.sin(y), cz = Math.cos(y), T = carro.molde.rodas.TL?.centro; if (!T) return;
    [1, -1].forEach((s, i) => { if (desliza < .12) { this.ant[i] = null; return; } const x = r.position.x + cz * T.x * s + sx * T.z, z = r.position.z - sx * T.x * s + cz * T.z, a = Math.min(.62, (desliza - .08) * 2.2), p = this.ant[i]; if (!p) { this.ant[i] = { x, z, a: 0, l: null }; return; } const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < .35) return; if (d > 5) { this.ant[i] = null; return; } const nx = -dz / d * .11, nz = dx / d * .11, l = [x + nx, z + nz, x - nx, z - nz], e = p.l || [p.x + nx, p.z + nz, p.x - nx, p.z - nz], o = this.i * 6; this.i = (this.i + 1) % M;
      [[e[0], e[1], p.a], [e[2], e[3], p.a], [l[0], l[1], a], [e[2], e[3], p.a], [l[2], l[3], a], [l[0], l[1], a]].forEach(([X, Z, A], j) => { this.mp.setXYZ(o + j, X, .008, Z); this.ma.setX(o + j, A); }); this.mp.needsUpdate = this.ma.needsUpdate = true; this.marcas.visible = true; this.ant[i] = { x, z, a, l }; }); }
}
