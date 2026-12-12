// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import PeFechar from "./PeFechar.jsx";
import { U, avisoDeRenomear, nomeDaRua, nomeDoBairro } from "./comum.js";
import { acao, useFazer } from "./dados.js";

const NADA_APAGADO = "Nada é apagado: vídeos, agenda e memória continuam como estão.";
// a confirmação de guardar como dado puro: a placa da rua ("Tirar do mapa") abre a janela já nela, com o foco nos botões
const confirmaGuardar = r => ({ titulo: "Tirar do mapa (guardar rua)", texto: `A rua "${r.nome}" some do mapa e fica em Ruas guardadas; dá para trazer de volta.`, guardar: r });

// janela "Ruas": nova rua, renomear, guardar e trazer de volta, registrar no Oráculo, bairros.
// Tudo o que parece destrutivo passa por uma janela de confirmação (nunca a caixa pronta do navegador).
export default function Ruas({ dados, guardar, recarregar, aoFechar, aoVerRua }) {
  const avisar = useAvisar();
  const { ocupado, erro, fazer: fazerBase } = useFazer(recarregar);
  const [feito, setFeito] = useState(""); // a última ação que deu certo, fixa na janela até a próxima ação

  const [nome, setNome] = useState("");
  const [edicao, setEdicao] = useState(null); // { id, texto, registrar }
  const [bairros, setBairros] = useState({}); // id -> texto em edição
  const [novoBairro, setNovoBairro] = useState({}); // bairro antigo -> texto novo
  const [pendente, setPendente] = useState(() => (guardar ? confirmaGuardar(guardar) : null)); // { titulo, texto, nomes, rodar | guardar }
  const [avisos, setAvisos] = useState([]);
  const [relatorio, setRelatorio] = useState(null); // resultado de "registrar todas"
  // outra ação do dono limpa os avisos e a confirmação da anterior
  const fazer = passo => { setAvisos([]); setRelatorio(null); setFeito(""); return fazerBase(passo); };
  const dizer = texto => { avisar(texto); setFeito(texto); };

  const ruas = dados.ruas || [];
  const guardadas = dados.guardadas || [];
  const semRegistro = ruas.filter(r => r.sem_registro);
  const nomesDeBairro = [...new Set(ruas.map(r => (r.bairro || "").trim()).filter(Boolean))];
  const valor = r => bairros[r.id] ?? r.bairro ?? "";
  const rua = (corpo, ok) => fazer(async () => { const r = await acao("rua", corpo); if (ok) dizer(ok); return r; });

  const criar = ev => {
    ev.preventDefault();
    // o nome só some se deu certo (fazer() engole o erro); os avisos do servidor (Oráculo ausente, nota não criada) ficam à vista
    fazer(async () => {
      const r = await acao("rua", { acao: "criar", nome: nome.trim() });
      dizer("Rua criada.");
      setAvisos(r.avisos || []);
      setNome("");
    });
  };
  const renomear = ev => {
    ev.preventDefault();
    const { id, texto, registrar } = edicao;
    fazer(async () => {
      let alvo = id;
      if (registrar) alvo = (await acao("rua", { acao: "registrar", id })).rua.id;
      const r = await acao("rua", { acao: "renomear", id: alvo, nome: texto.trim() });
      setAvisos((r.avisos || []).map(avisoDeRenomear));
      setEdicao(null);
      dizer("Rua renomeada.");
    });
  };
  const pedir = (titulo, texto, rodar, nomes) => setPendente({ titulo, texto, nomes, rodar });
  const confirmar = () => {
    const p = pendente;
    setPendente(null);
    if (p.guardar) fazer(async () => { await acao("rua", { acao: "guardar", id: p.guardar.id }); dizer("Rua guardada: saiu do mapa."); if (guardar) aoFechar(); });
    else p.rodar();
  };
  const pedirGuardar = r => setPendente(confirmaGuardar(r));

  if (pendente) {
    return (
      <Janela titulo={pendente.titulo} aoFechar={() => setPendente(null)}
        pe={<><button type="button" className="bt" onClick={confirmar}>Confirmar</button><button type="button" className="bt bt-fantasma" onClick={() => setPendente(null)}>Cancelar</button></>}>
        <p>{pendente.texto}</p>
        {pendente.nomes && <ul>{pendente.nomes.map(n => <li key={n}>{n}</li>)}</ul>}
        <p className="texto-p">{NADA_APAGADO}</p>
      </Janela>
    );
  }

  return (
    <Janela titulo="Ruas" aoFechar={aoFechar} pe={<PeFechar aoFechar={aoFechar} />}>
      <div className="ci-ruas">
        {erro && <p className="ci-faixa ci-faixa-aviso" role="alert">{erro}</p>}
        {feito && <p className="ci-faixa ci-faixa-ok" role="status">{feito}</p>}
        {avisos.length > 0 && (
          <div className="ci-faixa ci-faixa-aviso" role="status">
            <ul>{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
            <button type="button" className="bt bt-pequeno" onClick={() => setAvisos([])}>Fechar o aviso</button>
          </div>
        )}
        {relatorio && (
          <div className="ci-faixa" role="status">
            <span>Registradas no Oráculo: {relatorio.registradas.length}.{relatorio.falhas.length > 0 && ` Falharam: ${relatorio.falhas.map(f => `${f.nome} (${f.texto})`).join("; ")}.`}</span>
            <button type="button" className="bt bt-pequeno" onClick={() => setRelatorio(null)}>Fechar o aviso</button>
          </div>
        )}

        <form className="ci-form" onSubmit={criar} data-fn="ci_novo_canal">
          <h3>Novo canal: nova rua</h3>
          <label htmlFor="ci-nome-rua" className="texto-p">Nome da rua ({nome.length}/60)</label>
          <div className="ci-linha">
            <input id="ci-nome-rua" className="campo" value={nome} maxLength={60} onChange={ev => setNome(ev.target.value)} />
            {/* pedido de 04/12 (noite): um botão que diga "Confirmar", porque só o Enter não se vê (ci_confirmar_nova_rua) */}
            <button type="submit" className="bt bt-principal" data-fn="ci_confirmar_nova_rua" disabled={ocupado || !nome.trim()} aria-label="Confirmar: criar a rua">Confirmar</button>
            {!nome.trim() && <span className="texto-p ci-nota-botao">escreva o nome da rua e confirme</span>}
          </div>
        </form>

        {semRegistro.length > 0 && (
          <div data-fn="ci_rua_sem_registro">
            <p className="texto-p">{semRegistro.length === 1 ? "1 rua só existe nos vídeos" : `${semRegistro.length} ruas só existem nos vídeos`}: o Oráculo ainda não tem o canal.</p>
            <button type="button" className="bt" disabled={ocupado}
              onClick={() => pedir("Registrar todas as ruas no Oráculo", "Vai criar no Oráculo um canal com o mesmo nome para cada rua abaixo.",
                () => fazer(async () => { setRelatorio(await acao("rua", { acao: "registrar_todas", confirmar: true })); }), semRegistro.map(r => r.nome))}>
              Registrar todas as ruas no Oráculo
            </button>
          </div>
        )}

        <h3>Ruas</h3>
        <p className="texto-p">Bairro é só um agrupamento: na Lista do Reinado, as ruas com o mesmo bairro ficam juntas.</p>
        {ruas.length === 0 && <p className="texto-p">Nenhuma rua ainda.</p>}
        <ul className="ci-lista-ruas">
          {ruas.map(r => {
            const edit = edicao && edicao.id === r.id;
            const quem = nomeDaRua(r.nome);
            return (
              <li key={r.id} className="ci-item-rua">
                <div className="ci-linha">
                  <strong>{r.nome}</strong>
                  {r.sem_registro && <span className="ci-etiqueta">Só existe nos vídeos</span>}
                  {r.orfa && <span className="ci-etiqueta">Rua órfã</span>}
                  {r.fase === "paused" && <span className="ci-etiqueta">Em pausa</span>}
                </div>
                {edit ? (
                  <form className="ci-linha" onSubmit={renomear}>
                    <label className="texto-p" htmlFor="ci-renomear">Novo nome</label>
                    <input id="ci-renomear" className="campo" value={edicao.texto} maxLength={60} onChange={ev => setEdicao({ ...edicao, texto: ev.target.value })} />
                    <button type="submit" className="bt bt-pequeno" disabled={ocupado || !edicao.texto.trim()}>Salvar nome</button>
                    <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setEdicao(null)}>Cancelar</button>
                  </form>
                ) : (
                  <div className="ci-linha">
                    {r.sem_registro ? (
                      <>
                        <button type="button" className="bt bt-pequeno" disabled={ocupado} aria-label={`Registrar no Oráculo: ${quem}`}
                          onClick={() => pedir("Registrar no Oráculo", `Vai criar no Oráculo o canal "${r.nome}".`, () => rua({ acao: "registrar", id: r.id }, "Rua registrada no Oráculo."))}>Registrar no Oráculo</button>
                        <button type="button" className="bt bt-pequeno" disabled={ocupado} aria-label={`Registrar e renomear: ${quem}`}
                          onClick={() => setEdicao({ id: r.id, texto: r.nome, registrar: true })}>Registrar e renomear</button>
                      </>
                    ) : (
                      <button type="button" className="bt bt-pequeno" data-fn="ci_renomear_rua" disabled={ocupado} aria-label={`Renomear rua: ${r.nome}`}
                        onClick={() => setEdicao({ id: r.id, texto: r.nome, registrar: false })}>Renomear rua</button>
                    )}
                    <button type="button" className="bt bt-pequeno" data-fn="ci_guardar_rua" disabled={ocupado} aria-label={`Guardar rua: ${r.nome}`}
                      onClick={() => pedirGuardar(r)}>Guardar rua</button>
                    <span className="texto-p ci-nota-botao">tira do mapa; nada é apagado e dá para trazer de volta</span>
                    {r.origem === "oraculo" && !r.orfa && (
                      <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/oraculo/ficha?canal=" + U(r.id))} data-fn="ci_apagar_canal_caminho"
                        aria-label={`Apagar o canal de vez, no Oráculo: ${r.nome}`}>Apagar o canal de vez</a>
                    )}
                    {r.origem === "oraculo" && !r.orfa && <span className="texto-p ci-nota-botao">abre o canal no Oráculo, que pede confirmação; os vídeos ficam</span>}
                    <button type="button" className="bt bt-pequeno bt-fantasma" aria-label={`Ver conteúdos: ${quem}`} onClick={() => aoVerRua(r)}>Ver conteúdos</button>
                  </div>
                )}
                <form className="ci-linha" onSubmit={ev => { ev.preventDefault(); rua({ acao: "bairro", id: r.id, bairro: valor(r).trim() }, "Bairro salvo."); }}>
                  <label className="texto-p" htmlFor={`ci-bairro-${r.id}`}>Bairro</label>
                  <input id={`ci-bairro-${r.id}`} className="campo" value={valor(r)} maxLength={40} onChange={ev => setBairros({ ...bairros, [r.id]: ev.target.value })} />
                  <button type="submit" className="bt bt-pequeno" disabled={ocupado || valor(r).trim() === (r.bairro || "").trim()}
                    aria-label={`${r.bairro && !valor(r).trim() ? "Tirar do bairro" : "Salvar bairro"}: ${quem}`}>
                    {r.bairro && !valor(r).trim() ? "Tirar do bairro" : "Salvar bairro"}
                  </button>
                  {valor(r).trim() === (r.bairro || "").trim() && <span className="texto-p ci-nota-botao">{valor(r).trim() ? "mude o nome para salvar" : "escreva o bairro para salvar"}</span>}
                </form>
              </li>
            );
          })}
        </ul>

        {nomesDeBairro.length > 0 && (
          <section data-fn="ci_bairros">
            <h3>Bairros</h3>
            <ul className="ci-lista-ruas">
              {nomesDeBairro.map(b => (
                <li key={b}>
                  <form className="ci-linha" onSubmit={ev => { ev.preventDefault(); rua({ acao: "renomear_bairro", de: b, para: (novoBairro[b] ?? b).trim() }, "Bairro renomeado."); }}>
                    <label className="texto-p" htmlFor={`ci-nb-${b}`}>{nomeDoBairro(b)}</label>
                    <input id={`ci-nb-${b}`} className="campo" value={novoBairro[b] ?? b} maxLength={40} onChange={ev => setNovoBairro({ ...novoBairro, [b]: ev.target.value })} />
                    <button type="submit" className="bt bt-pequeno" disabled={ocupado} aria-label={`Renomear bairro ${b}`}>Renomear bairro</button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section data-fn="ci_trazer_rua">
          <h3>Ruas guardadas</h3>
          {guardadas.length === 0 ? <p className="texto-p">Nenhuma rua guardada.</p> : (
            <ul className="ci-lista-ruas">{guardadas.map(g => (
              <li key={g.id} className="ci-linha">
                <span>{g.nome} <span className="texto-p">(guardada em {g.arquivado_em || "data não informada"})</span></span>
                <button type="button" className="bt bt-pequeno" disabled={ocupado} aria-label={`Trazer de volta: ${nomeDaRua(g.nome)}`}
                  onClick={() => rua({ acao: "trazer", id: g.id }, "Rua de volta no mapa.")}>Trazer de volta</button>
              </li>
            ))}</ul>
          )}
        </section>
      </div>
    </Janela>
  );
}
