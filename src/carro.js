import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { iluminar } from './luz.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const EIXO_X = new THREE.Vector3(1, 0, 0);
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'));

/* ---------- utilidades de geometria ---------- */
function limpar(src, matriz) { // mantém o índice, para a placa reaproveitar vértices
  const g = new THREE.BufferGeometry(), n = src.attributes.position.count;
  const flut = (a, k) => { const o = new Float32Array(a.count * k); for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) o[i * k + j] = a.getComponent(i, j); return new THREE.BufferAttribute(o, k); };
  g.setAttribute('position', flut(src.attributes.position, 3));
  const idx = new Uint32Array(src.index ? src.index.count : n); for (let i = 0; i < idx.length; i++) idx[i] = src.index ? src.index.getX(i) : i;
  if (matriz.determinant() < 0) for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (src.attributes.normal) g.setAttribute('normal', flut(src.attributes.normal, 3)); else g.computeVertexNormals();
  g.setAttribute('uv', src.attributes.uv ? flut(src.attributes.uv, 2) : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const ao = src.attributes._ao, oc = new Float32Array(n).fill(1); if (ao) for (let i = 0; i < n; i++) oc[i] = ao.getX(i); g.setAttribute('ao', new THREE.BufferAttribute(oc, 1)); // sombra entre as peças, pré-calculada
  return g.applyMatrix4(matriz);
}
/* Eixo real da roda: a direção em que ela é mais fina (menor autovetor da distribuição da malha).
   Alguns modelos vêm com as rodas da frente já esterçadas; sem corrigir, elas bamboleiam ao girar. */
function eixoRoda(geos) {
  const c = new Float64Array(9), m = new THREE.Vector3(), t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3(), u = new THREE.Vector3(); let A = 0; const lista = [];
  for (const g of geos) { const p = g.attributes.position, ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { for (let k = 0; k < 3; k++) t[k].fromBufferAttribute(p, ix[i + k]); const a = n.subVectors(t[1], t[0]).cross(u.subVectors(t[2], t[0])).length(); if (!a) continue; const q = t[0].clone().add(t[1]).add(t[2]).divideScalar(3); m.addScaledVector(q, a); A += a; lista.push([q, a]); } }
  m.divideScalar(A); for (const [q, a] of lista) { q.sub(m); const v = [q.x, q.y, q.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[i * 3 + j] += v[i] * v[j] * a / A; }
  const tr = c[0] + c[4] + c[8], e = new THREE.Vector3(1, 0, 0); for (let k = 0; k < 80; k++) { e.set((tr - c[0]) * e.x - c[1] * e.y - c[2] * e.z, -c[3] * e.x + (tr - c[4]) * e.y - c[5] * e.z, -c[6] * e.x - c[7] * e.y + (tr - c[8]) * e.z).normalize(); }
  return e.x < 0 ? e.negate() : e;
}
// separa os triângulos por lado do carro (+1 esquerda, -1 direita)
function metade(g, lado) {
  const p = g.attributes.position, ix = g.index.array, novo = new Map(), idx = [];
  for (let t = 0; t < ix.length; t += 3) { if ((p.getX(ix[t]) + p.getX(ix[t + 1]) + p.getX(ix[t + 2])) * lado <= 0) continue; for (let k = 0; k < 3; k++) { const v = ix[t + k]; if (!novo.has(v)) novo.set(v, novo.size); idx.push(novo.get(v)); } }
  if (!idx.length) return null;
  const o = new THREE.BufferGeometry(); o.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  for (const n in g.attributes) { const a = g.attributes[n], s = a.itemSize, v = new Float32Array(novo.size * s); for (const [de, para] of novo) for (let k = 0; k < s; k++) v[para * s + k] = a.array[de * s + k]; o.setAttribute(n, new THREE.BufferAttribute(v, s)); }
  return o;
}

function textura(desenho, w = 256, h = 256) { const c = document.createElement('canvas'); c.width = w; c.height = h; desenho(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
// clarão da lente: núcleo, halo azulado e risco horizontal
const texClarao = textura((x, w) => { const c = w / 2, g = x.createRadialGradient(c, c, 0, c, c, c); [[0, 'rgba(255,255,255,1)'], [.05, 'rgba(236,247,255,.9)'], [.14, 'rgba(170,215,255,.34)'], [.36, 'rgba(110,175,255,.09)'], [1, 'rgba(80,150,255,0)']].forEach(([p, k]) => g.addColorStop(p, k)); x.fillStyle = g; x.fillRect(0, 0, w, w); x.globalCompositeOperation = 'lighter'; for (const [h, l, a] of [[1.6, 1, .75], [5, .62, .28]]) { const r = x.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, `rgba(210,234,255,${a})`); r.addColorStop(1, 'rgba(120,180,255,0)'); x.save(); x.translate(c, c); x.scale(c * l, h); x.fillStyle = r; x.fillRect(-1, -1, 2, 2); x.restore(); } });
export const texBrilho = textura((x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, '#fff'); g.addColorStop(.12, 'rgba(255,255,255,.75)'); g.addColorStop(.4, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
// sombra de contato: imagem pronta com o contorno do assoalho e dos pneus de cada carro
const texLoader = new THREE.TextureLoader();
// lâmpada acesa: filamento branco, refletor em anéis e aro; é pequena e fica dentro da lente
const texLampada = textura((x, w) => { const c = w / 2, g = x.createRadialGradient(c, c, 0, c, c, c); [[0, '#fff'], [.2, '#fff'], [.3, 'rgba(235,242,255,.75)'], [.42, 'rgba(200,216,245,.36)'], [.6, 'rgba(190,208,240,.24)'], [.78, 'rgba(200,216,245,.34)'], [.88, 'rgba(225,235,255,.6)'], [.95, 'rgba(180,200,235,.12)'], [1, 'rgba(0,0,0,0)']].forEach(([p, k]) => g.addColorStop(p, k)); x.fillStyle = g; x.fillRect(0, 0, w, w); x.globalCompositeOperation = 'destination-out'; x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = 1; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; x.beginPath(); x.moveTo(c + Math.cos(a) * c * .36, c + Math.sin(a) * c * .36); x.lineTo(c + Math.cos(a) * c * .84, c + Math.sin(a) * c * .84); x.stroke(); } }, 128, 128);
// corta os triângulos no plano x = c, para a divisa entre duas lentes sair reta
function cortaX(src, c) {
  const g = src.index ? src.toNonIndexed() : src, ns = Object.keys(g.attributes), at = ns.map((n) => g.attributes[n]), out = ns.map(() => []), P = g.attributes.position;
  const v = (i) => at.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k))), mix = (a, b, f) => a.map((q, j) => q.map((x, k) => x + (b[j][k] - x) * f)), leva = (...t) => t.forEach((q) => q.forEach((x, j) => out[j].push(...x))), ip = ns.indexOf('position');
  for (let i = 0; i < P.count; i += 3) { const t = [v(i), v(i + 1), v(i + 2)], d = t.map((q) => q[ip][0] - c); if (d.every((x) => x >= -1e-6) || d.every((x) => x <= 1e-6)) { leva(...t); continue; }
    for (const s of [1, -1]) { const q = []; for (let k = 0; k < 3; k++) { const a = d[k] * s, b = d[(k + 1) % 3] * s; if (a >= 0) q.push(t[k]); if ((a > 0 && b < 0) || (a < 0 && b > 0)) q.push(mix(t[k], t[(k + 1) % 3], a / (a - b))); } for (let k = 2; k < q.length; k++) leva(q[0], q[k - 1], q[k]); } }
  const o = new THREE.BufferGeometry(); ns.forEach((n, j) => o.setAttribute(n, new THREE.BufferAttribute(new Float32Array(out[j]), at[j].itemSize))); return o;
}
function acharLampadas(cfg, partes) { // profundidade da lente, medida na própria malha
  if (!cfg.lampadas) return []; const r = new THREE.Raycaster(), g = new THREE.Group(), lado = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), o = []; for (const n of ['corpo']) partes[n]?.forEach(([geo, m]) => { if (!m.userData.vidro) g.add(new THREE.Mesh(geo, lado)); });
  for (const [x, y, raio] of cfg.lampadas) for (const s of [1, -1]) { r.set(new THREE.Vector3(x * s, y, 6), new THREE.Vector3(0, 0, -1)); const h = r.intersectObject(g, true)[0]; if (h && h.point.z > .8) o.push([x * s, y, h.point.z + .012, raio]); } return o; }
