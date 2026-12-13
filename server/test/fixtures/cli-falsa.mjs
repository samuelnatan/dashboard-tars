// CLI de IA falsa para os testes do Standalone: lê o pedido da entrada padrão e age conforme o modo (primeiro argumento).
import { existsSync } from 'node:fs';
// `segura:<arquivo>` fica rodando até o arquivo existir: o teste libera a CLI por condição, sem depender de tempo.
const [modo, sentinela] = String(process.argv[2]).split(/:(.*)/s);
let entrada = '';
process.stdin.on('data', d => { entrada += d; });
process.stdin.on('end', () => {
  if (modo === 'semlogin') { process.stderr.write('Error: not logged in. Please log in.\n'); process.exit(1); }
  if (modo === 'erro') { process.stderr.write('falha qualquer\n'); process.exit(2); }
  if (modo === 'ambiente') { process.stdout.write(JSON.stringify(Object.keys(process.env))); return; }
  if (modo === 'agy-stream-json') {
    const evento = JSON.parse(entrada.trim());
    process.stdout.write(`${JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: `feito: ${evento.message.content}` } })}\n`);
    return;
  }
  if (modo === 'agy-sem-sucesso') {
    process.stdout.write(`${JSON.stringify({ event: 'result', result: { status: 'FAILED', response: '' } })}\n`);
    return;
  }
  if (modo === 'segura') { const t = setInterval(() => { if (existsSync(sentinela)) { clearInterval(t); process.stdout.write('feito depois de liberada\n'); } }, 20); return; }
  if (modo === 'lento') { setTimeout(() => process.stdout.write('tarde demais'), 30_000); return; }
  process.stdout.write(`feito: ${entrada.split('\n')[0]}\n`);
});
