import { conferirFontesDoEstilo, garantirCatalogoMotor } from './catalogo-motor.js';

/**
 * Conferência/sincronização do catálogo no executor, chamada pelo coordenador por SSH antes de aceitar amostras.
 * Uso: node catalogo-cli.js (JSON { programa, dados, estilos } pela entrada padrão) → uma linha JSON.
 */
let texto = '';
for await (const pedaco of process.stdin) texto += pedaco;
let config: { programa: string | null; dados: string; estilos: string[] };
try { config = JSON.parse(texto) as typeof config; } catch { console.error('configuração JSON inválida'); process.exit(2); }
if (typeof config.dados !== 'string' || !Array.isArray(config.estilos) || !config.estilos.length ||
    (config.programa !== null && typeof config.programa !== 'string')) { console.error('configuração incompleta'); process.exit(2); }
const r = garantirCatalogoMotor(config.programa, config.dados, config.estilos);
r.problemas.push(...conferirFontesDoEstilo(config.dados, config.estilos));
r.ok = r.problemas.length === 0;
console.log(JSON.stringify(r));
process.exit(r.ok ? 0 : 3);
