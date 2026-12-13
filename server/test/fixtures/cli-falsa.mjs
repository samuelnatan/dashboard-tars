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
  if (modo === 'agy-grande-utf8') {
    const bloco = 'x'.repeat(4096);
    for (let i = 0; i < 320; i++) {
      process.stdout.write(`${JSON.stringify({ event: 'progress', step: i, data: bloco })}\n`);
    }
    process.stdout.write('linha-nao-json-no-meio\n');
    const linhaFinal = Buffer.from(`${JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'ação, coração, 🚀 — fim' } })}\n`, 'utf8');
    // Parte exatamente no meio de caracteres UTF-8 multibyte (ex.: "ç" / "ã" / "🚀")
    const corte1 = linhaFinal.indexOf(0xc3) + 1;
    const corte2 = linhaFinal.indexOf(0xf0) + 2;
    process.stdout.write(linhaFinal.subarray(0, corte1));
    process.stdout.write(linhaFinal.subarray(corte1, corte2));
    process.stdout.write(linhaFinal.subarray(corte2));
    return;
  }
  if (modo === 'agy-falha-detalhe') {
    process.stdout.write(`${JSON.stringify({ event: 'progress', msg: 'iniciando' })}\n`);
    process.stdout.write(`${JSON.stringify({ event: 'result', result: { status: 'FAILED', error: 'quota exceeded on upstream' } })}\n`);
    return;
  }
  if (modo === 'agy-falha-semlogin') {
    process.stdout.write(`${JSON.stringify({ event: 'result', result: { status: 'FAILED', error: 'Authentication failed: session expired' } })}\n`);
    return;
  }
  if (modo === 'agy-stderr-semlogin-stdout-longo') {
    process.stderr.write('Error: not logged in. Please log in.\n');
    for (let i = 0; i < 30; i++) {
      process.stdout.write(`${JSON.stringify({ event: 'progress', msg: 'p'.repeat(200) })}\n`);
    }
    process.exit(1);
  }
  if (modo === 'agy-multiplos-result') {
    process.stdout.write(`${JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'primeiro' } })}\n`);
    process.stdout.write(`${JSON.stringify({ event: 'result', result: { status: 'FAILED', error: 'segundo falhou' } })}\n`);
    return;
  }
  if (modo === 'segura') { const t = setInterval(() => { if (existsSync(sentinela)) { clearInterval(t); process.stdout.write('feito depois de liberada\n'); } }, 20); return; }
  if (modo === 'lento') { setTimeout(() => process.stdout.write('tarde demais'), 30_000); return; }
  process.stdout.write(`feito: ${entrada.split('\n')[0]}\n`);
});
