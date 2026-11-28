# Configuração do YouTube OAuth (local)

Este MVP usa OAuth de usuário do Google e a YouTube Data API v3. A configuração é feita pelo proprietário da conta Google Cloud; não envie client secrets por chat ou commit.

1. No Google Cloud Console, crie/seleciona um projeto, ative **YouTube Data API v3** e configure a tela de consentimento OAuth. Escolha **External** para contas Google pessoais, preencha nome do app e e-mail de suporte/contato.
2. Em Audience/Test users, adicione cada conta Google que conectará um canal enquanto o app estiver em **Testing**. Em teste, refresh tokens podem expirar após sete dias. Publicar o app ou solicitar verificação pode ser necessário para uso amplo; o Google pode classificar os escopos como sensíveis.
3. Crie uma credencial OAuth **Web application**. Adicione exatamente `http://127.0.0.1:4411/api/youtube/callback` como Authorized redirect URI. O app aceita apenas o servidor local `127.0.0.1:4411`; `localhost` não é intercambiável para o redirect.
4. Copie `.env.example` para `.env`, preencha `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`. Mantenha o segredo em `.env` local ignorado pelo Git. Use o redirect padrão ou ajuste `GOOGLE_REDIRECT_URI` no Google Cloud e `.env` para o mesmo valor.
5. Gere `YOUTUBE_TOKEN_ENCRYPTION_KEY` como base64 de 32 bytes, por exemplo PowerShell: `[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))`. Guarde essa chave fora do repositório e faça backup seguro: tokens do banco SQLite não podem ser descriptografados sem ela.
6. Reinicie o painel, abra Canais e use **Conectar canal Google**. Autorize os escopos `youtube.readonly` (identidade do canal) e `youtube.upload` (upload). Para adicionar outro canal, repita a conexão com a conta/canal Google correspondente.

O MVP armazena refresh tokens criptografados com AES-256-GCM no banco local em `PAINEL_DADOS` (ou na pasta de dados padrão). Se a chave não estiver presente, o app não inicia o fluxo OAuth. Remova o acesso do app nas configurações da conta Google para revogar a autorização. O envio começa como não listado (ou privado, se selecionado), somente após confirmação explícita, e usa sessões resumíveis em blocos sem guardar o arquivo inteiro na memória. O app aceita arquivos de até 256 GB, limite da YouTube Data API; a duração máxima de 12 horas, elegibilidade do canal, quotas e demais regras do Google também se aplicam. O fluxo não agenda publicação nem define visibilidade pública.

**Ações do proprietário:** criar/configurar o projeto e consentimento no Google Cloud, ativar a API, adicionar test users, criar a credencial, guardar os segredos localmente e aprovar o acesso Google no navegador. Até concluir isso, OAuth ao vivo não está disponível.
