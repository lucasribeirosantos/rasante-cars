import * as THREE from 'three';
import { farolU, farolGLSL } from './luz.js';
import { texBrilho } from './carro.js';
/* Mapa do test drive: anel rápido, avenidas, quarteirões, circuito e praça de drift ao redor da loja.
   Tudo o que segura o carro é visível: prédios, vidros, carros, árvores e a mureta iluminada na borda.
   Os postes caem quando atropelados. */
const CZ = 330, MEIO = 580, RAIO = 200; // centro em z, meia largura e canto arredondado da mureta
const V = (x, z) => new THREE.Vector2(x, z);
let semente = 7; const rnd = () => ((semente = (semente * 16807) % 2147483647) - 1) / 2147483646;
// distância até a borda: negativa do lado de dentro
const borda = (x, z, m = MEIO, r = RAIO) => { const a = Math.abs(x) - m + r, b = Math.abs(z - CZ) - m + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };
function anel(m, r, passo) { const p = [], n = Math.ceil(r * Math.PI / 2 / passo); for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) { const cx = sx * (m - r), cz = CZ + sz * (m - r); for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; p.push(V(cx + Math.cos(a) * r, cz + Math.sin(a) * r)); } const prox = [[-1, 1], [-1, -1], [1, -1], [1, 1]][a0], fim = p.at(-1), ini = V(prox[0] * (m - r) + Math.cos((a0 + 1) * Math.PI / 2) * r, CZ + prox[1] * (m - r) + Math.sin((a0 + 1) * Math.PI / 2) * r), k = Math.round(fim.distanceTo(ini) / passo); for (let i = 1; i < k; i++) p.push(fim.clone().lerp(ini, i / k)); } return p; }
const reta = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 4), p = []; for (let i = 0; i <= n; i++) p.push(V(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)); return p; };
const PISTA = [[80, 200], [80, 60], [120, -60], [95, -150], [200, -165], [255, -80], [225, 20], [300, 60], [375, -30], [465, -110], [485, 20], [425, 120], [465, 215], [340, 236], [250, 165], [165, 236], [105, 245]];
const curva = new THREE.CatmullRomCurve3(PISTA.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal').getSpacedPoints(560).slice(0, -1).map((p) => V(p.x, p.z));
const ANEL = 545, RUAS = [ // pontos, largura, faixa central, fechado
  { p: anel(ANEL, 170, 4), w: 17, meio: 2, fecha: 1 }, { p: curva, w: 13, zebra: 1, fecha: 1 },
  { p: reta(0, CZ - ANEL, 0, 300), w: 10.6, meio: 1 }, { p: reta(0, 520, 0, CZ + ANEL), w: 10.6, meio: 1 },
  { p: reta(-ANEL, 300, ANEL, 300), w: 13, meio: 1 }, { p: reta(-ANEL, 520, ANEL, 520), w: 13, meio: 1 },
  ...[-20, 140, 690].map((z) => ({ p: reta(-ANEL, z, 0, z), w: 12, meio: 1 })), ...[-410, -280, -150].map((x) => ({ p: reta(x, CZ - ANEL, x, CZ + ANEL), w: 12, meio: 1 })),
  { p: reta(165, 236, 165, 300), w: 10, meio: 1 }, { p: reta(250, 520, 250, 630), w: 10, meio: 1 }];
export const TRACOS = RUAS.map((r) => 'M' + r.p.filter((_, i) => i % 6 === 0 || i === r.p.length - 1).map((p) => `${(-p.x).toFixed(0)} ${(CZ - p.y).toFixed(0)}`).join('L') + (r.fecha ? 'Z' : ''));
export const CENTRO = CZ;

class Malha { // junta retângulos deitados numa geometria só
  v = []; c = []; q(a, b, c, d, y, cor) { const f = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0 ? [a, c, b, c, d, b] : [a, b, c, c, b, d]; for (const p of f) { this.v.push(p.x, y, p.y); this.c.push(cor.r, cor.g, cor.b); } }
  fita(p, fecha, de, ate, y, cor, traco) { const n = p.length, m = fecha ? n : n - 1; for (let i = 0; i < m; i++) { if (traco && !traco(i)) continue; const e = (k) => { const a = p[fecha ? (k - 1 + n) % n : Math.max(0, k - 1)], b = p[fecha ? (k + 1) % n : Math.min(n - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return V((b.y - a.y) / l, -(b.x - a.x) / l); }; const j = (i + 1) % n, A = e(i), B = e(j); this.q(p[i].clone().addScaledVector(A, de), p[i].clone().addScaledVector(A, ate), p[j].clone().addScaledVector(B, de), p[j].clone().addScaledVector(B, ate), y, typeof cor === 'function' ? cor(i) : cor); } }
  geo() { const g = new THREE.BufferGeometry(), n = this.v.length / 3, N = new Float32Array(n * 3), uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { N[i * 3 + 1] = 1; uv[i * 2] = this.v[i * 3] / 11.667; uv[i * 2 + 1] = this.v[i * 3 + 2] / 11.667; } g.setAttribute('position', new THREE.Float32BufferAttribute(this.v, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }
}
const saida = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

export function criarMapa({ cena, asfalto, matChao, Z }) {
  const g = new THREE.Group(); g.visible = false; cena.add(g); semente = 7;
  const cor = (c, k = 1) => new THREE.Color(c).multiplyScalar(k), branco = cor('#dfe8ff'), amarelo = cor('#ffb52e'), claro = cor('#ffffff');
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(2800, 2800), matChao(asfalto(240), '#33508f')); chao.rotation.x = -Math.PI / 2; chao.position.set(0, -.03, 380); g.add(chao);
  // ruas: base, pintura e, por cima, os cruzamentos sem faixa
  const base = new Malha(), tinta = new Malha(), cruz = new Malha();
  for (const r of RUAS) { base.fita(r.p, r.fecha, -r.w / 2, r.w / 2, -.012, claro); const e = r.w / 2 - .45;
    if (r.zebra) for (const s of [1, -1]) tinta.fita(r.p, 1, s * (r.w / 2 - .2), s * (r.w / 2 + .75), -.004, (i) => (i & 1 ? cor('#c8281c') : cor('#d9dee8')));
    else for (const s of [1, -1]) tinta.fita(r.p, r.fecha, s * e - .07, s * e + .07, -.004, branco);
    if (r.meio) tinta.fita(r.p, r.fecha, -.07, .07, -.004, r.w > 14 ? amarelo : branco, (i) => i % 3 !== 2); if (r.meio === 2) for (const s of [1, -1]) tinta.fita(r.p, 1, s * 4 - .06, s * 4 + .06, -.004, branco, (i) => i % 3 === 0); }
  const H = [-20, 140, 300, 520, 690], X = [-410, -280, -150], tapa = (x, z, w, h) => cruz.q(V(x - w, z - h), V(x + w, z - h), V(x - w, z + h), V(x + w, z + h), .001, claro);
  for (const z of H) { for (const x of X) tapa(x, z, 6.2, 6.7); if (z !== 300) tapa(0, z, 5.5, 6.7); tapa(-ANEL + 1.5, z, 7.2, 6.2); if (z === 300 || z === 520) tapa(ANEL - 1.5, z, 7.2, 6.2); }
  tapa(0, 300, 5.5, 6.7); for (const x of [...X, 0]) for (const s of [1, -1]) if (Math.abs(x) < MEIO - RAIO) tapa(x, CZ + s * (ANEL - 1.5), x ? 5.7 : 5, 7.2); tapa(165, 296, 4.7, 5); tapa(165, 241, 4.7, 5); tapa(250, 524, 4.7, 5);
  // praça de drift
  for (const [x, z, r] of [[250, 700, 62], [225, 690, 14], [282, 715, 20], [250, 745, 9]]) { const p = []; for (let i = 0; i < 72; i++) p.push(V(x + Math.cos(i / 72 * 6.2832) * r, z + Math.sin(i / 72 * 6.2832) * r)); tinta.fita(p, 1, -.12, .12, -.004, r > 60 ? amarelo : branco, r > 60 ? null : (i) => i % 4 !== 3); }
  // calçadão de vagas a leste da loja
  for (let i = 0; i <= 24; i++) for (const z of [345, 372, 470]) tinta.q(V(80 + i * 3.6, z), V(80.12 + i * 3.6, z), V(80 + i * 3.6, z + 6), V(80.12 + i * 3.6, z + 6), -.004, branco);
  const fl = { depthWrite: false }, rua = matChao(asfalto(1), '#1d2c50'); rua.vertexColors = true; Object.assign(rua, fl); const mT = new THREE.MeshBasicMaterial({ vertexColors: true, color: '#c9d0de', ...fl });
  [[base, rua, 1], [tinta, mT, 2], [cruz, rua, 3]].forEach(([m, mat, o]) => { const k = new THREE.Mesh(m.geo(), mat); k.renderOrder = o; k.frustumCulled = false; g.add(k); });

  /* obstáculos */
  const caixas = [], toras = [], amostras = []; for (const r of RUAS) r.p.forEach((p) => amostras.push([p.x, p.y, r.w / 2])); for (let z = 300; z < 436; z += 4) amostras.push([0, z, 9]);
  const livreDeRua = (x, z, f) => amostras.every(([a, b, w]) => { const dx = a - x, dz = b - z, d = w + f; return dx * dx + dz * dz > d * d; });
  const caixa = (x0, x1, z0, z1) => caixas.push([x0, x1, z0, z1]);
  // a loja: laterais, vidros da frente, fundo e as colunas do portal; a entrada fica aberta
  caixa(-31.4, -30.6, Z.predio, Z.fundo); caixa(30.6, 31.4, Z.predio, Z.fundo); caixa(-31.4, 31.4, Z.fundo, Z.fundo + .7); for (const s of [1, -1]) { const a = s * 5.1, b = s * 31.2, c = s * 4.4, d = s * 6.3; caixa(Math.min(a, b), Math.max(a, b), Z.predio - .1, Z.predio + .1); caixa(Math.min(c, d), Math.max(c, d), Z.predio - 3.2, Z.predio - 1.8); }
  const fundoL = new THREE.Mesh(new THREE.BoxGeometry(62.8, 7.2, .7), new THREE.MeshStandardMaterial({ color: '#0c0e12', roughness: .55, metalness: .3 })); fundoL.position.set(0, 3.6, Z.fundo + .35); g.add(fundoL);
  const pisoL = new THREE.Mesh(new THREE.PlaneGeometry(61.4, Z.fundo - Z.predio), new THREE.ShaderMaterial({ uniforms: farolU, vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}', fragmentShader: `varying vec3 w;${farolGLSL}void main(){float d=length((w.xz-vec2(0.,${Z.centro}.))*vec2(.8,1.));vec3 c=vec3(.15,.135,.12)*(.45+.9*exp(-d*.05));vec3 V=normalize(cameraPosition-w);c+=vec3(.5,.28,.13)*pow(1.-max(V.y,0.),4.)*.5;c+=farolChao(w)*.3;gl_FragColor=vec4(c,1.);${saida}` })); pisoL.rotation.x = -Math.PI / 2; pisoL.position.set(0, -.005, (Z.predio + Z.fundo) / 2); g.add(pisoL);
  // prédios
  const pr = []; const bx = [[-526, -418], [-402, -288], [-272, -158], [-142, -48]], bz = [[-10, 130], [150, 290], [310, 510], [530, 680], [700, 820]];
  for (const [x0, x1] of bx) for (const [z0, z1] of bz) { const nx = 3, nz = z1 - z0 > 170 ? 4 : 3, dx = (x1 - x0) / nx, dz = (z1 - z0) / nz; if (x1 === -142 && z0 === 310) continue; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if (rnd() < .16) continue; const w = dx * (.52 + rnd() * .24), d = dz * (.5 + rnd() * .26), x = x0 + dx * (i + .5), z = z0 + dz * (j + .5), alto = Math.exp(-Math.hypot(x + 340, z - 330) / 260), h = 9 + rnd() * 16 + alto * rnd() * 70; if (borda(x, z) > -38 || !livreDeRua(x, z, Math.hypot(w, d) / 2 + 1)) { if (borda(x, z) > -38) continue; } pr.push([x, z, w, d, h]); } }
  const matP = new THREE.ShaderMaterial({ uniforms: farolU, vertexShader: 'varying vec3 w,n,l;varying float s;void main(){vec4 p=instanceMatrix*vec4(position,1.);vec3 e=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));l=(position+vec3(.5,0.,.5))*e;n=normal;s=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9,78.2)))*437.5);w=(modelMatrix*p).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 w,n,l;varying float s;${farolGLSL}float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*97.);}
    void main(){ vec3 c=mix(vec3(.016,.02,.036),vec3(.035,.032,.045),s)*(.75+.5*abs(n.x)); if(n.y>.5)c=vec3(.012,.015,.026);
      else { vec2 q=vec2(abs(n.x)>.5?l.z:l.x,l.y-4.6)/vec2(2.3+s*1.4,3.4),i=floor(q),f=fract(q),a=fwidth(q)*.7; vec2 m=smoothstep(vec2(.16)-a,vec2(.16)+a,f)*(1.-smoothstep(vec2(.84,.72)-a,vec2(.84,.72)+a,f)); float longe=smoothstep(.35,.9,max(a.x,a.y)); float o=h(i+s*311.+n.x*17.+n.z*31.); float on=step(.62,o); vec3 cor=mix(vec3(1.,.62,.3),vec3(.62,.8,1.15),step(.86,fract(o*7.3+s)));
        float jan=mix(m.x*m.y*on*(.35+.65*fract(o*13.)),.13,longe)*step(0.,l.y-4.6); c+=cor*jan*.62+vec3(.02,.03,.06)*m.x*m.y*(1.-on)*(1.-longe)*step(0.,l.y-4.6);
        float v=smoothstep(.5,.7,l.y)*(1.-smoothstep(3.1,3.3,l.y)); vec3 t=s<.33?vec3(1.,.5,.2):s<.66?vec3(.3,.65,1.2):vec3(1.,.8,.6); c+=t*v*.3*(.6+.4*step(.08,fract(q.x*.5)))+t*smoothstep(.12,.05,abs(l.y-3.7))*1.5; }
      c+=farolChao(w)*.25; gl_FragColor=vec4(c,1.);${saida}` });
  const cubo = new THREE.BoxGeometry(1, 1, 1); cubo.translate(0, .5, 0); const predios = new THREE.InstancedMesh(cubo, matP, pr.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
  const por = (im, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => im.setMatrixAt(i, M.compose(P3.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S3.set(sx, sy, sz)));
  pr.forEach(([x, z, w, d, h], i) => { por(predios, i, x, -.02, z, w, h, d); caixa(x - w / 2, x + w / 2, z - d / 2, z + d / 2); }); predios.frustumCulled = false; g.add(predios);
  // árvores nas áreas abertas
  const arv = []; for (let i = 0; i < 1600 && arv.length < 330; i++) { const x = -520 + rnd() * 1050, z = -210 + rnd() * 1080; if (borda(x, z) > -60 && borda(x, z) < -12 || borda(x, z) > -8 || !livreDeRua(x, z, 5.5) || Math.hypot(x - 250, z - 700) < 70 || (Math.abs(x) < 52 && z > 285 && z < 505) || (x > 72 && x < 175 && z > 335 && z < 485) || caixas.some(([a, b, c, d]) => x > a - 3 && x < b + 3 && z > c - 3 && z < d + 3) || arv.some((t) => Math.hypot(t[0] - x, t[1] - z) < 7)) continue; arv.push([x, z, .8 + rnd() * .7]); toras.push([x, z, .35]); }
  const cone = new THREE.ConeGeometry(1.7, 5.4, 7); cone.translate(0, 4.1, 0); const tronco = new THREE.CylinderGeometry(.16, .24, 1.6, 6); tronco.translate(0, .8, 0);
  for (const [geo, c] of [[cone, '#1d4a4c'], [tronco, '#3a2c28']]) { const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: .95, flatShading: true }), arv.length); arv.forEach(([x, z, k], i) => por(im, i, x, 0, z, k, k, k, 0, x, 0)); im.frustumCulled = false; g.add(im); }
  // mureta da borda, com a fita de luz
  const mur = anel(MEIO, RAIO, 6), nM = mur.length, muro = new THREE.InstancedMesh(cubo, new THREE.MeshStandardMaterial({ color: '#4a5266', roughness: .9 }), nM), fita = new THREE.InstancedMesh(cubo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.1, .35) }), nM);
  mur.forEach((p, i) => { const q = mur[(i + 1) % nM], l = p.distanceTo(q) + .1, a = Math.atan2(q.x - p.x, q.y - p.y); por(muro, i, (p.x + q.x) / 2, 0, (p.y + q.y) / 2, .5, 1.15, l, 0, a); por(fita, i, (p.x + q.x) / 2, .82, (p.y + q.y) / 2, .56, .09, l, 0, a); }); muro.frustumCulled = fita.frustumCulled = false; g.add(muro, fita);
  // montanhas no horizonte
  { const v = [], c = [], n = 180; for (const [r, h0, h1, k] of [[1300, 60, 150, 1.5], [1120, 18, 80, .8]]) { const alt = (i) => { const a = i / n * 6.2832; return h0 + (h1 - h0) * Math.pow(Math.abs(Math.sin(a * 3 + r) * .5 + Math.sin(a * 7.0 + 1) * .3 + Math.sin(a * 17) * .14 + Math.sin(a * 41) * .06), 1.1); }, P = (i, y) => { const a = i / n * 6.2832; return [Math.cos(a) * r, y, CZ + Math.sin(a) * r]; }; for (let i = 0; i < n; i++) { const A = P(i, -8), B = P(i + 1, -8), C = P(i, alt(i)), D = P(i + 1, alt((i + 1) % n)); v.push(...A, ...B, ...C, ...B, ...D, ...C); for (const t of [0, 0, 1, 0, 1, 1]) { const x = t ? cor('#1b1a3a', k) : cor('#2b2140', k); c.push(x.r, x.g, x.b); } } } const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); m.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const o = new THREE.Mesh(m, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); o.frustumCulled = false; g.add(o); }

  /* postes em V: duas barras e a poça de luz; caem se o carro bater */
  const postes = []; const poste = (x, z, a) => { if (postes.some((p) => Math.hypot(p.x - x, p.z - z) < 9)) return; postes.push({ x, z, a, q: 0, v: 0, dx: 0, dz: 0 }); };
  for (let z = 308; z <= 404; z += 16) for (const s of [1, -1]) poste(s * 8.4, z, s > 0 ? 0 : Math.PI);
  for (const r of RUAS) { const n = r.p.length, L = r.p[0].distanceTo(r.p[1]), k = Math.max(1, Math.round((r.zebra ? 26 : r.fecha ? 34 : 30) / L)); for (let i = k >> 1; i < n; i += k) { const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y), nx = (b.y - a.y) / l, nz = -(b.x - a.x) / l; for (const s of [1, -1]) { const x = r.p[i].x + nx * s * (r.w / 2 + 2.6), z = r.p[i].y + nz * s * (r.w / 2 + 2.6); if (borda(x, z) < -3 && livreDeRua(x, z, 1.4) && !caixas.some(([c, d, e, f]) => x > c - 2 && x < d + 2 && z > e - 2 && z < f + 2)) poste(x, z, Math.atan2(-nz * s, nx * s)); } } }
  const nP = postes.length, barras = new THREE.InstancedMesh(new THREE.BoxGeometry(.09, 2.6, .16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.3, 2.6) }), nP * 2), pPoca = new THREE.PlaneGeometry(10, 10); pPoca.rotateX(-Math.PI / 2); const pocas = new THREE.InstancedMesh(pPoca, new THREE.MeshBasicMaterial({ map: texBrilho, color: '#8fb4ff', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }), nP);
  const A = new THREE.Matrix4(), B = new THREE.Matrix4(), eixo = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const assentar = (p, i) => { A.makeTranslation(p.x, 0, p.z); if (p.q) A.multiply(B.makeRotationAxis(eixo.set(p.dz, 0, -p.dx).normalize(), p.q)); A.multiply(B.makeRotationY(p.a)); for (const k of [0, 1]) { const s = k ? -1 : 1; M.compose(P3.set(0, 1.15, s * .57), Q.setFromEuler(E.set(s * .42, 0, .22)), S3.set(1, 1, 1)); barras.setMatrixAt(i * 2 + k, B.multiplyMatrices(A, M)); } if (p.q) pocas.setMatrixAt(i, zero); else por(pocas, i, p.x, .012, p.z, 1, 1, 1); };
  postes.forEach(assentar); barras.frustumCulled = pocas.frustumCulled = false; g.add(barras, pocas);

  /* física: devolve a normal do que foi tocado, já afastando o ponto */
  const N = { x: 0, z: 0, toca: false }, soma = (o, nx, nz, d) => { o.x += nx * d; o.z += nz * d; N.x += nx; N.z += nz; N.toca = true; };
  function afastar(o, r, carros) { N.x = N.z = 0; N.toca = false; const b = borda(o.x, o.z) + r + .3; if (b > 0) { const e = .1, gx = borda(o.x + e, o.z) - borda(o.x - e, o.z), gz = borda(o.x, o.z + e) - borda(o.x, o.z - e), l = Math.hypot(gx, gz) || 1; soma(o, -gx / l, -gz / l, b); }
    for (const [x0, x1, z0, z1] of caixas) { if (o.x < x0 - r || o.x > x1 + r || o.z < z0 - r || o.z > z1 + r) continue; const px = Math.min(x1, Math.max(x0, o.x)), pz = Math.min(z1, Math.max(z0, o.z)), dx = o.x - px, dz = o.z - pz, d = Math.hypot(dx, dz); if (d > r) continue; if (d > 1e-4) soma(o, dx / d, dz / d, r - d); else { const f = [[o.x - x0, -1, 0], [x1 - o.x, 1, 0], [o.z - z0, 0, -1], [z1 - o.z, 0, 1]].sort((a, c) => a[0] - c[0])[0]; soma(o, f[1], f[2], f[0] + r); } }
    const redondo = (x, z, q) => { const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz) || 1e-3; if (d < q + r) soma(o, dx / d, dz / d, q + r - d); }; for (const t of toras) if (Math.abs(t[0] - o.x) < 3 && Math.abs(t[1] - o.z) < 3) redondo(t[0], t[1], t[2]); for (const c of carros) redondo(c.x, c.z, c.r);
    if (Math.abs(o.x) < 31 && o.z > Z.predio && o.z < Z.fundo) { redondo(0, Z.centro, 3.5); const dz = o.z - Z.predio - 9, d = Math.hypot(o.x, dz); if (dz > 0 && d > 33.8 - r) soma(o, -o.x / d, -dz / d, d - 33.8 + r); } // giratório e a parede curva do salão
    const l = Math.hypot(N.x, N.z); if (l) { N.x /= l; N.z /= l; } return N; }
  const caindo = new Set();
  function derrubar(x, z, r, dx, dz, v) { let n = 0; postes.forEach((p, i) => { if (p.q || p.v || Math.abs(p.x - x) > 3 || Math.hypot(p.x - x, p.z - z) > r + .3 || v < .6) return; p.dx = dx; p.dz = dz; p.v = 1.5 + v * .25; caindo.add(i); n++; }); return n; }
  function passo(dt) { if (!caindo.size) return; for (const i of caindo) { const p = postes[i]; p.v += dt * 9; p.q = Math.min(1.5, p.q + p.v * dt); assentar(p, i); if (p.q >= 1.5) caindo.delete(i); } barras.instanceMatrix.needsUpdate = pocas.instanceMatrix.needsUpdate = true; }
  function levantar() { caindo.clear(); postes.forEach((p, i) => { if (p.q || p.v) { p.q = p.v = 0; assentar(p, i); } }); barras.instanceMatrix.needsUpdate = pocas.instanceMatrix.needsUpdate = true; }
  const dentro = (x, z) => borda(x, z) > -.5 || caixas.some(([a, b, c, d]) => x > a - .3 && x < b + .3 && z > c - .3 && z < d + .3);
  // até onde a câmera pode recuar sem entrar numa parede
  function recuo(x, z, dx, dz, d) { for (let k = .5; k < d; k += .5) if (dentro(x + dx * k, z + dz * k)) return Math.max(2.4, k - .5); return d; }
  return { grupo: g, afastar, derrubar, passo, levantar, recuo, caixas, toras, postes, borda, ruas: RUAS };
}
