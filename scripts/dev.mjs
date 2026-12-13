import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

// Never let a machine-level production marker enable the vault in the dev server.
process.env.PAINEL_EXECUTION_MODE = 'development';

const processes = [
  spawn(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'server', '--watch'], { stdio: 'inherit' }),
  spawn(process.execPath, ['--watch', 'dist/server/src/main.js', '--dev'], { stdio: 'inherit' }),
];
if (existsSync('web/package.json')) {
  processes.push(spawn(process.execPath, [process.env.npm_execpath, 'run', 'dev', '-w', 'web'], { stdio: 'inherit' }));
}
function stop(code) {
  for (const child of processes) child.kill();
  process.exitCode = code;
}
for (const child of processes) child.on('exit', code => stop(process.exitCode ?? code ?? 0));
process.on('SIGINT', () => stop(0));
