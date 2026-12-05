import { ExternalLink, MessageCircleQuestion, OctagonAlert, ShieldAlert } from 'lucide-react';
import type { ItemDecisao } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { ordenarDecisoes } from '../lib/agrupar';
import { formatarIdade } from '../lib/tempo';
import { useAgora } from '../lib/useAgora';
import { AvisoFonte } from './AvisoFonte';

const tipos: Record<ItemDecisao['tipo'], { rotulo: string; acao: string; icone: typeof ShieldAlert }> = {
  linear: { rotulo: 'Aprovação no Linear', acao: 'Abrir no Linear', icone: ShieldAlert },
  pergunta: { rotulo: 'Pergunta de bot', acao: 'Responder no Orca', icone: MessageCircleQuestion },
  worker_bloqueado: { rotulo: 'Worker bloqueado', acao: 'Ver no Orca', icone: OctagonAlert },
};

export function PrecisaDeVoce() {
  const { estado } = usePainel();
  const agora = useAgora(60_000);
  if (!estado) return null;
  const itens = ordenarDecisoes(estado.decisoes);
  const exibidos = itens.slice(0, 5);
  return <section className="trilho-bloco precisa" aria-labelledby="titulo-precisa">
    <header className="trilho-cabecalho"><h2 id="titulo-precisa">Precisa de você</h2>{itens.length > 0 && <span className="contagem contagem-perigo">{itens.length}</span>}</header>
    <AvisoFonte fonte="linear" bloco="as aprovações" />
    {itens.length === 0 ? <p className="vazio vazio-ok">Nada esperando por você.</p> : <>
      <ol className="precisa-lista">{exibidos.map(item => {
        const t = tipos[item.tipo]; const Icone = t.icone;
        return <li key={item.id} className="precisa-item" data-tipo={item.tipo}>
          <span className="precisa-icone" aria-hidden><Icone size={15}/></span>
          <div className="precisa-corpo"><p className="precisa-titulo" title={item.titulo}>{item.titulo}</p><p className="precisa-meta">{t.rotulo} · há {formatarIdade(item.criado_em, agora)}</p>
            <details className="precisa-detalhes"><summary>Ver detalhes</summary><p>{item.titulo}</p></details>
          </div>
          {item.url ? <a className="precisa-link" href={item.url} target="_blank" rel="noreferrer" aria-label={`${t.acao}: ${item.titulo}`}><ExternalLink size={15}/></a> : <span className="precisa-acao-texto">{t.acao}</span>}
        </li>;
      })}</ol>
      {itens.length > exibidos.length && <details className="precisa-mais"><summary>Ver mais {itens.length - exibidos.length}</summary><ol className="precisa-lista">{itens.slice(5).map(item => <li key={item.id} className="precisa-item"><div className="precisa-corpo"><p className="precisa-titulo">{item.titulo}</p><p className="precisa-meta">{tipos[item.tipo].rotulo} · há {formatarIdade(item.criado_em, agora)}</p>{item.url && <a href={item.url} target="_blank" rel="noreferrer">Abrir origem</a>}</div></li>)}</ol></details>}
    </>}
  </section>;
}
