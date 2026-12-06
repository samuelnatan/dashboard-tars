import type { RevisaoVideo } from '../dados/contrato';
import { rotaRevisao } from '../lib/rota';

export function AvisoRevisaoSubstituida({ revisao }: { revisao: RevisaoVideo }) {
  if (revisao.estado !== 'substituida') return null;
  const atual = revisao.revisao_atual;
  return <p className="review-notice">
    Esta versão foi substituída e fica disponível para consulta.
    {atual && <> <a href={rotaRevisao(atual.id, atual.artefato_principal)}>Abrir revisão atual ({atual.versao})</a>.</>}
  </p>;
}
