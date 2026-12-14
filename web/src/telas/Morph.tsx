import { secoesInfo } from '../lib/morph';
import { caminhoMorph, type SecaoMorph } from '../lib/rota';
import { MorphVoz } from './MorphVoz';
import { ProvenienciaLicencas } from './ProvenienciaLicencas';
import { TimelineMorph } from './TimelineMorph';
import { StudioProducao } from './StudioProducao';

/** Shell do MORPH: cada seção ainda é um destino navegável; o conteúdo entra nas issues de M03 em diante. */
export function Morph({ secao }: { secao: SecaoMorph }) {
  if (secao === 'proveniencia') return <ProvenienciaLicencas />;
  if (secao === 'cenas') return <TimelineMorph />;
  const info = secoesInfo[secao];
  return (
    <div className="tela morph-tela" data-secao={secao}>
      <p className="em-breve-selo">MORPH Studio · shell</p>
      <h1>{info.titulo}</h1>
      <p>{info.resumo}</p>
      {secao === 'estudio' ? (
        <><StudioProducao /><ul className="morph-atalhos" aria-label="Seções do MORPH">
          {(Object.keys(secoesInfo) as SecaoMorph[]).filter((s) => s !== 'estudio' && s !== 'proveniencia').map((s) => (
            <li key={s}>
              <a className="morph-atalho" href={caminhoMorph(s)}>
                <strong>{secoesInfo[s].titulo}</strong>
                <span>{secoesInfo[s].resumo}</span>
              </a>
            </li>
          ))}
        </ul></>
      ) : secao === 'voz' ? (
        <MorphVoz />
      ) : (
        <p className="morph-vazio">Esta seção chega nas próximas entregas do MORPH. A navegação já está ativa.</p>
      )}
      <a className="botao botao-secundario" href="#/">Voltar ao TARS</a>
    </div>
  );
}
