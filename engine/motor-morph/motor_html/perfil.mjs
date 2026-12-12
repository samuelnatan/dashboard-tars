// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Perfil do navegador de cada gravação: fica na pasta de dados do MOTOR MORPH (cache/motor_html_perfis/<pid>), nunca na pasta
// temporária do Windows (03/12/2026: 33 perfis esquecidos somavam 675 MB no disco do Windows).
// Some quando a gravação termina, dando certo ou não; o que uma gravação morta à força deixou sai na gravação seguinte.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const apagar = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* arquivo ainda preso: sai na próxima faxina */ } };
const vivo = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

export function criarPerfil() {
  const base = path.join(process.env.MOTOR_MORPH_DADOS || fileURLToPath(new URL("..", import.meta.url)), "cache", "motor_html_perfis");
  fs.mkdirSync(base, { recursive: true });
  // faxina: pasta de gravação que já morreu (ou com o nosso número, reaproveitado pelo Windows); a de outra fila viva fica
  for (const nome of fs.readdirSync(base)) if (nome === String(process.pid) || !vivo(Number(nome))) apagar(path.join(base, nome));
  const perfil = path.join(base, String(process.pid));
  fs.mkdirSync(perfil);
  return perfil;
}

// Chamar DEPOIS de abrir o navegador: as saídas rodam na ordem em que foram registradas, e a pasta só solta os arquivos
// depois que a saída registrada por quem abriu o navegador o fecha.
export const apagarNoFim = perfil => { process.on("exit", () => apagar(perfil)); };
