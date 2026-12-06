import { ArrowLeft, ArrowRight, Copy } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type ModoLeitura = 'normal' | 'foco' | 'visao' | 'ouvir';
export type AvaliacaoBloco = { escolha?: 'gostei' | 'melhorar'; comentario?: string };

export function NavegacaoBlocos({ anterior, proximo, paragrafos = false }: {
  anterior?: () => void; proximo?: () => void; paragrafos?: boolean;
}) {
  return <nav className="reader-block-nav" aria-label={paragrafos ? 'Navegar entre parágrafos' : 'Navegar entre blocos'}>
    <button type="button" disabled={!anterior} onClick={anterior}><ArrowLeft size={16} /> {paragrafos ? 'Parágrafo anterior' : 'Anterior'}</button>
    <button type="button" disabled={!proximo} onClick={proximo}>{paragrafos ? 'Próximo parágrafo' : 'Próximo'} <ArrowRight size={16} /></button>
  </nav>;
}

export function AvaliarBloco({ avaliacao, salvar, progresso, copiar }: {
  avaliacao: AvaliacaoBloco; salvar: (avaliacao: AvaliacaoBloco) => void; progresso: string; copiar: () => void;
}) {
  return <section className="reader-block-feedback" aria-label="Avaliação do bloco">
    <div className="reader-block-rating">
      <button type="button" aria-pressed={avaliacao.escolha === 'gostei'}
        onClick={() => salvar({ ...avaliacao, escolha: avaliacao.escolha === 'gostei' ? undefined : 'gostei' })}>Gostei</button>
      <button type="button" aria-pressed={avaliacao.escolha === 'melhorar'}
        onClick={() => salvar({ ...avaliacao, escolha: avaliacao.escolha === 'melhorar' ? undefined : 'melhorar' })}>Solicitar alteração no bloco</button>
    </div>
    <label>Comentário do bloco
      <textarea rows={3} maxLength={4000} value={avaliacao.comentario ?? ''}
        onChange={event => salvar({ ...avaliacao, comentario: event.target.value })} />
    </label>
    <p>{progresso} · salvo neste navegador</p>
    <button type="button" onClick={copiar}><Copy size={16} /> Copiar feedback dos blocos</button>
  </section>;
}

export function OuvirBloco({ bloco, artigo, paragrafo, selecionar, velocidade, ajustarVelocidade, children }: {
  bloco: string; artigo: React.RefObject<HTMLElement | null>; paragrafo: number;
  selecionar: (paragrafo: number) => void; velocidade: number;
  ajustarVelocidade: (velocidade: number) => void; children: ReactNode;
}) {
  const [estado, setEstado] = useState<'parado' | 'tocando' | 'pausado'>('parado');
  const [erro, setErro] = useState(false);
  const falaAtual = useRef<SpeechSynthesisUtterance | null>(null);
  const sintese = typeof window.SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : undefined;

  useEffect(() => () => {
    if (!falaAtual.current) return;
    falaAtual.current = null;
    sintese?.cancel();
    if (sintese?.paused) sintese.resume();
  }, [bloco, sintese]);

  function parar() {
    if (falaAtual.current) {
      falaAtual.current = null;
      sintese?.cancel();
      if (sintese?.paused) sintese.resume();
    }
    setEstado('parado');
  }

  function falar(indice: number) {
    const paragrafos = artigo.current?.querySelectorAll<HTMLElement>('[data-paragrafo]');
    const trecho = paragrafos?.[indice];
    if (!sintese || !trecho?.textContent?.trim()) { parar(); return; }
    const fala = new SpeechSynthesisUtterance(trecho.textContent);
    falaAtual.current = fala;
    fala.rate = velocidade;
    fala.onend = () => {
      if (falaAtual.current !== fala) return;
      falaAtual.current = null;
      falar(indice + 1);
    };
    fala.onerror = () => {
      if (falaAtual.current !== fala) return;
      falaAtual.current = null;
      setErro(true);
      setEstado('parado');
    };
    setErro(false);
    setEstado('tocando');
    selecionar(indice);
    sintese.speak(fala);
  }

  function alternar() {
    if (estado === 'tocando') { sintese?.pause(); setEstado('pausado'); }
    else if (estado === 'pausado') { sintese?.resume(); setEstado('tocando'); }
    else falar(paragrafo);
  }

  return <>
    <section className="reader-listen">
      <p><strong>Leitura auxiliar</strong> · voz sintética do navegador</p>
      {sintese ? <div className="reader-block-nav">
        <button type="button" onClick={alternar}>{estado === 'tocando' ? 'Pausar' : estado === 'pausado' ? 'Continuar' : 'Reproduzir'}</button>
        <label>Velocidade <select value={velocidade} onChange={event => { parar(); ajustarVelocidade(Number(event.target.value)); }}>
          {[0.75, 1, 1.25, 1.5, 2].map(valor => <option key={valor} value={valor}>{valor}×</option>)}
        </select></label>
      </div> : <p>Leitura em voz alta indisponível neste navegador.</p>}
      {erro && <p role="status">O navegador não conseguiu reproduzir a leitura auxiliar.</p>}
    </section>
    {children}
  </>;
}
