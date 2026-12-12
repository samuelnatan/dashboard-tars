# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Vídeo 100% animado (motor_morph/nucleo/producao/animado.py): os estilos que esta versão traz e o campo do projeto.

- GET /api/animado/estilos     {estilos: [{id, nome, descricao, imagem, video}]}  (um por pasta de motores/)
- POST /api/animado/<projeto>/refazer   a IA escreve as cenas de novo e o vídeo é gravado outra vez (o anterior fica em saida/versoes)
Campo do projeto: "animado" = id de um desses estilos (ou vazio: o vídeo longo de sempre).
"""
from __future__ import annotations

from ..producao import animado


def campos(d: dict, out: dict) -> None:
    if "animado" in d:
        if d["animado"] and not animado.existe(d["animado"]):
            raise ValueError("Estilo de vídeo animado não encontrado nesta instalação.")
        if d["animado"] and d.get("formato", "16:9") != "16:9":
            raise ValueError("O vídeo 100% animado é só 16:9.")
        if d["animado"] and not animado.instalado():  # 09/12: sem isto a falta só aparecia depois do roteiro e da voz
            raise ValueError("O motor do navegador não está instalado nesta pasta (falta motor_html\\node_modules). "
                             "Rode o INSTALAR_MOTOR_MORPH.bat de novo: ele instala o motor e confere no fim.")
        out["animado"] = d["animado"] or None


def GET(partes, dados, h):
    if partes == ["api", "animado", "estilos"]:
        return {"estilos": [{k: e.get(k) for k in ("id", "nome", "descricao", "imagem", "video")} for e in animado.estilos()]}
    return None


def POST(partes, dados, h):
    if len(partes) == 4 and partes[:2] == ["api", "animado"] and partes[3] == "refazer":
        from .web import _iniciar, _pid_vivo
        pasta = h._projeto(partes[2])
        if _pid_vivo(pasta):
            raise ValueError("O projeto está produzindo agora; espere terminar.")
        (pasta / "animado" / ".suite" / "escrito.json").unlink(missing_ok=True)  # sem a marca, nenhuma cena é reaproveitada
        _iniciar(partes[2], "--forcar", "animado")
        return {"ok": True}
    return None
