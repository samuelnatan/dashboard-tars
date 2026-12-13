import { useEffect, useState } from 'react';
import type { RevisaoVideo } from '../dados/contrato';
import { rotaVideo } from '../lib/rota';
import '../estilos/revisao.css';

export function BibliotecaJardimVertical() {
  const [versoes, setVersoes] = useState<RevisaoVideo[] | null>(null);
  useEffect(() => {
    let ativo = true;
    const carregar = () => void fetch('/api/revisoes')
      .then(r => r.ok ? r.json() : [])
      .then((data: RevisaoVideo[]) => { if (ativo) setVersoes(data.filter(revisao => revisao.canal_id === 'jardim-vertical-em-casa')); })
      .catch(() => { if (ativo) setVersoes([]); });
    carregar();
    const stream = typeof EventSource === 'undefined' ? null : new EventSource('/api/eventos');
    stream?.addEventListener('revisao.mudou', carregar);
    return () => { ativo = false; stream?.close(); };
  }, []);
  const maisRecente = versoes?.[0];
  return <section className="biblioteca-jardim" aria-labelledby="biblioteca-jardim-titulo">
    <div><p className="review-kicker">BIBLIOTECA DO CANAL</p><h2 id="biblioteca-jardim-titulo">Jardim Vertical em Casa</h2>
      <p>{maisRecente ? `${maisRecente.titulo} · ${maisRecente.versao}` : 'Produções e versões do canal'}</p></div>
    <a href={maisRecente ? rotaVideo(maisRecente.canal_id, maisRecente.video_id) : '#/revisao'}>Abrir revisões <span aria-hidden>→</span></a>
  </section>;
}
