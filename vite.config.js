import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
/* Versão dos arquivos de public/: entra na URL de cada modelo, som e textura. Quando algum muda,
   o endereço muda junto e o navegador não reaproveita a cópia antiga. */
const soma = createHash('sha1'), ler = (d) => readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).forEach((f) => { const p = join(d, f.name); if (f.isDirectory()) ler(p); else soma.update(f.name).update(readFileSync(p)); });
ler(join(import.meta.dirname, 'public'));
process.env.VITE_V = soma.digest('hex').slice(0, 8);
export default {};