const texRastro = textura((x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, h * .3, w, h * .4); x.globalCompositeOperation = 'destination-in'; const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(.25, 'rgba(0,0,0,0)'); v.addColorStop(.5, '#000'); v.addColorStop(.75, 'rgba(0,0,0,0)'); x.fillStyle = v; x.fillRect(0, 0, w, h); }, 256, 32);

// todas as peças usam o mesmo conjunto de texturas (neutras quando faltam), para compilar só um shader
const cor1 = (...c) => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.needsUpdate = true; return t; }, BRANCO = cor1(255, 255, 255, 255), PLANO = cor1(128, 128, 255, 255);
/* ---------- molde: modelo tratado, com geometria e materiais compartilhados ---------- */
export const opcoes = { maxTex: 0 }; // no celular, texturas dos carros até 512 px
const menor = (t) => { const M = opcoes.maxTex, i = t?.image; if (!M || !i || !(i.width > M || i.height > M) || t.source.reduzida) return t; const k = M / Math.max(i.width, i.height), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.width * k)); c.height = Math.max(1, Math.round(i.height * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); t.source.data = c; t.source.reduzida = true; t.source.needsUpdate = t.needsUpdate = true; i.close?.(); return t; };
const pedidos = {}, pegar = (n) => (pedidos[n] ||= loader.loadAsync(`/models/${n}.glb`)); // o arquivo pode ser pedido antes da hora de montar
export const adiantar = (cfg) => { pegar(cfg.arquivo).catch(() => {}); pegar(cfg.arquivo + '_lod').catch(() => {}); };
/* Fecha o vão atrás da grade: radiador escuro com aletas, acompanhando a curva do para-choque, e o assoalho até as rodas.
   `curva`: [x, z] do centro para a ponta; `y`: base e topo; `fundo`: até onde vai o assoalho. */
