import { useEffect, useState } from 'react';
import type { ArtefatoRevisao, RevisaoVideo } from '../dados/contrato';
import type { RoteiroAberto } from '../../../shared/morph-roteiro';
import { LeitorMarkdown } from './LeitorMarkdown';

/**
 * Abre o roteiro narrado de um episódio do MORPH no Document Reader existente (Focus, Overview e Listen), sem um segundo leitor.
 * O texto vem de /api/morph/roteiros/<canal>/<episodio>; a estrutura narrativa (documentação técnica) abre ao lado quando existe.
 */
export function LeitorRoteiroMorph({ canal, episodio, fechar }: { canal: string; episodio: string; fechar: () => void }) {
  const [roteiro, setRoteiro] = useState<RoteiroAberto | null>(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    const controle = new AbortController();
    void fetch(`/api/morph/roteiros/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`, { signal: controle.signal }).then(async resposta => {
      if (!resposta.ok) throw new Error('indisponível');
      setRoteiro(await resposta.json() as RoteiroAberto);
    }).catch(() => { if (!controle.signal.aborted) setAviso('Este episódio ainda não tem roteiro narrado.'); });
    return () => controle.abort();
  }, [canal, episodio]);

  if (!roteiro) return <p role="status">{aviso || 'Abrindo o roteiro…'}</p>;
  const narrado = roteiro.narrado!;
  const revisao = {
    id: `morph:${canal}:${episodio}`, canal_id: canal, video_id: episodio, titulo: roteiro.titulo, etapa: 'roteiro', versao: narrado.sha256.slice(0, 8),
    estado: 'aguardando_revisao', decisao_humana: false, direitos_status: null, qa_status: null, publicacao_status: null,
    criada_em: narrado.modificadoEm, manifesto: '', artefatos: [], url: null,
  } satisfies RevisaoVideo;
  const artefato = {
    id: 'roteiro-narrado', caminho: narrado.caminho, papel: 'roteiro', versao: narrado.sha256.slice(0, 8), sha256: narrado.sha256,
  } as ArtefatoRevisao;
  return <LeitorMarkdown revisao={revisao} artefato={artefato} fechar={fechar} fonte={{ endpoint: roteiro.api.narrado, estruturaEndpoint: roteiro.api.estrutura }} />;
}
