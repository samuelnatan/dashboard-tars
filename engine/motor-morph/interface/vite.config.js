// A saída vai para motor_morph/web/nova (commitada): o cliente não precisa de Node. O Python serve em /nova com a credencial.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// O CSS é um só para o programa inteiro. O que a entrada (main.jsx) carrega é de todos; qualquer outro arquivo de src/estilo
// é de uma tela e sai CERCADO: só vale dentro de quem tem a classe e-<arquivo>, que ferramentas/juntar_telas.py põe em cada
// endereço. Sem a cerca, em 01/12 a tela do projeto desmontou o Início e o painel (.pedido e .seg-pilula com o mesmo nome).
const COMUNS = new Set([...readFileSync(new URL('./src/main.jsx', import.meta.url), 'utf8').matchAll(/estilo\/([\w-]+)\.css/g)].map(m => m[1]));

function cercarCss() {
  return {
    name: 'motor_morph-cerca-css',
    enforce: 'pre',
    transform(css, id) {
      const m = /\/src\/estilo\/([\w-]+)\.css(?:$|\?)/.exec(id.replace(/\\/g, '/'));
      if (!m) return null;
      // o compactador de CSS, ao ver "backdrop-filter" seguido de "-webkit-backdrop-filter", ficava só com o segundo, que o
      // Chrome não entende: o vidro fosco sumia. Sem o prefixo na fonte, ele mesmo põe os dois na saída.
      css = css.replace(/-webkit-backdrop-filter\s*:[^;}]+;?/g, '');
      if (COMUNS.has(m[1])) return { code: css, map: null };
      // @keyframes não pode ficar dentro de @scope: vai para fora
      let fora = '', dentro = '', i = 0;
      const quadros = /@(?:-webkit-)?keyframes\s+[\w-]+\s*\{/g;
      for (let q; (q = quadros.exec(css));) {
        let j = quadros.lastIndex;
        for (let n = 1; n && j < css.length; j++) n += (css[j] === '{') - (css[j] === '}');
        dentro += css.slice(i, q.index);
        fora += css.slice(q.index, j) + '\n';
        i = quadros.lastIndex = j;
      }
      return { code: `${fora}@scope (.e-${m[1]}) {\n${dentro}${css.slice(i)}\n}\n`, map: null };
    },
  };
}

export default defineConfig({
  plugins: [cercarCss(), react()],
  base: '/nova/',
  build: {
    outDir: '../motor_morph/web/nova',
    emptyOutDir: true,
    sourcemap: false, // o servidor não entrega .map
    rollupOptions: {
      output: {
        // um ponto só por nome de arquivo (regra do servidor) e nome previsível para a parte paga (Shorts)
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
