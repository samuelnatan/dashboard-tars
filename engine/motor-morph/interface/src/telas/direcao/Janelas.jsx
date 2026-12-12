// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { Ruler } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { seg } from "../projeto/comum.js";
import { arquivoDe, calcularMontagem, custoTexto, lerHistorico } from "./dados.js";

const Fechar = ({ aoFechar }) => <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>;

export function JanelaHistorico({ id, aoFechar }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const ler = useCallback(async () => {
    try { const h = await lerHistorico(id); setLista(Array.isArray(h) ? h : []); setErro(""); } catch (e) { setErro(e.message || String(e)); }
  }, [id]);
  useEffect(() => { ler(); }, [ler]);
  return (
    <Janela titulo="Histórico de decisões" aoFechar={aoFechar} pe={<Fechar aoFechar={aoFechar} />}>
      <div className="dv-janela">
        {erro ? (
          <div role="alert"><p className="texto-p dica-erro">Não deu para ler o histórico: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button></div>
        ) : !lista ? <p className="texto-p" role="status">Carregando…</p> : !lista.length ? (
          <p className="texto-p">Nenhuma decisão registrada ainda. Elas aparecem depois de preparar o storyboard.</p>
        ) : (
          <div className="linhas">
            {lista.map((x, i) => (
              <div key={i} className="linha"><div className="linha-texto"><p className="linha-titulo">{x.o_que}</p><p className="linha-meta">{x.quando || ""}</p></div></div>
            ))}
          </div>
        )}
      </div>
    </Janela>
  );
}

export function JanelaPrevia({ id, cs, aoFechar }) {
  return (
    <Janela titulo="Prévia ilustrativa" aoFechar={aoFechar} pe={<Fechar aoFechar={aoFechar} />}>
      <div className="dv-janela">
        {!cs.length ? <p className="texto-p">Ainda não há cenas.</p> : (
          <div className="dv-previas">
            {cs.map(x => (
              <figure key={x.n}>
                {x.meio === "foto" && x.arquivo ? <img src={arquivoDe(id, x.arquivo)} alt={`Cena ${x.n + 1}`} />
                  : x.meio === "video" && x.arquivo ? <video src={arquivoDe(id, x.arquivo)} muted controls aria-label={`Cena ${x.n + 1}`} />
                    : <div className="dv-sem-previa">sem prévia</div>}
                <figcaption className="texto-p">Cena {x.n + 1} · {seg(x.ini)}</figcaption>
              </figure>
            ))}
          </div>
        )}
        <p className="texto-p">Material já resolvido na etapa Cenas. As cenas sem prévia ganham material ao gerar a prévia ou rodar Cenas.</p>
      </div>
    </Janela>
  );
}

export function JanelaEstimar({ id, p, cs, prev, aoPrev, aoFechar }) {
  const avisar = useAvisar();
  const [calc, setCalc] = useState(false);
  const calcular = async () => {
    setCalc(true);
    try { aoPrev(await calcularMontagem(id, (p.entrada || {}).ritmo || {})); }
    catch (e) { avisar(e.message, "erro"); }
    finally { setCalc(false); }
  };
  const custo = custoTexto(prev && prev.custo), pl = prev && prev.plano;
  return (
    <Janela titulo="Estimar créditos e tokens" aoFechar={aoFechar} pe={<Fechar aoFechar={aoFechar} />}>
      <div className="dv-janela">
        <p className="texto-p">Material real × gerado por IA, para as {cs.length} cenas deste vídeo. É uma estimativa, feita sobre o plano da montagem.</p>
        <div aria-live="polite">
          {custo ? <p className={custo.erro ? "dica-erro" : ""}>{custo.texto}</p> : <p className="texto-p">Ainda não calculada nesta visita.</p>}
          {pl && <p className="texto-p">{(pl.takes || []).length} takes no plano da montagem.</p>}
        </div>
        <p className="texto-p">Tokens da IA de texto (direção e conferência): ainda não disponível.</p>
        <div className="fila">
          <button type="button" className="bt bt-pequeno" onClick={calcular} disabled={calc}>{calc ? "Calculando…" : prev ? "Calcular de novo" : "Calcular agora"}</button>
          <span className="texto-p">Calcular não gera imagem nem gasta crédito.</span>
        </div>
        <div className="dv-medicao em-breve" aria-disabled="true">
          <p className="dv-lado-nome">Registrar uma medição <span className="selo selo-breve">em breve</span></p>
          <p className="texto-p">Depois de produzir, anote quanto custou de verdade. A próxima estimativa fica mais certa.</p>
          <div className="dv-par">
            <label className="dv-cg"><span className="rotulo">Quanto custou</span><input className="campo" type="number" disabled /></label>
            <label className="dv-cg"><span className="rotulo">Unidade do custo</span>
              <select className="campo" disabled><option>créditos</option><option>mil tokens</option><option>reais</option></select></label>
          </div>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Ruler className="ico ico-p" />Registrar uma medição</button>
        </div>
      </div>
    </Janela>
  );
}
