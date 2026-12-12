# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Relatório do PC, no fim do instalador: o que foi medido, o veredito e o guia passo a
passo para a pessoa configurar sozinha. Só lê o sistema (perfil_maquina.medir) e o que o instalador gravou (placa_ok);
grava só o arquivo do relatório e, com --aplicar, os ajustes que não pedem chave (perfil_maquina.aplicar).

Uso: python -m motor_morph.nucleo.relatorio_pc [--gravar ARQUIVO] [--aplicar]
     sai com código 3 quando há ajuste para aplicar (o instalador pergunta antes de aplicar)
"""
from __future__ import annotations

import platform
import sys
from pathlib import Path

RECOMENDADO, RESSALVAS, NAO_GRAVA = "recomendado", "ressalvas", "nao_grava"
DEVAGAR, NAO_RECOMENDADO = "devagar", "nao_recomendado"  # modo PC fraco (11/12): sem placa compatível, grava no processador
VEREDITO = {RECOMENDADO: "RECOMENDADO: este PC grava vídeo no MOTOR MORPH sem aperto.",
            RESSALVAS: "FUNCIONA, COM RESSALVAS: este PC grava vídeo, mas veja os passos abaixo para não travar.",
            NAO_GRAVA: "NÃO GRAVA VÍDEO: neste PC o estúdio abre e escreve roteiros, mas o vídeo não sai.",
            DEVAGAR: "GRAVA DEVAGAR (modo PC fraco): este PC grava vídeo sem a placa de vídeo, no processador, bem mais devagar.",
            NAO_RECOMENDADO: "NÃO RECOMENDADO (modo PC fraco): este PC grava vídeo no processador, mas muito devagar, e pode "
                             "travar enquanto grava."}
FRACO_NUCLEOS, FRACO_RAM = 4, 7.5  # abaixo disso o modo PC fraco não é recomendado (8 GB aparecem como 7,x no Windows)
NOMES = {"whisper_modelo": "Transcrição (legenda e tempos) no modelo menor, que cabe nesta placa"}
PEGAR_LEVE = "[Pegar leve: Ajustes › Sistema › Pegar leve neste PC]"
RAM_OK = 15  # 16 GB instalados aparecem como 15,4 a 15,9 GB no Windows
DISCO_OK = 10  # a mesma régua do Conserte o MOTOR MORPH (conserto._disco), depois de instalado


def _windows() -> dict:
    build = sys.getwindowsversion().build if hasattr(sys, "getwindowsversion") else 0
    nome = ("Windows 11" if build >= 22000 else f"Windows {platform.release()}") if build else platform.system()
    return {"nome": nome, "build": build, "64bits": platform.machine().endswith("64")}


def montar(medida: dict | None = None, recomendado: dict | None = None, win: dict | None = None,
           placa_ok: bool | None = None, pc_fraco: bool | None = None) -> dict:
    """{veredito, frase, medidas: [(nome, valor, estado)], passos: [{texto, aplicar?}], aplicar: {chave: valor}}."""
    from . import perfil_maquina
    if placa_ok is None:
        from .requisitos import placa_ok as _ok
        placa_ok = _ok()
    if pc_fraco is None:
        from .pc_fraco import ligado
        pc_fraco = ligado()
    m = medida or perfil_maquina.medir()
    r = recomendado or perfil_maquina.recomendar(m)
    w = win or _windows()
    ram, vram, fis, disco = float(m["ram_gb"]), m.get("vram_mb") or 0, m.get("fisicos") or 0, m.get("disco_livre_gb")
    sem_placa = not placa_ok or not m.get("placa_fabricante") or bool(vram and vram < 3900)
    tam = f" ({vram / 1024:.1f} GB)" if vram else " (tamanho não medido)" if m.get("placa_fabricante") else ""
    medidas = [
        ("Processador", f"{m.get('processador_nome') or 'não identificado'} ({fis or '?'} núcleos)", "ok" if fis >= 4 else "ressalva"),
        ("Memória RAM", f"{ram:g} GB", "ok" if ram >= RAM_OK else "ressalva"),
        ("Placa de vídeo", f"{m.get('placa_nome') or 'nenhuma AMD ou NVIDIA'}{tam}",
         "falta" if sem_placa else "ok" if vram >= 7680 else "ressalva"),
        ("Disco (livre)", f"{disco:g} GB" if disco is not None else "não deu para medir",
         "ressalva" if disco is None or disco < DISCO_OK else "ok"),
        ("Windows", f"{w['nome']}{'' if w['64bits'] else ' (32 bits)'}", "ok" if w["64bits"] else "falta"),
    ]
    passos, aplicar = [], {}
    if sem_placa and pc_fraco:
        veredito = DEVAGAR if fis >= FRACO_NUCLEOS and ram >= FRACO_RAM else NAO_RECOMENDADO
        passos += _passos_pc_fraco(veredito, fis, ram)
    elif sem_placa:
        veredito = NAO_GRAVA
        from .requisitos import REQUISITOS, aviso_placa
        # placa marcada pelo instalador: o motivo gravado (ex.: driver antigo da NVIDIA) vem junto
        motivo = aviso_placa() if not placa_ok else f"Para gravar vídeo, o MOTOR MORPH pede: {REQUISITOS}"
        passos.append({"texto": f"{motivo} Até lá, use o estúdio para escrever roteiros com a sua IA de texto "
                                "(tela IA de texto)."})
    else:
        veredito = RECOMENDADO if all(e == "ok" for _, _, e in medidas) else RESSALVAS
        from .config import cfg
        from .config_tela import CONFIG_EDITAVEL
        atual = cfg()
        for k, v in r["valores"].items():  # os mesmos do "Pegar leve neste PC": só o que muda e a tela grava
            if v is not None and k in CONFIG_EDITAVEL and atual.get(k) != v:
                aplicar[k] = v
                passos.append({"texto": f"{NOMES.get(k, k)}: {r['porque'][k]}.", "aplicar": True})
        if vram and vram < 7680:
            passos.append({"texto": "Placa com menos de 8 GB: narre pela internet para tirar o motor de voz da placa. Em "
                                    "Ajustes › Sistema › \"PC no limite? Narre pela API do Google\", clique em Abrir Conexões e "
                                    "ponha a chave (Google, Fish Audio ou ElevenLabs). A legenda e a gravação continuam na placa."})
        if ram < RAM_OK:
            passos.append({"texto": "Pouca memória: feche o navegador e outros programas enquanto o vídeo grava, e prefira "
                                    "vídeos mais curtos."})
        if fis and fis < 4:
            passos.append({"texto": f"Processador com {fis} núcleos: cada etapa demora mais. Nada a ajustar; só espere mais."})
    if disco is not None and disco < DISCO_OK:
        passos.append({"texto": f"Só {disco:g} GB livres: libere espaço (cada vídeo longo usa alguns GB)."})
    if not w["64bits"]:
        passos.insert(0, {"texto": "O MOTOR MORPH precisa do Windows 10 ou 11 de 64 bits."})
    passos.append({"texto": "Sem IA de texto, nada sai: abra o MOTOR MORPH e siga a faixa da tela Início. O OpenCode, com o "
                            "DeepSeek grátis, serve para quem não tem o Claude."})
    return {"veredito": veredito, "frase": VEREDITO[veredito], "medidas": medidas, "passos": passos, "aplicar": aplicar}


def _passos_pc_fraco(veredito: str, fis: int, ram: float) -> list[dict]:
    from .pc_fraco import gravador
    from .requisitos import aviso_placa
    passos = [{"texto": aviso_placa()},
              {"texto": f"O arquivo do vídeo é gravado no {gravador()['nome']}."},
              {"texto": "Voz: crie a chave grátis do Gemini em aistudio.google.com/apikey, cole em Conexões e escolha a voz "
                        "do Gemini na etapa Voz. Outra voz por chave (Google Cloud, ElevenLabs ou Fish) ou um áudio seu também servem."},
              {"texto": "Legenda: a mesma chave do Gemini dá o tempo de cada palavra pela internet. Sem ela, ou com a cota do "
                        "dia no fim, vale a chave grátis do Groq (console.groq.com) e, por último, o processador, uns minutos a "
                        "mais por vídeo."}]
    if veredito == NAO_RECOMENDADO:
        passos.append({"texto": f"Com {fis or '?'} núcleos e {ram:g} GB de memória, o vídeo pode levar a noite toda e o PC "
                                "pode travar enquanto grava: feche os outros programas e prefira vídeos curtos."})
    return passos


def texto(rel: dict) -> str:
    marca = {"ok": "ok", "ressalva": "atenção", "falta": "falta"}
    linhas = ["RELATÓRIO DO PC (MOTOR MORPH)", "", rel["frase"], "", "O que foi medido:"]
    linhas += [f"  {nome}: {valor}  [{marca[estado]}]" for nome, valor, estado in rel["medidas"]]
    linhas += ["", "Passo a passo:"]
    linhas += [f"  {n}. {p['texto']}" + (f"  {PEGAR_LEVE}" if p.get("aplicar") else "")
               for n, p in enumerate(rel["passos"], 1)]
    return "\n".join(linhas) + "\n"


def aplicar(rel: dict) -> dict:
    """Grava os ajustes do relatório que não pedem chave (os mesmos do Pegar leve); devolve antes → depois."""
    from . import perfil_maquina
    return perfil_maquina.aplicar({"valores": dict(rel["aplicar"])})


def main(args: list[str]) -> int:
    rel = montar()
    if "--aplicar" in args:
        r = aplicar(rel)
        mudou = "; ".join(NOMES.get(k, k) for k in r["mudou"])
        print(f"  Ajustes aplicados: {mudou}." if mudou else "  Nada a mudar: este PC já estava ajustado.")
        if mudou:
            print("  Para desfazer: Ajustes › Sistema.")
        return 0
    t = texto(rel)
    print(t)
    if "--gravar" in args:
        Path(args[args.index("--gravar") + 1]).write_text(t, encoding="utf-8-sig")  # o Bloco de Notas antigo lê os acentos
    return 3 if rel["aplicar"] else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