let matTampa; const materiaisTampa = () => (matTampa ||= [['#0b0c0e', textura((x, w, h) => { x.fillStyle = '#8d8d8d'; x.fillRect(0, 0, w, h); x.fillStyle = '#1c1c1c'; for (let i = 0; i < 16; i++) x.fillRect(0, i * h / 16, w, h / 32); x.fillStyle = '#cfcfcf'; for (let i = 0; i < 4; i++) x.fillRect(i * w / 4, 0, w / 40, h); }, 128, 128)], ['#060607', null]].map(([color, map]) => { if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 4; } return iluminar(new THREE.MeshStandardMaterial({ color, map: map || BRANCO, normalMap: PLANO, roughnessMap: BRANCO, metalnessMap: BRANCO, roughness: .85, metalness: 0, side: THREE.DoubleSide })); }));
function tampar({ curva, y: [a, b], fundo, chao }) {
  const xz = [...curva.slice(1).map(([x, z]) => [-x, z]).reverse(), ...curva], n = xz.length;
  const faixa = (P, uv) => { const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < n - 1; i++) ix.push(i, i + 1, i + n, i + 1, i + n + 1, i + n); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(n * 2).fill(1), 1)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); g.computeVertexNormals(); return g; };
  const linha = (y, f = (z) => z) => xz.flatMap(([x, z]) => [x, y, f(z)]), uv = (v) => xz.flatMap(([x]) => [x * 7, v]), [rad, liso] = materiaisTampa();
  return [[faixa([...linha(a), ...linha(b)], [...uv(0), ...uv(2)]), rad], [faixa([...linha(chao), ...linha(chao, () => fundo)], [...uv(0), ...uv(1)]), liso], [faixa([...linha(chao), ...linha(a)], [...uv(0), ...uv(1)]), liso], [faixa([...linha(b), ...linha(b, () => fundo)], [...uv(0), ...uv(1)]), liso]];
}
export async function carregarMolde(cfg, alta = null) { await MeshoptSimplifier.ready; // com `alta`, carrega a versão leve usando a mesma tinta
  const [gltf, sombraTex] = await Promise.all([pegar(cfg.arquivo + (alta ? '_lod' : '')), alta ? null : texLoader.loadAsync(`/sombras/${cfg.id}.webp`)]);
  delete pedidos[cfg.arquivo + (alta ? '_lod' : '')]; const raiz = gltf.scene; raiz.updateMatrixWorld(true);
  const pecas = [], soltas = [];
  raiz.traverse((m) => { if (!m.isMesh) return; let c = '', o = m; while (o && o !== raiz) { c = o.name + (c ? '/' + c : ''); o = o.parent; }
    const caminho = c + '#' + (m.material.name || ''); if (cfg.descartar?.test(caminho)) return; pecas.push({ m, caminho, mat: m.material }); });

  // normalização: frente em +Z, pneus em y=0, comprimento real em metros
  // o eixo vem da carroceria pintada; peças soltas fora dela (sobras do arquivo original) são ignoradas
  const lata = new THREE.Box3(), cx = new THREE.Box3(); pecas.forEach(({ m, mat }) => { if (cfg.tinta.test(mat.name)) lata.expandByObject(m); }); const meio = (lata.min.x + lata.max.x) / 2, folga = (lata.max.x - lata.min.x) * .56;
  for (let i = pecas.length; i--;) { if (cfg.giro.test(pecas[i].caminho) || cfg.fixo?.test(pecas[i].caminho)) continue; cx.setFromObject(pecas[i].m); if (cx.max.x > meio + folga || cx.min.x < meio - folga) { if (Math.abs((cx.min.x + cx.max.x) / 2 - meio) > folga * .3 || cx.max.x - cx.min.x > folga * 2.1) { soltas.push(pecas[i].caminho); pecas.splice(i, 1); } } }
  const caixa = new THREE.Box3(); pecas.forEach(({ m }) => caixa.expandByObject(m));
  // o carro se apoia no ponto mais baixo dos pneus, medido vértice a vértice
  const pneus = new THREE.Box3(); pecas.forEach(({ m, caminho }) => { if (cfg.giro.test(caminho)) pneus.expandByObject(m, true); }); const solo = pneus.isEmpty() ? caixa.min.y : pneus.min.y;
  const tam = caixa.getSize(new THREE.Vector3()), cen = caixa.getCenter(new THREE.Vector3()), k = cfg.comprimento / tam.z;
  const N = new THREE.Matrix4().makeRotationY(cfg.inverter ? Math.PI : 0).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-meio, -solo, -cen.z));

  const tinta = alta?.tinta ?? iluminar(new THREE.MeshPhysicalMaterial({ color: cfg.cor, side: THREE.DoubleSide, metalness: cfg.metal ?? .5, roughness: .38, clearcoat: 1, clearcoatRoughness: .012 }), true, true);
  // carro distante: peças lisas viram uma malha só, com a cor gravada nos vértices (de ~100 desenhos para ~15)
  const baldes = {}, balde = (mat) => { const k = (mat.metalness > .5 ? 'm' : 'n') + (mat.roughness > .5 ? 'f' : 'b'); return (baldes[k] ||= Object.assign(iluminar(new THREE.MeshStandardMaterial({ map: BRANCO, normalMap: PLANO, roughnessMap: BRANCO, metalnessMap: BRANCO, side: THREE.DoubleSide, vertexColors: true, metalness: k[0] === 'm' ? .9 : 0, roughness: k[1] === 'f' ? .75 : .28 })), { userData: { balde: true } })); };
  const mats = new Map(), farois = [], lanternas = [];
  const tratar = (mat) => { if (mats.has(mat)) return mats.get(mat); let n = mat;
    if (cfg.tinta.test(mat.name)) n = tinta; else if (alta && !mat.map && !mat.transparent && !(mat.transmission > 0) && !cfg.farol?.test(mat.name) && !cfg.lanterna?.test(mat.name) && !/glass|window|coat|verre/i.test(mat.name)) n = balde(mat);
    else { const t = mat.transparent || mat.transmission > 0; n = new THREE.MeshStandardMaterial({ name: mat.name, color: mat.color, map: menor(mat.map) || BRANCO, normalMap: menor(mat.normalMap) || PLANO, roughness: Math.max(.12, mat.roughness), metalness: mat.metalness, roughnessMap: menor(mat.roughnessMap) || BRANCO, metalnessMap: menor(mat.metalnessMap) || BRANCO, emissive: mat.emissiveMap ? '#000' : mat.emissive, transparent: t, opacity: mat.transmission > 0 ? Math.min(.4, mat.opacity) : mat.opacity, alphaTest: t ? 0 : mat.alphaTest, side: THREE.DoubleSide, depthWrite: !t }); if (!t) for (const k of ["r","g","b"]) n.color[k] = Math.max(n.color[k], .022); if (mat.normalScale) n.normalScale.copy(mat.normalScale); for (const x of [n.map, n.normalMap, n.roughnessMap]) if (x) x.anisotropy = 4;
      if (/glass|window|coat|verre/i.test(mat.name) && !/red|yellow|light|headlight/i.test(mat.name) && (mat.transparent || mat.transmission > 0 || /glass|window(s)?$/i.test(mat.name))) { n = new THREE.MeshStandardMaterial({ map: BRANCO, normalMap: PLANO, roughnessMap: BRANCO, metalnessMap: BRANCO, side: THREE.DoubleSide, color: '#04060a', roughness: .02, metalness: 0, transparent: true, opacity: /coat/i.test(mat.name) ? .03 : .5, depthWrite: false }); n.userData.vidro = true; }
      if (cfg.farol?.test(mat.name)) { n.emissive = new THREE.Color(cfg.corFarol || '#e9f3ff'); n.emissiveIntensity = 0; n.emissiveMap = mat.userData.parte ? n.map : null; farois.push(n); }
      if (cfg.lanterna?.test(mat.name)) { n.emissive = new THREE.Color('#ff1208'); n.emissiveIntensity = .15; if (mat.userData.parte) n.emissiveMap = n.map; lanternas.push(n); } iluminar(n); }
    mats.set(mat, n); return n; };

  const grupos = {}; // parte -> material -> geometrias
  const por = (parte, mat, g) => { const a = (grupos[parte] ||= new Map()); a.has(mat) || a.set(mat, []); a.get(mat).push(g); };
  const quad = (g) => { g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); return (c.z > 0 ? 'F' : 'T') + (c.x > 0 ? 'L' : 'R'); };
  const caixas = { frente: new THREE.Box3(), tras: new THREE.Box3() };
  // modelo com todas as lentes num material só: separa farol e lanterna pela posição, para cada um acender sozinho
  const pedacos = pecas.flatMap(({ m, caminho, mat }) => { let g = limpar(m.geometry, new THREE.Matrix4().multiplyMatrices(N, m.matrixWorld)); if (!cfg.separa?.re.test(mat.name)) return [{ g, caminho, mat }];
    for (const c of cfg.separa.cortes) for (const s of [1, -1]) g = cortaX(g, c * s); g.setIndex([...Array(g.attributes.position.count).keys()]);
    const p = g.attributes.position, ix = g.index.array, l = {}; for (let i = 0; i < ix.length; i += 3) { const c = [0, 1, 2].map((k) => (p.getComponent(ix[i], k) + p.getComponent(ix[i + 1], k) + p.getComponent(ix[i + 2], k)) / 3), x = Math.abs(c[0]); const n = Object.keys(cfg.separa.areas).find((n) => { const a = cfg.separa.areas[n]; return x > a[0] && x < a[1] && c[1] > a[2] && c[1] < a[3] && c[2] > a[4] && c[2] < a[5]; }) || ''; (l[n] ||= []).push(ix[i], ix[i + 1], ix[i + 2]); }
    return Object.keys(l).map((n) => { const h = g.clone(); h.setIndex(l[n]); let q = mat; if (n) { q = (m.userData.sep ||= {})[n] ||= mat.clone(); q.name = n; q.userData = { parte: 1 }; } const o = h.toNonIndexed(); o.setIndex([...Array(l[n].length).keys()]); return { g: o, caminho, mat: q }; }); });
  for (const { g, caminho, mat } of pedacos) {
    const M = tratar(mat); if (M.userData.balde) { const n = g.attributes.position.count, k = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.set([Math.max(.022, mat.color.r), Math.max(.022, mat.color.g), Math.max(.022, mat.color.b)], i * 3); g.setAttribute('color', new THREE.BufferAttribute(k, 3)); }
    const fixo = cfg.fixo?.test(caminho), giro = !fixo && cfg.giro.test(caminho);
    if (fixo || giro) { g.computeBoundingBox(); const larga = g.boundingBox.max.x - g.boundingBox.min.x > .9;
      for (const h of larga ? [metade(g, 1), metade(g, -1)] : [g]) if (h) por((fixo ? 'fixo' : 'giro') + quad(h), M, h); continue; }
    let achou = false;
    for (const nome in cfg.partes) { const p = cfg.partes[nome]; if (!p.re.test(caminho)) continue; achou = true; const h = p.lado ? metade(g, p.lado) : g; if (h) por(nome === 'motor' ? nome : 'corpo', M, h); } // só a tampa do motor se abre, na jornada
    if (!achou) por('corpo', M, g);
    g.computeBoundingBox(); const b = g.boundingBox;
    if (cfg.farol?.test(mat.name) && b.max.z > 0) caixas.frente.union(b);
    if (cfg.lanterna?.test(mat.name) && b.min.z < -1) caixas.tras.union(b);
  }
  if (cfg.tampa) for (const [g, m] of tampar(cfg.tampa)) por('corpo', m, g);
  const partes = {};
  for (const nome in grupos) { partes[nome] = []; for (const [mat, gs] of grupos[nome]) { const g = gs.length > 1 ? mergeGeometries(gs) : gs[0]; partes[nome].push([g, mat]); } }
  const caixaDe = (nome) => { const b = new THREE.Box3(); partes[nome].forEach(([g]) => { g.computeBoundingBox(); b.union(g.boundingBox); }); return b; };
  const rodas = {}, endireita = {};
  for (const q of ['FL', 'FR', 'TL', 'TR']) { if (!partes['giro' + q]) { console.warn(cfg.id, 'sem roda', q); continue; } let b = caixaDe('giro' + q), c = b.getCenter(new THREE.Vector3());
    { const eixo = eixoRoda(partes['giro' + q].map(([g]) => g)), ang = eixo.angleTo(EIXO_X); if (ang > .004 && ang < .8) { const M = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(eixo, EIXO_X))).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); for (const p of ['giro' + q, 'fixo' + q]) partes[p]?.forEach(([g]) => g.applyMatrix4(M)); b = caixaDe('giro' + q); b.getCenter(c); } endireita[q] = +(ang * 57.3).toFixed(1); }
    rodas[q] = { centro: c, raio: (b.max.y - b.min.y) / 2 };
    for (const p of ['giro' + q, 'fixo' + q]) partes[p]?.forEach(([g]) => g.translate(-c.x, -c.y, -c.z)); }
  const pivos = {};
  for (const nome in cfg.partes) { if (!partes[nome]) continue; const b = caixaDe(nome), p = cfg.partes[nome], v = new THREE.Vector3(p.lado || /L$/.test(nome) ? 1 : -1, 0, 0);
    if (p.eixo === 'y') v.set(/L$/.test(nome) ? b.max.x - .12 : b.min.x + .12, 0, b.max.z - .05); else v.set(0, p.pivo === 'frente' ? (nome === 'capo' ? b.min.y + .1 : b.max.y - .05) : (nome === 'motor' ? b.min.y + .1 : b.max.y - .05), p.pivo === 'frente' ? b.max.z - .05 : b.min.z + .05);
    pivos[nome] = v; partes[nome].forEach(([g]) => g.translate(-v.x, -v.y, -v.z)); }
  const L = cfg.comprimento, H = tam.y * k, W = tam.x * k;
  const luz = (b, z, y) => b.isEmpty() ? new THREE.Vector3(W * .36, y, z) : new THREE.Vector3(Math.max(Math.abs(b.max.x), Math.abs(b.min.x)) * .84, (b.min.y + b.max.y) / 2, z);
  const lamp = alta ? [] : acharLampadas(cfg, partes), lF = lamp.length ? new THREE.Vector3(Math.abs(lamp[0][0]), lamp[0][1], lamp[0][2]) : null;
  return { cfg, endireita, lamp, soltas, sombra: alta ? null : sombraTex, partes, rodas, pivos, tinta, farois, lanternas, medidas: { L, W, H }, luzF: lF || alta?.luzF || luz(caixas.frente, L * .45, H * .5), luzT: luz(caixas.tras, -L * .455, H * .56) };
}

