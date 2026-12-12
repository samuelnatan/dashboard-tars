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
6. Tudo o que o git rastreia é exatamente a pasta gerada (um `.gitignore` não engole arquivo; a única exceção aberta é `interface/.env.production`, que só traz `VITE_SO_NOVA=1`).
7. Menções a OmniVoice e vitrine ficam limitadas a `scripts/morph-import/RESIDUOS.json`.

## Resíduos conhecidos (para a OCE-59 e a M06)

Ficam menções a OmniVoice e vitrine em código que **referencia módulos excluídos**
(importações dentro de funções, textos de tela, instaladores). Removê-las exige mudar
lógica, o que esta importação não faz. A remoção, com teste de ausência, é da OCE-59;
a lista exata está em `scripts/morph-import/RESIDUOS.json`.
Também ficam, sem uso: os instaladores `.bat` e `instalador/` (não são executados) e
as telas da interface (`interface/`), que o Dashboard substitui.
