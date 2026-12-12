# Modelo de relatório de milestone MORPH

Salve um relatório canônico por milestone em `docs/morph/` ao concluir sua entrega. Preencha apenas com evidências verificáveis; mantenha explícitas as lacunas e itens não demonstrados. Em caminhos locais, use paths relativos ao repositório ou placeholders de ambiente (por exemplo, `<home do TARS>/scripts/...`), sem nomes de usuário ou diretórios pessoais da máquina.

```markdown
# Relatório <Mxx> — <nome do milestone>

- Estado: <em andamento | concluído | bloqueado>
- Versão: <versão interna/release candidate/tag, ou “sem versão”>
- Commit: <SHA completo e branch de integração>
- Issues: <OCE-xx — estado e resultado>
- PRs: <número/URL — estado, checks e revisão>

## Funcionalidades e classificação

- Importadas: <itens preservados da base externa>
- Adaptadas: <itens modificados para o MORPH/TARS>
- Preservadas: <comportamentos existentes mantidos>
- Excluídas: <itens fora de escopo ou removidos, com justificativa>
- Pendentes: <itens que faltam, motivo e milestone/issue destino>

## Bloqueios

- <bloqueio, impacto, responsável/condição de liberação; ou “nenhum”>

## Evidências e testes

- Evidências: <links, artefatos, logs, hashes e local de armazenamento>
- Testes: <comando/cenário, ambiente e resultado observado>
- Não demonstrado: <cenários não executados; não os marque como aprovados>

## Recursos e máquinas

- Recursos: <CPU, RAM, disco, GPU, uso de modelo/serviço; custo autorizado ou zero>
- Máquinas: <nome, sistema/ambiente e função>

## URLs

- Repositório/branch: <URL>
- Issues: <URLs>
- PRs/checks/revisões: <URLs>
- Evidências: <URLs ou caminhos acessíveis>

## Próxima ação

- <ação concreta, responsável e condição para considerar concluída>
```

## Exemplo de estrutura preenchida

O exemplo abaixo mostra a forma do relatório, não declara um milestone como concluído.

```markdown
# Relatório M01 — Auditoria, importação e foundation

- Estado: em andamento
- Versão: sem versão
- Commit: `<sha da integração>` em `main`
- Issues: OCE-48 e OCE-49 — documentação em PR; teste real de retomada pendente
- PRs: <URL> — checks/revisão a confirmar

## Funcionalidades e classificação

- Importadas: conforme inventário de proveniência do M01
- Adaptadas: procedimentos documentais MORPH/TARS deste PR
- Preservadas: fluxos existentes do Dashboard fora do escopo documental
- Excluídas: OmniVoice, conforme decisão registrada
- Pendentes: setup Orca `npm ci`; teste real de retomada (OCE-49)

## Bloqueios

- Demonstração de retomada depende do teste real que será feito pelo TARS.

## Evidências e testes

- Evidências: PR <URL>; comentários de checkpoint nas OCE-48 e OCE-49
- Testes: <comandos e resultados reais>
- Não demonstrado: retomada após morte/limite de uso; setup em workspace filho novo

## Recursos e máquinas

- Recursos: sem consumo pago solicitado
- Máquinas: Orca local em Windows; teste de setup ainda pendente

## URLs

- Repositório/branch: <URL>
- Issues: <OCE-48>, <OCE-49>
- PRs/checks/revisões: <URL>
- Evidências: <links>

## Próxima ação

- TARS executa e registra teste real de retomada; responsável pelo PR acompanha os checks/revisões.
```
