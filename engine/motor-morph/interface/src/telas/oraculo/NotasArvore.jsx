// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ChevronDown, ChevronRight, FileText, Folder, Image as Imagem, Paperclip, Trash2, Zap } from "lucide-react";
import SegundoToque from "./SegundoToque.jsx";
import { enderecoAnexo } from "./dados.js";
import { ancestors, isImage, NOTE_TYPES, parentPath } from "./nucleo.js";

const comparar = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

// mesma montagem do notesTree do antigo: pastas do canal, notas e anexos; com busca, só o que casa e tudo aberto
function montar(canal, anexos, q) {
  const entradas = [...canal.notes, ...anexos].filter(e => !q || e.path.toLocaleLowerCase("pt-BR").includes(q));
  const raiz = { pastas: new Map(), arquivos: [], conta: 0 };
  const pasta = caminho => {
    let nivel = raiz;
    for (const parte of ancestors(caminho)) {
      const nome = parte.split("/").at(-1);
      if (!nivel.pastas.has(nome)) nivel.pastas.set(nome, { nome, caminho: parte, pastas: new Map(), arquivos: [], conta: 0 });
      nivel = nivel.pastas.get(nome);
    }
    return nivel;
  };
  if (!q) canal.folders.forEach(p => pasta(p));
  for (const e of entradas) pasta(parentPath(e.path)).arquivos.push(e);
  const contar = no => {
    no.conta = no.arquivos.length + [...no.pastas.values()].reduce((s, p) => s + contar(p), 0);
    return no.conta;
  };
  contar(raiz);
  return raiz;
}

export default function NotasArvore({ canal, anexos, busca, abertas, aberta, aoAlternar, aoAbrirNota, aoAbrirAnexo, aoApagarPasta }) {
  const q = busca.trim().toLocaleLowerCase("pt-BR");
  const raiz = montar(canal, anexos, q);

  const arquivo = e => {
    const anexo = "bytes" in e;
    const nome = e.title ?? e.name;
    if (anexo && !isImage(e.path)) {
      return (
        <li key={e.id}>
          <a className="on-linha" href={enderecoAnexo(e)} download={e.name} title={"Anexo · " + e.path + " (baixar)"}>
            <Paperclip className="ico ico-p" aria-hidden="true" /><span className="reticencias">{nome}</span>
          </a>
        </li>
      );
    }
    const ativo = !anexo && e.id === aberta;
    const Ico = anexo ? Imagem : e.type === "quick" ? Zap : FileText;
    return (
      <li key={e.id}>
        <button type="button" className={"on-linha" + (ativo ? " ativo" : "")} data-nota={anexo ? undefined : e.id}
          aria-current={ativo ? "true" : undefined} title={(anexo ? "Imagem" : NOTE_TYPES[e.type] || "Nota") + " · " + e.path}
          onClick={() => (anexo ? aoAbrirAnexo(e) : aoAbrirNota(e.id))}>
          <Ico className="ico ico-p" aria-hidden="true" /><span className="reticencias">{nome}</span>
        </button>
      </li>
    );
  };

  const ramo = (no, topo = false) => {
    const pastas = [...no.pastas.values()];
    if (!topo) pastas.sort((a, b) => comparar.compare(a.nome, b.nome));
    const arquivos = [...no.arquivos].sort((a, b) => comparar.compare(a.title ?? a.name, b.title ?? b.name));
    return [
      ...pastas.map(p => {
        const aberto = Boolean(q) || abertas.has(p.caminho);
        const filhos = aberto ? ramo(p) : [];
        return (
          <li key={"pasta:" + p.caminho} className="on-pasta">
            <div className="on-pasta-cab">
              <button type="button" className="on-linha" aria-expanded={aberto} onClick={() => aoAlternar(p.caminho)}>
                {aberto ? <ChevronDown className="ico ico-p" aria-hidden="true" /> : <ChevronRight className="ico ico-p" aria-hidden="true" />}
                <Folder className="ico ico-p" aria-hidden="true" /><span className="reticencias">{p.nome}</span>
                <small className="on-qtd">{p.conta}</small>
              </button>
              {!p.conta && !q && (
                <SegundoToque className="bt bt-fantasma bt-icone bt-pequeno on-lixo" rotuloAria={"Apagar a pasta " + p.nome}
                  aviso={`Apagar a pasta “${p.caminho}”? Ela está vazia.`} aoConfirmar={() => aoApagarPasta(p.caminho)} data-fn="oraculo_apagar_pasta">
                  <Trash2 className="ico ico-p" aria-hidden="true" />
                </SegundoToque>
              )}
            </div>
            {aberto && (
              <ul className="on-filhos">
                {filhos.length ? filhos : <li className="on-vazio-pasta">Pasta vazia</li>}
              </ul>
            )}
          </li>
        );
      }),
      ...arquivos.map(e => arquivo(e)),
    ];
  };

  const itens = ramo(raiz, true);
  if (!itens.length) {
    return <p className="texto-p on-arvore-vazia">{q ? "Nenhum arquivo encontrado." : "Nenhuma pasta ou nota ainda."}</p>;
  }
  return <ul className="on-arvore-lista">{itens}</ul>;
}
