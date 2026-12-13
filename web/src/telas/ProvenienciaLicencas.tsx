import { AlertTriangle, FileCheck2, Scale, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import {
  avisosLegaisMorph,
  inventarioLicencasMorph,
  origemExternaMorph,
  resumoFronteirasTelasMorph,
  type CategoriaInventario,
  type SituacaoComponente,
  type TipoAvisoObrigatorio,
} from '../dados/provenienciaMorph';

type FiltroCategoria = 'todas' | CategoriaInventario | 'lacunas';

const rotulosCategoria: Record<CategoriaInventario, string> = {
  estilo_motion: 'Estilos de motion',
  biblioteca_navegador: 'Navegador e JS',
  programa_e_guias: 'Programa e guias',
  vitrine_midia_vozes: 'Vitrine, música e vozes',
  dependencia_instalador: 'Instalador e runtime',
  auditoria_adicional: 'Auditoria e travas',
};

const rotulosSituacao: Record<SituacaoComponente, string> = {
  importado: 'Importado',
  importado_renomeado: 'Importado e renomeado',
  fora_do_git: 'Fora do git (runtime)',
  excluido: 'Excluído por decisão',
  bloqueado: 'Bloqueado / Pro',
  experimental: 'Experimental',
};

const botoesFiltro: readonly { id: FiltroCategoria; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todos' },
  { id: 'estilo_motion', rotulo: 'Estilos de motion' },
  { id: 'biblioteca_navegador', rotulo: 'Navegador e JS' },
  { id: 'programa_e_guias', rotulo: 'Programa e guias' },
  { id: 'vitrine_midia_vozes', rotulo: 'Vitrine, música e vozes' },
  { id: 'dependencia_instalador', rotulo: 'Instalador e runtime' },
  { id: 'auditoria_adicional', rotulo: 'Auditoria e travas' },
  { id: 'lacunas', rotulo: 'Lacunas desconhecidas' },
];

function IconeAviso({ tipo }: { tipo: TipoAvisoObrigatorio }) {
  if (tipo === 'gpl' || tipo === 'lacuna') return <ShieldAlert size={18} aria-hidden />;
  if (tipo === 'gsap') return <AlertTriangle size={18} aria-hidden />;
  return <Scale size={18} aria-hidden />;
}

/**
 * Página técnica de proveniência, inventário completo de licenças (LICENCAS.md)
 * e resumo da fronteira de UI das telas externas (OCE-52).
 */
export function ProvenienciaLicencas() {
  const [filtro, setFiltro] = useState<FiltroCategoria>('todas');
  const [busca, setBusca] = useState('');
  const idBusca = useId();

  const totalLacunas = useMemo(
    () => inventarioLicencasMorph.filter((item) => !item.licencaCompleta).length,
    [],
  );

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return inventarioLicencasMorph.filter((item) => {
      if (filtro === 'lacunas' && item.licencaCompleta) return false;
      if (filtro !== 'todas' && filtro !== 'lacunas' && item.categoria !== filtro) return false;
      if (!q) return true;
      return (
        item.nome.toLowerCase().includes(q) ||
        item.origem.toLowerCase().includes(q) ||
        item.licenca.toLowerCase().includes(q) ||
        item.observacao.toLowerCase().includes(q) ||
        (item.assetsDeclarados?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [filtro, busca]);

  return (
    <div className="tela morph-prov-tela" data-secao="proveniencia">
      <header className="morph-prov-cab">
        <p className="em-breve-selo">Área técnica · OCE-52</p>
        <h1>Proveniência e licenças</h1>
        <p className="morph-prov-intro">
          Registro técnico de origem, commit fixado, avisos legais obrigatórios e fronteira de UI do Motor MORPH.
          Identificadores e marca da fonte original ficam restritos a esta página técnica e aos avisos intactos em{' '}
          <code>engine/motor-morph/</code>.
        </p>
      </header>

      <section className="morph-prov-bloco" aria-labelledby="prov-origem-titulo">
        <div className="morph-prov-bloco-cab">
          <FileCheck2 size={18} aria-hidden />
          <h2 id="prov-origem-titulo">Origem e licença do código importado</h2>
        </div>
        <dl className="morph-prov-lista">
          <div>
            <dt>Repositório de origem</dt>
            <dd><code>{origemExternaMorph.repositorio}</code></dd>
          </div>
          <div>
            <dt>Projeto e versão de referência</dt>
            <dd>{origemExternaMorph.nomeOrigem} · {origemExternaMorph.versao} ({origemExternaMorph.arquivosNaOrigem} arquivos na origem)</dd>
          </div>
          <div>
            <dt>Commit fixado</dt>
            <dd>
              <code>{origemExternaMorph.commit}</code>
              <span className="morph-prov-nota"> (anteriores: {origemExternaMorph.commitsAnteriores.join(', ')})</span>
            </dd>
          </div>
          <div>
            <dt>Criador e copyright</dt>
            <dd>{origemExternaMorph.criador} · {origemExternaMorph.canalCriador} · {origemExternaMorph.copyright}</dd>
          </div>
          <div>
            <dt>Licença própria (LICENSE.md)</dt>
            <dd>{origemExternaMorph.licencaPropriaResumo}</dd>
          </div>
          <div>
            <dt>Política de uso no MORPH</dt>
            <dd>{origemExternaMorph.decisaoUso}</dd>
          </div>
          <div>
            <dt>Documentos legais preservados</dt>
            <dd className="morph-prov-chips">
              {origemExternaMorph.documentosLegais.map((doc) => (
                <code key={doc}>{doc}</code>
              ))}
            </dd>
          </div>
        </dl>
      </section>

      <section className="morph-prov-bloco" aria-labelledby="prov-resumo-titulo">
        <div className="morph-prov-bloco-cab">
          <ShieldCheck size={18} aria-hidden />
          <h2 id="prov-resumo-titulo">Cobertura do inventário</h2>
        </div>
        <div className="morph-prov-metricas">
          <article className="morph-prov-metrica">
            <strong>{inventarioLicencasMorph.length}</strong>
            <span>Componentes catalogados (100% de LICENCAS.md + auditoria)</span>
          </article>
          <article className="morph-prov-metrica">
            <strong>{inventarioLicencasMorph.filter((i) => i.categoria === 'estilo_motion').length}</strong>
            <span>Pacotes de estilo de motion declarados</span>
          </article>
          <article className="morph-prov-metrica">
            <strong>{inventarioLicencasMorph.filter((i) => i.categoria === 'dependencia_instalador').length}</strong>
            <span>Dependências externas do instalador</span>
          </article>
          <article className="morph-prov-metrica" data-alerta={totalLacunas > 0 || undefined}>
            <strong>{totalLacunas}</strong>
            <span>Lacunas registradas como desconhecidas</span>
          </article>
        </div>
      </section>

      <section className="morph-prov-bloco" aria-labelledby="prov-avisos-titulo">
        <div className="morph-prov-bloco-cab">
          <AlertTriangle size={18} aria-hidden />
          <h2 id="prov-avisos-titulo">Avisos legais obrigatórios (GPL, GSAP, CC BY e lacunas)</h2>
        </div>
        <div className="morph-prov-avisos">
          {avisosLegaisMorph.map((aviso) => (
            <article key={aviso.id} className="morph-prov-aviso" data-tipo={aviso.tipo}>
              <div className="morph-prov-aviso-topo">
                <IconeAviso tipo={aviso.tipo} />
                <h3>{aviso.titulo}</h3>
                <span className="morph-prov-selo">{aviso.licenca}</span>
              </div>
              <p>{aviso.resumo}</p>
              <p className="morph-prov-evidencia">Evidência: <code>{aviso.evidencia}</code></p>
            </article>
          ))}
        </div>
      </section>

      <section className="morph-prov-bloco" aria-labelledby="prov-inventario-titulo">
        <div className="morph-prov-bloco-cab">
          <Scale size={18} aria-hidden />
          <h2 id="prov-inventario-titulo">Inventário completo de componentes e licenças</h2>
        </div>

        <div className="morph-prov-controles">
          <div className="morph-prov-busca">
            <label htmlFor={idBusca} className="sr-only">Filtrar componentes, origens ou licenças</label>
            <Search size={16} aria-hidden />
            <input
              id={idBusca}
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Filtrar por componente, origem, licença ou fonte..."
            />
          </div>
          <div className="morph-prov-filtros" role="group" aria-label="Filtrar por categoria do inventário">
            {botoesFiltro.map((b) => (
              <button
                key={b.id}
                type="button"
                className="morph-prov-filtro"
                aria-pressed={filtro === b.id}
                onClick={() => setFiltro(b.id)}
              >
                {b.rotulo}
              </button>
            ))}
          </div>
        </div>

        <p className="morph-prov-contagem" role="status">
          Exibindo {itensFiltrados.length} de {inventarioLicencasMorph.length} componentes do inventário.
        </p>

        <div className="morph-prov-tabela-env">
          <table className="morph-prov-tabela">
            <thead>
              <tr>
                <th scope="col">Componente</th>
                <th scope="col">Categoria</th>
                <th scope="col">Origem</th>
                <th scope="col">Licença</th>
                <th scope="col">Situação</th>
                <th scope="col">Observações e ativos</th>
              </tr>
            </thead>
            <tbody>
              {itensFiltrados.map((item) => (
                <tr key={item.id} data-lacuna={!item.licencaCompleta || undefined}>
                  <th scope="row">
                    <strong>{item.nome}</strong>
                  </th>
                  <td>{rotulosCategoria[item.categoria]}</td>
                  <td>{item.origem}</td>
                  <td>
                    <span>{item.licenca}</span>
                    {item.lacunaLicenca && (
                      <p className="morph-prov-lacuna">
                        <AlertTriangle size={14} aria-hidden />
                        <span>Lacuna (desconhecida): {item.lacunaLicenca}</span>
                      </p>
                    )}
                  </td>
                  <td>
                    <span className="morph-prov-situacao" data-situacao={item.situacao}>
                      {rotulosSituacao[item.situacao]}
                    </span>
                  </td>
                  <td>
                    <span>{item.observacao}</span>
                    {item.assetsDeclarados && (
                      <p className="morph-prov-assets">Ativos declarados: {item.assetsDeclarados}</p>
                    )}
                  </td>
                </tr>
              ))}
              {itensFiltrados.length === 0 && (
                <tr>
                  <td colSpan={6} className="morph-prov-vazio">
                    Nenhum componente corresponde ao filtro atual.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="morph-prov-bloco" aria-labelledby="prov-fronteira-titulo">
        <div className="morph-prov-bloco-cab">
          <ShieldCheck size={18} aria-hidden />
          <h2 id="prov-fronteira-titulo">Fronteira de UI das telas externas (portar vs montar isolado)</h2>
        </div>
        <p className="morph-prov-nota">
          Matriz completa das 31 áreas externas e do casco original documentada em{' '}
          <code>docs/morph/33-fronteira-ui-telas.md</code> (requisito para a timeline e vistas de OCE-66).
        </p>
        <div className="morph-prov-tabela-env">
          <table className="morph-prov-tabela">
            <thead>
              <tr>
                <th scope="col">Decisão</th>
                <th scope="col">Áreas externas cobertas</th>
                <th scope="col">Fronteira aplicada</th>
              </tr>
            </thead>
            <tbody>
              {resumoFronteirasTelasMorph.map((linha) => (
                <tr key={linha.estrategia}>
                  <th scope="row"><strong>{linha.estrategia}</strong></th>
                  <td><code>{linha.telas}</code></td>
                  <td>{linha.regra}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
