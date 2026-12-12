// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { motion } from "motion/react";
import { Check, Ellipsis, Play, Sparkles, Star, Trash2 } from "lucide-react";
import BotaoOuvir from "./BotaoOuvir.jsx";
import { iniciais, nomeIdioma, useFecharFora } from "./comum.js";
import { GRUPO, TONS } from "./dadosBiblioteca.js";

export default function CartaoVoz({ voz, i, entra, fav, escolhida, tocando, ocupado, aoOuvir, aoFav, aoEscolher, aoTestar, aoRemover }) {
  const menu = useRef(null);
  const [confirma, setConfirma] = useState(false);
  useFecharFora(menu);
  const nome = String(voz.name || voz.id);
  const meta = voz.catalogo ? "catálogo · arquivo" : [nomeIdioma(voz.language), voz.description].filter(Boolean).join(" · ").slice(0, 60);
  const fechar = () => { if (menu.current) menu.current.open = false; setConfirma(false); };
  return (
    <motion.article className={escolhida ? "cartao compacto vb-voz selecionada" : "cartao compacto vb-voz"} {...entra}>
      <div className="vb-voz-topo">
        <span className={"vb-ini " + TONS[i % TONS.length]} aria-hidden="true">{iniciais(nome)}</span>
        <div className="linha-texto">
          <h3 className="vb-voz-nome" title={nome}>{nome}</h3>
          <p className="vb-voz-meta" title={meta}>{meta}</p>
        </div>
        {!voz.catalogo && (
          <button type="button" className={fav ? "vb-fav ativo" : "vb-fav"} aria-pressed={fav} onClick={aoFav} disabled={ocupado === "fav"}
            aria-label={(fav ? "Tirar das favoritas: " : "Marcar como favorita: ") + nome} title={fav ? "Tirar das favoritas" : "Marcar como favorita"} data-fn="vz_favoritas">
            <Star className="ico" />
          </button>
        )}
        <details className="vb-menu-caixa" ref={menu} onToggle={ev => { if (!ev.currentTarget.open) setConfirma(false); }}>
          <summary className="vb-mais" aria-label={`Mais opções de ${nome}`} title="Mais opções"><Ellipsis className="ico" /></summary>
          <div className="vb-menu" role="menu" aria-label={`Opções de ${nome}`}>
            <button type="button" role="menuitem" onClick={() => { fechar(); aoOuvir(); }} data-fn="vz_biblioteca"><Play className="ico" />Ouvir a amostra</button>
            {!voz.catalogo && (
              <>
                <button type="button" role="menuitem" onClick={() => { fechar(); aoFav(); }}><Star className="ico" />{fav ? "Tirar das favoritas" : "Marcar como favorita"}</button>
                <button type="button" role="menuitem" disabled={ocupado === "teste"} onClick={() => { fechar(); aoTestar(); }} title="Gera &quot;Oi, eu sou a Motor MORPH!&quot; com esta voz e toca">
                  <Sparkles className="ico" />{ocupado === "teste" ? "Gerando o teste na placa…" : "Testar (gera uma frase na placa de vídeo)"}
                </button>
                <hr />
                {confirma ? (
                  <div className="vb-menu-confirma" role="group" aria-label="Confirmar">
                    <span>Tirar {nome} da biblioteca do MOTOR MORPH? O áudio dela vai para a Lixeira do Windows.</span>
                    <div className="fila">
                      <button type="button" role="menuitem" className="perigo" onClick={() => { fechar(); aoRemover(); }}>Sim, tirar</button>
                      <button type="button" role="menuitem" onClick={() => setConfirma(false)}>Não</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" role="menuitem" className="perigo" onClick={() => setConfirma(true)} disabled={ocupado === "tirar"} data-fn="vz_remover">
                    <Trash2 className="ico" />Tirar da biblioteca do MOTOR MORPH
                  </button>
                )}
              </>
            )}
          </div>
        </details>
      </div>
      <div className="vb-etqs">
        {voz.grupo === "premium" && <span className="selo" data-fn="vz_premium"><Sparkles className="ico ico-p" aria-hidden="true" />Premium</span>}
        <span className="vb-etq">{voz.catalogo ? "catálogo" : GRUPO[voz.grupo] || "biblioteca"}</span>
        {voz.genero && voz.genero !== "nao" && <span className="vb-etq">{voz.genero === "feminino" ? "Feminina" : "Masculina"}</span>}
      </div>
      <div className="vb-voz-pe">
        <BotaoOuvir tocando={tocando} aoClicar={aoOuvir} rotulo={`Ouvir a amostra de ${nome}`} />
        <button type="button" className={escolhida ? "bt bt-pequeno vb-escolher vb-bt-escolhida" : "bt bt-pequeno vb-escolher"} aria-pressed={escolhida} onClick={aoEscolher} data-fn="vz_voz_escolhida">
          {escolhida ? <><Check className="ico ico-p" aria-hidden="true" />Selecionada</> : "Selecionar voz"}
        </button>
      </div>
    </motion.article>
  );
}
