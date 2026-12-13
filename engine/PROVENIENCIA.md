# Proveniência do Motor MORPH

`engine/motor-morph/` é código de terceiros importado para uso **privado e interno**
(decisão D-01). Compartilhar, redistribuir ou publicar continua bloqueado pela
licença de origem.

| Item | Valor |
| --- | --- |
| Origem | github.com/Suaviiiii/PANDORA-Studio (PANDORA Gratuito 1.0.2) |
| Commit fixado | `8ea525b62651d3cd618de88edeed20f969befdf6` |
| Criador original | Suavi (canal @SidSuavi) |
| Licença | `engine/motor-morph/LICENSE.md` e `LICENCAS.md`, sem alteração |
| Importação | `scripts/morph-import/importar.py` |
| Prova | `scripts/morph-import/verificar.py` |

A pasta `engine/motor-morph/` é **gerada**: não edite à mão. Para mudar o que entra,
altere `scripts/morph-import/regras.py` e rode de novo.

## Como reproduzir

```sh
git clone https://github.com/Suaviiiii/PANDORA-Studio.git /caminho/pandora-studio
python scripts/morph-import/importar.py --fonte /caminho/pandora-studio
python scripts/morph-import/verificar.py --fonte /caminho/pandora-studio
```

O script lê o commit fixado com `git archive`, então não depende do checkout da fonte.
Ele só usa a biblioteca padrão do Python e nunca executa código importado.

## O que fica de fora

| Exclusão | Motivo |
| --- | --- |
| `vitrine` (`pandora/web/vitrine/`, `motion_pacotes/_vitrine/`, telas e estilo da vitrine) | Demonstrações da versão paga |
| OmniVoice (`omnivoice_motor/`, `pandora/nucleo/voz/omnivoice/`, requisitos) | Excluído por decisão |
| `pacotes/vozes-prontas.zip` | Só serve à clonagem do OmniVoice |
| `extensao/` | Extensão de navegador bloqueada na 1.0 |
| `docs/readme/` | Imagens de divulgação da versão paga |
| `ATUALIZAR_PANDORA.bat` | Atualizador por `git fetch` removido |
| `pandora/web/nova/` | Interface compilada (artefato de build); a interface é o Dashboard |
| `interface/` (código-fonte da interface do motor) | O Dashboard é a interface; as telas de voz e vitrine citavam OmniVoice (OCE-59) |
| `docs/` e `README.md` do motor | Documentação do motor externo, cita OmniVoice e a versão paga; a documentação do MORPH vive em `docs/morph/` (OCE-59) |
| `pandora/web/arquitetura/` | Diagrama animado que descreve o OmniVoice (OCE-59) |
| `pandora/estudios/voz/` | Gaveta de estúdio opcional: biblioteca de vozes clonadas e ajustes do OmniVoice (OCE-59) |
| Binários (vídeo, áudio, imagem, fonte, modelo, zip) | Nunca entram no git |
| GSAP, `runtime/`, `config.json`, chaves | Provisionados fora do git |

Cada arquivo da fonte tem uma linha em `engine/motor-morph/MANIFESTO.json` (ação,
motivo, SHA-256 de origem e de destino).

## O que a renomeação muda

Só a marca: `PANDORA`, `Pandora` e `pandora` viram `MOTOR MORPH`, `Motor MORPH` e
`motor_morph` (pacote Python, variáveis de ambiente, caminhos, textos). Os dois
cabeçalhos legais de cada arquivo (copyright e SPDX), `LICENSE.md`, `LICENCAS.md` e
`licencas/` ficam intactos. Endereços da origem viram `https://origem.invalid/`, o
que desliga qualquer chamada ao repositório original. Os fins de linha passam a LF.

## O que o verificador prova

1. A pasta é exatamente o que o script gera (sem arquivo a mais ou a menos).
2. Origem e destino só diferem em renomeações e fim de linha.
3. `LICENSE.md` e `LICENCAS.md` são idênticos à origem, byte a byte.
4. Não há binário, GSAP, `config.json`, chave nem pasta excluída.
5. Não sobra `PANDORA` nem o nome do criador fora dos avisos legais.
6. Tudo o que o git rastreia é exatamente a pasta gerada (um `.gitignore` não engole arquivo).
7. Menções a OmniVoice e vitrine ficam limitadas a `scripts/morph-import/RESIDUOS.json`, que desde a OCE-59 está **vazio**.
8. Os arquivos remendados (ação `remendado` no manifesto) são reproduzidos byte a byte, a partir dos remendos versionados.

## Remendos (camada de lógica, OCE-59)

Tirar o OmniVoice e a vitrine paga exige mudar lógica, não só texto. Isso vive em
`scripts/morph-import/remendos.py`: trocas exatas e versionadas aplicadas depois da
renomeação. Um remendo que não casa com o texto de origem para a importação (nunca
aplica pela metade). O manifesto marca cada arquivo remendado (`remendado`, com a
contagem de remendos). O que mudam:

- `GET /api/estado` não depende mais do OmniVoice (antes dava erro 500 sem ele).
- `POST /api/projetos` não inicia a produção sozinho: só com `"iniciar": true`.
- Voz local (clonagem) removida: `vozlab_ok()` é falso, `/api/vozlab/**` responde 410, o instalador
  não cria o ambiente da voz nem baixa o modelo, nenhuma biblioteca de vozes clonadas.
- Fish Audio narra só com uma voz já registrada na conta (`reference_id`, chave `fish_voz`); sem ela
  falha com `FISH_SEM_VOZ`. Nunca envia amostra de áudio (não clona).
- O motor de voz padrão deixa de ser a voz local: sem escolha, falha clara em vez de voz qualquer.
- O campo `vitrine` dos estilos de motion vira `cena_previa` (cena usada na prévia); a rota estática da
  vitrine paga some.

Prova: `server/test/morph-omnivoice.test.ts` (grep em nomes e conteúdo, instalador, modelos e
dependências, importação real do motor).

## Overlay local OCE-64 (temporário)

O PR #48 aplica um overlay mínimo sobre a importação fixada: troca apenas acessos JavaScript inválidos `window.MOTOR MORPH` por `window.MOTOR_MORPH` em `motor_html/render.mjs` e nos scripts de `_comum`, `hyperframes.vignelli`, `hyperframes.warm-grain`, `lemo.archive-lighttable`, `lemo.kino-montage`, `lemo.satellite-briefing`, `herk.vox-explainer` e `mg15.12-aurora-glass`. No mesmo `render.mjs`, preserva o diagnóstico de `error.cause` e redige erros das saídas auxiliares. Textos de apresentação, comentários, avisos legais e arquivos de licença não foram alterados.

Este overlay ainda não está em `scripts/morph-import/remendos.py`: `MANIFESTO.json` continua descrevendo o produto da importação anterior e seus hashes de destino não cobrem estes arquivos. Uma reimportação apagaria o overlay; a reprodução byte a byte exige incorporar essas trocas pontuais aos remendos e regenerar o manifesto em uma etapa posterior com a fonte fixada. A hipótese de que o identificador inválido causou `Waiting failed` continua sem confirmação por render real.

## Binários de runtime (OCE-64)

O importador descarta fontes (`.ttf/.otf/.woff*`), imagens, vídeos e o GSAP; o motor os lê em tempo de render. O que foi descartado volta por provisão local, nunca pelo git: `scripts/morph-import/provisionar_binarios.py` (fontes, do commit fixado, só as declaradas no CSS do estilo e ausentes, conferidas por SHA-256) e o npm do `instalar.ps1` para o GSAP 3.14.2. `conferirFontesDoEstilo` acusa a falta antes do render.
