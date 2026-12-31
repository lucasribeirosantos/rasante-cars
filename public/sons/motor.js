/* Motor em tempo real. Cada carro tem um banco de laços gravados, um por faixa de giro, todos na mesma fase
   do virabrequim. Aqui uma única fase percorre os dois laços vizinhos do giro atual, então a rotação sobe e
   desce sem emenda nem troca de tom. Carga do acelerador muda volume, brilho e saturação do escapamento. */
const cub = (d, i, f) => { const p = d[i - 1], a = d[i], b = d[i + 1], c = d[i + 2]; return a + .5 * f * (b - p + f * (2 * p - 5 * a + 4 * b - c + f * (3 * (a - b) + c - p))); };
let PCM = null, LUG = [], FORTES = 0, ultimo = -1;
class Voz {
  constructor(m) { Object.assign(this, m); this.ciclo = Math.random() * 16 * 4; this.rpm = this.alvo = m.rpm; this.carga = 0; this.cargaA = 0; this.ganho = 0; this.sai = false; this.ruido = 1; this.turbo = 0; this.lp = this.lp2 = this.hp = this.hx = this.b1 = this.b2 = 0; this.fT = 0; this.est = []; this.n1 = this.n2 = this.n3 = 0; this.sopro = 0; this.corta = 0; this.vag = 0; this.vagA = 0; }
  amostra(rpm) { const b = this.bancos; let i = 0; while (i < b.length - 2 && rpm > b[i + 1][3]) i++; const A = b[i], B = b[i + 1], rho = B[4]; let x = Math.log(rpm / A[3]) / Math.log(B[3] / A[3]); x = Math.min(1, Math.max(0, (x - .5) / (.35 + .65 * rho) + .5)); x = x * x * (3 - 2 * x);
    let s = 0; if (x < 1) { const u = this.ciclo % A[2] / A[2] * A[1] + A[0], k = Math.floor(u); s += cub(this.pcm, k, u - k) * (1 - x); } if (x > 0) { const u = this.ciclo % B[2] / B[2] * B[1] + B[0], k = Math.floor(u); s += cub(this.pcm, k, u - k) * x; }
    return s / Math.sqrt((1 - x) * (1 - x) + x * x + 2 * rho * x * (1 - x)); }
  soma(L, R, n, ativo) { const sr = sampleRate, kR = 1 - Math.exp(-1 / (.03 * sr)), kC = 1 - Math.exp(-1 / (.045 * sr)), kG = 1 - Math.exp(-1 / (.07 * sr)), kB = 1 - Math.exp(-6.2832 * 1700 / sr), vol = this.vol || 1, alvoG = this.sai || !ativo ? 0 : 1, T = this.tubo || 0;
    if (Math.random() < .06) this.vagA = (Math.random() - .5) * .009;
    if (this.cargaAnt > .5 && this.cargaA < .15 && T && this.turbo > .35) this.sopro = this.turbo; this.cargaAnt = this.cargaA;
    for (let i = 0; i < n; i++) {
      this.vag += (this.vagA - this.vag) * .0004; this.alvoS = (this.alvoS ?? this.alvo) + (this.alvo - (this.alvoS ?? this.alvo)) * kR; this.rpm += (this.alvoS - this.rpm) * kR; this.carga += (this.cargaA - this.carga) * kC; this.ganho += (alvoG - this.ganho) * kG;
      const rpm = this.rpm * (1 + this.vag * (this.rpm < this.lenta * 1.5 ? 1 : .35)), g = this.rpm / this.red, c = this.carga; this.ciclo += rpm / 120 / sr; if (this.ciclo > 46080) this.ciclo -= 46080;
      let s = this.amostra(rpm) || 0; if (this.agudo) { this.b1 += (s - this.b1) * kB; this.b2 += (this.b1 - this.b2) * kB; s = this.b2 + (s - this.b2) * this.agudo; } const w = Math.random() * 2 - 1, fase = this.ciclo * this.cil % 1;
      // encorpa o grave que o microfone das gravações não pegou
      const ph = this.ciclo * 2 * Math.PI; s += (Math.sin(ph * this.cil) * .055 + Math.sin(ph * this.cil / 2) * .07) * (.35 + .65 * c) * Math.min(1, 1.5 - g);
      // acelerador aberto satura; fechado abafa
      const dr = 1 + c * (1.1 + g); s = Math.tanh(s * dr * 1.5) / Math.pow(dr, .72) / 1.5;
      const fc = 3200 + 3000 * g + c * 12500, a = 1 - Math.exp(-6.2832 * Math.min(fc, sr * .42) / sr); this.lp += (s - this.lp) * a; s = this.lp;
      // admissão: ruído grave que pulsa com as explosões
      this.n1 += (w - this.n1) * .09; this.n2 += (this.n1 - this.n2) * .02; s += (this.n1 - this.n2) * .05 * (this.ar ?? 1) * c * g * (1 - .6 * fase);
      // turbina e alívio
      if (T) { const alvoT = c * Math.min(1, Math.max(0, (g - .22) * 2.1)); this.turbo += (alvoT - this.turbo) * (alvoT > this.turbo ? 3.2 : 9) / sr; this.fT += (2600 + 6800 * this.turbo) / sr; if (this.fT > 1) this.fT -= 1; s += Math.sin(this.fT * 6.2832) * .0018 * T * this.turbo * this.turbo; this.sopro *= 1 - 5.5 / sr; this.n3 += (w - this.n3) * .3; s += (this.n3 - this.n1) * .04 * T * this.sopro; }
      // estouros no escape: gravações reais; a hora e a força vêm da troca de marcha e do alívio do pedal
      let st = 0; for (let k = this.est.length - 1; k >= 0; k--) { const e = this.est[k]; if (e.sai && (e.d > 0 || (e.g -= .0004) <= 0)) { this.est.splice(k, 1); continue; } if (e.d > 0) { e.d--; continue; } const q = e.p | 0; if (q >= e.n - 1) { this.est.splice(k, 1); continue; } const a = PCM[e.i + q]; st += (a + (PCM[e.i + q + 1] - a) * (e.p - q)) * e.f * e.g; e.p += e.v; }
      // corte de giro
      this.corta += ((this.corte ? 1 : 0) - this.corta) * .004; s *= 1 - .72 * this.corta;
      s *= vol * this.ganho * (.36 + .3 * Math.min(1, g * 1.3) + .42 * c); s = s * (1 - .35 * Math.min(1, Math.abs(st))) + Math.tanh(st * 1.15) * .78 * this.ganho; L[i] += s; if (R !== L) R[i] += s;
    }
    return !(this.sai && this.ganho < .001); }
}
class Motor extends AudioWorkletProcessor {
  constructor() { super(); this.vozes = []; this.ativo = false; this.port.onmessage = ({ data: d }) => { if (d.estouros) { PCM = d.estouros.pcm; LUG = d.estouros.lugares; FORTES = d.estouros.fortes; } else if (d.banco) { this.vozes.forEach((v) => (v.sai = true)); this.vozes.push(new Voz(d.banco)); } else if (d.cala) this.vozes.forEach((v) => (v.sai = true)); else { const v = this.vozes.at(-1); this.ativo = d.ativo; if (v && !v.sai) { v.alvo = Math.max(300, d.rpm); v.cargaA = d.carga; v.corte = d.corte; if (PCM) d.pops?.forEach(([f, t, i]) => { if (i === -1) { v.est.forEach((e) => (e.sai = 1)); return; } if (v.est.length > 6) return; let k; if (i) k = FORTES + i - 1; else { do k = Math.random() * FORTES | 0; while (k === ultimo); ultimo = k; } v.est.push({ f: i ? f : .3 + .55 * f, d: t * sampleRate | 0, i: LUG[k][0], n: LUG[k][1], p: 0, v: (v.voz || 1) * (.97 + Math.random() * .06), g: 1 }); }); } } }; }
  process(_, [o]) { const L = o[0], R = o[1] || L; for (let i = this.vozes.length - 1; i >= 0; i--) if (!this.vozes[i].soma(L, R, L.length, this.ativo)) this.vozes.splice(i, 1); return true; }
}
registerProcessor('motor', Motor);
