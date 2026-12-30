import * as THREE from 'three';
import { ESTOUROS } from './bancos.js';
/* Vapor do escape com o motor ligado e chama curta nos estouros. As bocas de escape de cada carro estão em
   dados.js (`escape`). São poucas partículas numa malha só, um único desenho por quadro. */
const N = 56, tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, d = Math.random() * 30, r = 16 + Math.random() * 22, g = x.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 0, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r); g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } return new THREE.CanvasTexture(c); })();
const chamaTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 62); [[0, '#fff'], [.16, '#fff3c8'], [.34, 'rgba(255,176,64,.75)'], [.62, 'rgba(255,84,16,.22)'], [1, 'rgba(255,60,0,0)']].forEach(([p, k]) => g.addColorStop(p, k)); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const v = new THREE.Vector3(), tr = new THREE.Vector3();
export class Fumaca {
  constructor(cena) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); g.setAttribute('pp', this.a); g.setAttribute('op', this.b);
    this.cor = { value: new THREE.Color('#e9ecef') };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: tex }, cor: this.cor }, vertexShader: 'attribute vec4 pp; attribute vec2 op; varying vec2 u; varying float o; void main(){ u = position.xy * .5 + .5; o = op.x; float c = cos(op.y), s = sin(op.y); vec4 p = viewMatrix * vec4(pp.xyz, 1.); p.xy += mat2(c, s, -s, c) * position.xy * pp.w; gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform sampler2D t; uniform vec3 cor; varying vec2 u; varying float o; void main(){ float a = texture2D(t, u).a * o; if (a < .003) discard; gl_FragColor = vec4(cor, a);\n#include <colorspace_fragment>\n}' }));
    this.m.frustumCulled = false; this.m.renderOrder = 5; this.m.layers.set(1); cena.add(this.m);
    this.p = Array.from({ length: N }, () => ({ v: 1, dur: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, a: 0, r: 0, vr: 0 })); this.i = 0; this.resto = 0; this.viva = false;
    this.fogo = [0, 1, 2, 3].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: chamaTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); s.visible = false; s.renderOrder = 6; s.layers.set(1); cena.add(s); return s; }); this.fila = [];
  }
  passo(dt, carro, giro, motor, camera, kmh) {
    const bocas = carro?.cfg.escape || []; let vivas = 0;
    if (bocas.length) { const w = carro.raiz, y = w.rotation.y; tr.set(-Math.sin(y), 0, -Math.cos(y)); // marcha lenta solta vapor visível; o giro empurra mais longe
      const fr = 9 + 15 * giro; this.resto += dt * fr * Math.max(.15, 1 - kmh / 90); while (this.resto > 1) { this.resto--; const [bx, by, bz] = bocas[(Math.random() * bocas.length) | 0], q = this.p[(this.i = (this.i + 1) % N)]; v.set(bx, by, bz); carro.chassi.localToWorld(v); const f = .45 + giro * 2.6, j = () => Math.random() - .5;
        Object.assign(q, { v: 0, dur: .75 + Math.random() * .6 - giro * .2, x: v.x, y: v.y, z: v.z, vx: tr.x * f + j() * .16 + (carro.vel || 0) * -tr.x * .25, vy: .04 + Math.random() * .1, vz: tr.z * f + j() * .16 + (carro.vel || 0) * -tr.z * .25, s: .035, cresce: .15 + giro * .16 + Math.random() * .1, a: .24 + giro * .1, r: Math.random() * 6, vr: j() * 1.2 }); }
      for (const [forca, d, i] of motor.pops) { if (i === -1) this.fila.length = 0; else if (i) for (const [t, k] of ESTOUROS.batidas[i - 1]) this.fila.push([forca * k, d + t]); else this.fila.push([forca, d + .01]); }
      for (let k = this.fila.length; k--;) { const e = this.fila[k]; e[1] -= dt; if (e[1] > 0) continue; this.fila.splice(k, 1); if (e[0] < .22) continue; for (const b of bocas) { const s = this.fogo.find((o) => !o.visible) || this.fogo[0]; v.set(b[0], b[1], b[2] - .09 * e[0]); carro.chassi.localToWorld(v); s.position.copy(v); s.scale.setScalar(.16 + .34 * e[0]); s.material.opacity = Math.min(1, .5 + e[0] * .6); s.material.rotation = Math.random() * 6; s.visible = true; } }
    } else this.fila.length = 0;
    for (const s of this.fogo) if (s.visible) { s.material.opacity -= dt * 11; s.scale.multiplyScalar(1 + dt * 3); if (s.material.opacity <= 0) s.visible = false; vivas++; }
    this.p.forEach((q, i) => { q.v += dt / q.dur; if (q.v >= 1) { this.b.setX(i, 0); return; } vivas++; const at = Math.exp(-dt * 2.2); q.vx *= at; q.vz *= at; q.vy += dt * .16; q.x += q.vx * dt; q.y = Math.max(.05, q.y + q.vy * dt); q.z += q.vz * dt; q.r += q.vr * dt; const s = q.s + q.cresce * Math.pow(q.v, .7); this.a.setXYZW(i, q.x, q.y, q.z, s); this.b.setXY(i, q.a * Math.min(1, q.v * 9) * Math.pow(1 - q.v, 1.6), q.r); });
    this.a.needsUpdate = this.b.needsUpdate = true; this.m.visible = this.viva = vivas > 0;
  }
}
