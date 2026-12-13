# Registro de decisões (M01)

Decisões técnicas reversíveis tomadas na M01 sob a autorização do complemento
aprovado pelo Samuel em 2026-12-12. Divergências com o spec aparecem como
decisões, nunca como reescrita silenciosa.

| ID | Decisão | Motivo | Reversível | Issue |
| --- | --- | --- | --- | --- |
| D-01 | Uso do código externo estritamente privado e interno; compartilhar fica bloqueado | Licença exige vídeo antes de compartilhar e proíbe redistribuição paga | Sim, por decisão do Samuel | OCE-46 |
| D-02 | Clone, venv, cache e saídas do baseline em a pasta de trabalho do Samnote, fora de qualquer git | C: do Samnote chegou a 0 GB livres e derrubou a sessão anterior | Sim | OCE-44 |
| D-03 | Instalador do motor externo não é executado; provisionamento mínimo e manual em T: | O instalador baixa ~10 GB, cria atalho, usa `ExecutionPolicy Bypass` e instala OmniVoice | Sim | OCE-44 |
| D-04 | Baseline roda no "modo PC fraco" do próprio motor | Samnote tem GTX 850M de 2 GB, abaixo do mínimo (4 GB e driver 551.76) | Sim | OCE-69 |
| D-05 | Vozes prontas (FLEURS) não são importadas | Servem só à clonagem do OmniVoice, que foi excluído | Sim | OCE-46 |
| D-06 | Narração do baseline gerada com a voz offline do Windows ("Microsoft Maria", pt-BR) e importada como locução | Sem OmniVoice e sem provedor pago; testa o caminho de locução importada (história 55) | Sim | OCE-44 |
| D-07 | Extensão de navegador classificada como bloqueada na 1.0 | Permissão `debugger`, automação de sites de terceiros, rota autorizada é AXIS via Whisk/Flow | Sim, por decisão do Samuel | OCE-55 |
| D-08 | Atualizador, reparador de instalação, chat de suporte, link de Discord e tela de site de terceiros removidos da importação | Rede sem necessidade e instaladores com `Bypass`; o TARS faz suporte | Sim | OCE-46 |
| D-09 | O PRD v1 do Dashboard (acesso mobile e pela internet fora de escopo) precisa de adendo para o MORPH | O spec exige acesso por Tailscale pelo celular e o Review Center já usa `PAINEL_PUBLIC_URL` | Sim | OCE-51 |
| D-10 | Rotas do MORPH entram por módulo próprio (`server/src/morph/`) e contratos em `shared/morph.ts` | `main.ts` é uma cadeia única de `if` e `shared/contrato.ts` colide entre PRs | Sim | OCE-47 |
| D-11 | Ordem dos PRs abertos: #18, depois #15, depois shell (M02); nada mergeado pela M01 | #18 tem 1 conflito, #15 tem 7 e colide com navegação e contrato | Sim | OCE-50 |
| D-12 | Setup do workspace no Orca chama `pnpm`; o repositório usa npm. Usar `npm ci` e corrigir o setup | `pnpm` não está instalado | Sim | OCE-48 |
| D-13 | Direção e roteiro no baseline respondidos pelo agente da sessão no modo "IA guia", sem chamadas pagas | Direção exige IA; o modo "IA guia escreve" existe no motor | Sim | OCE-53 |
| D-14 | Motor falará só com o Dashboard (loopback, token local) e nunca será exposto por Tailscale | O motor não tem autenticação | Não aplicável | OCE-47 |
| D-15 | Issues filhas criadas no projeto "TARS \| Engenharia e automações", com prefixo `[Mxx]`; migrar depois para o projeto dedicado sem duplicar | Complemento E | Sim | OCE-44 |
| D-16 | Teste de referência (bloco d) passa para o SamPC por SSH; o baseline do Samnote fica como evidência do modo PC fraco, interrompido no render por falta de RAM | Samuel autorizou o SamPC; o Samnote não tem RAM livre para o render | Sim, via coordenador | OCE-69 |
| D-17 | Venv principal do SamPC usa Python 3.12 baixado por `uv` dentro da pasta de trabalho; venv da GPU fica em 3.11 com PyTorch cu126 | `requirements.txt` exige numpy 2.5.4 (Python 3.12+); a GTX 1060 (Pascal) exige cu126 | Sim | OCE-69 |
| D-18 | A fila de render vive no SQLite do Dashboard, com lease, heartbeat, cerca (fencing token) por job, backoff exponencial contado do vencimento, limite de tentativas e chave de idempotência `sha256(etapa + entradas)` | Complemento B: executor antigo que volta depois de perder o lease não pode gravar; a fila sobrevive ao reinício do backend | Sim | OCE-68 |
| D-19 | O SamPC é alcançado só por SSH a partir do Samnote: o coordenador lança `ssh -R` (túnel reverso para o loopback do Dashboard) e o executor fala com o Dashboard pela ponta do túnel; token pela entrada padrão; Dashboard nunca exposto na rede | Decisão do dono: o SamPC é sempre acessado por SSH (chave já configurada); a regra D-14 (loopback) continua valendo | Sim | OCE-68 |
| D-20 | O render roda numa cópia de trabalho do projeto e a saída ganha nome novo (`projeto-job-cerca-hash`), com `COPYFILE_EXCL` e índice único no caminho; o arquivo só fica disponível depois de validado (duração, streams, codecs, áudio audível) | Nunca sobrescrever master nem revisão; FFprobe isolado não basta (áudio mudo passa) | Sim | OCE-68 |
| D-21 | O executor é um processo sem IA que sobe o motor sob demanda e sai quando a fila esvazia; sem SamPC, os jobs esperam na fila e não consomem tentativa | Nenhum worker de IA vivo esperando render; SamPC desligado é situação normal | Sim | OCE-68 |
| D-22 | `desde` nas opções de `rodarEtapa` da Engine port: refaz a partir de uma etapa (o motor recebe `forcar`); `refazer` sozinho continua refazendo só a etapa final | O render real precisa refazer `render_cenas` e `montagem` sem tocar roteiro, voz e mídia | Sim | OCE-68 |
| D-23 | O arquivo validado volta ao Samnote por `scp` (SSH), conferido por tamanho e SHA-256, gravado em `render-recebidos/<2>/<sha256>/<nome>` com `link` exclusivo e registrado em `manifesto.json` (formato de ativo do `versao.json`); origem restrita à pasta de saída do executor | Levar o arquivo sem sobrescrever nada e sem confiar no caminho declarado pelo executor | Sim | OCE-69 |
| D-24 | Configuração do farm: 1 job por vez, lease 90 s, heartbeat 30 s, 5 tentativas, ocioso 30 s; ligar o manifesto ao `episodio.json` do TARS-BRAIN fica com OCE-60/76 | Fatos medidos no SamPC (GPU 6 GB, render+montagem em ≈34 s) | Sim | OCE-69 |
| D-25 | Papel-alvo: Samnote é o plano de controle 24/7 e executor leve; SamPC é executor pesado opcional | SQLite e coordenação vivem no Samnote; executor local e SamPC por SSH existem, mas o código ainda não classifica jobs por peso | Sim | OCE-43 |
| D-26 | Despacho por manifestos de capacidade, IDs de executor independentes do host e fallback apenas para destinos compatíveis e autorizados são direção futura; VPS e pool de workers não entram agora | O código atual suporta um executor configurado por vez e não faz negociação de capacidade nem fallback | Sim | OCE-43 |
