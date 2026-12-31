import './versao.js';
import * as THREE from 'three';
import gsap from 'gsap';
import Lenis from 'lenis';
import { CARROS, brl } from './dados.js';
import { assar, paraEspelho, opcoes, adiantar, carregarMolde, Carro, fundir } from './carro.js';
import { criarMundo, YAW_POUSO, Z } from './mundo.js';
import { TRACOS, CENTRO } from './mapa.js';
import { luzU, farolU } from './luz.js';
import { Som, Motor, MOTOR } from './som.js';
import { Fumaca } from './fumaca.js';
import { Rastro } from './rastro.js';
import { carregarCabine, painel, luzCabine } from './cabine.js';

const $ = (s, p = document) => p.querySelector(s), $$ = (s, p = document) => [...p.querySelectorAll(s)];
const { clamp, lerp, smoothstep: ss } = THREE.MathUtils, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches, leve = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
history.scrollRestoration = 'manual'; scrollTo(0, 0);

/* ---------- renderizador ---------- */
const renderer = new THREE.WebGLRenderer({ stencil: true, canvas: $('#gl'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping; renderer.info.autoReset = false;
const integrada = leve || (() => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return /intel|swiftshader|basic render/i.test(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); })();
opcoes.maxTex = leve ? 512 : 0; const DPR_MAX = Math.min(devicePixelRatio, integrada && !leve ? 1.25 : 2), DPR_MIN = Math.min(1, devicePixelRatio); let dpr = leve ? Math.min(1.5, DPR_MAX) : DPR_MAX; // o celular começa em 1,5 e sobe se sobrar folga
const camera = new THREE.PerspectiveCamera(28, 1, .1, 900); camera.layers.enable(1);
let fumaca, mundo, retrato = false, W = 1, H = 1;
function medir() { W = innerWidth; H = innerHeight; retrato = W / H < 1; camera.aspect = W / H; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); }

/* ---------- estado ---------- */
const moldes = {}, S = { modo: 'jornada', atual: 0, u: 0, zCarro: 0, det: 0, lugar: 0, giro: 2.6, rpm: 900, acelera: 0, kmh: 0, intro: true, ocupado: true };
const U = 17.6, som = new Som(), motor = new Motor(), lenis = new Lenis({ lerp: calmo ? 1 : .12 }); lenis.stop();
const daHero = {}, deFora = {}, daLoja = {}, longe = {}; let pilota = null;
const heroi = () => daHero[CARROS[S.atual].id];

/* ================= HERO: troca de carros =================
   sai:    acelera para a direita, letras afundam no piso
   emenda: linha de luz varre da esquerda para a direita e troca parede e chão
   entra:  carro novo vem colado na emenda, freia, vira em 3/4; letras sobem e a logo da marca aparece */
let tl = null, letrasAtivas = null;
const luz = { env: 1, chave: 1, contra: 0 };
const poses = new Map(); // carro -> {x, z, yaw}
const pose = (c) => { if (!poses.has(c)) poses.set(c, { x: -30, z: 0, yaw: Math.PI / 2 }); return poses.get(c); };
const larguraHero = () => 2 * distHero() * Math.tan(THREE.MathUtils.degToRad(14)) * camera.aspect;
const distHero = () => { const alvo = retrato ? 5.3 : 7.9; return Math.max(8.8, alvo / (2 * Math.tan(THREE.MathUtils.degToRad(14)) * camera.aspect)); };

function prepararLetras(g) { const d = g.userData, esc = Math.min(1.4, (retrato ? 5.1 : 8.35) / d.largura); d.esc = esc; d.base = retrato ? 1.7 : 1.02; d.itens.forEach((m) => { m.scale.set(esc, esc, 1); m.userData.x0 ??= m.position.x; m.position.x = m.userData.x0 * esc; m.userData.s ??= { v: 0 }; }); d.medS ??= { v: 0, r: 0 }; }
function posicionarLetras(g, afunda = 0) { const d = g.userData, alt = 1.55 * d.esc, n = d.itens.length;
  d.itens.forEach((m, i) => { const q = Math.abs(i - (n - 1) / 2) / n, k = clamp(m.userData.s.v * (1 - ss(afunda, q * .35, .6 + q * .4)), 0, 1.2); m.position.y = lerp(-alt - .25, d.base, k); });
  const mv = d.medS.v * (1 - ss(afunda, 0, .45)); d.med.position.set(0, lerp(-1.2, d.base + alt + .6, mv), 0); d.med.scale.setScalar(.8); d.med.rotation.y = d.medS.r; d.med.visible = mv > .01 && d.temMed !== false; }

function trocar(i, { primeira = false } = {}) {
  const cfg = CARROS[i]; if (!moldes[cfg.id] || (S.ocupado && !primeira) || (i === S.atual && !primeira)) return;
  S.ocupado = true; tl?.progress(1); const velho = primeira ? null : heroi(), lv = letrasAtivas; S.atual = i;
  const novo = heroi(), pn = pose(novo), ln = mundo.criarLetras(cfg), meia = larguraHero() / 2; prepararLetras(ln);
  mundo.definirAmbiente(mundo.B, cfg.cena); mundo.corEmenda.value.set(cfg.cena.fitaCor || '#fff'); const alvoLuz = mundo.luzDe(cfg.cena);
  novo.raiz.visible = true; novo.reiniciar(); Object.assign(pn, { x: -meia - 4, z: 0, yaw: Math.PI / 2 - .04 });
  novo.farolAlvo = 1; ln.visible = true; ln.userData.itens.forEach((m) => (m.userData.s.v = 0)); Object.assign(ln.userData.medS, { v: 0, r: -1.1 });
  document.body.classList.add('troca'); moverCambio(i);
  tl = gsap.timeline({ onComplete: () => { S.ocupado = false; } });
  if (velho) { const pv = pose(velho); tl.to(pv, { yaw: Math.PI / 2 + .03, duration: .42, ease: 'power2.inOut' }, 0).to(pv, { x: meia + 6.5, duration: .72, ease: 'power2.in' }, 0).set(velho.raiz, { visible: false }, .74); }
  if (lv) { const it = lv.userData.itens; tl.to(it.map((m) => m.userData.s), { v: 0, duration: .5, ease: 'power2.in', stagger: { each: .035, from: 'end' } }, .06).to(lv.userData.medS, { v: 0, r: .9, duration: .5, ease: 'power2.in' }, 0).set(lv, { visible: false }, .95); }
  tl.fromTo(mundo.emenda, { value: -meia - 3 }, { value: meia + 5, duration: 1.0, ease: 'sine.inOut' }, .24)
    .to(luz, { ...alvoLuz, duration: .7, ease: 'sine.inOut' }, .4).add(() => coresEstudio(cfg.cena, .7), .4)
    .to(pn, { x: -.3, duration: 1.35, ease: 'expo.out' }, .42)
    .to(pn, { yaw: YAW_POUSO, duration: 1.0, ease: 'power2.out' }, .72)
    .to(ln.userData.itens.map((m) => m.userData.s), { v: 1, duration: .85, ease: 'back.out(1.25)', stagger: { each: .05, from: 'edges' } }, .98)
    .to(ln.userData.medS, { v: 1, duration: .8, ease: 'back.out(1.3)' }, 1.4).to(ln.userData.medS, { r: 0, duration: 1.5, ease: 'power3.out' }, 1.4)
    .add(() => { fichaHero(cfg); document.body.classList.remove('troca'); }, 1.35)
    .add(() => { mundo.definirAmbiente(mundo.A, cfg.cena); mundo.emenda.value = -60; S.ocupado = false; }, 1.6)
    .to(pn, { x: 0, duration: 3.2, ease: 'sine.out' }, 1.75); // segue rolando devagar
  letrasAtivas = ln; mundo.corGuia.set(cfg.cor); document.documentElement.style.setProperty('--tinta', cfg.cena.luz > .85 ? '#15161a' : '#fff');
  if (calmo) tl.progress(1);
  montarLegendas(cfg); arrumarFora();
}
function fichaHero(c) { $('#hNome').textContent = c.nome; $('#hFrase').textContent = `${c.ano}, ${brl(c.preco)}. ${c.frase}`; $('#hSpecs').innerHTML = [[c.cv, 'cavalos'], [c.zeroCem.toLocaleString('pt-BR') + ' s', '0 a 100'], [c.vmax, 'km/h'], [c.peso.toLocaleString('pt-BR'), 'quilos']].map(([v, t]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join(''); }

function coresEstudio(cena, dur = 0) { for (const [k, x] of [['lzP', cena.parede[0]], ['lzQ', cena.piso]]) { const c = new THREE.Color(x); gsap.to(luzU[k].value, { r: c.r, g: c.g, b: c.b, duration: dur }); } }

/* câmbio em H */
const canal = CARROS.map((_, i) => [20 + (i >> 1) * 40, i % 2 ? 70 : 16]);
canal.forEach(([x, y], i) => { const b = document.createElement('button'); b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.setProperty('--dy', i % 2 ? '17px' : '-17px'); b.innerHTML = `<span>${i + 1}</span>`; b.setAttribute('aria-label', `${i + 1}ª marcha: ${CARROS[i].marca} ${CARROS[i].nome}`); b.disabled = true; b.onclick = () => trocar(i); $('#cambio').append(b); });
function moverCambio(i) { const [x, y] = canal[i]; gsap.timeline({ defaults: { duration: .13, ease: 'power2.inOut' } }).to('#bola', { attr: { cy: 43 } }).to('#bola', { attr: { cx: x } }).to('#bola', { attr: { cy: y }, ease: 'back.out(2)', duration: .2 }); $$('#cambio button').forEach((b, k) => b.setAttribute('aria-pressed', k === i)); }
const vizinho = (d) => { for (let k = 1; k < 7; k++) { const i = (S.atual + d * k + 14) % 7; if (moldes[CARROS[i].id]) return trocar(i); } };
$('.seta.esq').onclick = () => vizinho(-1); $('.seta.dir').onclick = () => vizinho(1);

/* ================= LEGENDAS DO SCROLL ================= */
let legs = [];
function montarLegendas(c) {
  const s = c.zeroCem.toLocaleString('pt-BR');
  const L = [[.95, 2.15, c.frase, `${c.marca} ${c.nome}, ${c.ano}. ${c.km ? c.km.toLocaleString('pt-BR') + ' km rodados.' : 'Peça única.'} ${brl(c.preco)}.`], [2.45, 3.3, `${c.cv.toLocaleString('pt-BR')} cavalos.`, `${c.motor}. ${c.cambio}.`],
    [3.45, 4.2, 'Acenda a noite.', 'O farol ilumina o piso, a parede e quem estiver na frente.', '', ['pisca', 'Piscar farol']], [4.4, 5.05, `${c.peso.toLocaleString('pt-BR')} quilos.`, `É tudo o que ${c.nm.toLocaleString('pt-BR')} Nm precisam empurrar.`],
    [5.25, 6.05, 'Roda no tempo certo.', 'Ela gira conforme a distância percorrida. Role devagar e acompanhe.'], [6.3, 7.1, `${{ 3: 'Três', 4: 'Quatro', 6: 'Seis', 8: 'Oito', 10: 'Dez' }[c.cil]} cilindros ${c.motorNaFrente ? 'na frente.' : 'às costas.'}`, `${c.motor}, ${c.nm.toLocaleString('pt-BR')} Nm.`],
    [7.3, 8.0, 'O lado que todos veem.', 'Na estrada, esta é a vista dos outros.', 'baixo'], [8.15, 9.0, `Cem por hora em ${s} s.`, 'Pise antes de sair.', ''],
    [9.9, 11.2, 'Pista livre.', `Máxima de ${c.vmax} km/h. A saída é logo ali.`, 'meio'], [14.35, 15.0, 'Casa.', 'Showroom, oficina e heliponto no mesmo endereço.', 'meio'], [16.95, 99, 'Escolha um carro.', 'Clique em qualquer um para ver ficha, trocar a cor, abrir e dirigir.', 'baixo']];
  $('#legendas').innerHTML = L.map(([, , t, p, k = '', b]) => { let i = 0; return `<div class="leg ${k}"><h2>${t.split(' ').map((w) => `<span><i style="--i:${i++}">${w}</i></span>`).join(' ')}</h2><p>${p}</p>${b ? `<button class="bt" data-a="${b[0]}">${b[1]}</button>` : ''}</div>`; }).join('');
  legs = $$('.leg').map((el, i) => ({ el, a: L[i][0], b: L[i][1], on: false }));
}
$('#legendas').addEventListener('click', (e) => { const a = e.target.dataset?.a; if (a === 'pisca') { const c = heroi(); gsap.timeline().set(c, { farolAlvo: 0 }).set(c, { farolAlvo: 1.6 }, .18).set(c, { farolAlvo: 0 }, .36).set(c, { farolAlvo: 1.6 }, .54).set(c, { farolAlvo: 1 }, .9); } });
function acelerar(c) { if (!S.lig) ligar(true); S.revCarro = c; motor.tocarShow(); }

/* ================= ROTEIRO DE CÂMERA =================
   cil = [azimute, raio, altura] em torno do carro; rel = posição relativa ao carro; abs = mundo */
const roteiro = () => [
  { u: 0, cil: [-THREE.MathUtils.radToDeg(YAW_POUSO), distHero(), 1.32], olha: [0, retrato ? Math.min(1.9, (.5 - 275 / H) * 2 * Math.tan(THREE.MathUtils.degToRad(14)) * distHero()) : 1.27, 0], fov: 28, d: 0 },
  { u: 1, cil: [-46, 6.9, 1.45], olha: [0, .62, .1], fov: 34, d: .15 }, { u: 1.9, cil: [-32, 6.2, 1.2], olha: [0, .6, .3], fov: 34, d: .16 },
  { u: 2.8, cil: [-14, 4.6, .95], olha: [0, .55, 1], fov: 36, d: .14 }, { u: 3.8, cil: [-40, 3.9, .85], olha: [-.5, .55, 1.4], fov: 34, d: .16 },
  { u: 4.7, cil: [-78, 5.2, 1.5], olha: [0, .55, .1], fov: 38, d: .12 }, { u: 5.6, cil: [-64, 3.6, .55], olha: [-.8, .38, 1.25], fov: 32, d: .18 },
  { u: 6.7, cil: [-142, 4.5, 3], olha: [0, .7, -.9], fov: 38, d: .15 }, { u: 7.6, cil: [-180, 6.6, 1.35], olha: [0, .65, 0], fov: 36, d: 0 },
  { u: 8.6, cil: [-172, 4.1, .8], olha: [0, .5, -1.6], fov: 34, d: .15 }, { u: 9.4, cil: [-180, 7.2, 1.7], olha: [0, .9, 2], fov: 44, d: 0 },
  { u: 11.3, cil: [-180, 8.6, 2.2], olha: [0, 1.1, 8], fov: 60, d: 0 }, { u: 12.1, rel: [0, 4.2, -11], olha: [0, 1.4, 10], fov: 52, d: 0 },
  { u: 12.8, rel: [0, 20, -4], olha: [0, 0, 3], fov: 44, d: 0, alto: 1 }, { u: 13.6, rel: [0, 30, 1], olha: [0, 0, 3], fov: 44, d: 0, alto: 1 },
  { u: 14.5, abs: [0, retrato ? 150 : 88, 450], olhaAbs: [0, 0, 451], fov: 45, d: retrato ? 0 : .1, alto: 1 }, { u: 15.4, abs: [0, 3.6, retrato ? 388 : 399], olhaAbs: [0, 4, 440], fov: 46, d: 0 },
  { u: 16.3, abs: [0, 2, 436], olhaAbs: [0, 1.6, 462], fov: 46, d: 0 }, { u: 17.1, abs: retrato ? [0, 5.6, 441.5] : [0, 2.7, 446.5], olhaAbs: [0, retrato ? 0 : .7, retrato ? 463 : 465], fov: retrato ? 62 : W / H < 1.6 ? 50 : 42, d: 0 }];
let rota = roteiro();
const zDoCarro = (u) => u < 1 ? 0 : u < 9.2 ? (u - 1) * 3 : u < 12 ? 24.6 + 282 * Math.pow((u - 9.2) / 2.8, 2.1) : lerp(306.6, Z.vaga, 1 - Math.pow(1 - clamp((u - 12) / 2, 0, 1), 1.75));
const porte = () => CARROS[S.atual].camera || 1; // carros altos pedem a câmera mais longe
const largo = () => clamp(1.72 / (W / H), 1, 1.35) * porte();
const pos = V3(), olha = V3(), cima = V3(), cam = { pos: V3(), olha: V3(), cima: V3(0, 1, 0), fov: 28, d: 0 };
function chaveMundo(k, zc, o) { o.fov = k.fov + (retrato && k.u > .5 && k.u < 12.5 ? 9 : 0); o.d = retrato ? 0 : k.d; o.cima.set(0, 1 - (k.alto || 0), k.alto || 0);
  if (k.cil) { const a = THREE.MathUtils.degToRad(k.cil[0]), r = k.cil[1] * (k.u > .5 ? largo() : 1); o.pos.set(Math.sin(a) * r, k.cil[2] * (k.u > .5 ? porte() : 1), zc + Math.cos(a) * r); } else if (k.rel) o.pos.set(k.rel[0], k.rel[1], zc + k.rel[2]); else o.pos.fromArray(k.abs);
  if (k.olhaAbs) o.olha.fromArray(k.olhaAbs); else o.olha.set(k.olha[0], k.olha[1] * (k.cil && k.u > .5 ? porte() : 1), zc + k.olha[2]); return o; }
const nova = () => ({ pos: V3(), olha: V3(), cima: V3(), fov: 0, d: 0 }), c1 = nova(), c2 = nova();
function cameraJornada(u, zc) { let i = rota.findIndex((k) => k.u > u); if (i < 0) i = rota.length - 1; const a = rota[Math.max(0, i - 1)], b = rota[i], t = ss(clamp((u - a.u) / (b.u - a.u || 1), 0, 1), .12, .88);
  chaveMundo(a, zc, c1); chaveMundo(b, zc, c2);
  if (a.cil && b.cil) { const k = { ...b, cil: b.cil.map((v, n) => lerp(a.cil[n] * (a.u > .5 ? (n === 1 ? largo() : n === 2 ? porte() : 1) : 1), v * (n === 1 ? largo() : n === 2 ? porte() : 1), t)) }; const az = THREE.MathUtils.degToRad(k.cil[0]); cam.pos.set(Math.sin(az) * k.cil[1], k.cil[2], zc + Math.cos(az) * k.cil[1]); } else cam.pos.lerpVectors(c1.pos, c2.pos, t);
  cam.olha.lerpVectors(c1.olha, c2.olha, t); cam.cima.lerpVectors(c1.cima, c2.cima, t).normalize(); cam.fov = lerp(c1.fov, c2.fov, t); if (u > .7 && u < 12.3) { const lim = 5.3, x = clamp(cam.pos.x, -lim, lim); cam.fov += Math.abs(cam.pos.x - x) * 5; cam.pos.x = x; } cam.d = lerp(c1.d, c2.d, t); }

/* ================= CONCESSIONÁRIA ================= */
function arrumarFora() { // carro escolhido no centro; os outros ocupam as vagas e os lugares do salão
  mundo.arrumarSalao(retrato); const ids = CARROS.map((c) => c.id), at = ids[S.atual], outros = ids.filter((i) => i !== at);
  outros.forEach((id, k) => { const c = deFora[id]; if (c) { c.raiz.position.set(mundo.vagas[k], 0, Z.vaga); c.raiz.rotation.y = Math.PI; c.raiz.visible = true; c.reiniciar(); } }); if (deFora[at]) deFora[at].raiz.visible = false;
  [at, ...outros].forEach((id, k) => { const c = daLoja[id], l = mundo.lugares[k]; if (c) { c.lugar = k; c.raiz.position.set(l.x, l.y, l.z); c.raiz.rotation.y = l.yaw; c.reiniciar(); } });
}
const rotulos = {}; CARROS.forEach((c) => { const b = document.createElement('button'); b.innerHTML = `<b>${c.nome}</b><span>${brl(c.preco)}</span>`; b.onclick = () => abrirFicha(c.id); $('#rotulos').append(b); rotulos[c.id] = b; });
const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, ICONES = { farol: ic('<path d="M10.5 5.5C6 5.5 3 8.4 3 12s3 6.500 7.500 6.500c1.600-4.200 1.600-8.800 0-13zM15 7.500l6-1.500M15.500 12H21M15 16.500l6 1.500"/>'), portas: ic('<path d="M4 11.500 9.500 5H19a1 1 0 0 1 1 1v12.500a1 1 0 0 1-1 1H7a3 3 0 0 1-3-3zM4 11.500h16M15 15h2.500"/>'), mala: ic('<path d="M3 17.500V13c3.500-1.500 7-2 11-2M3 17.500h18M14 11 20 4.500M14 11l5 1.500v5"/>'), capo: ic('<path d="M3 17.500h18M4 14.500c3.500-1.500 7-2 12-2M4 14.500 15 4.500M18.500 12.500v5"/>'), motor: ic('<path d="M7 9h7l2.500 3H19v-2h2v8h-2v-2h-2l-2 2.500H9L7 16H5v-4.500h2zM8 6h6M11 6v3M3 11v5.500"/>'), banco: ic('<path d="M8 3.500h4.500a1.500 1.500 0 0 1 1.500 1.700L13 14H8.500L6.500 5.500a1.600 1.600 0 0 1 1.500-2zM8.500 14c-2 0-3 1-3 2.500S6.500 19 8 19h9.500a1.800 1.800 0 0 0 1.800-1.800c0-1.900-1.300-3.200-3.300-3.200H13"/>'), partida: ic('<path d="M12 3.500v8M7 6.300a8 8 0 1 0 10 0"/>'), teto: ic('<path d="M12 3v2.500M4.500 6.500 6.300 8M19.500 6.500 17.700 8M7 14a5 5 0 1 1 10 0zM10 17.500h4"/>'), setaE: ic('<path d="M11 5 4 12l7 7v-4h9V9h-9z"/>'), setaD: ic('<path d="m13 5 7 7-7 7v-4H4V9h9z"/>'), camera: ic('<circle cx="12" cy="12" r="3"/><path d="M2.500 12C5 7.500 8.300 5.500 12 5.500s7 2 9.500 6.500c-2.500 4.500-5.800 6.500-9.500 6.500S5 16.500 2.500 12z"/>'), rev: ic('<path d="M4.600 17.500a9 9 0 1 1 14.800 0M12 13.500l4-5"/><circle cx="12" cy="13.500" r="1.600"/>') };
const det = { centro: V3(), az: .6, r: 7, y: 1.7, azA: .6, yA: 1.7 }; let sel = null, ultimo = null;
addEventListener('resize', () => { if (S.modo !== 'jornada') requestAnimationFrame(() => irPara(17.4, { immediate: true, force: true })); }); // a página não pode andar por baixo da ficha
function abrirFicha(id) { const c = daLoja[id]; if (!c) return; const primeira = !sel; if (ultimo !== c) S.lig = false; sel = ultimo = c; S.modo = 'ficha'; lenis.stop(); document.body.classList.add('preso');
  const m = c.cfg, l = mundo.lugares[c.lugar]; det.azA = l.yaw + .62; if (primeira) { det.az = det.azA; det.centro.copy(c.raiz.position); }
  gsap.to(det.centro, { x: c.raiz.position.x, y: 0, z: c.raiz.position.z, duration: 1.2, ease: 'power3.inOut' }); gsap.to(S, { det: 1, duration: 1.3, ease: 'power3.inOut' });
  Object.values(daLoja).forEach((o) => (o.farolAlvo = o === c ? 1 : 0));
  $('#fNome').textContent = `${m.marca} ${m.nome}`; $('#fPreco').textContent = brl(m.preco);
  $('#fDados').innerHTML = [['Ano', m.ano], ['Quilometragem', m.km.toLocaleString('pt-BR') + ' km'], ['Potência', m.cv.toLocaleString('pt-BR') + ' cv'], ['Torque', m.nm.toLocaleString('pt-BR') + ' Nm'], ['0 a 100 km/h', m.zeroCem.toLocaleString('pt-BR') + ' s'], ['Máxima', m.vmax + ' km/h'], ['Motor', m.motor], ['Câmbio', m.cambio]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  $('#fCores').innerHTML = m.cores.map((x) => `<button style="--c:${x}" data-c="${x}" aria-label="Cor ${x}" aria-pressed="${(c.molde.corAtual || m.cor) === x}"></button>`).join('');
  const P = [['farol', 'Faróis'], ['banco', 'Interior'], ['partida', 'Ligar'], ['rev', 'Acelerar']];
  $('#fPecas').innerHTML = P.map(([k, t]) => `<button data-p="${k}" ${k !== 'rev' && k !== 'banco' ? `aria-pressed="${k === 'farol' ? true : (c.moveis[k === 'portas' ? 'portaL' : k]?.alvo === 1)}"` : ''}>${ICONES[k]}<span>${t}</span></button>`).join(''); $('#fVolante').value = 0; volante(0);
  const f = $('#ficha'); f.classList.add('on'); f.inert = false; f.setAttribute('aria-hidden', 'false'); f.scrollTop = 0; if (primeira) $('.volta', f).focus({ preventScroll: true }); }
function fecharFicha() { if (!sel) return; const c = sel; sel = null; S.lig = false; c.dirAlvo = null; for (const n in c.moveis) c.abrir(n, false); c.farolAlvo = 0; S.modo = 'jornada'; gsap.to(S, { det: 0, duration: 1.1, ease: 'power3.inOut' }); const f = $('#ficha'); f.classList.remove('on'); f.inert = true; f.setAttribute('aria-hidden', 'true'); document.body.classList.remove('preso'); lenis.start(); }
$('#ficha .volta').onclick = fecharFicha;
$('#fCores').onclick = (e) => { const x = e.target.dataset.c; if (!x) return; const c = new THREE.Color(x), m = sel.molde; m.corAtual = x; gsap.to(m.tinta.color, { r: c.r, g: c.g, b: c.b, duration: .6 }); $$('#fCores button').forEach((b) => b.setAttribute('aria-pressed', b === e.target)); };
$('#fPecas').onclick = (e) => { const b = e.target.closest('button'), p = b?.dataset.p; if (!p) return; if (p === 'rev') return acelerar(sel); if (p === 'banco') return entrarCabine(sel); if (p === 'partida') return ligar(!S.lig); const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); sel.farolAlvo = on ? 1 : 0; };
function volante(v) { const el = $('.volante'); el.style.setProperty('--g', v * 220 + 'deg'); el.style.setProperty('--a', 50 + Math.min(0, v) * 100 + '%'); el.style.setProperty('--b', 50 + Math.max(0, v) * 100 + '%'); }
$('#fVolante').oninput = (e) => { const v = +e.target.value; sel.dirAlvo = -v * 1.16; volante(v); det.azA = sel.raiz.rotation.y + Math.round((det.az - sel.raiz.rotation.y) / (2 * Math.PI)) * 2 * Math.PI + .12; det.yA = 1.15; }; // a câmera vai para a frente do carro: dali os dois lados aparecem iguais
$('#btReserva').onclick = () => { const id = sel.cfg.id; fecharFicha(); $('#form').carro.value = id; corte('#visita'); };

/* ================= CABINE ================= */
/* No showroom o carro anda como num banco de rolos: as rodas giram no lugar, então o velocímetro, as marchas
   e o som funcionam sem sair da vaga. Na pista a mesma cabine vira a câmera do motorista. */
const cab = { atual: null, carro: null, ligado: true, teto: 0, seta: 0, gas: 0, vol: 0, kmh: 0, yaw: 0, pit: 0, yA: 0, pA: 0, ocultos: [], mudou: false };
const corA = new THREE.Color(), foraLoja = { frente: new THREE.Color('#fff1e2').multiplyScalar(1.15), lado: new THREE.Color('#f6f1ee').multiplyScalar(.95), amb: new THREE.Color('#8f8a88').multiplyScalar(2) }, foraRua = { frente: new THREE.Color('#ffc9ae').multiplyScalar(.8), lado: new THREE.Color('#aab0e0').multiplyScalar(.6), amb: new THREE.Color('#5a5d70').multiplyScalar(1.5) };
async function sentar(c) { const id = c.cfg.id, k = await carregarCabine(id, c.cfg, c.molde.tinta); k.raiz.visible = true; k.raiz.removeFromParent(); await renderer.compileAsync(k.raiz, camera, mundo.cena); return k; }
function vestir(c, k) { despir(); cab.atual = k; cab.carro = c; for (const o of [...c.raiz.children, ...c.chassi.children]) if (o !== c.chassi && o.visible) { o.visible = false; cab.ocultos.push(o); } c.chassi.add(k.raiz); cab.yaw = cab.yA = 0; cab.pit = cab.pA = 0; som.cabine(true); document.body.classList.add('dentro'); }
function despir() { if (!cab.atual) return; cab.atual.raiz.removeFromParent(); cab.ocultos.forEach((o) => (o.visible = true)); cab.ocultos.length = 0; cab.atual = cab.carro = null; cab.gas = cab.kmh = 0; som.cabine(false); document.body.classList.remove('dentro'); }
const escuro = (f) => { const t = $('#corte'); t.classList.add('on'); return new Promise((r) => setTimeout(() => { f(); requestAnimationFrame(() => requestAnimationFrame(() => { t.classList.remove('on'); r(); })); }, calmo ? 0 : 200)); };
let entrando = false;
async function entrarCabine(c) { if (entrando || S.modo !== 'ficha') return; entrando = true; const b = $('#fPecas [data-p=banco]'); b?.setAttribute('aria-busy', 'true'); try { const k = await sentar(c); if (sel !== c || S.modo !== 'ficha') return; for (const n in c.moveis) c.abrir(n, false);
    await escuro(() => { S.modo = 'cabine'; const f = $('#ficha'); f.classList.remove('on'); f.inert = true; Object.assign(cab, { teto: 0, seta: 0, vol: 0, kmh: 0 }); cab.ligado = S.lig; vestir(c, k); $('#cabine').hidden = false; botoesCabine(); }); $('#sairCabine').focus({ preventScroll: true }); avisar(cab.ligado ? '' : 'Ligue o motor para acordar o painel'); }
  catch (e) { console.error(e); } finally { entrando = false; b?.removeAttribute('aria-busy'); } }
function sairCabine() { if (S.modo !== 'cabine') return; const c = cab.carro; escuro(() => { S.lig = cab.ligado; despir(); c.dirAlvo = null; $('#cabine').hidden = true; S.modo = 'ficha'; abrirFicha(c.cfg.id); $('#fPecas [data-p=banco]')?.focus({ preventScroll: true }); }); }
let tAviso = 0; function avisar(t) { $('#cAviso').textContent = t; clearTimeout(tAviso); if (t) tAviso = setTimeout(() => ($('#cAviso').textContent = ''), 4200); }
function partida(on) { cab.ligado = on; if (on) darPartida(); if (cab.atual) cab.atual.estado.on = false; if (!on) cab.gas = 0; }
function botoesCabine() { $('#cBotoes').innerHTML = [['partida', 'Motor', cab.ligado], ['farol', 'Faróis', cab.carro.farolAlvo > .5], ['teto', 'Luz', !!cab.teto], ['setaE', 'Seta', cab.seta > 0], ['setaD', 'Seta', cab.seta < 0], ['gas', 'Acelerar']].map(([k, t, on]) => `<button data-c="${k}" ${on === undefined ? '' : `aria-pressed="${on}"`} ${k === 'setaE' ? 'aria-label="Seta para a esquerda"' : k === 'setaD' ? 'aria-label="Seta para a direita"' : ''}>${ICONES[k === 'gas' ? 'rev' : k]}<span>${t}</span></button>`).join(''); }
$('#cBotoes').onclick = (e) => { const k = e.target.closest('button')?.dataset.c; if (!k || k === 'gas') return; if (k === 'partida') { partida(!cab.ligado); } if (k === 'farol') cab.carro.farolAlvo = cab.carro.farolAlvo > .5 ? 0 : 1; if (k === 'teto') cab.teto = cab.teto ? 0 : 1; if (k === 'setaE') cab.seta = cab.seta > 0 ? 0 : 1; if (k === 'setaD') cab.seta = cab.seta < 0 ? 0 : -1; botoesCabine(); $(`#cBotoes [data-c=${k}]`).focus({ preventScroll: true }); };
$('#cBotoes').onpointerdown = (e) => { const b = e.target.closest('[data-c=gas]'); if (!b) return; b.setPointerCapture(e.pointerId); if (!cab.ligado) return avisar('Ligue o motor primeiro'); cab.gas = 1; }; $('#cBotoes').onpointerup = $('#cBotoes').onpointercancel = () => (cab.gas = 0); $('#cBotoes').addEventListener('keydown', (e) => { if (e.target.dataset.c === 'gas' && /^( |Enter)$/.test(e.key)) { e.preventDefault(); if (cab.ligado) cab.gas = 1; } }); $('#cBotoes').addEventListener('keyup', (e) => { if (e.target.dataset.c === 'gas') cab.gas = 0; });
$('#sairCabine').onclick = sairCabine;
$('#btCamera').innerHTML = ICONES.camera + '<span>Câmera</span>';
async function cameraPista() { if (S.modo !== 'pista' || !pilota) return; const c = pilota; if (cab.atual) return despir(); $('#btCamera').disabled = true; try { const k = await sentar(c); if (pilota === c) { cab.ligado = true; cab.teto = cab.seta = 0; vestir(c, k); } } catch (e) { console.error(e); } finally { $('#btCamera').disabled = false; } } $('#btCamera').onclick = (e) => { cameraPista(); e.currentTarget.blur(); };
// pé fora do acelerador: o carro segue rolando; seguram o ar, os pneus e o freio-motor, que cresce a cada redução
const solto = (v, id) => { const M = MOTOR[id], r = M.marchas.at(-1) / M.marchas[motor.marcha]; return .13 + v * v * .00042 + (motor.troca ? 0 : .85 * r * (.3 + .7 * motor.rpm / M.red)) * Math.min(1, v / 4) + (v < 1.6 ? .5 : 0); };
function passoCabine(dt) { // rolos: mesma potência e mesmo arrasto da pista
  const m = cab.carro.cfg, vm = m.vmax, gas = cab.ligado && (cab.gas || teclas.w) ? 1 : 0; S.pedal = gas; cab.kmh += (gas ? (motor.troca ? 0 : 100 / m.zeroCem * 1.15 * (1 - Math.pow(cab.kmh / vm, 1.7))) : -(teclas.s || teclas.b ? 130 : !cab.ligado ? 20 : 3.6 * solto(cab.kmh / 3.6, m.id))) * dt; cab.kmh = clamp(cab.kmh, 0, vm); S.kmh = cab.kmh;
  const lado = (teclas.a ? 1 : 0) - (teclas.d ? 1 : 0); cab.vol += (lado * .5 - cab.vol) * Math.min(1, dt * 4); cab.carro.dirAlvo = cab.vol; cab.carro.giroVol = cab.vol * 7.4; }
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4();
function cameraCabine(dt, agora) { const k = cab.atual, c = cab.carro, C = k.C, P2 = S.modo === 'pista'; cab.yaw += (cab.yA - cab.yaw) * Math.min(1, dt * 9); cab.pit += (cab.pA - cab.pit) * Math.min(1, dt * 9); k.volante.rotation.z = c.giroVol || 0;
  c.raiz.updateMatrixWorld(true); pos.set(...C.olho); const tr = motor.rpm / MOTOR[c.cfg.id].red * (cab.ligado ? .0006 : 0); pos.y += Math.sin(agora * .09) * tr; pos.z -= clamp(c.ac * .0016, -.03, .03); cam.pos.copy(k.raiz.localToWorld(pos)); const yw = cab.yaw - (retrato ? 0 : .1) + (P2 ? c.dirAtual * .35 : 0); olha.set(C.olho[0] + Math.sin(yw) * Math.cos(cab.pit - C.desce), C.olho[1] + Math.sin(cab.pit - C.desce), C.olho[2] + Math.cos(yw) * Math.cos(cab.pit - C.desce)); cam.olha.copy(k.raiz.localToWorld(olha)); cam.cima.set(0, 1, 0).applyQuaternion(k.raiz.getWorldQuaternion(_q)); cam.fov = retrato ? 84 : 66; cam.d = 0;
  const f = P2 ? foraRua : foraLoja; luzCabine(k, { ...f, rua: P2, teto: cab.teto * 1.3, piso: P2 ? .9 : .6 }); cab.mudou = painel(k, dt, { ligado: cab.ligado, rpm: motor.rpm, carga: motor.carga, kmh: S.kmh, marcha: motor.marcha, farol: c.farolAlvo > .5, seta: cab.seta, gx: P2 ? clamp(P.v * P.w / 9.8, -1.6, 1.6) : 0, gz: P2 ? c.ac / 9.8 : S.pedal && motor.marcha < 4 ? 27.8 / c.cfg.zeroCem / 9.8 : 0, re: P2 && P.v < -.3 }); }

/* ================= TEST DRIVE ================= */
const teclas = {}, P = { v: 0, yaw: 0 }, obst = [], pe = { x: 0, z: 0 };
const mapa = { ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd', KeyW: 'w', KeyS: 's', KeyA: 'a', KeyD: 'd', Space: 'b' };
let rastro = null; const c_alt = (c) => c.molde.medidas.H;
function dirigir(id) { S.lig = false; pilota?.raiz.removeFromParent(); pilota = new Carro(moldes[id]); mundo.cena.add(pilota.raiz); pilota.raiz.position.set(0, 0, 330); pilota.farolAlvo = 1; pilota.chaoLuz = 1; Object.assign(P, { v: 0, l: 0, w: 0, vol: 0, yaw: 0, ader: 7, cy: 0, cd: 13, ca: 13, odo: 0 }); rastro ||= new Rastro(mundo.cena); rastro.limpar(); for (const k in teclas) teclas[k] = false; const f = $('#ficha'); f.classList.remove('on'); f.inert = true; if (sel) for (const n in sel.moveis) sel.abrir(n, false); mundo.modoMapa(true); mundo.mapa.levantar(); S.modo = 'pista'; document.body.classList.add('dirigindo'); $('#pista').hidden = false; document.activeElement?.blur(); cam.pos.set(0, 6, 316); cam.olha.set(0, 1, 334); darPartida(); }
const mini = (() => { const s = $('#miniEu'); $('#miniRuas').setAttribute('d', TRACOS.join('')); return (x, z, yaw) => { s.setAttribute('transform', `translate(${(-x).toFixed(1)} ${(CENTRO - z).toFixed(1)}) rotate(${(-yaw * 57.2958).toFixed(1)})`); }; })();
function sairPista() { if (S.modo !== 'pista') return; const id = pilota.cfg.id; despir(); pilota.raiz.removeFromParent(); pilota = null; rastro.limpar(); mundo.modoMapa(false); luzU.lzR.value.w = 0; $('#pista').hidden = true; document.body.classList.remove('dirigindo'); sel = null; S.det = 1; abrirFicha(id); }
$('#btPista').onclick = () => dirigir(sel.cfg.id); $('#sairPista').onclick = sairPista;
$$('.toque button').forEach((b) => { const k = b.dataset.t; b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); teclas[k] = true; }; b.onpointerup = b.onpointercancel = () => (teclas[k] = false); });
function passoPista(dt) { // potência, arrasto e freio no eixo do carro; o volante pede giro, a aderência decide quanto a traseira escorrega
  const c = pilota.cfg, r = pilota.raiz, vm = c.vmax / 3.6, ac = 27.8 / c.zeroCem * 1.25; let a = 0;
  if (teclas.w) a += ac * (1 - Math.pow(Math.max(0, P.v) / vm, 1.6)); if (teclas.s) a -= P.v > .5 ? 13 : 4 * (P.v > -8 ? 1 : 0); const vA = Math.abs(P.v), solta = teclas.b && vA > 7 && Math.abs(P.vol) > .3; if (teclas.b) a -= Math.sign(P.v) * Math.min(solta ? 5.5 : 16, vA / dt); /* espaço com o volante virado solta a traseira */ if (!teclas.w && !teclas.s && !teclas.b) { const f = solto(Math.abs(P.v), c.id); a -= Math.abs(P.v) <= f * dt ? P.v / dt : Math.sign(P.v) * f; } else a -= P.v * Math.abs(P.v) * .0006; P.v += a * dt;
  const alvo = (teclas.a ? 1 : 0) - (teclas.d ? 1 : 0), rapido = ss(vA, 8, 58), taxa = !alvo ? 7 : alvo * P.vol < 0 ? 9 : lerp(5.4, 3.6, rapido); P.vol += (alvo - P.vol) * (1 - Math.exp(-dt * taxa));
  // devagar vale a geometria das rodas; rápido, o limite de aderência, que cresce com a pressão do ar
  const lim = (14 + Math.min(10, vA * .17)) / Math.max(2, vA) * Math.abs(P.vol); let pede = clamp(P.v / pilota.entreEixos * Math.tan(P.vol * .62), -lim, lim); if (solta) pede *= 1.6;
  P.w += (pede - P.w) * (1 - Math.exp(-dt * lerp(11, 6.5, rapido))); const g = P.w * dt, cg = Math.cos(g), sg = Math.sin(g), v0 = P.v; P.yaw += g; P.v = v0 * cg + P.l * sg; P.l = P.l * cg - v0 * sg; P.ader += ((solta ? 1.2 : 7) - P.ader) * (1 - Math.exp(-dt * (solta ? 12 : 2.2))); P.l *= Math.exp(-dt * P.ader); if (vA < .5) P.l *= .8;
  const escorrega = Math.atan2(P.l, Math.max(4, Math.abs(P.v))); pilota.dirAlvo = clamp(P.vol * lerp(.6, .3, ss(vA, 5, 50)) + escorrega * .8, -.62, .62); pilota.giroVol = P.vol * lerp(3.7, 1.9, ss(vA, 4, 50)) + escorrega * 2.5; pilota.freio = teclas.b || (teclas.s && P.v > .5) ? 1 : 0; P.odo += P.v * dt;
  // anda em passos curtos com dois círculos, um em cada eixo: raspa e desliza na parede em vez de travar
  const mapa = mundo.mapa, n = Math.max(1, Math.ceil(Math.abs(P.v) * dt / .6)), meio = pilota.entreEixos * .5, raioC = .98, h = dt / n; obst.length = 0; for (const g of [deFora, longe]) for (const k in g) { const o = g[k].raiz; if (o.visible && Math.abs(o.position.x - r.position.x) < 12 && Math.abs(o.position.z - r.position.z) < 12) for (const s of [1, -1]) obst.push({ x: o.position.x + Math.sin(o.rotation.y) * 1.35 * s, z: o.position.z + Math.cos(o.rotation.y) * 1.35 * s, r: .95 }); }
  let virou = false; for (let i = 0; i < n; i++) { r.position.x += (Math.sin(P.yaw) * P.v + Math.cos(P.yaw) * P.l) * h; r.position.z += (Math.cos(P.yaw) * P.v - Math.sin(P.yaw) * P.l) * h; for (const s of [1, -1]) { const sx = Math.sin(P.yaw), cz = Math.cos(P.yaw), sinal = Math.sign(P.v) || 1; pe.x = r.position.x + sx * meio * s; pe.z = r.position.z + cz * meio * s; const x0 = pe.x, z0 = pe.z, caiu = mapa.derrubar(x0, z0, raioC, sx * sinal, cz * sinal, Math.abs(P.v)); if (caiu) P.v *= .94; const N = mapa.afastar(pe, raioC, obst); if (!N.toca) continue; P.l *= .5; P.w *= .8;
    r.position.x += pe.x - x0; r.position.z += pe.z - z0; const contra = -(sx * N.x + cz * N.z) * sinal; if (contra <= 0) continue; if (contra > .72) { P.v *= -.18; break; } P.v *= 1 - contra * .35; if (!virou && s * sinal > 0) { virou = true; P.yaw += Math.sign(cz * N.x - sx * N.z) * sinal * Math.min(.05, contra * .25); } } }
  mapa.passo(dt); r.rotation.y = P.yaw;
  rastro.passo(pilota, P.v, pilota.freio, Math.abs(P.l) > 1.6 ? Math.abs(escorrega) : 0, camera, !!cab.atual); luzU.lzR.value.set(Math.sin(P.yaw), Math.cos(P.yaw), P.odo % 30, 1); luzU.lzW.value.set(r.position.x, r.position.z); if (cab.atual) return void (S.kmh = Math.abs(P.v) * 3.6, S.pedal = teclas.w || (teclas.s && P.v < .5) ? 1 : 0); // a câmera gira com atraso, mas a distância é fixa e só cresce um pouco com a velocidade
  const kv = ss(Math.abs(P.v), 6, 62), rumo = P.yaw + (P.v > 3 ? escorrega * .55 : 0), dy = Math.atan2(Math.sin(rumo - P.cy), Math.cos(rumo - P.cy)); P.cy += dy * (1 - Math.exp(-dt * lerp(4.6, 7.5, kv))); P.cd += (6.9 + 1.9 * kv + clamp(pilota.ac, -8, 8) * .045 - P.cd) * (1 - Math.exp(-dt * 3.2));
  const sy = Math.sin(P.cy), cy = Math.cos(P.cy), livre = mundo.mapa.recuo(r.position.x, r.position.z, -sy, -cy, P.cd); P.ca += (livre - P.ca) * (livre < P.ca ? 1 : 1 - Math.exp(-dt * 4)); const alto = 2.15 + Math.max(0, c_alt(pilota) - 1.25) * .9 - .2 * kv, tr = .014 * ss(Math.abs(P.v), 38, 80), ag = performance.now(); cam.pos.set(r.position.x - sy * P.ca, alto + Math.sin(ag * .047) * tr, r.position.z - cy * P.ca); cam.pos.x += Math.sin(ag * .039) * tr;
  cam.olha.set(r.position.x + (sy + Math.sin(P.yaw)) * 2.4, .95 + (alto - 2.15) * .4, r.position.z + (cy + Math.cos(P.yaw)) * 2.4); cam.cima.set(0, 1, 0); cam.fov = 48 + 9 * kv + (retrato ? 14 : 0); cam.d = 0;
  S.kmh = Math.hypot(P.v, P.l) * 3.6; S.pedal = teclas.w || (teclas.s && P.v < .5) ? 1 : 0; }

/* ================= ENTRADAS ================= */
const mouse = { x: 0, y: 0 }; let arrasto = null; const raio = new THREE.Raycaster(); raio.layers.enableAll();
const naCena = (e) => (e.target.closest?.('#jornada,#gl') || (cab.atual && e.target.closest?.('body') && !e.target.closest('#topo'))) && !e.target.closest('button,a');
addEventListener('pointermove', (e) => { mouse.x = e.clientX / W * 2 - 1; mouse.y = e.clientY / H * 2 - 1; if (arrasto && cab.atual) { cab.yA = clamp(cab.yA + (e.clientX - arrasto.x) * .0036, -2.6, 2.6); cab.pA = clamp(cab.pA + (e.clientY - arrasto.y) * .003, -.75, .75); arrasto.x = e.clientX; arrasto.y = e.clientY; } else if (arrasto && S.modo === 'ficha') { det.azA -= (e.clientX - arrasto.x) * .007; det.yA = clamp(det.yA + (e.clientY - arrasto.y) * .012, .5, 4.6); arrasto.x = e.clientX; arrasto.y = e.clientY; } });
addEventListener('pointerdown', (e) => { if (naCena(e)) arrasto = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; });
addEventListener('pointerup', (e) => { if (!arrasto) return; const dx = e.clientX - arrasto.x0, dy = e.clientY - arrasto.y0; arrasto = null; if (S.modo === 'jornada' && S.u < .3 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) return vizinho(dx < 0 ? 1 : -1);
  if (Math.hypot(dx, dy) < 6 && cab.atual) { raio.setFromCamera(new THREE.Vector2(mouse.x, -mouse.y), camera); if (cab.atual.tela && raio.intersectObject(cab.atual.tela.m).length) cab.atual.estado.pagina ^= 1; return; } if (Math.hypot(dx, dy) < 6 && S.modo !== 'pista' && S.u > 16.4) { raio.setFromCamera(new THREE.Vector2(mouse.x + cam.d * 2 * 0, -mouse.y), camera); const h = raio.intersectObjects([...Object.values(daLoja), ...Object.values(longe)].filter((c) => c.raiz.visible).map((c) => c.raiz), true).find((o) => o.object.userData.carro); if (h) abrirFicha(h.object.userData.carro.cfg.id); } });
addEventListener('keydown', (e) => { const rola = { ArrowDown: 1, PageDown: 1, End: 1, ' ': 1, ArrowUp: -1, PageUp: -1, Home: -1 }[e.key]; if (auto && rola) return e.preventDefault(); if (/INPUT|SELECT/.test(e.target.tagName)) return; if (S.modo === 'ficha' && rola && e.key !== ' ') { e.preventDefault(); insistir(rola * 110, e.timeStamp); } if (S.modo === 'cabine') { if (mapa[e.code] && !(e.target.closest?.('button') && e.code === 'Space')) { if (mapa[e.code] === 'w' && !cab.ligado) avisar('Ligue o motor primeiro'); teclas[mapa[e.code]] = true; e.preventDefault(); } if (e.key === 'Escape') sairCabine(); return; } if (S.modo === 'pista') { if (e.code === 'KeyC' && !e.repeat) return cameraPista(); if (mapa[e.code]) { teclas[mapa[e.code]] = true; e.preventDefault(); } if (e.key === 'Escape') sairPista(); return; } if (e.key === 'Escape') return fecharFicha(); if (S.modo === 'jornada' && S.u < .3) { if (e.key === 'ArrowRight') vizinho(1); if (e.key === 'ArrowLeft') vizinho(-1); if (/^[1-7]$/.test(e.key)) trocar(+e.key - 1); } });
addEventListener('keyup', (e) => { if (mapa[e.code]) teclas[mapa[e.code]] = false; }); addEventListener('blur', () => { for (const k in teclas) teclas[k] = false; });
// som só existe no showroom e na pista, e só depois que a pessoa liga o motor; o botão do topo silencia
let querSom = true; const btSom = $('#btSom'), caixaSom = $('#som'), volume = $('#volume'); { let v = 80; try { v = +(localStorage.getItem('rasante-volume') ?? 80); } catch { /* sem armazenamento */ } volume.value = v >= 5 && v <= 100 ? v : 80; som.regular(volume.value / 100); }
const pintarSom = () => { const v = querSom ? +volume.value : 0; btSom.setAttribute('aria-pressed', !v); caixaSom.dataset.nivel = v > 55 ? 2 : v ? 1 : 0; volume.style.setProperty('--v', v + '%'); volume.setAttribute('aria-valuetext', v ? v + '%' : 'mudo'); }; pintarSom();
volume.oninput = () => { const v = +volume.value; som.regular(v / 100); if (v && !querSom) { querSom = true; acordarSom(); } pintarSom(); if (v) try { localStorage.setItem('rasante-volume', v); } catch { /* sem armazenamento */ } }; volume.onpointerup = () => volume.blur(); // devolve o teclado para a direção
function acordarSom() { const c = pilota || sel || cab.carro; if (querSom && c) return som.ajustar(true, c.cfg.id).catch(console.error); }
btSom.onclick = () => { querSom = !(querSom && +volume.value); if (querSom && !+volume.value) { volume.value = 60; som.regular(.6); } pintarSom(); btSom.blur(); querSom ? acordarSom() : som.ajustar(false).catch(console.error); };
function ligar(on) { S.lig = on; if (on) darPartida(); else motor.show = -1; }
// o giro só começa a subir quando a gravação da partida está tocando
async function darPartida() { const c = pilota || sel || cab.carro; motor.espero = true; try { await Promise.race([acordarSom()?.then(() => som.partir(c.cfg.id)), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { console.error(e); } motor.espero = false; motor.arranque(); }
const tocando = () => S.modo === 'pista' || (S.modo === 'cabine' && cab.ligado) || (S.modo === 'ficha' && S.lig);
const irPara = (u, op) => lenis.scrollTo(u / U * ($('#jornada').offsetHeight - innerHeight), op);
/* Estrada: ao sair do túnel o carro dirige sozinho até a vaga. O ritmo é calculado pela distância real,
   então a velocidade fica constante no meio e suave nas pontas; o scroll volta quando ele chega. */
const ESTRADA = [9.3, 14.7]; let auto = false, uAntes = 0;
function estrada(dir) {
  const de = S.u, ate = ESTRADA[dir > 0 ? 1 : 0], n = 240, teto = clamp(heroi().cfg.vmax / 3.6 * .85, 55, 75), acum = [0]; auto = true; document.body.classList.add('auto');
  for (let i = 0; i < n; i++) { const p = (i + .5) / n, u = lerp(de, ate, p), h = Math.abs(ate - de) / n, m = Math.abs(zDoCarro(u + .01) - zDoCarro(u - .01)) / .02, pontas = 1 + 1.6 * Math.exp(-p * 14) + 1.6 * Math.exp((p - 1) * 14); acum.push(acum[i] + Math.hypot(1.25, m / teto) * pontas * h); }
  const total = acum[n], passo = (t) => { const alvo = t * total; let i = 1; while (i < n && acum[i] < alvo) i++; return (i - 1 + (alvo - acum[i - 1]) / (acum[i] - acum[i - 1])) / n; };
  irPara(ate, { duration: total * (dir > 0 ? 1 : .45), easing: (t) => (t >= 1 ? 1 : passo(t)), lock: true, force: true, onComplete: soltar });
}
function soltar() { auto = false; document.body.classList.remove('auto'); }
/* Ficha aberta: rolar para fora do painel fecha a ficha e segue a página. */
const painelRola = (alvo, dy) => { const f = $('#ficha'); return f.contains(alvo) && (dy > 0 ? f.scrollTop + f.clientHeight < f.scrollHeight - 2 : f.scrollTop > 1); };
let soma = 0, tSoma = 0, dedo = null, tFim = 0; const SAIR = 2400; // rolagem que precisa sobrar, sem pausa, depois do fim da ficha
function insistir(d, agora) { const f = $('#ficha'), fim = d > 0 ? f.scrollTop + f.clientHeight >= f.scrollHeight - 2 : f.scrollTop <= 1; if (!fim) { if (!f.dataset.rolando) f.scrollTop += d; soma = 0; tFim = 0; return; } if (agora - tSoma > 900 || soma * d < 0) { soma = 0; tFim = agora; } tSoma = agora; if (!tFim) tFim = agora; if (agora - tFim < 350) return; /* embalo da rolagem anterior não conta */ soma += clamp(d, -160, 160); if (Math.abs(soma) > SAIR) { soma = 0; tFim = 0; fecharFicha(); lenis.stop(); setTimeout(() => S.modo === 'jornada' && !auto && lenis.start(), 900); } }
addEventListener('wheel', (e) => { if (S.modo !== 'ficha' || e.ctrlKey || e.target.type === 'range') return; if (painelRola(e.target, e.deltaY)) { soma = 0; tFim = 0; return; } insistir(e.deltaY * (e.deltaMode ? 33 : 1), e.timeStamp); }, { capture: true, passive: true });
addEventListener('touchstart', (e) => { const t = e.touches[0]; dedo = S.modo === 'ficha' && e.touches.length === 1 && e.target.type !== 'range' ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
addEventListener('touchmove', (e) => { if (!dedo || S.modo !== 'ficha') return; const t = e.touches[0], dx = t.clientX - dedo.x, dy = dedo.y - t.clientY; dedo = { x: t.clientX, y: t.clientY }; if (Math.abs(dy) < Math.abs(dx) * 1.2) return; if (painelRola(e.target, dy) || !$('#ficha').contains(e.target)) { soma = 0; tFim = 0; return; } insistir(dy * 2, e.timeStamp); }, { passive: true });
/* Menu: corte direto. A tela escurece, a posição muda de uma vez e a imagem volta já no destino. */
let cortando = false;
function corte(destino) { if (cortando) return; cortando = true; const t = $('#corte'), alvo = typeof destino === 'string' ? $(destino) : null; t.classList.add('on');
  setTimeout(() => { if (S.modo === 'pista') sairPista(); if (S.modo === 'cabine') { despir(); $('#cabine').hidden = true; } fecharFicha(); soltar(); gsap.killTweensOf(S, 'det'); S.det = 0; lenis.start(); const op = { immediate: true, force: true }; alvo ? lenis.scrollTo(alvo, op) : irPara(destino, op); S.kmh = 0; S.mx = 0;
    if (alvo) { alvo.tabIndex = -1; alvo.focus({ preventScroll: true }); } requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => { t.classList.remove('on'); if (S.intro) lenis.stop(); cortando = false; }))); }, calmo ? 0 : 190); }
$$('[data-ir]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); corte(+a.dataset.ir); })); $$('nav a:not([data-ir])').forEach((a) => (a.onclick = (e) => { e.preventDefault(); corte(a.getAttribute('href')); }));

/* ================= LAÇO ================= */
const giros = $('#ponteiro'); { let h = ''; for (let i = 0; i <= 8; i++) { const a = (-130 + i * 32.5) * Math.PI / 180, p = (r) => `${60 + Math.sin(a) * r} ${60 - Math.cos(a) * r}`.split(' '); const [x1, y1] = p(54), [x2, y2] = p(47), [x3, y3] = p(38); h += `<line class="${i > 6 ? 'v' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text x="${x3}" y="${y3}">${i}</text>`; } $('#marcas').innerHTML = h; }
const v3 = V3(), mh = new THREE.Matrix4(), filaMini = []; let antes = performance.now(), temaAnt = '';
function quadro(agora) {
  const bruto = (agora - antes) / 1000, dt = Math.min(.05, bruto); antes = agora; if (dt <= 0) return; const j = $('#jornada').offsetHeight - H; S.u = clamp(lenis.scroll / j, 0, 1) * U;
  if (!auto && !calmo && !cortando && !S.intro && S.modo === 'jornada' && S.u > ESTRADA[0] + .03 && S.u < ESTRADA[1] - .03) estrada(S.u < uAntes ? -1 : 1); uAntes = S.u;
  if (H !== innerHeight || W !== innerWidth) { const w = W; medir(); if (w !== W) { rota = roteiro(); arrumarFora(); if (letrasAtivas) prepararLetras(letrasAtivas); } }
  if (lenis.scroll > j + H) document.body.classList.add('no-tunel');
  if (lenis.scroll > j + H * 1.02 && S.modo === 'jornada') { minis(); assin = 0; return; } // cena totalmente coberta: não desenha
  const u = S.u, pista = S.modo === 'pista', eu = heroi(), zc = zDoCarro(u), naHero = u < 1; if (u > .04 && tl && tl.progress() < 1 && !S.intro) tl.progress(1);

  // carros da hero e da jornada
  mundo.hero.updateMatrixWorld();
  for (const id in daHero) { const c = daHero[id], p = pose(c); if (!c.raiz.visible) continue;
    if (c === eu && u > .001) { c.raiz.position.set(0, 0, zc); c.raiz.rotation.y = 0; } else { c.raiz.position.set(p.x, 0, p.z).applyMatrix4(mundo.hero.matrixWorld); c.raiz.rotation.y = p.yaw - YAW_POUSO; }
    if (u > .3) c.farolAlvo = Math.max(c.farolAlvo, .999); c.chaoLuz = ss(u, 9.2, 10.5) * (u < 15 ? 1 : 0) || (S.intro ? .7 : 0); }
  if (eu) { eu.raiz.visible = !pista && u < 16.2; eu.abrir('motor', u > 6 && u < 7.1); }
  const heroVis = u < .98 && !pista; mundo.parede.visible = heroVis; if (letrasAtivas) { letrasAtivas.visible = heroVis; posicionarLetras(letrasAtivas, ss(u, .04, .55)); } for (const k in mundo.letras) { const g = mundo.letras[k]; if (g !== letrasAtivas && g.visible) posicionarLetras(g); }
  mundo.escuro.value = pista ? 1 : S.intro ? S.introEsc ?? 0 : ss(u, .15, .62);

  // etapas do cenário
  const kT = pista ? 0 : ss(u, .5, 1.1) * (1 - ss(u, 12.3, 12.6)); mundo.luzTunel(kT, zc); mundo.fora.visible = pista || u > 9.9; const emLoja = !pista && (u > 14.7 || S.det > 0); mundo.loja.visible = emLoja || pista;
  for (const id in daLoja) { const c = daLoja[id], perto = c === sel || (S.det > .02 && c === ultimo) || (u > 16.2 && id === CARROS[S.atual].id && S.det < .5), l = longe[id]; c.raiz.visible = emLoja && perto; l.raiz.visible = pista ? id !== pilota.cfg.id && Math.abs(pilota.raiz.position.x) < 110 && Math.abs(pilota.raiz.position.z - 440) < 130 : emLoja && !perto && !(S.det > .4 && Math.hypot(c.raiz.position.x - camera.position.x, c.raiz.position.z - camera.position.z) < 4.2); l.raiz.position.copy(c.raiz.position); l.raiz.rotation.copy(c.raiz.rotation); } if (mundo.fora.visible) for (const id in deFora) deFora[id].raiz.visible = id !== CARROS[S.atual].id && u < 16.6 || pista && id !== CARROS[S.atual].id && Math.hypot(pilota.raiz.position.x, pilota.raiz.position.z - 420) < 190; else for (const id in deFora) deFora[id].raiz.visible = false;
  const modoPiso = emLoja ? 2 : u < 1 ? 0 : 1; mundo.piso.visible = !pista && (u < 12.6 || emLoja);
  if (modoPiso === 0) mundo.pisoTam(0, 0, 110, 110); else if (modoPiso === 1) mundo.pisoTam(0, 136, 12.4, 328); else mundo.pisoTam(0, 463, 61.4, 46);
  mundo.pisoU.uModo.value = modoPiso === 2 ? 1 : ss(u, .3, .9); mundo.pisoU.uCor.value.set(modoPiso === 2 ? '#8d8983' : '#0b0c0f'); mundo.pisoU.uRef.value = modoPiso === 2 ? .42 : .62; mundo.pisoU.uInv.value.copy(mundo.hero.matrixWorld).invert();

  // luz ambiente
  let ei = luz.env, ch = luz.chave, co = luz.contra; const kE = pista ? 0 : 1 - ss(u, .5, 1.1), kF = pista ? 1 : ss(zc, 288, 306), kL = pista ? 0 : Math.max(ss(u, 14.7, 15.8), S.det); if (u > .55 && u < 12.2 && !pista) { ei = lerp(.25, .8, ss(u, .55, 1.1)); ch = lerp(luz.chave, .12, 1 - kE); co = lerp(luz.contra, .15, 1 - kE); } else if (!emLoja && (u >= 12.2 || pista)) { ei = .42; ch = .35; co = .7; } else if (emLoja) { ei = .85; ch = .8; co = .35; }
  luzU.lzK.value.set(kE * (S.intro ? luz.env : .5 + .5 * luz.env), (1 - kE) * (1 - kF) * (1 - kL), kF * (1 - kL), kL); luzU.lzH.value.copy(mundo.pisoU.uInv.value); luzU.lzC.value.copy(mundo.corGuia);
  mundo.cena.environmentIntensity = ei; mundo.chave.intensity = ch; mundo.contra.intensity = co; const zl = pista ? pilota.raiz.position.z : emLoja ? 462 : zc; const xl = pista ? pilota.raiz.position.x : 0; mundo.chave.position.set(xl - 6, 9, zl + 5); mundo.chave.target.position.set(xl, 0, zl); mundo.contra.position.set(xl + 3, 5, zl - 8); mundo.contra.target.position.set(xl, 0, zl);

  // holofote: ao abrir a ficha o salão escurece e só a pintura do carro escolhido recebe o foco
  { const f = emLoja && S.modo !== 'cabine' ? ss(S.det, .25, 1) : 0, s = luzU.lzS.value; s.set(det.centro.x, 6.6, det.centro.z, f * 2.6 * (S.foco ?? 1)); renderer.toneMappingExposure = lerp(1, .46, f); if (f > 0) luzU.lzV.value.set(det.centro.x - camera.position.x, det.centro.z - camera.position.z).normalize(); mundo.facho.visible = f > .01; mundo.facho.position.set(det.centro.x, 3.5, det.centro.z); }

  // física
  for (const g of [longe, deFora]) for (const id in g) { const c = g[id]; if (c.raiz.visible) c.distante(pista && c.raiz.position.distanceTo(camera.position) > (c.sLonge ? 38 : 42), g === longe); }
  for (const g of [daHero, deFora, daLoja, longe]) for (const id in g) if (g[id].raiz.visible) { g[id].olhar(camera.position); g[id].atualizar(dt); } const cx = emLoja ? daLoja[CARROS[S.atual].id] : null; if (cx && sel !== cx) { cx.raiz.rotation.y += dt * .16; cx.yawAnt = cx.raiz.rotation.y; } if (pista) { passoPista(dt); pilota.olhar(camera.position); pilota.atualizar(dt); }

  // o farol do carro em cena ilumina piso, parede e asfalto
  { const c = pista ? pilota : emLoja ? sel || (S.det > .02 ? ultimo : null) : eu, q = farolU; if (c && c.raiz.visible) { const y = c.raiz.rotation.y, m = c.molde; q.fqP.value.copy(c.raiz.position); q.fqD.value.set(Math.sin(y), Math.cos(y)); q.fqM.value.set(m.luzF.x, m.medidas.L / 2, m.luzF.y); q.fqI.value = c.farol * (pista ? 1 + .35 * ss(Math.abs(P.v), 20, 55) : 1) * (emLoja ? .45 : heroVis && !S.intro ? .5 : 1); q.fqT.value = c.re || 0; } else q.fqI.value = q.fqT.value = 0; }
  if (naHero && eu && !pista) eu.dirAlvo = u < .05 && !S.ocupado && !leve ? -mouse.x * .42 : null; // na abertura, as rodas acompanham o cursor

  // câmera
  if (!pista) { cameraJornada(u, zc); if (S.introCam) cam.d = 0; const vel = Math.abs(eu?.vel || 0); if (u > 9.2 && u < 12) { cam.fov += Math.min(8, vel * .05); const t = Math.min(1, vel / 90) * .018; cam.pos.x += Math.sin(agora * .041) * t; cam.pos.y += Math.sin(agora * .053) * t; }
    if (heroVis) { cam.pos.x += mouse.x * .12 * (1 - u); cam.pos.y -= mouse.y * .06 * (1 - u); } if (u > 16.6 && !leve) { const k = ss(u, 16.6, 17.1) * (1 - S.det); S.mx = lerp(S.mx || 0, mouse.x, .05); cam.olha.x -= S.mx * 9 * k; }
    if (S.det > 0) { det.az += (det.azA - det.az) * Math.min(1, dt * 5); det.y += (det.yA - det.y) * Math.min(1, dt * 5); const r = retrato ? 9.4 : 7.1; pos.set(det.centro.x + Math.sin(det.az) * r, det.y, det.centro.z + Math.cos(det.az) * r); pos.z = Math.min(pos.z, 483); olha.set(det.centro.x, retrato ? -.9 : .7, det.centro.z); cam.pos.lerp(pos, S.det); cam.olha.lerp(olha, S.det); cam.fov = lerp(cam.fov, 38, S.det); cam.d = lerp(cam.d, retrato ? 0 : .15, S.det); } }
  if (S.modo === 'cabine') passoCabine(dt); if (cab.atual) cameraCabine(dt, agora); camera.near = cab.atual ? .04 : .1; camera.far = pista ? 2600 : 900; if (pista) { const p = pilota.raiz.position; mundo.ceu.position.set(p.x, 0, p.z); mini(p.x, p.z, P.yaw); }
  camera.position.copy(cam.pos); camera.up.copy(cam.cima); camera.lookAt(cam.olha); camera.fov = cam.fov; if (cam.d > .001) camera.setViewOffset(W, H, -cam.d * W, 0, W, H); else camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld();

  // interface
  { const alvoC = pista ? pilota : sel || eu, id = alvoC?.cfg.id; if (S.modo !== 'cabine' && !pista) { const vis = u < 9.2 ? 0 : Math.min(Math.abs(eu?.vel || 0) * 3.6, CARROS[S.atual].vmax), k0 = S.kmh; S.kmh += (vis - S.kmh) * Math.min(1, dt * 6); if (S.kmh < .5) S.kmh = 0; S.pedal = S.kmh > 3 ? (S.kmh - k0 > -.12 ? 1 : 0) : 0; }
    if (id) { motor.passo(dt, id, S.pedal, S.kmh); S.rpm = motor.rpm; const giro = clamp((motor.rpm - MOTOR[id].lenta) / (MOTOR[id].red - MOTOR[id].lenta), 0, 1); if (alvoC) alvoC.vibra = sel && !S.lig && !cab.atual ? 0 : cab.atual ? giro * .15 * cab.ligado : giro * (S.kmh > 3 ? .3 : 1); if (S.revCarro && S.revCarro !== alvoC) { S.revCarro.vibra = 0; S.revCarro = null; }
      const vivo = !cab.atual && alvoC?.raiz.visible && (naHero ? !S.intro && !S.ocupado : pista || (sel ? S.lig : u < 12.3)); fumaca.passo(dt, vivo ? alvoC : null, giro, motor, camera, S.kmh); } }
  giros.style.transform = `rotate(${-130 + S.rpm / 1000 * 32.5}deg)`; $('#kmh').textContent = Math.round(S.kmh); $('#giros').classList.toggle('on', pista || (u > .9 && u < 15 && S.modo === 'jornada')); if (pista) $('#giros').style.position = 'fixed'; else $('#giros').style.position = '';
  som.atualizar(motor, S.kmh, tocando()); { const m = S.modo !== 'jornada'; if (caixaSom.hidden === m) caixaSom.hidden = !m; const b = S.modo === 'ficha' && $('#fPecas [data-p=partida]'); if (b && b.getAttribute('aria-pressed') !== String(!!S.lig)) { b.setAttribute('aria-pressed', !!S.lig); $('span', b) ? ($('span', b).textContent = S.lig ? 'Desligar' : 'Ligar') : 0; } } $('#hero').classList.toggle('fora', u > .12 || S.intro);
  for (const l of legs) { const on = S.modo === 'jornada' && u > l.a && u < l.b; if (on !== l.on) { l.on = on; l.el.classList.toggle('on', on); } }
  document.body.classList.toggle('no-tunel', (u > .5 && u < 12.4 && !pista) || lenis.scroll > j + H * .3); const tema = !naHero || u > .3 || S.intro ? '#fff' : ''; if (tema !== temaAnt) { temaAnt = tema; $('#topo').style.color = tema; }
  const rot = S.modo === 'jornada' && u > 16.75, postos = []; for (const id of Object.keys(rotulos).sort((a, b) => (daLoja[a]?.raiz.position.z || 0) - (daLoja[b]?.raiz.position.z || 0))) { const b = rotulos[id], c = daLoja[id]; if (!rot || !c) { b.style.visibility = 'hidden'; continue; } v3.copy(c.raiz.position); v3.y += c.molde.medidas.H + .55; v3.project(camera); const ok = v3.z < 1 && Math.abs(v3.x) < .96; b.style.visibility = ok ? 'visible' : 'hidden'; if (ok) { const m = b.offsetWidth / 2, x = clamp((v3.x + 1) / 2 * W, m + 8, W - m - 8), h = b.offsetHeight; let y = (1 - v3.y) / 2 * H; for (let k = 0; k < 6; k++) { const o = postos.find((o) => Math.abs(o.x - x) < o.m + m && Math.abs(o.y - y) < h); if (!o) break; y = o.y - h; } postos.push({ x, y, m }); b.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`; } }

  // cena parada: um último quadro em resolução maior e nada mais é desenhado até algo mudar
  const a = assinatura() + (cab.mudou ? ++trocas : trocas) + (cab.atual ? Math.round(cab.teto * 9 + cab.atual.estado.vivo * 40 + cab.seta) : 0), igual = a === assin; assin = a; parado = igual ? parado + dt : 0;
  if (filaMini.length && (parado > .3 || u > 16)) { minis(); assin = 0; parado = 0; }
  const fuma = fumaca.viva; if (parado > .5 && nitido && !fuma) return; if (parado > .5 && fuma && agora - ultimoDes < 45) return; ultimoDes = agora;
  renderer.info.reset(); const fino = Math.min(2, devicePixelRatio * 1.5);
  if (parado > .5 && !fuma) { nitido = true; if (fino > dpr) { renderer.setPixelRatio(fino); } } else if (nitido) { nitido = false; renderer.setPixelRatio(dpr); }
  mundo.espelho.forcar = parado > 0 || nitido; renderer.render(mundo.cena, camera); desenhos++;
  // abaixo de ~50 quadros por segundo alivia o reflexo e depois a resolução; com folga, tenta devolver. Engasgos isolados não contam
  if (!document.hidden && !nitido && parado === 0 && bruto < .1 && pronto) { ritmo += (bruto - ritmo) * .04; const E = mundo.espelho; if (ritmo > .0205 && agora - ajuste > 1400 && (dpr > DPR_MIN || E.passo < 2)) { if (E.passo < 2 && mundo.piso.visible) E.passo = 2; else if (dpr > DPR_MIN) { dpr = Math.max(DPR_MIN, dpr - .125); medir(); } if (agora - subiuEm < 8000) tentativas = 9; ajuste = agora; ritmo = .0167; } else if (ritmo < .0176 && agora - ajuste > 7000 && dpr < DPR_MAX && tentativas < 3) { dpr = Math.min(DPR_MAX, dpr + (leve ? .25 : .125)); tentativas++; subiuEm = ajuste = agora; medir(); } }
}
let trocas = 0, ultimoDes = 0, assin = 0, parado = 0, nitido = false, desenhos = 0, ritmo = .0167, ajuste = 0, subiuEm = -1e9, tentativas = 0, pronto = false;
function assinatura() { let h = 7; const n = (v) => { h = (Math.imul(h, 31) + Math.round(v * 2e4)) | 0; }; for (const e of camera.matrixWorld.elements) n(e); n(camera.fov); n(cam.d); n(S.u); n(luz.env); n(luz.chave); n(luz.contra); n(mundo.emenda.value); n(mundo.escuro.value); n(luzU.lzP.value.r + luzU.lzP.value.b * 3); n(W); n(H);
  if (letrasAtivas) { for (const m of letrasAtivas.userData.itens) n(m.position.y); n(letrasAtivas.userData.medS.r); n(letrasAtivas.userData.medS.v); }
  for (const g of [daHero, deFora, daLoja, longe]) for (const id in g) { const c = g[id]; if (!c.raiz.visible) continue; const p = c.raiz.position; n(p.x); n(p.z); n(c.raiz.rotation.y); n(c.farol); n(c.dirAtual); n(c.chassi.position.y); n(c.chassi.rotation.x); n(c.re || 0); n(c.molde.tinta.color.r + c.molde.tinta.color.g * 3 + c.molde.tinta.color.b * 7); for (const k in c.moveis) n(c.moveis[k].v); }
  if (pilota) { n(pilota.raiz.position.x); n(pilota.raiz.position.z); n(pilota.raiz.rotation.y); n(pilota.dirAtual); } return h || 1; }

/* miniaturas do estoque: renderizadas dos próprios modelos */
const cenaMini = new THREE.Scene(), camMini = new THREE.PerspectiveCamera(16.5, 16 / 9, .1, 60);
function desenharMini(id, dono) { const c = CARROS.find((x) => x.id === id), k = new Carro(moldes[id]); cenaMini.environment = mundo.env.envHangar; const K = luzU.lzK.value.clone(), P0 = luzU.lzP.value.clone(), Q0 = luzU.lzQ.value.clone(); luzU.lzK.value.set(c.cena.luz + .15, 0, 0, 0); luzU.lzP.value.set(c.cena.parede[0]); luzU.lzQ.value.set(c.cena.piso); luzU.lzH.value.identity().makeRotationY(-.35); cenaMini.background = new THREE.Color(c.cena.parede[c.cena.luz > .55 ? 1 : 0]); cenaMini.add(k.raiz); k.raiz.rotation.y = .95; camMini.layers.enableAll(); camMini.position.set(0, 1.35, 11.4); camMini.lookAt(0, .62, 0);
  const pr = renderer.getPixelRatio(); renderer.setRenderTarget(null); renderer.setPixelRatio(1); renderer.setSize(720, 405, false); renderer.render(cenaMini, camMini); dono.getContext('2d').drawImage(renderer.domElement, 0, 0, 720, 405); k.raiz.removeFromParent(); luzU.lzK.value.copy(K); luzU.lzP.value.copy(P0); luzU.lzQ.value.copy(Q0); renderer.setPixelRatio(pr); renderer.setSize(W, H, false); }
function minis() { const f = filaMini.shift(); if (f) desenharMini(...f); }

/* ================= PÁGINA ================= */
const cartoes = CARROS.map((c, i) => { const li = document.createElement('li'); li.innerHTML = `<button><canvas width="720" height="405" role="img" aria-label="${c.marca} ${c.nome}"></canvas><h3>${c.marca} ${c.nome}</h3><p class="l"><span>${c.ano}, ${c.km.toLocaleString('pt-BR')} km, ${c.cv.toLocaleString('pt-BR')} cv</span><b>${brl(c.preco)}</b></p></button>`; $('button', li).onclick = () => { irPara(17.4, { immediate: true, force: true }); S.u = 17.4; requestAnimationFrame(() => abrirFicha(c.id)); }; return { li, c, i }; });
let tipo = 'Todos'; function listar() { const o = $('#ordem').value; $('#lista').replaceChildren(...cartoes.filter((x) => tipo === 'Todos' || x.c.tipo === tipo).sort((a, b) => o === 'menor' ? (a.c.preco ?? 1e12) - (b.c.preco ?? 1e12) : o === 'cv' ? b.c.cv - a.c.cv : o === 'km' ? a.c.km - b.c.km : a.i - b.i).map((x) => x.li)); $$('.filtros button').forEach((b) => b.setAttribute('aria-pressed', b.textContent === tipo)); }
$('.filtros').innerHTML = ['Todos', ...new Set(CARROS.map((c) => c.tipo))].map((t) => `<button>${t}</button>`).join(''); $('.filtros').onclick = (e) => { if (e.target.tagName === 'BUTTON') { tipo = e.target.textContent; listar(); lenis.resize(); } }; $('#ordem').onchange = listar; listar();
const form = $('#form'); form.carro.innerHTML = CARROS.map((c) => `<option value="${c.id}">${c.marca} ${c.nome}</option>`).join(''); { const d = new Date(Date.now() + 864e5); form.data.min = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
form.onsubmit = (e) => { e.preventDefault(); const ruim = [...form.elements].filter((x) => x.name && !x.checkValidity()); [...form.elements].forEach((x) => x.name && x.setAttribute('aria-invalid', ruim.includes(x))); if (ruim.length) { $('#formMsg').textContent = 'Preencha nome, telefone e uma data a partir de amanhã.'; return ruim[0].focus(); } const c = CARROS.find((x) => x.id === form.carro.value); $('#formMsg').textContent = `Visita simulada para ver o ${c.nome} em ${new Date(form.data.value + 'T12:00').toLocaleDateString('pt-BR')}. Nenhum dado foi enviado.`; form.reset(); };
const cc = 'https://creativecommons.org/licenses/by/4.0/'; $('#creditos').innerHTML = [['Lamborghini Gallardo 2010, Artem P', 'https://sketchfab.com/temp0.crazy', 'CC BY 4.0'], ['BMW M4 CSL 2023, Black Snow', 'https://sketchfab.com/3d-models/bmw-m4-csl-2023-26d05968e63b4fc28205cbb9abb0ea41', 'CC BY 4.0'], ['1975 Porsche 911 (930) Turbo, Karol Miklas', 'https://sketchfab.com/karolmiklas', 'CC BY 4.0'], ['Porsche 911 Carrera 4S, Karol Miklas', 'https://sketchfab.com/karolmiklas', 'CC BY-SA 4.0'], ['Chevrolet Corvette (C7), Martin Trafas', 'https://sketchfab.com/Bexxie', 'CC BY 4.0'], ['Ford F150 Raptor, David_Holiday', 'https://sketchfab.com/3d-models/ford-f150-raptor-c640e4e7c68545e09a9348494c2c13a1', 'CC BY 4.0'], ...[['Lamborghini Gallardo LP560-4', 'ARMYTRIX', 'MfFuN_yACDQ'], ['BMW M3 G80 (mesmo motor S58)', 'FiExhaust', 'qv_a5bJeFPg'], ['Porsche 992 (motor do 930)', 'Mr.Alexandre', 'PqvY5ONBjxw'], ['Porsche 911 Turbo (marcha lenta do 930)', 'The Carbon Syndicate', 'SPPxeP6-nkY'], ['Corvette C7 com escape Armytrix (partida e marcha lenta)', 'ARMYTRIX', 'b129CSBkwV0'], ['Porsche 911 GT3 (991) com escape Armytrix (motor do Carrera)', 'CARSMANIA', 'aDPmym_3HB0'], ['Porsche 911 (991) Carrera S (partida e marcha lenta do Carrera)', 'ThePetrolHeart', 'dIqHpt2gySA'], ['Ford Taurus SHO (usado na Raptor)', 'Karz Kreated', 'vKAc4m3G6Xw'], ['Hyundai i30 N (marcha lenta do 208)', 'MarcinGP', 'UMEzIFEhfjo'], ['Citroën C3 (partida do 208)', 'Michał Kamiński', 'nnizZRY8C2U'], ['Volkswagen Golf R com escape Armytrix (motor do 208 e estouros)', 'ARMYTRIX', 'bmz77UUEUqc'], ['Porsche 911 GT2 RS (partida do 930)', 'timur_kiev_carspotter', 'JyuTsneBJy8'], ['Corvette Z06 (motor do Corvette)', 'Odonnell Chevy Buick', '8kg9FOz-zR8']].map(([c, a, v]) => [`Som: ${c}, ${a}`, 'https://www.youtube.com/watch?v=' + v, 'CC BY 3.0']), ['Texturas e HDRIs, Poly Haven', 'https://polyhaven.com', 'CC0'], ['Fotografias, Unsplash', 'https://unsplash.com', 'Licença Unsplash'], ['Interior do Gallardo: Lamborghini Gallardo LP560, MARKETPLACE_BP3D (adaptado)', 'https://sketchfab.com/3d-models/357f9fc1f3294097a9aa4ec629125276', 'CC BY 4.0'], ['Interior da M4: BMW M4 G82, Sloftm_Carz (adaptado)', 'https://sketchfab.com/3d-models/8704e302e4214c849bc607edb294be8a', 'CC BY 4.0'], ['Interior do 930: 1977 Porsche 911 Turbo 3.3, DisneyCars (adaptado)', 'https://sketchfab.com/3d-models/e3465539677d4aeea9b4c017ddffaf7d', 'CC BY 4.0'], ['Interior do Corvette: Corvette C7 Z06, XENVOR creations (adaptado)', 'https://sketchfab.com/3d-models/729fc2a2dccd4ea1b098da30536880f9', 'CC BY 4.0'], ['Interior do 911: 2015 Porsche 911 Carrera S, chiwei (adaptado)', 'https://sketchfab.com/3d-models/4cef7c1e22ab40fd937507eae9a62cd8', 'CC BY 4.0'], ['Interior da Raptor: Ford F-150 Raptor, Vehsource | VHS Mods (adaptado)', 'https://sketchfab.com/3d-models/1a7eae85629f4749b494fb1709682f0e', 'CC BY 4.0'], ['Peugeot 208: 2021 Peugeot 208, tonielpro520 (frente refeita; bancos e teto adaptados)', 'https://sketchfab.com/3d-models/c3a458884cf7434fa99b2172c96061a4', 'CC BY 4.0'], ['Escudo da Peugeot, Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Peugeot_2021_Logo.svg', ''], ['Escudo da Porsche em vetor, Kai xzzrs', 'https://commons.wikimedia.org/wiki/File:Porsche-seeklogo.svg', 'CC BY 4.0'], ['Demais logos, car-logos-dataset', 'https://github.com/filippofilip95/car-logos-dataset', ''], ['Fontes Krona One, Archivo e Geist', 'https://fonts.google.com', 'OFL']].map(([t, h, l]) => `<li><a href="${h}">${t}</a>${l ? ', ' + l : ''}</li>`).join('') + `<li>Modelos adaptados: malhas otimizadas, peças separadas e pintura refeita. Sons adaptados: trechos recortados, nivelados e repetidos em laço. <a href="${cc}">Texto da CC BY 4.0</a></li>`;

/* ================= PARTIDA ================= */
const cenaEnvio = new THREE.Scene(), alvoEnvio = new THREE.WebGLRenderTarget(4, 4); cenaEnvio.overrideMaterial = new THREE.MeshBasicMaterial();
async function enviar(molde) { // manda malhas e texturas para a placa aos poucos, fora da animação, para não travar na primeira aparição
  const lista = Object.values(molde.partes).flat(), vistos = new Set();
  for (let i = 0; i < lista.length; i += 8) { const g = new THREE.Group(); lista.slice(i, i + 8).forEach(([geo, mat]) => { const o = new THREE.Mesh(geo, mat); o.frustumCulled = false; g.add(o); for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t && !vistos.has(t)) { vistos.add(t); renderer.initTexture(t); } }); cenaEnvio.add(g); renderer.setRenderTarget(alvoEnvio); renderer.render(cenaEnvio, camMini); renderer.setRenderTarget(null); g.removeFromParent(); await new Promise((r) => setTimeout(r, 24)); }
}
function instalar(id, leveM) { const m = moldes[id]; leveM.sombra = m.sombra; const junto = fundir(leveM), fundo = assar(junto, leve), refl = paraEspelho(leveM), reflF = paraEspelho(junto); for (const [g, k, l] of [[daHero, m, refl], [deFora, fundo, reflF], [daLoja, m, refl], [longe, fundo, reflF]]) { const c = (g[id] = new Carro(k, l)); c.raiz.visible = false; mundo.cena.add(c.raiz); if (g === deFora) { c.raiz.traverse((o) => o.layers.set(1)); c.distante(false, false); } } const i = CARROS.findIndex((c) => c.id === id); $$('#cambio button')[i].disabled = false; filaMini.push([id, $('canvas', cartoes[i].li)]); mundo.criarLetras(CARROS[i]); arrumarFora(); }
function sairDaCarga() { // a marca da abertura vai para o lugar da marca do topo enquanto a cena aparece
  document.body.classList.replace('carregando', 'abrindo'); // antes de medir: a barra de rolagem aparece e muda o centro
  const c = $('#carga'), s = c.querySelector('.sinal'), a = s.getBoundingClientRect(), b = $('#topo .marca svg').getBoundingClientRect(); c.classList.add('sai');
  if (b.width && !calmo) { const u = b.width / 12.5; s.style.transform = `translate(${b.left - a.left}px,${b.top - a.top + (b.height - 5.4 * u) / 2}px) scale(${u * 10 / a.width})`; } else s.style.opacity = 0;
  setTimeout(() => { document.body.classList.remove('abrindo'); c.remove(); }, 1050);
}
async function intro() { // o carro cruza a tela no escuro e a logo sobe do chão atrás dele
  const c = heroi(), p = pose(c), g = mundo.letrasLogo(), meia = larguraHero() / 2; g.userData.temMed = false; prepararLetras(g); g.userData.base = retrato ? 1.2 : .5; letrasAtivas = g; g.visible = true; g.userData.itens.forEach((m) => (m.userData.s.v = 0));
  coresEstudio({ parede: ['#5a6270'], piso: '#0a0b0e' }); mundo.definirAmbiente(mundo.A, { parede: ['#1a1d23', '#050607'], piso: '#0a0b0e', tex: 'concreto', texF: .8, fita: 0, feixe: 0, refl: .6 }); Object.assign(luz, { env: .3, chave: .15, contra: 2.4 }); S.introEsc = .35; document.documentElement.style.setProperty('--tinta', '#fff');
  if (calmo) { S.intro = false; return trocar(0, { primeira: true }); }
  c.raiz.visible = true; c.farol = c.farolAlvo = 1; Object.assign(p, { x: -meia - 12, z: 1.2, yaw: Math.PI / 2 }); c.reiniciar(); const it = g.userData.itens, n = it.length;
  await new Promise((ok) => { const t = gsap.timeline({ onComplete: ok }); t.to(p, { x: meia + 14, duration: 1.25, ease: 'power1.inOut' }, .35); it.forEach((m, i) => t.to(m.userData.s, { v: 1, duration: .9, ease: 'back.out(1.5)' }, .82 + i / n * .34)); t.to(S, { introEsc: 0, duration: 1 }, 1).to(luz, { contra: 3.2, env: .55, chave: .9, duration: .9 }, 1.0).to({}, { duration: .55 }); });
  c.raiz.visible = false; S.intro = false; trocar(0, { primeira: true });
}
(async () => {
  try {
    const passo = (v) => $('#carga').style.setProperty('--p', v); requestAnimationFrame(() => passo(.18));
    adiantar(CARROS[0]); await document.fonts.load('40px "Krona One"'); medir(); mundo = await criarMundo(renderer, integrada); passo(.55); fumaca = new Fumaca(mundo.cena); mundo.definirOrdem(CARROS.map((c) => c.id)); if (leve) mundo.espelho.passo = 2;
    medir(); rota = roteiro();
    moldes.gallardo = await carregarMolde(CARROS[0]); instalar('gallardo', await carregarMolde(CARROS[0], moldes.gallardo)); mundo.buscarResto(); passo(.86); { const g = heroi().raiz, abre = [mundo.parede, mundo.piso, mundo.letrasLogo(), mundo.criarLetras(CARROS[0]), g, deFora.gallardo.raiz]; await Promise.all(abre.map((o) => renderer.compileAsync(o, camera, mundo.cena))); if (import.meta.env.DEV) window.__compila = performance.now(); }
    antes = performance.now(); renderer.setAnimationLoop((t) => { lenis.raf(t); quadro(performance.now()); }); passo(1); await new Promise((r) => setTimeout(r, 650)); sairDaCarga(); await intro(); lenis.start(); lenis.resize();
    mundo.montarMapa(); await renderer.compileAsync(mundo.cena, camera);
    for (const c of CARROS.slice(1)) { try { const m = await carregarMolde(c); await new Promise((r) => setTimeout(r, 60)); const l = await carregarMolde(c, m); await new Promise((r) => setTimeout(r, 60)); await enviar(m); await enviar(l); moldes[c.id] = m; instalar(c.id, l); await renderer.compileAsync(mundo.cena, camera); } catch (e) { console.error('modelo', c.id, e); } } pronto = true;
  } catch (e) { console.error(e); $('#carga')?.classList.add('erro'); if ($('#carga p')) $('#carga p').textContent = 'Não foi possível abrir a cena 3D. Atualize a página ou use um navegador com WebGL 2.'; }
})();
if (import.meta.env.DEV) window.__r = { S, lenis, irPara, trocar, abrirFicha, dirigir, teclas, renderer, daLoja, daHero, get mundo() { return mundo; }, get dpr() { return dpr; }, get tl() { return tl; }, get desenhos() { return desenhos; }, get ritmo() { return ritmo; }, luzU, farolU, som, motor, get fumaca() { return fumaca; }, corte, cab, entrarCabine, sairCabine, cameraPista, botoesCabine, get pilota() { return pilota; }, camera, P, cam };
