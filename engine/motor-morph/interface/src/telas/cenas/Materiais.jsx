// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Search, Upload } from "lucide-react";
import { api } from "../../api.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { CASCATA, ITEM, seg } from "../projeto/comum.js";
import { SELO, ST, fonteTxt, nCena, rev, tipoDe, trocarCena } from "./dados.js";
import { Miniatura } from "./pecas.jsx";
import BuscaProjeto from "./BuscaProjeto.jsx";
import Criterios from "./Criterios.jsx";

function ItemGaleria({ id, c, aoBuscar, aoTrocado }) {
  const avisar = useAvisar();
  const arq = useRef(null);
  const [enviando, setEnviando] = useState(false);
  const st = ST[c.status] || ["—", "cinza"];
  const lic = rev((c.revisao || {}).licenca);
  const enviar = async f => {
    if (arq.current) arq.current.value = "";
    if (!f) return;
    setEnviando(true);
    try { await trocarCena(id, c.n, f); avisar(`Cena ${c.n + 1} trocada. Na Produção, Retomar refaz só as cenas trocadas.`); await aoTrocado(); }
    catch (e) { avisar(`Cena ${c.n + 1}: ${e.message}`, "erro"); }
    setEnviando(false);
  };
  return (
    <motion.article variants={ITEM} className="cn-gal-c">
      <Miniatura id={id} c={c}><span className="cn-num">{nCena(c.n)}</span></Miniatura>
      <div className="cn-gal-linha"><strong>Cena {nCena(c.n)}</strong><span className={SELO[st[1]]}>{st[0]}</span></div>
      <p className="texto-p">{seg(c.ini)}–{seg(c.fim)} · {tipoDe(c)} · {fonteTxt(c)}</p>
      <p className="texto-p">Licença: {lic[0]}</p>
      <div className="fila">
        <button type="button" className="chip" onClick={() => aoBuscar(c.n)}><Search className="ico" />Buscar</button>
        <button type="button" className="chip" disabled={enviando} onClick={() => arq.current && arq.current.click()}>
          <Upload className="ico" />{enviando ? "Enviando…" : "Arquivo meu"}</button>
        <input ref={arq} type="file" accept="image/*,video/*" hidden aria-label={`Arquivo para a cena ${c.n + 1}`} onChange={e => enviar(e.target.files[0])} />
      </div>
    </motion.article>
  );
}

// aba Materiais: os materiais de todas as cenas e a configuração da busca
export default function Materiais({ id, p, cenas, config, aoBuscar, aoTrocado, bloqueado }) {
  const [loginFlow, setLoginFlow] = useState(false);  // o servidor já faz a versão do Flow sozinho, se o login do MOTOR MORPH estiver conferido
  useEffect(() => { api("/api/navegador").then(n => setLoginFlow(!!(n.flow && n.flow.login_ok_em))).catch(() => {}); }, []);
  return (
    <div className="cn-matg">
      <section className="cartao compacto" aria-labelledby="cn-gal-t" data-fn="pr_trocar_cena">
        <h3 id="cn-gal-t" className="titulo-secao">Materiais das cenas ({cenas.length})</h3>
        {cenas.length ? (
          <motion.div className="cn-gal" variants={CASCATA} initial="hidden" animate="show">
            {cenas.map(c => <ItemGaleria key={c.n} id={id} c={c} aoBuscar={aoBuscar} aoTrocado={aoTrocado} />)}
          </motion.div>
        ) : (
          <div className="vazio cn-vazio"><h3>Ainda não há cenas</h3><p>Planeje as cenas na Direção visual primeiro.</p></div>
        )}
      </section>

      <div className="pilha">
        <BuscaProjeto id={id} p={p} config={config} recarregar={aoTrocado} bloqueado={bloqueado} />
        <section className="cartao compacto" aria-labelledby="cn-crit-t">
          <h3 id="cn-crit-t" className="titulo-secao">Critérios de busca</h3>
          <Criterios id={id} p={p} recarregar={aoTrocado} />
        </section>
        <section className="cartao compacto cn-ajustes" aria-label="Como a busca funciona">
          <div className="cn-ajuste">
            <h4 className="cn-bloco-titulo">Quando falta material</h4>
            <p className="cn-ordem"><span className="selo">Real</span><span aria-hidden="true">›</span><span className="selo">Outros canais</span><span aria-hidden="true">›</span><span className="selo">Gerada</span></p>
            <p className="texto-p">Primeiro vídeo e imagem reais do assunto; só gera imagem quando nada serve. Nunca foto de outro lugar no lugar do certo.</p>
          </div>
          <div className="cn-ajuste">
            <label className="cn-chave" aria-disabled="true">
              <input type="checkbox" disabled checked={!!loginFlow} readOnly />
              <span className="cn-chave-texto">
                <strong>Tem marca d'água: versão do Flow <span className={loginFlow ? "selo selo-ok" : "selo selo-breve"}>{loginFlow ? "login conferido" : "falta conferir o login do Flow"}</span></strong>
                <span className="texto-p">A imagem certa vai ao Flow como referência. Nunca com rosto de pessoa real. Ainda não conferido no Flow de verdade.</span>
              </span>
            </label>
          </div>
          <div className="cn-ajuste">
            <h4 className="cn-bloco-titulo">Busca primeiro, montagem depois</h4>
            <p className="texto-p">O garimpo do vídeo inteiro roda antes, sem usar a placa, e fica guardado. O motion entra por cima depois.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
