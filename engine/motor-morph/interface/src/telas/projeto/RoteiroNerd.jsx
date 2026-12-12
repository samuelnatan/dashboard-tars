// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen } from "lucide-react";
import { api } from "../../api.js";
import { configurar, U } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import Janela from "../../casco/Janela.jsx";

const SKILLS = ["planejar", "pesquisar", "motor_morph_nerd"];
// mesma leitura de nerdLigada em app.js: uma chave só para as três skills
const nerdLigada = e => { const sk = { planejar: true, pesquisar: true, motor_morph_nerd: true, ...(e.skills || {}) }; return SKILLS.every(k => sk[k] !== false); };

// chave da Motor MORPH Nerd (skill-chave) e o botão "Ler o texto" (skill-ler); a janela fica fora do cartão, como as outras
export default function RoteiroNerd({ p, id, desligado, aoMudou, aoLer }) {
  const avisar = useAvisar();
  const real = nerdLigada(p.entrada || {});
  const [pedido, setPedido] = useState(null);
  const ligada = pedido === null ? real : pedido;

  async function trocar() {
    const on = !real;
    setPedido(on);
    try {
      await configurar(id, { skills: Object.fromEntries(SKILLS.map(k => [k, on])) });
      avisar(`Motor MORPH Nerd ${on ? "ligada" : "desligada"} neste vídeo.`);
      if (aoMudou) await aoMudou();
    } catch (x) { avisar(x.message, "erro"); }
    finally { setPedido(null); }
  }

  return (
    <div className="rt-nerd">
      <div className="rt-nerd-linha">
        <label className="chave">
          <input type="checkbox" role="switch" checked={ligada} onChange={trocar} disabled={desligado || pedido !== null} data-fn="motor_morph_nerd" />
          <span className="trilho" aria-hidden="true" />
          <span className="chave-texto"><strong>Motor MORPH Nerd</strong><span>planeja a história, pesquisa os fatos e revisa o texto para a voz (3 partes)</span></span>
        </label>
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={aoLer}><BookOpen className="ico ico-p" />Ler o texto</button>
      </div>
      <p className="texto-p">Ligada de fábrica. Desligada, a IA escreve direto: mais rápida e gasta menos, sem pesquisa nem revisão. A sua cópia da Biblioteca de skills, quando escolhida, é a que vale.</p>
    </div>
  );
}

// os textos que vão para a IA ao escrever o roteiro (GET /api/projetos/<id>/skills)
export function JanelaNerd({ id, aoFechar }) {
  const [s, setS] = useState(null);
  const [erro, setErro] = useState("");
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const ler = useCallback(async () => {
    setErro("");
    try { const r = await api(`/api/projetos/${U(id)}/skills`); if (vivo.current) setS(r); }
    catch (x) { if (vivo.current) setErro(x.message); }
  }, [id]);
  useEffect(() => { ler(); }, [ler]);
  const on = !!s && SKILLS.every(k => s[k] && s[k].ligada);

  return (
    <Janela titulo="Motor MORPH Nerd" aoFechar={aoFechar} pe={<button type="button" className="bt" onClick={aoFechar}>Fechar</button>}>
      <div className="rt-ler">
        {erro ? (
          <div className="rt-cap-erro" role="alert">
            <p className="rt-erro">Não consegui ler os textos: {erro}</p>
            <button type="button" className="bt bt-pequeno" onClick={ler}>Tentar de novo</button>
          </div>
        ) : !s ? (
          <p className="texto-p" role="status">Lendo os textos…</p>
        ) : (
          <>
            <p className="texto-p">{on ? "Ligada" : "Desligada"} neste vídeo. Estes são os textos que vão para a IA ao escrever o roteiro.</p>
            {SKILLS.filter(k => s[k]).map(k => (
              <section key={k} className="rt-ler-item">
                <h3 className="rotulo">{s[k].nome} · {s[k].origem}</h3>
                <pre className="rt-envio-texto">{s[k].texto}</pre>
              </section>
            ))}
          </>
        )}
      </div>
    </Janela>
  );
}
