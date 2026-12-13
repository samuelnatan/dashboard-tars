import { garantirCatalogoMotor } from './catalogo-motor.js';

/**
 * Conferência/sincronização do catálogo no executor, chamada pelo coordenador por SSH antes de aceitar amostras.
 * Uso: node catalogo-cli.js <pasta-do-programa|-> <root-de-dados> <estilo>...  → uma linha JSON; código 0 pronto, 3 pendências.
 */
const [programa, dados, ...estilos] = process.argv.slice(2);
if (!programa || !dados || !estilos.length) { console.error('uso: catalogo-cli <programa|-> <dados> <estilo>...'); process.exit(2); }
const r = garantirCatalogoMotor(programa === '-' ? null : programa, dados, estilos);
console.log(JSON.stringify(r));
process.exit(r.ok ? 0 : 3);
