// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Janela from "../../casco/Janela.jsx";
import PeFechar from "./PeFechar.jsx";
import { STATUS_AGENDA, dataCurta, nomeDaRua } from "./comum.js";
import { acao, useFazer, useFicha } from "./dados.js";

function Post({ p, videos, ocupado, ligar, soltar }) {
  const [video, setVideo] = useState("");
  const ligado = p.video;
  return (
    <li className="ci-post">
      <p>
        <strong>{p.titulo}</strong>, {dataCurta(p.data)}{p.hora ? " " + p.hora : ""} <span className="texto-p">({STATUS_AGENDA[p.status] || p.status})</span>
        {p.atrasado && <> <span className="ci-etiqueta ci-novo">ATRASADO</span></>}
      </p>
      {p.limite && <p className="texto-p">{p.limite}</p>}
      {ligado ? (
        <div className="ci-linha">
          <span>Vídeo ligado: {ligado.titulo || ligado.id} ({ligado.rotulo})</span>
          <button type="button" className="bt bt-pequeno" disabled={ocupado} aria-label={`Desligar o vídeo de ${p.titulo}`} onClick={() => soltar(ligado.id)}>Desligar o vídeo</button>
          {p.atrasado && /pront/i.test(ligado.rotulo || "") && <span className="texto-p">Pronto, mas não publicado no horário.</span>}
        </div>
      ) : (
        <div className="ci-linha">
          <label className="texto-p" htmlFor={`ci-lig-${p.id}`}>Vídeo para {p.titulo}</label>
          <select id={`ci-lig-${p.id}`} className="campo" value={video} onChange={ev => setVideo(ev.target.value)}>
            <option value="">Escolha um vídeo</option>
            {videos.map(v => <option key={v.id} value={v.id}>{v.titulo || v.id} ({v.rotulo})</option>)}
          </select>
          <button type="button" className="bt bt-pequeno" disabled={ocupado || !video} aria-label={`Ligar a um vídeo: ${p.titulo}`} onClick={() => ligar(video, p.id)}>Ligar a um vídeo</button>
        </div>
      )}
    </li>
  );
}

// ficha da rua (GET /api/reinado/rua): os conteúdos não publicados da agenda do Oráculo, com "Ligar a um vídeo" e "Desligar o vídeo"
export default function FichaRua({ rua, recarregar, aoFechar }) {
  const { r, erro, carregando, recarregar: reler } = useFicha("rua", { id: rua.id });
  const { ocupado, erro: erroAcao, fazer } = useFazer(async () => { reler(); await recarregar(); });
  const ligar = (video, post) => fazer(() => acao("vinculo", { acao: "ligar", video, post }));
  const soltar = video => fazer(() => acao("vinculo", { acao: "soltar", video }));
  return (
    <Janela titulo={nomeDaRua(rua.nome)} aoFechar={aoFechar} pe={<PeFechar aoFechar={aoFechar} />}>
      <div className="ci-ficha" data-fn="ci_agenda_ligar_video">
        {carregando && <p className="texto-p" role="status">Lendo a rua…</p>}
        {(erro || erroAcao) && <p className="ci-faixa ci-faixa-aviso" role="alert">{erroAcao || `Não deu para ler a rua: ${erro}`}</p>}
        {r && (
          <>
            <h3 data-fn="ci_oraculo_manda">Agenda do canal</h3>
            {r.aviso && <p className="ci-faixa" role="status">{r.aviso}</p>}
            {(r.posts || []).length === 0 && !r.aviso && <p className="texto-p">Nenhum conteúdo não publicado na agenda.</p>}
            <ul className="ci-lista-ruas">{(r.posts || []).map(p => <Post key={p.id} p={p} videos={r.videos || []} ocupado={ocupado} ligar={ligar} soltar={soltar} />)}</ul>
            <h3>Vídeos da rua</h3>
            {(r.videos || []).length === 0 ? <p className="texto-p">Nenhum vídeo nesta rua.</p> : (
              <ul>{r.videos.map(v => <li key={v.id}>{v.titulo || v.id}: {v.rotulo}</li>)}</ul>
            )}
          </>
        )}
      </div>
    </Janela>
  );
}
