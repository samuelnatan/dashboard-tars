# Engine port, supervisor e rotas do Motor MORPH (OCE-47)

O servidor do Dashboard fala com o Motor MORPH só pela **Engine port**
(`server/src/morph/porta.ts`). Há três implementações:

| Modo (`MORPH_MOTOR`) | O que é | Uso |
| --- | --- | --- |
| `desligado` (padrão) | Todas as chamadas falham com "não está ligado"; `saude` responde `desligado` | Instalação sem o motor |
| `fake` | Em memória (`fake.ts`), determinística | Testes |
| `real` | Supervisor sobe o motor importado e o adaptador `MotorHttp` fala HTTP em `127.0.0.1` | Produção |

## Rotas

Ficam atrás da validação de Host que o servidor já tem.

| Rota | Resposta |
| --- | --- |
| `GET /api/morph/saude` | `estado` (`desligado`, `iniciando`, `ligado`, `reiniciando`, `falhou`), `reinicios`, `porta`, `pid`, `desde`, `aviso` |
| `GET /api/morph/capacidades` | versão, etapas, estilos de motion, formatos (`16:9`) e `omnivoice: false`; `503` se o motor está desligado |

O token nunca aparece em nenhuma resposta.

## Supervisor

- Escolhe uma porta livre em loopback e passa ao motor por `MOTOR_MORPH_PORTA`.
- Gera o token **uma vez** (arquivo `dashboard-token` na pasta de dados, modo 0600) e o grava em
  `cache/credencial_local.json`, que é de onde o motor lê a credencial. O motor exige o cabeçalho
  `X-Motor_MORPH-Chave`, recusa Host fora de `127.0.0.1` ou `localhost` (403) e pedido sem token (401).
- Reinicia o motor quando ele cai, com espera crescente. Passando de 3 quedas em 60 s, o estado vira
  `falhou`, com aviso, e não há laço infinito.
- O estado dos projetos vive no disco do motor (`MORPH_DADOS`), então sobrevive ao reinício.
- `engine/iniciar-motor.py` só define a porta e chama o servidor do motor; não altera a pasta importada.

## Variáveis

| Variável | Para quê |
| --- | --- |
| `MORPH_MOTOR` | `desligado`, `fake` ou `real` |
| `MORPH_DADOS` | Pasta de dados do motor (absoluta). Obrigatória no modo `real` |
| `MORPH_PYTHON` | Python com as dependências do motor (padrão `python`) |
| `MORPH_COMANDO` | Lista JSON com o comando completo (testes) |
| `MORPH_REINICIO_MS` | Espera fixa entre reinícios (testes) |

## Achados com o motor real (SamPC, GPU)

- `POST /api/projetos` **inicia a produção** por padrão. O adaptador manda `iniciar: false` e roda as
  etapas explicitamente.
- `GET /api/estado` falha sem OmniVoice (lê as vozes). O adaptador usa `GET /api/motion/estilos`. A
  limpeza fica na OCE-59.
- O motor lista também a etapa `cenas_claude` (inativa); a Engine port expõe só as nove etapas do fluxo.
- 9:16 e cortes seguem travados (versão paga); a Engine port só aceita `16:9`.

## Testes

`server/test/morph-http.test.ts` e `server/test/morph-motor.test.ts`, com `node --test`:

- API HTTP com SQLite temporário e a Engine fake (Host estranho recusado, `saude` e `capacidades`);
- o mesmo contrato roda contra o fake e contra o adaptador real, com um processo-motor de teste
  (`server/test/fixtures/motor-falso.mjs`);
- recusa sem token, com token errado e com Host fora de loopback; o motor não escuta fora de `127.0.0.1`;
- reinício do motor: o supervisor reconecta e o projeto continua lá (complemento B);
- limite de quedas: estado `falhou`, sem laço.

O mesmo contrato também foi executado contra o **Motor MORPH real** no SamPC: capacidades (11 estilos),
401 sem token, 403 com Host estranho, criação, etapa `roteiro`, reinício forçado do processo e projeto
preservado. Essa execução é manual (o motor real não roda no CI).
