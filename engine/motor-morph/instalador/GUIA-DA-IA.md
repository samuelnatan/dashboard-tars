# Guia da IA: instalar e ajustar o MOTOR MORPH para este PC

Para qualquer IA que vá instalar o MOTOR MORPH no computador de uma pessoa. Fale em português simples, explique siglas,
tempos em minutos. Todo comando roda **na pasta onde o MOTOR MORPH está** (a que tem `INSTALAR_MOTOR_MORPH.bat`), no
PowerShell. As regras de segurança, o jeito de instalar e de consertar estão na parte "Para a IA" de
`INSTALAR-COM-IA.md`: leia ela inteira antes. Este guia só acrescenta a medida da máquina e o ajuste para ela.

Por que ajustar: os limites do MOTOR MORPH (memória RAM, prazos de espera) foram medidos num PC de referência, com placa
de 8 GB. Num PC diferente, o mesmo número pode travar a máquina ou desistir cedo demais.

## Passos

1. **Medir a máquina antes de instalar** (só lê, menos de 1 minuto):
   ```
   powershell -NoProfile -ExecutionPolicy Bypass -File instalador\diagnosticar.ps1
   ```
   Conte à pessoa: placa de vídeo e memória dela, memória RAM, disco livre. Siga os Passos 1 a 3 do `INSTALAR-COM-IA.md`.
   Memória RAM abaixo de 13 GB: avise que o vídeo grava mesmo assim, mas devagar, e que o PC pode travar enquanto grava, e pergunte se ela quer
   instalar mesmo assim.

2. **Instalar e conferir** pelos Passos 4 e 5 do `INSTALAR-COM-IA.md`. O ajuste fino vem depois porque ele usa o Python que o
   instalador coloca.

3. **Ver a recomendação para este PC** (só lê, não grava nada):
   ```
   .venv\Scripts\python.exe -m motor_morph.nucleo.perfil_maquina
   ```
   Mostra a medida e, para cada valor, o número recomendado e o porquê. Leia as linhas `AVISO` para a pessoa com as
   suas palavras. `limite_ram_pct = None` quer dizer memória abaixo do recomendado: o vídeo grava devagar e o PC pode travar enquanto grava.

4. **Aplicar** (grava no `config.json` só o que muda):
   ```
   .venv\Scripts\python.exe -c "from motor_morph.nucleo import perfil_maquina as p; print(p.aplicar(p.recomendar(p.medir())))"
   ```
   `mudou` = o que foi gravado (antes, depois). `nao_editavel` = o que o programa ainda não deixa gravar por aqui:
   **não edite o `config.json` à mão**; anote no registro (regra 5 do `INSTALAR-COM-IA.md`) para ir no diagnóstico.

5. **Conferir de novo** com o comando do Passo 5 do `INSTALAR-COM-IA.md` e fechar com o Passo 6 (o `.zip` de diagnóstico), sempre.

## Quando algo falha

| O que aconteceu | O que fazer |
|---|---|
| O instalador avisou que a placa não está nos requisitos mínimos (AMD que não é RX 7000/9000, NVIDIA com driver velho ou menos de 4 GB, placa integrada ou nenhuma) | O instalador **não para mais** por causa da placa: ele instala no modo PC fraco (monta o vídeo no processador, sempre preso a 2 núcleos, e grava o arquivo no chip de vídeo do PC ou, sem ele, no processador: bem mais devagar; a voz vem da voz grátis do Google, o Gemini, com a chave do aistudio.google.com/apikey, ou de um áudio da pessoa) e o MOTOR MORPH avisa na tela. Explique os requisitos em palavras simples (problemas `sem_placa_compativel`, `placa_fora_do_minimo`, `placa_com_menos_de_4gb` e `driver_nvidia_antigo` do catálogo) e deixe a pessoa decidir. Se o motivo é o driver da NVIDIA, peça para ela atualizar e rodar o instalador de novo. Só use `-Placa amd` ou `-Placa nvidia` se ela quiser testar a instalação completa sabendo que a placa provavelmente não vai rodar. |
| `limite_ram_pct = None` ou aviso de memória | Não há ajuste que resolva: diga que o vídeo grava mesmo assim, devagar, e que o PC pode travar enquanto grava; o recomendado é 16 GB ou mais. Nunca proponha rodar no processador numa placa compatível. |
| Aviso "feche o navegador" | Diga à pessoa para deixar o navegador e outros programas fechados enquanto o vídeo grava. |
| Placa de 4 a 8 GB, a voz local não liga ou a narração demora demais | Conte a alternativa da voz por API (Google Text-to-Speech, Fish Audio ou ElevenLabs), pelo quadro "Voz por API" do `INSTALAR-COM-IA.md`. A pessoa cria e cola a chave em Conexões; você não. Só a narração sai da placa: a voz por API não destrava placa com menos de 4 GB, memória RAM abaixo de 13 GB nem disco abaixo de 25 GB. |
| O instalador terminou no modo PC fraco e o MOTOR MORPH diz "Modo PC fraco · grava devagar" | É o esperado numa placa fora dos requisitos. Não reinstale PyTorch nem mexa nos ambientes: não é defeito. Depois de trocar a placa ou atualizar o driver, rode o instalador de novo (sem `-SoConferir`). |
| `python -m motor_morph.nucleo.perfil_maquina` dá erro | A instalação não terminou: volte ao Passo 2. |
| Qualquer outro erro | Procure em `instalador\problemas_conhecidos.json` (pelo `diagnosticar.ps1`) e siga o `INSTALAR-COM-IA.md`. O que não estiver lá: anote e mande no diagnóstico; não invente conserto. |
