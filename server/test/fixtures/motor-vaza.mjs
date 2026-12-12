// Motor falso que falha de propósito e escreve o token, um caminho absoluto e uma variável de ambiente no stderr.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const token = JSON.parse(readFileSync(join(process.env.MOTOR_MORPH_DADOS, 'cache', 'credencial_local.json'), 'utf8')).pagina;
process.stderr.write(`falha token=${token} em C:\\Users\\alguem\\segredo\\motor.py e /home/alguem/segredo/motor.py SEGREDO_X=${process.env.SEGREDO_X}\n`);
process.exit(2);
