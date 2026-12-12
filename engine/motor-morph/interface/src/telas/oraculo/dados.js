// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api.js";

export const U = encodeURIComponent;
const CHAVE_CANAL = "motor_morph.oraculo.canal";
const lembrado = () => { try { return localStorage.getItem(CHAVE_CANAL) || ""; } catch { return ""; } };

// ---- servidor (motor_morph/nucleo/servidor/rotas_oraculo.py). Os dados do Oráculo moram em disco, na pasta de dados do MOTOR MORPH;
// cada registro tem o formato do Oráculo (nucleo.js): canal = { id, name, platform, color, stage, posts, notes, folders,
// briefing, logins, createdAt, revision }. O servidor só grava quem leu a revisão mais nova. ----
export const lerCanais = () => api("/api/oraculo/canais").then(r => r.canais || []);
export const gravarCanal = registro => api("/api/oraculo/gravar", { area: "channels", registro }).then(r => r.registro);
export const adicionarCanais = canais => api("/api/oraculo/canais/adicionar", { canais }).then(r => r.canais || []);
export const apagarCanal = id => api(`/api/oraculo/canais/${U(id)}/apagar`, {});

// anexos (prints e arquivos de um vault): a lista traz { id, channelId, path, name, mime, bytes, createdAt }
export const lerAnexos = canal => api(`/api/oraculo/anexos/${U(canal)}`).then(r => r.anexos || []);
// endereço do arquivo: imagem (png, jpg, gif, webp, bmp) abre direto num <img>; os outros tipos o navegador baixa
export const enderecoAnexo = a => `/api/oraculo/anexo/${U(a.channelId)}/${U(a.id)}`;
export const TETO_ANEXO = 15 * 2 ** 20;

const emBase64 = arquivo => new Promise((ok, falha) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result).split(",")[1] || "");
  leitor.onerror = () => falha(new Error("Não consegui ler o arquivo " + (arquivo.name || "")));
  leitor.readAsDataURL(arquivo);
});
// meta: { id, channelId, path, name, mime, createdAt }; arquivo: File ou Blob de até 15 MB. Devolve o anexo gravado.
export async function enviarAnexo(meta, arquivo) {
  if (arquivo.size > TETO_ANEXO) throw new Error(`“${meta.name}” tem mais de 15 MB e não cabe no Oráculo.`);
  return (await api("/api/oraculo/anexo", { ...meta, dados: await emBase64(arquivo) })).anexo;
}

const bytes = t => Uint8Array.from(atob(t || ""), c => c.charCodeAt(0));
// cofre antigo (cifrado com senha mestra), que só existe em canal trazido do Oráculo antigo. Serve só para "Tirar a trava":
// volta no formato que deriveKey(senha, registro.salt) e decryptAccounts(chave, registro) esperam; null = não há cofre antigo
export async function cofreAntigo(canal) {
  const r = (await api(`/api/oraculo/cofre/${U(canal)}`)).registro;
  return r ? { ...r, salt: bytes(r.salt), iv: bytes(r.iv), ciphertext: bytes(r.ciphertext) } : null;
}

// Estado das telas do Oráculo: a lista de canais (do servidor) e o canal escolhido. O escolhido é lembrado neste navegador;
// "?canal=<id>" no endereço ganha (use hrefDe("/oraculo/ficha?canal=" + U(id)) para abrir uma tela já num canal).
// salvar(registro) grava um canal novo ou mudado e devolve o registro com a revisão nova (sempre continue a partir dele);
// se outra tela mudou o canal antes, salvar lança o erro do servidor: mostre com avisar(e.message, "erro") e chame recarregar().
export function useOraculo(query) {
  const pedido = (query && query.get("canal")) || "";
  const [canais, setCanais] = useState(null);
  const [erro, setErro] = useState("");
  const [escolhido, setEscolhido] = useState(() => pedido || lembrado());
  const vivo = useRef(true);

  const recarregar = useCallback(async () => {
    try {
      const cs = await lerCanais();
      if (vivo.current) { setCanais(cs); setErro(""); }
      return cs;
    } catch (e) {
      if (vivo.current) setErro(e.message || String(e));
      return null;
    }
  }, []);
  useEffect(() => { vivo.current = true; recarregar(); return () => { vivo.current = false; }; }, [recarregar]);
  useEffect(() => { if (pedido) setEscolhido(pedido); }, [pedido]);

  const escolher = useCallback(id => {
    setEscolhido(id || "");
    try { localStorage.setItem(CHAVE_CANAL, id || ""); } catch { /* sem armazenamento: vale só nesta visita */ }
  }, []);
  const salvar = useCallback(async registro => {
    const salvo = await gravarCanal(registro);
    if (vivo.current) setCanais(cs => ((cs || []).some(c => c.id === salvo.id) ? cs.map(c => (c.id === salvo.id ? salvo : c)) : [...(cs || []), salvo]));
    return salvo;
  }, []);
  const apagar = useCallback(async id => {
    await apagarCanal(id);
    if (vivo.current) setCanais(cs => (cs || []).filter(c => c.id !== id));
  }, []);
  const importar = useCallback(async lista => {
    const novos = await adicionarCanais(lista);
    if (vivo.current) setCanais(cs => [...(cs || []), ...novos]);
    return novos;
  }, []);

  const lista = canais || [];
  return { canais: lista, carregando: canais === null && !erro, erro, recarregar, canal: lista.find(c => c.id === escolhido) || null, escolher, salvar, apagar, importar };
}
