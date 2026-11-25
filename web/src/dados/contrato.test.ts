/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Enquanto web/src/dados/contrato.ts for uma cópia, ela não pode divergir de shared/contrato.ts.
const original = resolve(__dirname, '../../../shared/contrato.ts');
const copia = resolve(__dirname, './contrato.ts');
const semComentarioInicial = (s: string) => s.replace(/^\/\*\*[\s\S]*?\*\/\s*/, '').replace(/\r\n/g, '\n').trim();

describe.skipIf(!existsSync(original))('contrato', () => {
  it('a cópia do web é igual a shared/contrato.ts', () => {
    const c = readFileSync(copia, 'utf8');
    if (c.includes("from '../../../shared/contrato'")) return; // já importa o original
    expect(semComentarioInicial(c)).toBe(semComentarioInicial(readFileSync(original, 'utf8')));
  });
});
