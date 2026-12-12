// CLI de IA falsa para os testes do Standalone: lê o pedido da entrada padrão e age conforme o modo (primeiro argumento).
const modo = process.argv[2];
let entrada = '';
process.stdin.on('data', d => { entrada += d; });
process.stdin.on('end', () => {
  if (modo === 'semlogin') { process.stderr.write('Error: not logged in. Please log in.\n'); process.exit(1); }
  if (modo === 'erro') { process.stderr.write('falha qualquer\n'); process.exit(2); }
  if (modo === 'ambiente') { process.stdout.write(JSON.stringify(Object.keys(process.env))); return; }
  if (modo === 'medio') { setTimeout(() => process.stdout.write('feito devagar\n'), 2000); return; }
  if (modo === 'lento') { setTimeout(() => process.stdout.write('tarde demais'), 30_000); return; }
  process.stdout.write(`feito: ${entrada.split('\n')[0]}\n`);
});