/* Cópia para carros ao fundo: ficam estacionados, então rodas, portas e capô viram uma malha só por material. */
export function fundir(molde) {
  const mats = new Map(), partes = {};
  for (const nome in molde.partes) { const v = molde.pivos[nome] || molde.rodas[nome.slice(-2)]?.centro; if (nome !== 'corpo' && !v) { partes[nome] = molde.partes[nome]; continue; }
    for (const [g, m] of molde.partes[nome]) { mats.has(m) || mats.set(m, []); mats.get(m).push(v ? g.clone().translate(v.x, v.y, v.z) : g); } }
  partes.corpo = []; for (const [m, gs] of mats) { const j = gs.length > 1 ? mergeGeometries(gs) : gs[0]; j ? partes.corpo.push([j, m]) : gs.forEach((g) => partes.corpo.push([g, m])); }
  return { ...molde, partes, pivos: {} };
}

/* Peças ao fundo e no espelho do piso: a cor da textura vai para os vértices e tudo o que tem o mesmo tipo de
   superfície vira uma malha só. Um carro cai de até 49 desenhos para uns 6. */
const comuns = {}, comum = (k) => (comuns[k] ||= iluminar(new THREE.MeshStandardMaterial(k === 'lente' ? { map: BRANCO, normalMap: PLANO, roughnessMap: BRANCO, metalnessMap: BRANCO, side: THREE.DoubleSide, vertexColors: true, roughness: .12, transparent: true, depthWrite: false } : { map: BRANCO, normalMap: PLANO, roughnessMap: BRANCO, metalnessMap: BRANCO, side: THREE.DoubleSide, vertexColors: true, metalness: k[0] === 'm' ? .9 : 0, roughness: k[1] === 'f' ? .75 : .28 })));
const amostras = new Map(); function pixels(t) { if (!t?.image || t.image.width <= 1) return null; if (!amostras.has(t.source)) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(t.image, 0, 0, 128, 128); amostras.set(t.source, x.getImageData(0, 0, 128, 128).data); } return amostras.get(t.source); }
const pdl = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
function assarLista(lista, forte, reflexo) {
  const out = [], b = {}, vidros = new Map(), pint = []; let pintM; for (const [g, m] of lista) { const tri = g.index ? g.index.count / 3 : g.attributes.position.count / 3, px = pixels(m.map);
    if (m.userData.vidro) { vidros.has(m.opacity) || vidros.set(m.opacity, [m, []]); vidros.get(m.opacity)[1].push(g); continue; }
    if (reflexo && !m.isMeshPhysicalMaterial && (m.transparent || m.alphaTest > 0)) continue; // adesivos e lentes não aparecem no reflexo
    if (m.isMeshPhysicalMaterial) { pint.push(g); pintM = m; continue; }
    if (m.alphaTest > 0 || (m.transparent && px) || (!reflexo && px && tri < (forte ? 40 : 260))) { out.push([g, m]); continue; }
    const n = g.attributes.position.count, t = m.transparent, w = t ? 4 : 3, c = new Float32Array(n * w), uv = g.attributes.uv, velha = m.vertexColors ? g.attributes.color : null, f = (v) => ((v % 1) + 1) % 1;
    for (let i = 0; i < n; i++) { let r = m.color.r, q = m.color.g, z = m.color.b; if (velha) { r *= velha.getX(i); q *= velha.getY(i); z *= velha.getZ(i); } if (px) { const o = ((f(uv.getY(i)) * 127.99 | 0) * 128 + (f(uv.getX(i)) * 127.99 | 0)) * 4; r *= pdl[px[o]]; q *= pdl[px[o + 1]]; z *= pdl[px[o + 2]]; } c[i * w] = Math.max(.012, r); c[i * w + 1] = Math.max(.012, q); c[i * w + 2] = Math.max(.012, z); if (t) c[i * w + 3] = m.opacity; }
    const h = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'ao']) h.setAttribute(k, g.attributes[k]); h.setAttribute('color', new THREE.BufferAttribute(c, w)); h.setIndex(g.index); (b[reflexo ? 'nb' : t ? 'lente' : (m.metalness > .5 ? 'm' : 'n') + (m.roughness > .5 ? 'f' : 'b')] ||= []).push(h); }
  if (pint.length) { const j = pint.length > 1 ? mergeGeometries(pint) : pint[0]; if (j) out.push([j, pintM]); else pint.forEach((g) => out.push([g, pintM])); }
  for (const k in b) { const j = b[k].length > 1 ? mergeGeometries(b[k]) : b[k][0]; if (j) out.push([j, comum(k)]); else b[k].forEach((g) => out.push([g, comum(k)])); }
  for (const [m, gs] of vidros.values()) { const j = gs.length > 1 ? mergeGeometries(gs) : gs[0]; if (j) out.push([j, m]); else gs.forEach((g) => out.push([g, m])); } return out; }
