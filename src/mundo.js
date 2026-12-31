import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { texBrilho } from './carro.js';
import { criarMapa } from './mapa.js';
import { iluminar, luzU, farolU, farolGLSL } from './luz.js';

export const Z = { saida: 300, predio: 440, vaga: 421, fundo: 486, centro: 464 };
export const YAW_POUSO = Math.PI / 2 - 0.5; // ângulo do carro parado na hero, em 3/4
const lin = (c) => new THREE.Color(c);
const passoTunel = 4;

/* logo: três lâminas inclinadas, um carro rente ao chão */
export function formasLogo() {
  const b = (x0, x1, y, h = 1.35, k = .72) => { const s = new THREE.Shape(); s.moveTo(x0 + y * k, y); s.lineTo(x1 + y * k, y); s.lineTo(x1 + (y + h) * k, y + h); s.lineTo(x0 + (y + h) * k, y + h); s.closePath(); return s; };
  return [b(0, 9, 0), b(2.7, 7.6, 1.95), b(4.7, 6.3, 3.9)];
}
export function desenharLogo(x, px, py, u, cor) { x.fillStyle = cor; for (const s of formasLogo()) { x.beginPath(); s.getPoints().forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](px + p.x * u, py - p.y * u)); x.fill(); } }

/* Letra polida: frente e costas planas, chanfro e laterais curvas lisos, quinas vivas. */
function polir(geo) {
  const [tampa, lado] = geo.groups, p = geo.attributes.position, n = geo.attributes.normal, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.array.slice(lado.start * 3, (lado.start + lado.count) * 3), 3));
  const c = toCreasedNormals(g, .55); n.array.set(c.attributes.normal.array, lado.start * 3); for (let i = tampa.start; i < tampa.start + tampa.count; i++) n.setXYZ(i, 0, 0, n.getZ(i) > 0 ? 1 : -1); return geo;
}
const LOGOS = ['lamborghini', 'bmw', 'porsche', 'chevrolet', 'ford', 'peugeot'], logos = {};
const texLogo = (n) => (logos[n] ||= Object.assign(new THREE.TextureLoader().load(`/logos/${n}.webp`), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }));
export async function criarMundo(renderer, leve) {
  const cena = new THREE.Scene(); cena.background = new THREE.Color('#000');
  const pmrem = new THREE.PMREMGenerator(renderer), carregaTex = new THREE.TextureLoader();
  const hdr = async (n) => { const t = await new HDRLoader().loadAsync(`/hdri/${n}.hdr`); const e = pmrem.fromEquirectangular(t).texture; t.dispose(); return e; };
  const tex = async (n) => { const t = await carregaTex.loadAsync(`/tex/${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const [envHangar, concreto, fonte] = await Promise.all([hdr('hangar'), tex('concreto'), new FontLoader().loadAsync('/fonts/krona.json')]);
  // o que só aparece mais adiante no scroll espera o primeiro carro ficar pronto
  const depois = [() => LOGOS.forEach(texLogo)], buscarResto = () => depois.splice(0).forEach((f) => f());
  const asfalto = new THREE.Texture(); Object.assign(asfalto, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }); depois.push(() => tex('asfalto').then((t) => { asfalto.image = t.image; asfalto.needsUpdate = true; }).catch((e) => console.error(e)));
  const texs = { concreto };
  cena.environment = envHangar;
  const chave = new THREE.DirectionalLight('#fff', 2.2); chave.position.set(-6, 9, 5); cena.add(chave, chave.target);
  const contra = new THREE.DirectionalLight('#cfe0ff', 0); contra.position.set(3, 5, -8); cena.add(contra, contra.target);

  /* ================= HERO ================= */
  const hero = new THREE.Group(); hero.rotation.y = -YAW_POUSO; cena.add(hero);
  const ambU = () => ({ a: { value: lin('#fff') }, b: { value: lin('#fff') }, p: { value: lin('#fff') }, t: { value: concreto }, k: { value: new THREE.Vector4(0, 0, 0, 0) }, f: { value: lin('#fff') } });
  const A = ambU(), B = ambU(); // A = cenário atual, B = cenário entrando
  const emenda = { value: -60 }, escuro = { value: 0 }, corEmenda = { value: lin('#fff') };
  const uni = {}; for (const [n, o] of [['A', A], ['B', B]]) for (const k in o) uni['u' + n + k] = o[k]; Object.assign(uni, { uEm: emenda, uEsc: escuro, uCorE: corEmenda });
  const glslAmb = ['A', 'B'].map((n) => `uniform vec3 u${n}a,u${n}b,u${n}p,u${n}f;uniform sampler2D u${n}t;uniform vec4 u${n}k;
    vec3 parede${n}(vec2 q){ vec3 c=mix(u${n}b,u${n}a,smoothstep(0.,5.5,q.y)); float g=dot(texture2D(u${n}t,q*vec2(.11,.13)).rgb,vec3(.33)); c*=mix(1.,g*2.1,u${n}k.x);
      float d=q.y*.55+q.x*.5; float w=smoothstep(.0,.35,sin(d*1.1+.6))*smoothstep(1.,.65,sin(d*1.1+.6)); c*=1.+u${n}k.z*.28*(w-.35);
      c*=mix(1.14,.6,smoothstep(1.5,13.,length((q-vec2(0.,2.4))*vec2(.8,1.5)))); float lum=u${n}k.y; c+=u${n}f*lum*(smoothstep(.07,.03,abs(q.y-5.05))*1.7+exp(-max(0.,5.-q.y)*.62)*.13*(.6+g)); return c; }`).join('\n');
  const parede = new THREE.Mesh(new THREE.PlaneGeometry(90, 14), new THREE.ShaderMaterial({ uniforms: uni, vertexShader: 'varying vec2 q;void main(){q=vec2(position.x,position.y+7.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 q;uniform float uEm,uEsc;uniform vec3 uCorE;${glslAmb}
    void main(){ float s=q.x-uEm; vec3 c=s<0.?paredeB(q):paredeA(q); c+=uCorE*(exp(-abs(s)*5.)*.9+exp(-abs(s)*.9)*.18); c*=(1.-uEsc); gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }));
  parede.position.set(0, 7, -5.5); hero.add(parede);

  // letras gigantes: sobem do piso (o próprio chão as esconde)
  const matLetra = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: .6, roughness: .32, clearcoat: 1, clearcoatRoughness: .05 }); iluminar(matLetra, false, 2); // chapa pintada e envernizada, como a lataria
  const letras = {};
  function criarLetras(cfg) {
    if (letras[cfg.id]) return letras[cfg.id];
    const g = new THREE.Group(), c1 = lin(cfg.letra[0]), c2 = lin(cfg.letra[1]), itens = []; let x = 0;
    for (const ch of cfg.letras) { if (ch === ' ') { x += .55; continue; }
      const geo = polir(new TextGeometry(ch, { font: fonte, size: 1.5, depth: .3, curveSegments: 28, bevelEnabled: true, bevelThickness: .045, bevelSize: .03, bevelSegments: 6 })); geo.computeBoundingBox();
      const b = geo.boundingBox, w = b.max.x - b.min.x, p = geo.attributes.position, cor = new Float32Array(p.count * 3), c = new THREE.Color(); geo.translate(-b.min.x - w / 2, 0, -.17);
      for (let i = 0; i < p.count; i++) { c.lerpColors(c2, c1, THREE.MathUtils.smoothstep(p.getY(i), .12, 1.5)); if (Math.abs(geo.attributes.normal.getZ(i)) < .3) c.multiplyScalar(.5); cor.set([c.r, c.g, c.b], i * 3); }
      geo.setAttribute('color', new THREE.BufferAttribute(cor, 3)); const m = new THREE.Mesh(geo, matLetra); m.position.x = x + w / 2; x += w + .13; g.add(m); itens.push(m); }
    itens.forEach((m) => (m.position.x -= (x - .13) / 2)); g.userData = { itens, largura: x - .13, alt: 1.6 };
    // logo da marca acima das letras: PNG transparente, sem luz de cena para manter as cores
    const nome = LOGOS.includes(cfg.marca.toLowerCase()) ? cfg.marca.toLowerCase() : 'rasante', med = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.24), new THREE.MeshBasicMaterial({ map: texLogo(nome), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    g.add(med); g.userData.med = med; g.position.z = -1.9; g.visible = false; hero.add(g); return (letras[cfg.id] = g);
  }
  let ordem = []; const definirOrdem = (o) => (ordem = o);
  const letrasLogo = () => criarLetras({ id: 'logo', letras: 'RASANTE', marca: '', letra: ['#ffffff', '#6d7278'] });
  function definirAmbiente(alvo, c) { alvo.a.value.set(c.parede[0]); alvo.b.value.set(c.parede[1]); alvo.p.value.set(c.piso); alvo.t.value = texs[c.tex]; alvo.k.value.set(c.texF, c.fita, c.feixe, c.refl); alvo.f.value.set(c.fitaCor || '#fff'); }
  function luzDe(c) { return { env: c.luz, chave: c.luz > .8 ? 2.1 : 1.7, contra: c.fita ? 3.2 : 1.6 }; }

  /* ================= PISO ESPELHADO ================= */
  const pisoU = { uModo: { value: 0 }, uCor: { value: lin('#0a0b0d') }, uRef: { value: .5 }, uInv: { value: new THREE.Matrix4() } };
  const piso = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: leve ? 896 : 1280, textureHeight: leve ? 504 : 720, multisample: leve ? 2 : 4, clipBias: .002,
    shader: { name: 'Piso', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv4;varying vec3 vW;void main(){vUv4=textureMatrix*vec4(position,1.);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 uCor;${farolGLSL}uniform vec4 lzS;uniform float uModo,uRef,uEm,uEsc;uniform vec3 uCorE;uniform mat4 uInv;varying vec4 vUv4;varying vec3 vW;${glslAmb}
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){ vec2 uv=vUv4.xy/vUv4.w; float dist=length(vW-cameraPosition); vec3 r=vec3(0.); float b=.0022+.011/(1.+dist*.12);
        for(int i=0;i<6;i++){ float a=float(i)*2.399; float ra=sqrt((float(i)+.4)/6.)*b; vec3 q=textureLod(tDiffuse,uv+vec2(cos(a)*.6,sin(a)*1.5)*ra,log2(b*330.)).rgb; r+=q*q*(q*.3+.7); } r/=6.; r+=r*smoothstep(.7,1.,max(r.r,max(r.g,r.b)))*.5;
        vec3 V=normalize(cameraPosition-vW); float fr=pow(1.-max(V.y,0.),3.);
        vec3 q=(uInv*vec4(vW,1.)).xyz; float s=q.x-uEm; bool nb=s<0.; vec3 base=nb?uBp:uAp; float kr=nb?uBk.w:uAk.w; vec3 wall=nb?uBb:uAb;
        base=mix(base,wall,smoothstep(1.,-5.5,q.z)*.8); base+=uCorE*(exp(-abs(s)*4.)*.7+exp(-abs(s)*.8)*.15);
        base=mix(base*(1.-uEsc),uCor,uModo); kr=mix(kr,uRef,uModo);
        base+=farolChao(vW)*(.1+base*.9); base*=1.+lzS.w*1.5*(1.-smoothstep(1.6,3.9,length(vW.xz-lzS.xz))); gl_FragColor=vec4(mix(base,r,clamp(kr*(.55+.75*fr),0.,.92)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` } });
  const espelho = { passo: 1, forcar: false, n: 0 }; { const des = piso.onBeforeRender; piso.onBeforeRender = (...a) => { if (espelho.passo > 1 && !espelho.forcar && espelho.n++ % espelho.passo) return; des.apply(piso, a); }; } // em aparelho lento o reflexo é refeito um quadro sim, outro não
  { const orig = piso.getReflectionCamera.bind(piso); piso.getReflectionCamera = (c) => { const r = orig(c); r.layers.set(0); r.layers.enable(2); return r; }; } // o espelho só vê as malhas leves
  Object.assign(piso.material.uniforms, uni, pisoU, farolU, { lzS: luzU.lzS }); { const rt = piso.getRenderTarget(), t = rt.texture; rt.isXRRenderTarget = true; t.type = THREE.UnsignedByteType; t.internalFormat = 'RGBA8'; t.colorSpace = THREE.SRGBColorSpace; // mesma saída da tela: o espelho reaproveita os shaders já compilados
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; } piso.rotation.x = -Math.PI / 2; cena.add(piso);
  const pisoTam = (cx, cz, w, l) => { piso.position.set(cx, 0, cz); piso.scale.set(w, l, 1); };

  /* ================= TÚNEL ================= */
  const tunel = new THREE.Group(); cena.add(tunel);
  const oct = (w, h, c) => [[-w + c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, c]];
  const LT = 6.2, HT = 5.6, forma = new THREE.Shape(oct(LT, HT + .8, 2).map(([x, y]) => new THREE.Vector2(x, y - .8))); forma.holes.push(new THREE.Path(oct(LT - .13, HT + .54, 1.95).map(([x, y]) => new THREE.Vector2(x, y - .67))));
  const N = Math.ceil((Z.saida + 28) / passoTunel), aneis = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(forma, { depth: .16, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: '#fff' }), N);
  const m4 = new THREE.Matrix4(), z0 = -28; for (let i = 0; i < N; i++) aneis.setMatrixAt(i, m4.makeTranslation(0, 0, z0 + i * passoTunel)); aneis.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3).fill(0), 3); aneis.frustumCulled = false; tunel.add(aneis);
  const tubo = new THREE.Shape(oct(LT + .05, HT + .9, 2).map(([x, y]) => new THREE.Vector2(x, y - .82)));
  const luzT = { value: 0 };
  const casca = new THREE.Mesh(new THREE.ExtrudeGeometry(tubo, { depth: Z.saida + 28, bevelEnabled: false, steps: 1 }), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uL: luzT, ...farolU }, vertexShader: 'varying vec3 w,n;void main(){n=normal;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 w,n;uniform float uL;${farolGLSL}void main(){ if(abs(n.z)>.5)discard; float d=mod(w.z+28.,4.);d=min(d,4.-d); float r=.55+.45*step(.35,fract(w.z*2.5)); vec3 c=vec3(.012,.013,.016)*r+vec3(.085,.09,.1)*exp(-d*1.6)*r; c+=farolChao(w)*.09*r; gl_FragColor=vec4(c*uL,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); casca.position.z = z0; tunel.add(casca);
  const matGuia = new THREE.MeshBasicMaterial({ color: '#ff7a1a' });
  for (const s of [1, -1]) { const g = new THREE.Mesh(new THREE.BoxGeometry(.06, .16, Z.saida + 28), matGuia); g.position.set(s * (LT - .25), 1.02, Z.saida / 2 - 14); const c = new THREE.Mesh(new THREE.BoxGeometry(.3, .5, Z.saida + 28), new THREE.MeshBasicMaterial({ color: '#050506' })); c.position.set(s * (LT - .1), .75, Z.saida / 2 - 14); tunel.add(g, c); }
  const corAnel = new THREE.Color();
  function luzTunel(k, zCarro) { luzT.value = k; tunel.visible = k > .002; if (!tunel.visible) return; // as luzes acendem em sequência, a partir do carro
    for (let i = 0; i < N; i++) { const z = z0 + i * passoTunel, d = Math.abs(z - zCarro - 6), l = THREE.MathUtils.clamp(k * 3.2 - d / 26, 0, 1); corAnel.setScalar(l * 1.35); aneis.setColorAt(i, corAnel); } aneis.instanceColor.needsUpdate = true; matGuia.color.copy(corGuia).multiplyScalar(k * 1.5); }
  const corGuia = lin('#ff7a1a');

  /* ================= ESTRADA + CONCESSIONÁRIA ================= */
  const fora = new THREE.Group(); cena.add(fora);
  const ceu = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 p;float h(vec2 a){return fract(sin(dot(a,vec2(12.9,78.2)))*43758.5);}void main(){float y=max(p.y,0.);vec3 c=mix(vec3(1.,.42,.2),vec3(.42,.2,.38),smoothstep(0.,.1,y));c=mix(c,vec3(.05,.1,.3),smoothstep(.06,.3,y));c=mix(c,vec3(.008,.018,.07),smoothstep(.25,.8,y));c*=.72;
    if(p.y>.015&&p.y<.75){vec2 q=p.xz/(p.y+.16)*1.15;float a=0.,k=.5;vec2 e=q*vec2(.7,2.1);for(int i=0;i<4;i++){vec2 g=floor(e),f=fract(e);f*=f*(3.-2.*f);a+=k*mix(mix(h(g),h(g+vec2(1,0)),f.x),mix(h(g+vec2(0,1)),h(g+vec2(1)),f.x),f.y);e=e*2.03+7.;k*=.5;}float n=smoothstep(.46,.8,a)*smoothstep(.015,.09,p.y)*smoothstep(.75,.3,p.y);c=mix(c,mix(vec3(.95,.4,.24),vec3(.2,.13,.26),smoothstep(.04,.34,p.y))*.62,n*.62);}
    if(p.y>.16){vec3 g=floor(p*190.);float s=h(g.xy+g.z*3.7);c+=vec3(.75,.82,1.)*smoothstep(.9965,1.,s)*smoothstep(.5,.12,length(fract(p*190.)-.5))*smoothstep(.16,.5,p.y)*.6;}
    gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); ceu.position.z = 380; ceu.renderOrder = 20; Object.assign(ceu.material, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc }); fora.add(ceu);
  asfalto.repeat.set(60, 60); const matChao = (map, color) => { const m = new THREE.MeshStandardMaterial({ map, color, roughness: .85, envMapIntensity: .8 }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, farolU); s.vertexShader = 'varying vec3 vWf;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWf=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = 'varying vec3 vWf;\n' + farolGLSL + '\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=farolChao(vWf)*(diffuseColor.rgb*5.5+.05);\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'chao'; return m; }; const chaoFora = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), matChao(asfalto, '#3b5fae')); chaoFora.rotation.x = -Math.PI / 2; chaoFora.position.set(0, -.02, 380); fora.add(chaoFora);
  const linhaM = new THREE.MeshBasicMaterial({ color: '#dfe8ff' }); const linha = (w, l, x, z, m = linhaM) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, l), m); o.rotation.x = -Math.PI / 2; o.position.set(x, .005, z); fora.add(o); return o; };
  linha(.14, 116, 5, 358); linha(.14, 116, -5, 358); for (let z = 304; z < 410; z += 8) linha(.12, 3.4, 0, z);
  const vagas = [6.6, 10.4, 14.2, -6.6, -10.4, -14.2]; for (const x of [4.7, 8.5, 12.3, 16.1]) for (const s of [1, -1]) linha(.1, 5.6, x * s, Z.vaga + 1);
  // postes em V com poça de luz
  const matPoste = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.3, 2.6) }), poca = new THREE.MeshBasicMaterial({ map: texBrilho, color: '#8fb4ff', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending });
  const postes = new THREE.Group(); fora.add(postes); for (let z = 308; z <= 404; z += 16) for (const s of [1, -1]) { for (const k of [1, -1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.09, 2.6, .16), matPoste); b.position.set(s * (8.4), 1.15, z + k * .02); b.rotation.set(k * .42, 0, s * .22); b.position.z += k * .55; postes.add(b); } const p = linha(10, 10, s * 8.2, z, poca); p.position.y = .012; postes.add(p); }
  // prédio
  const W = 62, Hh = 7.2, zP = Z.predio, prof = Z.fundo - zP; const escuroM = new THREE.MeshStandardMaterial({ color: '#0c0e12', roughness: .55, metalness: .3 });
  const caixa = (w, h, d, x, y, z, m = escuroM, pai = fora) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); pai.add(o); return o; };
  const teto = caixa(W + 6, .9, prof + 8, 0, Hh + .45, zP + prof / 2 - 2);
  const matFita = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.5, .85) }), matBranco = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 2.3, 2.4) }), matCiano = new THREE.MeshBasicMaterial({ color: new THREE.Color(.25, 1.1, 2.6) });
  caixa(W + 6.1, .12, .12, 0, Hh + .12, zP - 6.05, matFita); caixa(.25, .06, 90, 39, .04, 452, matCiano); caixa(.25, .06, 90, -39, .04, 452, matCiano);
  caixa(.6, Hh, prof, W / 2, Hh / 2, zP + prof / 2); caixa(.6, Hh, prof, -W / 2, Hh / 2, zP + prof / 2);
  const vidro = new THREE.MeshPhysicalMaterial({ color: '#0a1016', transparent: true, opacity: .16, roughness: .03, envMapIntensity: 1.2, depthWrite: false });
  for (const s of [1, -1]) { caixa(W / 2 - 5, Hh, .06, s * (W / 4 + 2.6), Hh / 2, zP, vidro); for (let i = 0; i < 6; i++) caixa(.12, Hh, .18, s * (7 + i * 4.8), Hh / 2, zP); }
  const calor = linha(56, 16, 0, zP - 3, new THREE.MeshBasicMaterial({ map: texBrilho, color: '#ffb070', transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending })); calor.position.y = .02;
  // telhado com a logo (lida de cima, com +Z para o alto da tela)
  const cT = document.createElement('canvas'); cT.width = 2048; cT.height = 1360; { const x = cT.getContext('2d'); x.fillStyle = '#07080b'; x.fillRect(0, 0, 2048, 1360); x.strokeStyle = '#23262e'; x.lineWidth = 6; x.strokeRect(30, 30, 1988, 1300); desenharLogo(x, 700, 700, 52, '#fff'); x.fillStyle = '#fff'; x.font = '190px "Krona One"'; x.textAlign = 'center'; x.fillText('RASANTE', 1024, 1010, 1350);
    const heli = (px, py, r, c) => { x.strokeStyle = c; x.lineWidth = r * .09; x.beginPath(); x.arc(px, py, r, 0, 7); x.stroke(); x.fillStyle = c; x.font = `${r * .95}px "Krona One"`; x.textBaseline = 'middle'; x.fillText('H', px, py + r * .04); x.textBaseline = 'alphabetic'; }; heli(1770, 330, 165, '#fff'); heli(270, 330, 120, '#ffc400');
    x.fillStyle = '#ffc400'; for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(90 + i * 70, 1270); x.lineTo(125 + i * 70, 1270); x.lineTo(150 + i * 70, 1230); x.lineTo(115 + i * 70, 1230); x.fill(); } }
  const tT = new THREE.CanvasTexture(cT); tT.colorSpace = THREE.SRGBColorSpace; tT.anisotropy = 16; const placa = new THREE.Mesh(new THREE.PlaneGeometry(W + 4, (W + 4) * 1360 / 2048), new THREE.MeshBasicMaterial({ map: tT, color: new THREE.Color(1.15, 1.15, 1.15) }));
  placa.matrixAutoUpdate = false; placa.matrix.makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)).setPosition(0, Hh + .93, zP + prof / 2 - 2); placa.scale.set(1, 1, 1); fora.add(placa);
  // portal: a logo em pé vira a entrada
  const portal = new THREE.Group(); const geoLogo = new THREE.ExtrudeGeometry(formasLogo(), { depth: .5, bevelEnabled: false }); geoLogo.center();
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) { const b = caixa(.16, Hh + 1.6, .3, s * (3.6 + i * .5), (Hh + 1.2) / 2, zP - 2 - i * .3, matBranco, portal); b.rotation.z = s * .2; } fora.add(portal);
  const marca = new THREE.Mesh(geoLogo, matBranco); marca.scale.setScalar(.3); marca.rotation.y = Math.PI; marca.position.set(0, Hh + 2.1, zP - 5.5); fora.add(marca);

  /* ================= SHOWROOM ================= */
  const loja = new THREE.Group(); cena.add(loja); const zM = zP + prof / 2;
  caixa(W, .2, prof, 0, Hh - .1, zM, new THREE.MeshStandardMaterial({ color: '#050506', roughness: .9 }), loja);
  const bronze = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}', fragmentShader: `varying vec3 w;void main(){float r=.82+.18*step(.12,fract(w.x*1.1));vec3 c=mix(vec3(.05,.026,.014),vec3(.62,.32,.14),exp(-abs(w.y-5.2)*.75))*r;c+=vec3(1.,.62,.32)*smoothstep(.09,.03,abs(w.y-5.35))*2.;c+=vec3(.7,.45,.25)*exp(-w.y*1.3)*.22;gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  const curva = new THREE.Mesh(new THREE.CylinderGeometry(34, 34, Hh, 64, 1, true, -1.05, 2.1), bronze); curva.position.set(0, Hh / 2, zP + 9); loja.add(curva);
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const a = new THREE.Vector3(s * (1.5 + i * .8), Hh - .28, zP + 1), b = new THREE.Vector3(s * (13 + i * 2.6), Hh - .28, zP + 32), d = b.clone().sub(a), o = caixa(.09, .06, d.length(), 0, 0, 0, matBranco, loja); o.position.copy(a).addScaledVector(d, .5); o.rotation.y = Math.atan2(d.x, d.z); }
  const fotos = [['garagem', 1], ['estrada', -1], ['servico', 1]]; depois.push(() => fotos.forEach(async ([n, s], i) => { const t = await carregaTex.loadAsync(`/fotos/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; const o = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 5), new THREE.MeshBasicMaterial({ map: t, color: '#b5b5b5' })); const zf = zP + (i === 2 ? 17 : 7); o.position.set(s * (W / 2 - .36), 3.3, zf); o.rotation.y = -s * Math.PI / 2; loja.add(o); }));
  const giratorio = new THREE.Group(); giratorio.position.set(0, 0, Z.centro); loja.add(giratorio);
  const disco = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.6, .16, 96), new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: .25, metalness: .6 })); disco.position.y = .08; giratorio.add(disco);
  const aroM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.2, .5) }); const aro = new THREE.Mesh(new THREE.TorusGeometry(3.3, .025, 8, 128), aroM); aro.rotation.x = Math.PI / 2; aro.position.y = .17; giratorio.add(aro);
  const lugares = [[0, .16, Z.centro, .55], [-6.7, 0, 460.2, .75], [6.7, 0, 460.2, -.75], [-10.6, 0, 467.6, .9], [10.6, 0, 467.6, -.9], [5.2, 0, 473.6, -.5], [-5.2, 0, 473.6, .5]].map(([x, y, z, r]) => ({ x, y, z, yaw: Math.PI + r }));
  for (const l of lugares.slice(1)) { const o = new THREE.Mesh(new THREE.TorusGeometry(3, .014, 6, 96), new THREE.MeshBasicMaterial({ color: '#ffb070', transparent: true, opacity: .45 })); o.rotation.x = Math.PI / 2; o.position.set(l.x, .02, l.z); l.anel = o; loja.add(o); }
  // em tela vertical o salão vira duas colunas, para todos os carros caberem no quadro
  const largos = lugares.map((l) => [l.x, l.z, l.yaw]), altos = [largos[0], [-2.3, 455, Math.PI + .35], [2.3, 455, Math.PI - .35], [-4.7, 471.5, Math.PI + .5], [4.7, 471.5, Math.PI - .5], [2.4, 478, Math.PI - .5], [-2.4, 478, Math.PI + .5]];
  const arrumarSalao = (vertical) => lugares.forEach((l, i) => { [l.x, l.z, l.yaw] = (vertical ? altos : largos)[i]; if (l.anel) { l.anel.position.set(l.x, .02, l.z); l.anel.scale.setScalar(vertical ? .72 : 1); } });

  const facho = new THREE.Mesh(new THREE.CylinderGeometry(.5, 3.3, 6.6, 64, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { lzS: luzU.lzS }, vertexShader: 'varying float y,b;void main(){y=uv.y;vec4 p=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);b=abs(dot(n,normalize(p.xyz)));gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float y,b;uniform vec4 lzS;void main(){float a=pow(b,2.2)*smoothstep(0.,1.,y)*(.25+y)*.16*lzS.w;gl_FragColor=vec4(vec3(1.,.95,.86)*a,a);}' })); facho.layers.set(1); facho.renderOrder = 7; facho.visible = false; cena.add(facho);
  // cenário parado: peças do mesmo material viram uma malha só
  const juntar = (g) => { const m = new Map(); g.children.forEach((o) => { if (!o.isMesh || o.isInstancedMesh || o.children.length || !o.matrixAutoUpdate || o.renderOrder) return; m.has(o.material) || m.set(o.material, []); m.get(o.material).push(o); }); for (const [mat, l] of m) { if (l.length < 2) continue; const gs = l.map((o) => { o.updateMatrix(); const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix); for (const k in q.attributes) if (!/^(position|normal|uv)$/.test(k)) q.deleteAttribute(k); return q; }), j = mergeGeometries(gs); if (!j) continue; l.forEach((o) => g.remove(o)); g.add(new THREE.Mesh(j, mat)); } };
  [postes, portal, fora, loja].forEach(juntar);
  // no test drive entra o mapa grande; na jornada do scroll fica o cenário curto
  let mapa = null; const montarMapa = () => (mapa ||= criarMapa({ cena, Z, mapaAsfalto: asfalto, concreto }));
  const modoMapa = (on) => { if (on) montarMapa(); if (mapa) mapa.grupo.visible = on; chaoFora.visible = postes.visible = !on; ceu.scale.setScalar(on ? 4.6 : 1); if (!on) ceu.position.set(0, 0, 380); };
  return { espelho, buscarResto, montarMapa, modoMapa, ceu, get mapa() { return mapa; }, facho, cena, hero, A, B, emenda, escuro, corEmenda, definirAmbiente, luzDe, criarLetras, letrasLogo, letras, definirOrdem, parede, piso, pisoU, pisoTam, tunel, luzTunel, passoTunel, corGuia, fora, loja, giratorio, lugares, arrumarSalao, vagas, chave, contra, env: { envHangar } };
}
