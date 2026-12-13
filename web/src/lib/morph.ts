import type { SecaoMorph } from './rota';

export const secoesInfo: Record<SecaoMorph, { titulo: string; resumo: string }> = {
  estudio: { titulo: 'Estúdio', resumo: 'Visão geral da esteira de produção: do roteiro ao vídeo revisado.' },
  roteiro: { titulo: 'Roteiro', resumo: 'Engenharia de roteiro, rascunhos e revisões imutáveis.' },
  voz: { titulo: 'Voz e narração', resumo: 'Narração local por etapa, com amostras e aprovação.' },
  cenas: { titulo: 'Cenas e mídia', resumo: 'Cenas, imagens e clipes ligados ao roteiro aprovado.' },
  render: { titulo: 'Render', resumo: 'Fila de render no Samnote com executor no SamPC.' },
  biblioteca: { titulo: 'Biblioteca criativa', resumo: 'Catálogo de estilos, Studio Lab e memória criativa.' },
  proveniencia: { titulo: 'Proveniência e licenças', resumo: 'Inventário técnico de origem, commit, licenças e fronteira de UI.' },
};
