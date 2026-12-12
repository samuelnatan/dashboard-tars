# Oráculo

CRM editorial local para organizar canais, briefings, referências e conteúdos. O Oráculo é um aplicativo independente, com a mesma interface prevista para a integração posterior pelo Motor MORPH.

## Como abrir

No Windows, com Node.js 22 ou mais recente, dê dois cliques em `ABRIR_ORACULO.bat`. Ele liga o servidor escondido e abre o Oráculo no navegador padrão do PC: em janela própria quando o navegador permite (Brave, Edge, Chrome, Vivaldi) e numa aba normal nos outros. Pelo terminal, também dá para rodar o comando abaixo nesta pasta.

```powershell
npm.cmd start
```

Abra [Oráculo no navegador](http://127.0.0.1:4173). Mantenha o terminal aberto enquanto usa o app. Use o mesmo perfil e endereço para acessar os dados locais. O Oráculo começa vazio: crie um canal ou use **Importar canais** com um arquivo de canais do Oráculo (JSON). Arquivos com dados reais ficam fora do git.

`npm.cmd test` executa os testes de calendário, importação, prévia Markdown e criptografia. O app usa HTML, CSS e módulos JavaScript, com um servidor Node.js sem dependências. Como o primeiro escopo é uma aplicação local, IndexedDB e Web Crypto cobrem a persistência e o cofre com o runtime do navegador. Isso permite distribuir e testar o protótipo sem instalar pacotes nem compilar.

## Telas e fluxo

| Área | Fluxo |
| --- | --- |
| Página inicial | Calendário de todos os canais, com o nome do canal em cada conteúdo; criar, editar e arrastar entre dias dali. Embaixo, a carteira: buscar por nome ou plataforma, filtrar por status, criar, editar, apagar e importar canais. `Ctrl+K` abre a busca. Conteúdo com data passada e ainda não publicado aparece como **Atrasado**. |
| Ficha do canal | Abrir a visão geral de estratégia e conteúdos em andamento. Navegar pelas abas com as notas do canal acessíveis. |
| Conteúdos | Registrar ideias com ou sem data, filtrar por status e editar conteúdo pela lista. |
| Agenda | Navegar por mês ou lista. Criar, editar e reagendar pelo editor ou arrastando entre os dias da grade. |
| Notas | Clicar numa nota estica a barra de notas por cima do meio, com as pastas à esquerda e o texto à direita. **Concluir** salva e fecha. Alterne entre **Editar** e **Ler**; o texto também é salvo sozinho após uma pausa e `Ctrl+S` salva na hora. Em **Propriedades**, ajuste tipo e pasta. O tipo **Caso de estudo** oferece um modelo para notas novas. |
| Prints e vault | Adicionar imagens à pasta **Prints** ou importar a pasta raiz de um vault. O app cria uma cópia no canal atual, preserva pastas representadas por arquivos e pode abrir imagens ou baixar anexos. |
| Briefing | Editar e salvar nicho, público, tom de voz, metas, referências e diretrizes do canal. |
| Logins | Guardar o login de cada conta do canal: serviço, e-mail, usuário, senha e observações. A senha fica escondida, com Mostrar e Copiar. Sem trava. Exportar o TXT pede confirmação. |

Em telas estreitas, os canais e as notas aparecem em gavetas. A aba Agenda abre como lista no celular e também oferece a grade mensal. As transições da carteira, ficha, gavetas e editores respeitam a configuração de movimento reduzido do dispositivo.

## Modelo de dados

| Entidade | Campos principais | Relação e armazenamento |
| --- | --- | --- |
| Canal | `id`, `name`, `platform`, `stage`, `color`, `createdAt`, `revision` | Registro principal em `channels`. Canais anteriores sem status aparecem como ativos. |
| Post | `id`, `title`, `date`, `time`, `format`, `status`, `description` | Lista no canal. A data é opcional para ideias e obrigatória quando o status é Agendado. |
| Pasta | Caminho relativo e hierarquia dada pelos segmentos | Lista no canal, incluindo pastas vazias criadas no app. |
| Nota | `id`, `title`, `type`, `folder`, `path`, `markdown`, `updatedAt` | Lista no canal. O caminho serve à árvore e à resolução de links. |
| Anexo | `id`, `channelId`, `path`, `name`, `mime`, `bytes`, `blob`, `createdAt` | Registro em `assets`, indexado por canal. Uma nota pode referenciá-lo pelo caminho. |
| Briefing | `niche`, `audience`, `voice`, `goals`, `references`, `guidelines` | Um documento estruturado por canal. |
| Cofre | `id` do canal, `salt`, `iv`, `ciphertext`, `revision` | Registro em `credentials`. O TXT cifrado contém serviço, login, senha e observações por conta. |

As importações gravam os metadados e os arquivos na mesma transação. Uma nova importação com o mesmo nome recebe uma pasta própria. Revisões protegem contra sobrescrita de uma edição mais recente em outra aba. O Markdown é conservado como fonte editável e pode ser baixado. A prévia cobre os elementos mais usados, incluindo wiki-links, imagens locais, callouts, tabelas e tarefas. Plugins, configurações do Obsidian, pastas ocultas e pastas vazias de origem ficam fora da importação. Links ambíguos precisam de caminho explícito e renomear uma nota pode exigir ajustar links que apontam para ela.

## Dados e segurança

Os dados ficam no IndexedDB do navegador. Limpar os dados do site ou trocar de perfil muda o espaço acessível. Pastas importadas podem trazer informações sensíveis, e seus arquivos ficam legíveis no armazenamento normal do app.

Os logins ficam guardados sem trava no navegador deste computador, junto com o canal. Quem usou a versão antiga com senha mestra digita essa senha uma última vez em **Tirar a trava**. O TXT exportado fica em texto aberto e deve ser guardado com cuidado. Nenhum dado real vai para o git.

## Integração futura com o Motor_MORPH

A integração pode abrir a mesma aplicação por URL. A raiz abre a carteira. O parâmetro `?canal=<id>` abre a ficha e `&area=contents`, `&area=briefing` ou `&area=calendar` pode direcionar para uma área. A instalação local usa o endereço `http://127.0.0.1:4173` e o banco existente `motor_morph-estudio` para reconhecer dados já salvos. Se a integração servir o Oráculo em outra origem, será preciso tratar a portabilidade ou a leitura compartilhada desses dados, pois o armazenamento do navegador é isolado por origem.

## Próximos passos

1. Testar com uma cópia representativa do vault real e validar links ambíguos, hierarquia, volume de anexos e a taxonomia inicial.
2. Adicionar backup e restauração do espaço de trabalho, exportação completa das notas e política independente para backup do cofre.
3. Validar modelos de briefing e caso de estudo com conteúdos reais, depois ligar posts a notas e anexos por referência explícita.
4. Definir a próxima etapa do agendamento. Caso envolva publicação nas plataformas, especificar fuso horário, permissões, integrações e tratamento de falhas.
5. Decidir se a versão seguinte precisa de sincronização ou colaboração e definir como preservar a proteção do cofre nesse cenário.
