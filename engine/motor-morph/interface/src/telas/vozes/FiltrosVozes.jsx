// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Search } from "lucide-react";
import { NOME_IDIOMA, fmt } from "./comum.js";

const ESTILOS = ["Narração", "Documentário", "Grave", "Suave", "Misteriosa", "Animada"];
const GENEROS = [["", "Qualquer gênero"], ["feminino", "Feminino"], ["masculino", "Masculino"], ["nao", "Não informado"]];
const ORIGENS = [["", "Qualquer origem"], ["minha", "Minhas"], ["pacote", "Pacotes de vozes"], ["premium", "Premium"], ["estudio", "Vozes de estúdio"], ["fleurs", "FLEURS"]];

export default function FiltrosVozes({ res, F, setF, busca, setBusca, m }) {
  const idioma = F.idioma || "";
  const chips = res.idiomas.length ? [["", "Todas", res.totalBase], ...res.idiomas.map(i => [i, i === "outros" ? "Outros" : NOME_IDIOMA[i] || i, res.cont[i]])] : [];
  return (
    <section className="cartao compacto pilha" aria-label="Procurar e filtrar vozes">
      <label className="vb-busca" data-fn="vz_biblioteca">
        <Search className="ico" aria-hidden="true" />
        <input type="search" className="campo" placeholder="Procurar voz pelo nome ou pela descrição" aria-label="Procurar voz" value={busca} onChange={ev => setBusca(ev.target.value)} />
      </label>

      {chips.length > 0 && (
        <div className="vb-filtro" data-fn="vz_por_idioma">
          <span className="rotulo" id="vb-rot-idioma">Idioma das vozes</span>
          <div className="chips vb-chips" role="group" aria-labelledby="vb-rot-idioma" data-fn="vz_por_idioma_abas">
            {chips.map(([k, nome, n]) => (
              <button key={k || "todas"} type="button" className={idioma === k ? "chip ativo" : "chip"} aria-pressed={idioma === k} onClick={() => setF(f => ({ ...f, idioma: k }))}>
                {idioma === k && <motion.span layoutId="vb-idioma" className="vb-pilula" transition={m.pilula} aria-hidden="true" />}
                <span className="vb-chip-texto">{nome} <span className="vb-conta">· {fmt(n)}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="vb-filtro">
        <span className="rotulo">Estilo <span className="selo selo-breve">em breve</span></span>
        <div className="chips vb-chips">
          {ESTILOS.map(e => <button key={e} type="button" className="chip" disabled aria-disabled="true">{e}</button>)}
        </div>
        <span className="texto-p">As vozes ainda não trazem etiquetas de estilo: este filtro ainda não está disponível.</span>
      </div>

      <div className="fila">
        <select className="campo vb-sel" aria-label="Filtrar por gênero" value={F.genero || ""} onChange={ev => setF(f => ({ ...f, genero: ev.target.value }))}>
          {GENEROS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <select className="campo vb-sel" aria-label="Filtrar por origem" value={F.grupo || ""} onChange={ev => setF(f => ({ ...f, grupo: ev.target.value }))}>
          {ORIGENS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
      </div>
    </section>
  );
}
