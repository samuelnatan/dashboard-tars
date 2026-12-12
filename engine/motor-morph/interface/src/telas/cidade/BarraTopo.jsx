// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { CircleAlert, Film, Hourglass, ShieldCheck } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { pendenciaLeitor, semArquivo } from "./comum.js";
import Janela from "../../casco/Janela.jsx";
import { acao, desenharMapa } from "./dados.js";

// Três partes da mesma conta: parte="selos" (os três contadores, na barra fina do topo), parte="mais" (a chave "um canal por vez",
// no painel Mais) e sem parte (as faixas de aviso e o botão do mapa, que ficam sempre à vista).
export default function BarraTopo({ dados, recarregar, aoChamados, aoLista, parte }) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState(null); // texto do servidor quando há produção rodando e ele pede confirmação
  const s = dados.sinal || {};
  const m = dados.mapa || {};
  const p = dados.producao || {};
  const o = dados.oraculo || {};
  const erradas = s.algo_errado || 0;
  const ligado = !!(dados.preferencias && dados.preferencias.um_canal_por_vez);
  const leitor = dados.pendencias_do_leitor || [];

  const fazer = async (corpo, rota, ok) => {
    setOcupado(true);
    try { const r = await acao(rota, corpo); if (ok) avisar(ok(r)); await recarregar(); }
    catch (e) { avisar(e.message || String(e), "erro"); }
    finally { setOcupado(false); }
  };
  const trocar = () => fazer({ um_canal_por_vez: !ligado }, "preferencias");
  const desenhar = async mesmoAssim => {
    setConfirmar(null);
    setOcupado(true);
    try {
      const r = await desenharMapa(mesmoAssim === true);
      if (r.recusado && r.precisa_confirmar) setConfirmar(r.texto);
      else if (r.recusado) avisar(r.texto, "erro");
      else avisar(r.desenhando ? "Desenhando o mapa…" : r.motivo || "O mapa já está desenhado.");
      await recarregar();
    } catch (e) { avisar(e.message || String(e), "erro"); }
    finally { setOcupado(false); }
  };

  if (parte === "selos") {
    return (
      <>
        <button type="button" className={`ci-selo ${erradas ? "ci-selo-erro" : "ci-selo-ok"}`} data-fn="ci_algo_errado" onClick={aoChamados}
          aria-label={erradas ? `Algo errado no reino: ${erradas}. Ver os chamados` : "Tudo em ordem. Ver os chamados"} title="Ver os chamados">
          {erradas ? <CircleAlert className="ico ico-p" aria-hidden="true" /> : <ShieldCheck className="ico ico-p" aria-hidden="true" />}
          {erradas ? <span><span className="ci-txt">Algo errado: </span><strong>{erradas}</strong></span> : <strong>Tudo em ordem</strong>}
        </button>
        <button type="button" className="ci-selo" onClick={aoChamados} aria-label={`Esperando você: ${s.esperando_voce ?? 0}. Ver os chamados`} title="Ver os chamados">
          <Hourglass className="ico ico-p" aria-hidden="true" /><span className="ci-txt">Esperando você: </span><strong>{s.esperando_voce ?? 0}</strong>
        </button>
        <button type="button" className="ci-selo" onClick={aoLista} aria-label={`Vídeos produzindo: ${p.videos_vivos ?? 0}. Abrir a lista`} title="Abrir a lista">
          <Film className="ico ico-p" aria-hidden="true" /><span className="ci-txt">Produzindo: </span><strong>{p.videos_vivos ?? 0}</strong>
        </button>
      </>
    );
  }
  if (parte === "mais") {
    return (
      <div className="ci-chave">
        <button type="button" role="switch" aria-checked={ligado} className="ci-interruptor" disabled={ocupado} onClick={trocar} data-fn="ci_canal_por_vez">
          <span className="ci-bolinha" aria-hidden="true" />
          <span>{ligado ? "Um canal por vez: ligado" : "Um canal por vez: desligado. Vários canais podem produzir juntos"}</span>
        </button>
        <span className="texto-p">Só avisa na tela do Reinado. Não segura nem enfileira nenhum vídeo.</span>
      </div>
    );
  }
  return (
    <>
      {ligado && p.aviso_canal_por_vez && <p className="ci-faixa ci-faixa-aviso" role="status">{p.aviso_canal_por_vez}</p>}
      {o.disponivel === false && (
        <p className="ci-faixa ci-faixa-aviso" role="status">O Oráculo não pôde ser lido ({semArquivo(o.erro) || "motivo não informado"}). As ruas abaixo vêm só dos vídeos e do Reinado.</p>
      )}
      {leitor.length > 0 && (
        <details className="ci-faixa ci-faixa-aviso">
          <summary>{leitor.length === 1 ? "1 item não pôde ser lido" : `${leitor.length} itens não puderam ser lidos`}</summary>
          <ul>{leitor.map((x, i) => { const p = pendenciaLeitor(x, dados.ruas); return <li key={i}>{p.texto}{p.nome && <small className="texto-p"> ({p.nome})</small>}</li>; })}</ul>
        </details>
      )}
      {m.desenhando
        ? <p className="ci-faixa" role="status">Desenhando o mapa, pode levar até 1 minuto.</p>
        : (m.erro || ((dados.ruas || []).length > 0 && (!m.existe || m.desatualizado))) && (
          <div className="ci-faixa ci-faixa-mapa" role="status">
            <span>
              {m.erro ? `O desenho do mapa falhou: ${m.erro}`
                : !m.existe ? "O mapa ainda não foi desenhado."
                  : "O mapa ficou velho (mudaram as ruas ou o programa foi atualizado): desenhe de novo."}
            </span>
            <button type="button" className="bt bt-pequeno" disabled={ocupado} onClick={() => desenhar()}>
              {m.erro ? "Tentar de novo" : "Desenhar o mapa"}
            </button>
            <details className="ci-saiba">
              <summary>Saiba mais</summary>
              <p className="texto-p">Leva de 10 segundos a cerca de 1 minuto, conforme o número de ruas (com muitas ruas usa perto de 1 GB de memória). Usa 2 núcleos do processador e não usa a placa de vídeo.</p>
            </details>
          </div>
        )}
      {m.aviso && <p className="texto-p">Aviso do desenho: {m.aviso}</p>}
      {confirmar && (
        <Janela titulo="Desenhar o mapa agora?" aoFechar={() => setConfirmar(null)}
          pe={<><button type="button" className="bt" onClick={() => desenhar(true)}>Desenhar mesmo assim</button><button type="button" className="bt bt-fantasma" onClick={() => setConfirmar(null)}>Esperar</button></>}>
          <p>{confirmar}</p>
        </Janela>
      )}
    </>
  );
}
