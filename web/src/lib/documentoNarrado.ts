import { fromMarkdown } from 'mdast-util-from-markdown';

type NoMarkdown = ReturnType<typeof fromMarkdown>['children'][number];
const marcador = /^(B\d{1,3}|CTA\d{1,3})(?!\w)/i;
const arquivo = (caminho: string) => caminho.split(/[\\/]/).at(-1)?.toUpperCase();
export const eRoteiroNarrado = (caminho: string) => arquivo(caminho) === 'ROTEIRO-NARRADO.MD';
export const eEstruturaNarrativa = (caminho: string) => arquivo(caminho) === 'ESTRUTURA-NARRATIVA.MD';

export interface BlocoNarrado {
  id: string;
  titulo: string;
  linha: number;
  markdown: string;
  linhasParagrafos: number[];
}

function trechos(markdown: string) {
  const nos = fromMarkdown(markdown).children;
  const definicoes = nos.filter((no: NoMarkdown) => no.type === 'definition').map(no => ({
    inicio: no.position!.start.offset!, fim: no.position!.end.offset!,
  }));
  const cabecalhos = nos.flatMap(no => {
    if (no.type !== 'heading' || no.depth < 2 || no.children[0]?.type !== 'text') return [];
    const id = no.children[0].value.match(marcador)?.[0].toUpperCase();
    if (!id) return [];
    const titulo = no.children.map(parte => 'value' in parte ? parte.value : '').join('').trim();
    return [{ id, titulo, inicio: no.position!.start.offset!, corpo: no.position!.end.offset!, linha: no.position!.start.line }];
  });
  function recortar(inicio: number, fim = markdown.length) {
    const externas = definicoes.filter(item => item.inicio < inicio || item.inicio >= fim);
    return [markdown.slice(inicio, fim).trim(), ...externas.map(item => markdown.slice(item.inicio, item.fim))].join('\n\n');
  }
  return { cabecalhos, recortar };
}

export function blocosNarrados(markdown: string): BlocoNarrado[] {
  const { cabecalhos, recortar } = trechos(markdown);
  if (new Set(cabecalhos.map(item => item.id)).size !== cabecalhos.length) return [];
  return cabecalhos.map(({ id, titulo, corpo, linha }, indice) => {
    const conteudo = recortar(corpo, cabecalhos[indice + 1]?.inicio);
    const linhasParagrafos = fromMarkdown(conteudo).children
      .filter(no => no.type === 'paragraph').map(no => no.position!.start.line);
    return { id, titulo, linha, markdown: conteudo, linhasParagrafos };
  });
}

export function estruturaNarrativa(markdown: string) {
  const { cabecalhos, recortar } = trechos(markdown);
  return {
    introducao: recortar(0, cabecalhos[0]?.inicio),
    blocos: new Map(cabecalhos.map(({ id, corpo }, indice) => [
      id, recortar(corpo, cabecalhos[indice + 1]?.inicio),
    ])),
  };
}
