/* Som e giro dos motores. As gravações reais (CC BY 3.0, autores nos créditos) foram cortadas em laços por
   faixa de giro e tocam no processador public/sons/motor.js. O giro nasce aqui: inércia do motor em ponto
   morto, marchas reais em movimento, corte no limite e estouros no escape nas trocas dos esportivos. */
import { url } from './versao.js';
import { BANCOS, ESTOUROS, PARTIDAS } from './bancos.js';
// vol e agudo: correção de gravações mais altas ou chiadas que as outras
// marchas: velocidade em km/h no giro máximo; estalo 0 = carro que não estoura no escape
export const MOTOR = {
  gallardo: { reduz: .62, cil: 10, lenta: 860, red: 8000, marchas: [92, 134, 180, 228, 276, 332], sobe: 12500, troca: .13, tubo: 0, estalo: 1, tom: 1.02 },
  m4: { reduz: .62, cil: 6, lenta: 790, red: 7200, marchas: [56, 90, 128, 168, 212, 256, 292, 330], sobe: 10500, troca: .12, tubo: .9, estalo: 1, tom: 0.95 },
  p930: { reduz: .56, cil: 6, lenta: 860, red: 6800, marchas: [82, 142, 200, 262], sobe: 8200, troca: .3, tubo: .35, estalo: .8, tom: 0.88, agudo: .35, ar: .4 },
  corvette: { reduz: .58, cil: 8, lenta: 650, red: 6500, marchas: [80, 122, 172, 226, 282, 330], sobe: 9000, troca: .16, tubo: 0, estalo: .85, tom: 0.8, agudo: .5, ar: .4 },
  c4s: { reduz: .62, cil: 6, lenta: 720, red: 7400, marchas: [70, 115, 160, 206, 250, 292, 330], sobe: 11500, troca: .1, tubo: 0, estalo: .9, tom: 1.06, vol: .92, agudo: .2 },
  p208: { reduz: .48, cil: 3, lenta: 880, red: 6200, marchas: [48, 80, 112, 142, 170, 196, 226], sobe: 7600, troca: .16, tubo: .55, estalo: 0 },
  raptor: { reduz: .48, cil: 6, lenta: 890, red: 5900, marchas: [42, 66, 92, 116, 140, 176], sobe: 7000, troca: .22, tubo: 1, estalo: 0 },
};
// pedal ao longo do tempo no botão Acelerar: duas golpeadas e uma subida até o corte
const SHOW = [[0, 0], [.05, .75], [.26, .75], [.3, 0], [.95, 0], [1, 1], [1.3, 1], [1.34, 0], [2.15, 0], [2.2, 1], [3.9, 1], [3.95, 0], [5.6, 0]];
export class Motor {
  id = null; rpm = 860; marcha = 0; carga = 0; corte = false; troca = 0; espera = 0; pops = []; fila = []; parte = 0; show = -1; pedalAnt = 0; subiu = 0; golpe = 0; rajada = 0; ultima = -1;
  tocarShow() { this.show = 0; }
  arranque() { this.parte = .001; this.rpm = 0; } // o giro segue a gravação da partida: motor de arranque, pega, sobe e assenta
  passo(dt, id, pedal, kmh) {
    const m = MOTOR[id]; if (!m) return; if (id !== this.id) { this.id = id; this.rpm = m.lenta; this.marcha = 0; this.troca = 0; this.show = -1; this.fila.length = 0; }
    this.pops.length = 0; this.subiu = 0; if (this.parte > 0) { this.parte += dt; const t = this.parte; const C = PARTIDAS[id], i = C.findIndex((k) => k[0] > t); if (i < 0) { this.parte = 0; this.rpm = C.at(-1)[1]; } else if ((kmh > 3 || pedal > .3) && t > C[1][0] + .35) this.parte = 0; else { const [a, x] = C[i - 1] || [0, 0], [b, y] = C[i]; this.rpm = x + (y - x) * (t - a) / (b - a || 1); this.marcha = 0; this.carga = 0; return; } } this.rajada = Math.max(0, this.rajada - dt); const estoura = (f, d = 0) => { if (m.estalo) this.pops.push([f * m.estalo, d]); };
    if (this.show >= 0) { this.show += dt; const i = SHOW.findIndex((k) => k[0] > this.show); if (i < 0) this.show = -1; else { const [a, x] = SHOW[i - 1] || SHOW[0], [b, y] = SHOW[i]; pedal = x + (y - x) * (this.show - a) / (b - a || 1); } }
    this.espera -= dt; this.troca = Math.max(0, this.troca - dt); const V = m.marchas, r = () => Math.random();
    if (kmh > 3) {
      const g = this.marcha, em = (k) => kmh / V[k] * m.red;
      if (this.espera <= 0 && g < V.length - 1 && pedal > .2 && em(g) > m.red * (pedal > .6 ? .965 : .42 + .42 * pedal)) { // sobe: corta a ignição e o que sobrou queima no escape
        const forte = pedal > .5 && em(g) > m.red * .6; while (this.marcha < V.length - 1 && em(this.marcha) > m.red * .97) this.marcha++; if (this.marcha === g) this.marcha++; this.troca = m.troca; this.espera = m.troca + .22; this.subiu = 1;
        if (forte) { estoura(1, .015); if (r() < .75) estoura(.55 + r() * .3, .07 + r() * .04); if (r() < .4) estoura(.35 + r() * .3, .14 + r() * .06); } }
      else if (this.espera <= 0 && g > 0 && em(g - 1) < m.red * (pedal > .2 ? .4 + .4 * pedal : m.reduz)) { // reduz uma por vez, com golpe de acelerador para casar o giro
        this.marcha--; this.troca = .17; this.espera = .42; this.golpe = pedal < .2 ? .2 : 0; if (this.golpe && em(g - 1) > m.red * .42 && !this.rajada) { estoura(.5 + r() * .3, .1); if (r() < .4) estoura(.4, .19); } }
      const patina = this.marcha ? 0 : m.lenta + pedal * .42 * (m.red - m.lenta) * Math.max(0, 1 - kmh / V[0]); this.rpm += (Math.min(m.red * 1.01, Math.max(m.lenta, em(this.marcha), patina)) - this.rpm) * Math.min(1, dt * (this.troca ? 15 : 18)); this.corte = false;
    } else { // ponto morto: só a inércia do motor segura o giro
      this.marcha = 0; if (this.corte && this.rpm < m.red * .972) this.corte = false; if (this.rpm > m.red) this.corte = true; const p = this.corte ? 0 : pedal;
      if (p > .02) this.rpm += m.sobe * p * (1 - .3 * this.rpm / m.red) * dt; else this.rpm -= ((this.rpm - m.lenta) * 1.7 + 700) * (this.corte ? 1.6 : 1) * dt; this.rpm = Math.max(m.lenta, this.rpm); }
    // soltou o pedal em giro alto: uma rajada gravada inteira, com o ritmo e o eco originais; pisar de novo a interrompe
    if (this.rajada && pedal > .45) { this.rajada = 0; this.pops.push([0, 0, -1]); }
    if (this.pedalAnt > .5 && pedal < .2 && this.rpm > m.red * .5 && m.estalo && !this.rajada) { const q = Math.min(1, this.rpm / m.red), B = ESTOUROS.batidas; let i; do i = Math.floor(r() * B.length); while (i === this.ultima); this.ultima = i; this.rajada = ESTOUROS.lugares[ESTOUROS.avulsos + i][1] / 48000 + .15; this.pops.push([(.35 + .65 * q) * m.estalo, .1, i + 1]); }
    this.pedalAnt = pedal > .5 ? pedal : this.pedalAnt + (pedal - this.pedalAnt) * Math.min(1, dt * 10);
    this.golpe = Math.max(0, this.golpe - dt); this.carga = this.golpe ? .6 : this.troca ? 0 : pedal;
  }
}
export class Som {
  ligado = false; volume = 1; bufs = {}; id = null; dentro = false;
  // liga ou silencia; o áudio só é criado no primeiro clique que liga um motor
  async ajustar(on, id) { if (!on && !this.ctx) return; if (this.ligado !== on) await this.alternar(id || this.id); else if (on) await this.usar(id); }
  async alternar(id) { if (!this.ctx) await (this.pronto ||= this.montar().catch((e) => { this.pronto = this.ctx = null; throw e; })); await this.ctx.resume(); this.ligado = !this.ligado; this.mestre.gain.setTargetAtTime(this.ligado ? 1 : 0, this.ctx.currentTime, .12); if (this.ligado) await this.usar(id); return this.ligado; }
  regular(v) { this.volume = v; if (this.ctx && this.saida) this.saida.gain.setTargetAtTime(v * v, this.ctx.currentTime, .03); } // ao quadrado: o ouvido percebe como linear
  async montar() {
    const c = (this.ctx = new AudioContext({ sampleRate: 48000 })); await c.audioWorklet.addModule(url('/sons/motor.js'));
    this.mestre = c.createGain(); this.mestre.gain.value = 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = .002; lim.release.value = .12; this.saida = c.createGain(); this.saida.gain.value = this.volume ** 2; this.mestre.connect(lim).connect(this.saida).connect(c.destination);
    this.no = new AudioWorkletNode(c, 'motor', { numberOfInputs: 0, outputChannelCount: [1] }); this.vol = c.createGain(); this.vol.gain.value = 1.7; this.no.connect(this.vol); this.pcm('estouros').then((b) => this.no.port.postMessage({ estouros: { pcm: b.pcm, fortes: ESTOUROS.avulsos, lugares: ESTOUROS.lugares.map(([a, n]) => [a + b.zero, n]) } })).catch(console.error);
    // fora: som direto e o retorno curto das paredes. Dentro da cabine: agudos barrados pelo vidro e grave da carroceria
    this.fora = c.createGain(); this.cab = c.createGain(); this.cab.gain.value = 0; this.vol.connect(this.fora).connect(this.mestre);
    const ir = c.createBuffer(2, c.sampleRate * .5, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let l = 0; for (let i = 0; i < d.length; i++) { const t = i / c.sampleRate; l += ((Math.random() * 2 - 1) - l) * (.5 - .7 * t); d[i] = t < .008 ? 0 : l * Math.exp(-t * 11); } } const sala = c.createConvolver(), molhado = c.createGain(); sala.buffer = ir; molhado.gain.value = .32; this.fora.connect(sala).connect(molhado).connect(this.mestre);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1250; lp.Q.value = .5; const gr = c.createBiquadFilter(); gr.type = 'peaking'; gr.frequency.value = 95; gr.gain.value = 5; gr.Q.value = .8; this.vol.connect(lp).connect(gr).connect(this.cab).connect(this.mestre);
    const buf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const r = c.createBufferSource(); r.buffer = buf; r.loop = true; this.vento = c.createGain(); this.vento.gain.value = 0; const fb = c.createBiquadFilter(); fb.type = 'lowpass'; fb.frequency.value = 480; r.connect(fb).connect(this.vento).connect(this.mestre); r.start();
  }
  pcm(id) { return this.carregar(id); }
  carregar(id) { return (this.bufs[id] ||= fetch(url(`/sons/${id}.mp3`)).then((r) => { if (!r.ok) throw Error('som ' + r.status); return r.arrayBuffer(); }).then((b) => this.ctx.decodeAudioData(b)).then((b) => { // o pulso no começo do arquivo marca o ponto zero (cada navegador corta o MP3 num lugar); o ronco começa depois de 5000 e não pode entrar na busca
    const d = b.getChannelData(0); let k = 0, m = 0; for (let i = 0; i < 5000; i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); k = i; } const zero = k - 2400; return { pcm: d.slice(), zero }; }).catch((e) => { delete this.bufs[id]; throw e; })); }
  async usar(id) { if (!this.ctx || this.id === id) return; this.id = id; let b; try { b = await this.carregar(id); } catch (e) { console.error(e); this.id = null; return; } if (this.id !== id) return; const m = MOTOR[id];
    this.no.port.postMessage({ banco: { pcm: b.pcm, bancos: BANCOS[id].map(([a, ...r]) => [a + b.zero, ...r]), cil: m.cil, lenta: m.lenta, red: m.red, tubo: m.tubo, tom: m.tom || 1, vol: m.vol, agudo: m.agudo, ar: m.ar, rpm: m.lenta } }); }
  // toca a partida gravada e devolve o motor ao banco de giros na emenda; resolve quando o som começa
  async partir(id) { if (!this.ligado) return; this.parar(); const vez = (this.vez = (this.vez || 0) + 1); this.usar(id); const b = await this.carregar('partida_' + id); if (vez !== this.vez) return; const c = this.ctx, t = c.currentTime, d = PARTIDAS[id].at(-1)[0], B = c.createBuffer(1, b.pcm.length, 48000); B.copyToChannel(b.pcm, 0); const n = c.createBufferSource(), g = c.createGain(); n.buffer = B; n.connect(g).connect(this.vol); const v = MOTOR[id].vol || 1; g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, t + d - .45); g.gain.linearRampToValueAtTime(0, t + d); n.start(t, (6400 + b.zero) / 48000); n.stop(t + d + .05); this.igni = { n, g, fim: t + d - .4 }; }
  parar() { this.vez = (this.vez || 0) + 1; if (!this.igni) return; const { n, g } = this.igni, t = this.ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, .06); try { n.stop(t + .4); } catch { /* já acabou */ } this.igni = null; }
  cabine(sim) { this.dentro = sim; if (!this.ctx) return; const t = this.ctx.currentTime; this.fora?.gain.setTargetAtTime(sim ? .16 : 1, t, .15); this.cab?.gain.setTargetAtTime(sim ? 1.25 : 0, t, .15); }
  atualizar(m, kmh, ativo) { if (!this.ligado || !this.no) return; if (m.id !== this.id) this.usar(m.id); if (this.igni) { if (this.ctx.currentTime > this.igni.fim) this.igni = null; else if (!ativo || !m.parte) this.parar(); } const mudo = m.parte > 0 && (this.igni || m.parte < .3); this.no.port.postMessage({ rpm: m.rpm, carga: m.carga, corte: m.corte, ativo: ativo && !mudo, pops: m.pops.length ? m.pops.map((p) => [...p]) : null }); this.vento.gain.setTargetAtTime(ativo ? Math.min(.16, kmh / 1500) : 0, this.ctx.currentTime, .2); }
}