export function assar(molde, forte) { const partes = {}; for (const n in molde.partes) partes[n] = assarLista(molde.partes[n], forte); return { ...molde, partes }; }
// o espelho enxerga a carroceria numa peça só e as rodas à parte, que continuam girando e esterçando
export function paraEspelho(molde) { const corpo = [], partes = {}; for (const n in molde.partes) { const v = molde.pivos[n]; if (n === 'corpo' || v) molde.partes[n].forEach(([g, m]) => corpo.push([v ? g.clone().translate(v.x, v.y, v.z) : g, m])); else partes[n] = assarLista(molde.partes[n], true, true); } partes.corpo = assarLista(corpo, true, true); for (const n in partes) partes[n] = partes[n].map(([g, m]) => [emagrecer(g), m]); return { ...molde, partes }; }
// o reflexo sai borrado: um quinto dos triângulos dá a mesma imagem
function emagrecer(g) { const n = g.attributes.position.count, ix = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i), alvo = Math.floor(ix.length * .2 / 3) * 3; if (alvo < 900) return g; const pos = new Float32Array(n * 3), p = g.attributes.position; for (let i = 0; i < n; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); } const [novo] = MeshoptSimplifier.simplifySloppy(ix, pos, 3, null, alvo, 1); if (novo.length < 300) return g; const h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(new THREE.BufferAttribute(new Uint32Array(novo), 1)); return h; }

