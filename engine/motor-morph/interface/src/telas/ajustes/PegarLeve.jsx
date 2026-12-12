// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { CircleCheck, Info, TriangleAlert } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { aplicarPerfil, gbDaPlaca, LEVE, num, trocaLeve, valLeve } from "./dados.js";
import { Entra } from "./pecas.jsx";

// "Pegar leve neste PC": mostra a medida e a recomendação com o porquê; só grava no botão
export default function PegarLeve({ perfil }) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState(false);
  const [tentando, setTentando] = useState(false);
  const r = perfil.dados;

  if (perfil.erro) {
    const tentar = async () => { setTentando(true); try { await perfil.recarregar(); } finally { setTentando(false); } };
    return (
      <div className="aj-aviso coral" role="alert">
        <TriangleAlert className="ico ico-p" aria-hidden="true" />
        <span>Não deu para medir este computador agora. {perfil.erro}</span>
        <button type="button" className="bt bt-pequeno" onClick={tentar} disabled={tentando}>Tentar de novo</button>
      </div>
    );
  }
  if (!r) return <p className="texto-p" role="status">Medindo este computador…</p>;

  const m = r.medida || {}, rec = r.recomendado || {}, porque = rec.porque || {};
  const nada = !Object.keys(r.a_ajustar || {}).length;
  const mudou = Object.entries(r.mudou || {}), fora = Object.entries(r.nao_editavel || {});
  const itens = Object.entries(rec.valores || {}).map(([k, v]) => [k, v === null ? "memória inteira" : valLeve(k, v)]);
  if (rec.fator_prazo != null) itens.push(["fator_prazo", "x" + num(rec.fator_prazo)]);

  async function aplicar() {
    setOcupado(true);
    try {
      const novo = await aplicarPerfil();
      perfil.trocar(novo);
      const n = Object.keys(novo.mudou || {}).length;
      avisar(n ? `${n} ajuste(s) gravado(s) para este computador.` : "Nada mudou.");
    } catch (e) {
      avisar(e.message || String(e), "erro");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <p className="texto-p">{num(m.ram_gb)} GB de memória · {m.placa_nome || "nenhuma placa AMD ou NVIDIA"} · {gbDaPlaca(m)} na placa</p>
      <ul className="aj-lista aj-uso">
        {itens.map(([k, v], n) => (
          <Entra as="li" key={k} i={n} className="aj-uso-linha">
            <span>{LEVE[k] || k}{porque[k] && <small className="aj-porque">{porque[k]}</small>}</span>
            <strong>{v}</strong>
          </Entra>
        ))}
      </ul>
      {(rec.avisos || []).map((a, n) => (
        <p key={n} className="aj-aviso coral" data-fn="si_ram_abaixo_do_recomendado"><TriangleAlert className="ico ico-p" aria-hidden="true" /><span>{a}</span></p>
      ))}
      <div aria-live="polite">
        {r.mudou && (
          <p className="aj-aviso ok"><CircleCheck className="ico ico-p" aria-hidden="true" />
            <span>{mudou.length ? "Mudou: " + mudou.map(trocaLeve).join("; ") : "Nada mudou."}</span></p>
        )}
        {fora.length > 0 && (
          <p className="aj-aviso coral"><TriangleAlert className="ico ico-p" aria-hidden="true" />
            <span>Não pôde ser gravado pela tela: {fora.map(trocaLeve).join("; ")}</span></p>
        )}
        {nada && <p className="aj-aviso"><Info className="ico ico-p" aria-hidden="true" /><span>Nada a ajustar: este computador já está com os valores recomendados.</span></p>}
        {r.aplicado_em && <p className="texto-p">Ajustado em {String(r.aplicado_em)}.</p>}
      </div>
      <div className="aj-cartao-pe">
        <span className="texto-p">A produção sempre se ajusta à sua máquina; isto só grava a recomendação.</span>
        <button type="button" className="bt bt-pequeno bt-principal" onClick={aplicar} disabled={ocupado || nada}
          title={nada ? "Nada a ajustar neste computador" : undefined} data-fn="si_pegar_leve">Pegar leve neste PC</button>
      </div>
    </>
  );
}
