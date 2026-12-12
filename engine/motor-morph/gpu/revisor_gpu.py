# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Ouvinte do revisor de blocos (texto longo do OmniVoice): Whisper carregado na GPU durante o trabalho todo.

Uso: python revisor_gpu.py <modelo hf>   (ex.: openai/whisper-small, o mesmo do VozLab)
Protocolo: uma linha JSON por pedido na entrada {"wav": "...", "idioma": "pt"}; responde uma linha JSON
{"transcricao": "...", "p_idioma": 0.97}. A primeira linha da saída é {"pronto": true, ...} depois de carregar.
Igual ao RevisorBlocos.ouvir do VozLab: ouve em pedaços de 30 s e mede a probabilidade do idioma do texto.
Roda no Python com torch ROCm; aborta se a GPU não estiver disponível (não há caminho de CPU de propósito).
"""
import json
import sys
import wave

import numpy as np
import torch

JANELA_S = 30.0


def ouvir(modelo, proc, wav: str, idioma: str):
    with wave.open(wav, "rb") as w:
        sr, canais = w.getframerate(), w.getnchannels()
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    if canais > 1:
        pcm = pcm.reshape(-1, canais).mean(axis=1).astype(np.int16)
    a = torch.from_numpy(pcm.astype(np.float32) / 32768.0).to("cuda")
    a16 = torch.nn.functional.interpolate(a[None, None], size=max(1, int(len(pcm) * 16000 / sr)), mode="linear")[0, 0]
    passo = int(JANELA_S * 16000)
    tok = proc.tokenizer
    textos, p_idioma = [], None
    for n, ini in enumerate(range(0, max(1, a16.shape[0]), passo)):
        pedaco = a16[ini:ini + passo]
        if pedaco.shape[0] < 1600 and n > 0:  # sobra menor que 0,1 s
            continue
        feats = proc(pedaco.float().cpu().numpy(), sampling_rate=16000, return_tensors="pt").input_features
        feats = feats.to("cuda", torch.float16)
        with torch.inference_mode():
            if n == 0:
                try:  # probabilidade do idioma do texto: só um sinal extra
                    from transformers.models.whisper.tokenization_whisper import LANGUAGES
                    codigos = list(LANGUAGES.keys())
                    ids = [tok.convert_tokens_to_ids(f"<|{c}|>") for c in codigos]
                    sot = tok.convert_tokens_to_ids("<|startoftranscript|>")
                    logits = modelo(input_features=feats, decoder_input_ids=torch.tensor([[sot]], device="cuda")).logits
                    p = torch.softmax(logits[0, -1, ids].float(), dim=-1).cpu().numpy()
                    if idioma in codigos:
                        p_idioma = float(p[codigos.index(idioma)])
                except Exception:
                    pass
            try:
                out = modelo.generate(feats, language=idioma, task="transcribe")
            except Exception:
                out = modelo.generate(feats, task="transcribe")
        textos.append(proc.batch_decode(out, skip_special_tokens=True)[0].strip())
    return " ".join(t for t in textos if t), p_idioma


def main():
    repo = sys.argv[1] if len(sys.argv) > 1 else "openai/whisper-small"
    if not torch.cuda.is_available():
        sys.exit("ERRO_GPU: torch não enxerga a GPU (ROCm). Parado: este passo só roda na placa de vídeo.")
    from transformers import WhisperForConditionalGeneration, WhisperProcessor
    proc = WhisperProcessor.from_pretrained(repo)
    modelo = WhisperForConditionalGeneration.from_pretrained(repo, dtype=torch.float16).to("cuda").eval()
    print(json.dumps({"pronto": True, "gpu": torch.cuda.get_device_name(0)}), flush=True)
    for linha in sys.stdin:
        if not linha.strip():
            continue
        try:
            pedido = json.loads(linha)
            t, p = ouvir(modelo, proc, pedido["wav"], pedido.get("idioma") or "pt")
            # devolve à placa o que só serviu a esta escuta: o motor de voz gera o próximo bloco com o revisor carregado,
            # e na placa de 8 GB a memória guardada aqui fazia falta a ele (14/11: blocos longos de 9 s viravam 55 a 93 s)
            torch.cuda.empty_cache()
            print(json.dumps({"transcricao": t, "p_idioma": p}, ensure_ascii=False), flush=True)
        except Exception as e:  # um bloco que não deu para ouvir não derruba o trabalho
            print(json.dumps({"erro": f"{type(e).__name__}: {str(e)[:300]}"}), flush=True)


if __name__ == "__main__":
    main()