/* ---------- carro: instância com física própria ---------- */
const planoLamp = new THREE.PlaneGeometry(1, 1);
const _f = new THREE.Vector3(), _d = new THREE.Vector3();
export class Carro { // com `leve`: a câmera vê a malha completa (camada 1) e o espelho do piso vê a leve (camada 2)
  constructor(molde, leve = null) {
    this.molde = molde; this.cfg = molde.cfg; this.raiz = new THREE.Group(); this.raiz.userData.carro = this;
    this.chassi = new THREE.Group(); this.raiz.add(this.chassi); this.moveis = {}; this.rodas = {};
    const malhas = (nome, pai) => [[molde, 1], [leve, 2]].forEach(([md, cam]) => md?.partes[nome]?.forEach(([g, m]) => { const o = new THREE.Mesh(g, m); if (leve) { o.layers.set(cam); o.userData.nivel = cam; } o.userData.carro = this; if (m.userData.vidro) o.renderOrder = 3; pai.add(o); }));
    malhas('corpo', this.chassi);
    for (const nome in molde.pivos) { const p = new THREE.Group(); p.position.copy(molde.pivos[nome]); malhas(nome, p); this.chassi.add(p); this.moveis[nome] = { g: p, def: this.cfg.partes[nome], alvo: 0, v: 0 }; }
    for (const q in molde.rodas) { const dir = new THREE.Group(), gir = new THREE.Group(); dir.position.copy(molde.rodas[q].centro); malhas('giro' + q, gir); malhas('fixo' + q, dir); dir.add(gir); this.raiz.add(dir); this.rodas[q] = { dir, gir, raio: molde.rodas[q].raio }; }
    const { L, W } = molde.medidas;
    this.sombra = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.6, L * 1.3), new THREE.MeshBasicMaterial({ map: molde.sombra, transparent: true, opacity: 1, depthWrite: false, toneMapped: false }));
    this.sombra.rotation.x = -Math.PI / 2; this.sombra.position.y = .012; this.sombra.renderOrder = 1; this.raiz.add(this.sombra);
    // luzes
    const spr = (cor, x, y, z, s) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: texBrilho, color: cor, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); o.position.set(x, y, z); o.scale.setScalar(s); this.chassi.add(o); return o; };
    const a = molde.luzF, b = molde.luzT;
    this.lamp = (molde.lamp || []).map(([x, y, z, r]) => { const o = new THREE.Mesh(planoLamp, new THREE.MeshBasicMaterial({ map: texLampada, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })); o.position.set(x, y, z); o.scale.setScalar(r * 2); o.renderOrder = 4; this.chassi.add(o); return o; });
    this.brF = [1, -1].map((s) => spr(this.cfg.corFarol || '#eaf4ff', a.x * s, a.y, a.z + .06, .42)); this.brF.forEach((s) => { s.material.map = texClarao; s.scale.setScalar(1.5); s.renderOrder = 6; });
    this.brT = [spr('#ff2010', b.x, b.y, b.z - .06, .5), spr('#ff2010', -b.x, b.y, b.z - .06, .5)];
    this.rastros = [1, -1].map((s) => { const g = new THREE.PlaneGeometry(1, .22); g.translate(-.5, 0, 0); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texRastro, color: '#ff2a14', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); o.position.set(b.x * s, b.y, b.z); o.rotation.y = -Math.PI / 2; this.raiz.add(o); return o; });
    this.vel = 0; this.ac = 0; this.pitch = 0; this.vp = 0; this.roll = 0; this.vr = 0; this.dirAlvo = null; this.dirAtual = 0; this.farol = 0; this.farolAlvo = 0; this.chaoLuz = 0; this.vibra = 0; this.ant = null; this.yawAnt = 0; this.t = Math.random() * 9;
    this.entreEixos = molde.rodas.FL && molde.rodas.TL ? molde.rodas.FL.centro.z - molde.rodas.TL.centro.z : 2.5;
  }
  // estacionado ao longe na pista, a câmera também passa a ver só a malha leve
  distante(sim, noEspelho = true) { if (this.sLonge === sim) return; this.sLonge = sim; this.raiz.traverse((o) => { const n = o.userData.nivel; if (n === 1) o.layers.set(sim ? 31 : 1); else if (n === 2) o.layers.set(sim ? 1 : noEspelho ? 2 : 31); }); }
  abrir(nome, sim) { const m = this.moveis[nome]; if (m) m.alvo = sim ? 1 : 0; }
  reiniciar() { this.ant = null; this.vel = this.ac = 0; }
  /* As rodas giram pela distância percorrida (ângulo = d / raio, sem patinar) e o chassi
     responde à aceleração como massa-mola: mergulha ao frear, levanta ao acelerar, inclina na curva. */
  // o brilho só aparece para quem está na frente (farol) ou atrás (lanterna) do carro
  olhar(cam) { _d.subVectors(cam, this.raiz.position).normalize(); _f.set(Math.sin(this.raiz.rotation.y), 0, Math.cos(this.raiz.rotation.y)); const k = _d.dot(_f); this.visF = Math.max(Math.pow(Math.max(0, k), 3), .75 * THREE.MathUtils.smoothstep(k, .1, .5)); this.ladoF = _d.x * _f.z - _d.z * _f.x; this.visT = Math.pow(Math.max(0, -k), 4); }
  atualizar(dt) {
    if (dt <= 0) return; this.t += dt; const r = this.raiz; _f.set(Math.sin(r.rotation.y), 0, Math.cos(r.rotation.y));
    if (!this.ant) { this.ant = r.position.clone(); this.yawAnt = r.rotation.y; }
    _d.subVectors(r.position, this.ant); let d = _d.dot(_f); if (Math.abs(d) > 9) d = 0;
    const dyaw = Math.atan2(Math.sin(r.rotation.y - this.yawAnt), Math.cos(r.rotation.y - this.yawAnt)); this.ant.copy(r.position); this.yawAnt = r.rotation.y;
    const v = d / dt, a = THREE.MathUtils.clamp((v - this.vel) / dt, -45, 45); this.vel = v; this.ac += (a - this.ac) * Math.min(1, dt * 9);
    const lat = THREE.MathUtils.clamp(v * dyaw / dt, -14, 14), h = Math.min(dt, 1 / 40);
    this.vp += ((-this.ac * .0016 - this.pitch) * 130 - this.vp * 11) * h; this.pitch += this.vp * h;
    this.vr += ((lat * .0035 - this.roll) * 110 - this.vr * 10) * h; this.roll += this.vr * h;
    const aspero = Math.min(1, Math.abs(v) / 40) * .0035 + this.vibra * .0022;
    this.chassi.rotation.set(THREE.MathUtils.clamp(this.pitch, -.045, .045), 0, THREE.MathUtils.clamp(this.roll, -.05, .05));
    this.chassi.position.y = Math.sin(this.t * 47) * aspero + Math.sin(this.t * 31.3) * aspero * .7;
    const alvo = this.dirAlvo ?? (Math.abs(v) > .4 ? THREE.MathUtils.clamp(Math.atan(this.entreEixos * dyaw / dt / v), -.5, .5) : 0);
    this.dirAtual += (alvo - this.dirAtual) * Math.min(1, dt * 9);
    for (const q in this.rodas) { const w = this.rodas[q]; w.gir.rotation.x += d / w.raio; if (q[0] === 'F') w.dir.rotation.y = this.dirAtual; }
    for (const n in this.moveis) { const m = this.moveis[n], g = m.g; m.v += (m.alvo - m.v) * Math.min(1, dt * 4.2); g.rotation[m.def.eixo] = m.v * m.def.ang; }
    this.farol += (this.farolAlvo - this.farol) * Math.min(1, dt * 7);
    this.brF.forEach((s, i) => { const l = (i ? -1 : 1) * (this.ladoF || 0); s.material.depthTest = l < .12; s.material.opacity = (l < -.5 ? .5 : 1) * Math.min(1, this.farol) * (.62 - .34 * Math.min(1, Math.abs(v) / 8)) * (this.visF ?? 1); s.visible = s.material.opacity > .01; });
    const freia = this.freio ?? THREE.MathUtils.clamp(-this.ac / 14, 0, 1), veloz = this.freio === undefined ? 0 : THREE.MathUtils.smoothstep(Math.abs(v), 17, 52); this.re = Math.max(this.farol * .35, freia); this.brT.forEach((s) => { s.material.opacity = Math.min(1, this.re * .4 + veloz * .06) * (this.visT ?? 1); s.scale.setScalar(.5 + freia * .12); s.visible = s.material.opacity > .01; });
    for (const m of this.molde.farois) m.emissiveIntensity = this.farol * (this.cfg.led ?? (this.cfg.id === 'corvette' || !this.molde.lamp?.length ? 1.6 : .22)); for (const o of this.lamp) { o.visible = this.farol > .02; o.material.opacity = Math.min(1, this.farol) * (.7 + .3 * Math.sqrt(this.visF ?? 1)); o.material.color.set(this.cfg.corFarol || '#fff').multiplyScalar(1 + this.farol * 1.3); } for (const m of this.molde.lanternas) m.emissiveIntensity = (.12 + this.re * 2.2) * (this.cfg.forcaT || 1); // a própria lente acende
    const comp = this.freio === undefined ? THREE.MathUtils.clamp((Math.abs(v) - 9) * .1, 0, 2.6) : 0; this.rastros.forEach((o) => { o.visible = comp > .05; o.scale.x = comp || .01; o.material.opacity = Math.min(.045, comp * .02); });
  }
}
