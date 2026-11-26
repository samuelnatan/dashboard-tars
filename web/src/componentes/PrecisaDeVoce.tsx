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

/** Fila de decisão (OCE-26): o que espera o Samuel, mais antigo primeiro. */
export function PrecisaDeVoce() {
  const { estado } = usePainel();
  const agora = useAgora(60_000);
  if (!estado) return null;
  const itens = ordenarDecisoes(estado.decisoes);

  return (
    <section className="trilho-bloco precisa" aria-labelledby="titulo-precisa">
      <header className="trilho-cabecalho">
        <h2 id="titulo-precisa">Precisa de você</h2>
        {itens.length > 0 && <span className="contagem contagem-perigo">{itens.length}</span>}
      </header>
      <AvisoFonte fonte="linear" bloco="as aprovações" />
      {itens.length === 0 ? (
        <p className="vazio vazio-ok">Nada esperando por você. Issues com a label blocked e perguntas dos bots aparecem aqui.</p>
      ) : (
        <ol className="precisa-lista">
          {itens.map((item) => {
            const t = tipos[item.tipo];
            const Icone = t.icone;
            return (
              <li key={item.id} className="precisa-item" data-tipo={item.tipo}>
                <span className="precisa-icone" aria-hidden>
                  <Icone size={16} />
                </span>
                <div className="precisa-corpo">
                  <p className="precisa-titulo">{item.titulo}</p>
                  <p className="precisa-meta">
                    {t.rotulo} · <time dateTime={item.criado_em}>há {formatarIdade(item.criado_em, agora)}</time>
                  </p>
                </div>
                {item.url ? (
                  <a className="botao botao-secundario botao-pequeno precisa-acao" href={item.url} target="_blank" rel="noreferrer">
                    {t.acao}
                    <ExternalLink size={12} aria-hidden />
                  </a>
                ) : (
                  <span className="precisa-acao-texto">{t.acao}</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
