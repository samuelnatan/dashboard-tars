# Revisão audiovisual por versão

Esta primeira fatia indexa entregas do Jardim Vertical sem mudar `episodio.json`, publicar vídeos ou registrar decisões humanas. O arquivo `episodio.json` continua sendo a fonte de verdade do episódio; cada revisão é um manifesto aditivo e imutável que aponta para uma versão e para artefatos já validados.

## Contrato para MORPH e workers

Grave um manifesto por revisão em:

```text
TARS-BRAIN/02-projetos/CANAIS/<canal>/episodios/<episodio>/revisoes/rev-<review_id>.json
```

O índice detecta `rev-*.json` automaticamente a cada cinco segundos. Use um `review_id` novo para cada entrega. Não altere um manifesto que já foi indexado, não sobrescreva o artefato de uma versão anterior e não derive aprovação de um worker concluído. Grave primeiro os artefatos permanentes, valide-os, calcule SHA-256 e só então publique o JSON por renomeação atômica de um `.tmp` para `.json`.

Contrato mínimo (todos os caminhos são relativos à pasta do canal; caminhos absolutos, `..`, MIME incompatível ou arquivo fora da raiz são recusados):

```json
{
  "schema_version": 1,
  "review_id": "review-jvc-ep004-previa-v001",
  "channel_id": "jardim-vertical-em-casa",
  "video_id": "jvc-ep004",
  "title": "Quanto Custa Montar um Jardim Vertical Pequeno no Apê?",
  "stage": "preview_480p",
  "version": "previa-v001",
  "status": "aguardando_revisao",
  "human_decision_required": true,
  "created_at": "2026-12-04T12:00:00.000Z",
  "source_manifest": "episodios/04-custo-para-comecar/episodio.json",
  "artifacts": [
    {
      "id": "preview-480p-previa-sound",
      "role": "preview",
      "version": "previa-v001",
      "path": "episodios/04-custo-para-comecar/RENDER/previa-v001/JVC-EP04_PREVIA-v001_480p_PREVIA_SOUND.mp4",
      "mime": "video/mp4",
      "sha256": "<sha256 do arquivo validado>",
      "created_at": "2026-12-04T12:00:00.000Z"
    }
  ]
}
```

Papéis aceitos: `roteiro`, `locucao`, `storyboard`, `contact_sheet`, `cover_candidate`, `preview`, `master`, `youtube` e `qa`. Cada artefato tem ID estável dentro daquela revisão, versão e caminho ou URL. `youtube` pode apontar apenas para URL oficial HTTPS de `youtube.com`/`youtu.be`; não se cria cópia local do vídeo publicado. Artefatos intencionalmente ausentes podem declarar `status: "missing"` e aparecem como indisponíveis.

Antes de registrar um preview, valide contêiner e streams, codec, dimensões, duração, áudio e leitura/seek. O preview esperado é MP4 H.264/AAC, faststart, 480p com proporção preservada. Para uma produção vertical, use 480×854; para horizontal, 854×480. Folhas de contato podem ser imagens ou PDF. Roteiro e storyboard podem ser Markdown. A UI carrega vídeo e áudio sob demanda, fornece seek via HTTP Range, zoom para imagem de contato e galeria de capas.

Exemplo de validação de um arquivo antes da gravação do manifesto:

```powershell
ffprobe -v error -show_entries format=format_name,duration,size:stream=codec_type,codec_name,width,height -of json <arquivo.mp4>
Get-FileHash <arquivo.mp4> -Algorithm SHA256
```

## Indexação e link direto pelo worker

O backend confere o manifesto-fonte do episódio, valida os caminhos e hashes, grava revisão e evento persistente na mesma transação SQLite e emite `revisao.mudou`. O polling reconcilia gravações perdidas; o ID de revisão torna a indexação idempotente. Uma revisão antiga sempre resolve seus próprios artefatos.

Configure `PAINEL_PUBLIC_URL` com a origem HTTPS privada realmente apontada pelo Tailscale Serve. Sem ela, a API retorna `url: null`; o worker não deve enviar link incompleto. Depois da indexação, o próprio MORPH/worker consulta a URL pronta:

```powershell
$review = Invoke-RestMethod 'http://127.0.0.1:4411/api/revisoes/review-jvc-ep004-previa-v001'
if (-not $review.url) { throw 'PAINEL_PUBLIC_URL não está configurada para a revisão privada.' }
$review.url
```

Em seguida, o worker envia `$review.url` diretamente pelo mecanismo Orca para Samuel, preservando a referência de versão no assunto/corpo. Não peça ao TARS para compor ou retransmitir o endereço:

```text
orca orchestration send --to orca_session_id:<sessão Orca do Samuel> --subject "Revisão EP04 · previa-v001" --body "<URL retornada pela API>"
```

O retorno de feedback continua no Orca. O dashboard não envia notificações e não grava comentários, pins, timecodes nem decisões. Pins/timecodes por versão ficam no backlog.

## Piloto e limites preservados

O piloto usa o preview já existente `JVC-EP04_PREVIA-v001_480p_PREVIA_SOUND.mp4`, validado em H.264/AAC, 854×480 e 546,92 s. O manifesto ativo do EP04 segue intacto com `active_version: null`, produção em planejamento, capa pendente e publicação desconhecida. O manifesto adicional do piloto não muda direitos, QA final, aprovação, versão ativa nem status de publicação.

Escopo futuro preservado: analytics e Video Velocity; monetização e vendas por canal; LowTicket; agenda; tarefas pessoais; Pomodoro e histórico; produtividade; estilos e tipos de roteiro; pins e timecodes. Não entram nesta entrega.
