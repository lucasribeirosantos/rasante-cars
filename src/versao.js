import { DefaultLoadingManager } from 'three';
/* Todo arquivo de public/ é pedido com a versão do conteúdo (?v=…, calculada em vite.config.js). */
export const url = (u) => (u.startsWith('/') && !u.includes('?') ? `${u}?v=${import.meta.env.VITE_V}` : u);
DefaultLoadingManager.setURLModifier(url);
