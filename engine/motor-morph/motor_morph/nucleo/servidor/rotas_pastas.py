# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Organizar os projetos: pastas só para organizar (ex.: um canal) e excluir um projeto com
tudo o que ele produziu, mandando para a Lixeira do Windows (dá para recuperar). Renomear usa a rota que já existe
(POST /api/projetos/<id>/renomear). A pasta fica no projeto.json fora da "entrada": não mexe no que já foi produzido.

- GET  /api/pastas                          {pastas: [nomes]}: as criadas (mesmo vazias) e as que algum projeto usa
- POST /api/pastas {acao: criar|renomear|apagar, nome, novo}   apagar a pasta só tira os projetos dela, nunca os apaga
- POST /api/projetos/<id>/pasta {pasta}     põe o projeto numa pasta ("" = sem pasta)
- POST /api/projetos/<id>/excluir {titulo}  manda o projeto inteiro para a Lixeira; pede o título certo, para não errar
- POST /api/projetos/<id>/limpar-render     "Limpar render": apaga render e montagem do vídeo pronto, só quando pedem
- POST /api/projetos/<id>/fechar            "Aprovado e fechar projeto": sobra só a exportação completa (saida/)
"""
from __future__ import annotations

import shutil
import tempfile
import time
from pathlib import Path

from ..util import RAIZ, gravar_json, ler_json

ARQ = lambda: RAIZ / "projetos" / "_pastas.json"  # noqa: E731  (lambda: os testes trocam o RAIZ)


def _nome(n) -> str:
    n = " ".join(str(n or "").split())[:60]
    if not n:
        raise ValueError("Escreva o nome da pasta.")
    return n


def _projetos():
    for arq in (RAIZ / "projetos").glob("*/projeto.json"):
        yield arq, ler_json(arq, {}) or {}


def pastas() -> list[str]:
    usadas = {m["pasta"] for _, m in _projetos() if m.get("pasta")}
    return sorted(set(ler_json(ARQ(), []) or []) | usadas, key=str.lower)


def mexer_pasta(acao: str, nome, novo=None) -> dict:
    nome, lista = _nome(nome), ler_json(ARQ(), []) or []
    if acao == "criar":
        if nome in pastas():
            raise ValueError(f"Já existe a pasta \"{nome}\".")
        lista.append(nome)
    elif acao in ("renomear", "apagar"):
        if nome not in pastas():
            raise ValueError(f"Não existe a pasta \"{nome}\".")
        novo = _nome(novo) if acao == "renomear" else None
        if novo and novo != nome and novo in pastas():
            raise ValueError(f"Já existe a pasta \"{novo}\".")
        lista = [x for x in lista if x != nome] + ([novo] if novo else [])
        from ..projeto import Projeto
        for arq, m in _projetos():  # os projetos vão junto (renomear) ou ficam sem pasta (apagar)
            if m.get("pasta") == nome:  # gravação que junta (Projeto.salvar): a produção rodando não perde nem apaga nada
                p = Projeto(arq.parent)
                p.m["pasta"] = novo
                p.salvar()
    else:
        raise ValueError("Ação de pasta desconhecida.")
    ARQ().parent.mkdir(parents=True, exist_ok=True)
    gravar_json(ARQ(), sorted(set(lista), key=str.lower))
    return {"ok": True, "pastas": pastas()}


def por_na_pasta(pasta: Path, nome) -> dict:
    from ..projeto import Projeto
    from .web import _pid_vivo
    if _pid_vivo(pasta):  # a produção rodando regrava o projeto.json inteiro
        raise ValueError("Espere a etapa atual terminar para mudar a pasta.")
    nome = " ".join(str(nome or "").split())[:60] or None
    if nome and nome not in pastas():
        mexer_pasta("criar", nome)
    p = Projeto(pasta)
    p.m["pasta"] = nome
    p.salvar()
    return {"ok": True, "pasta": nome}


LIXEIRA_INTERNA = "_lixeira"  # dentro de projetos/: as listagens só olham */projeto.json, um nível


def _tem_lixeira(caminho: Path) -> bool:
    """Só disco fixo do PC tem Lixeira garantida; rede e pendrive o Windows apagaria de vez."""
    import ctypes
    raiz = Path(caminho).resolve().anchor
    return ctypes.windll.kernel32.GetDriveTypeW(raiz) == 3  # DRIVE_FIXED


def lixeira(caminho: Path) -> None:
    """Manda para a Lixeira do Windows (SHFileOperationW com "permitir desfazer"), sem instalar nada. Em disco sem
    Lixeira (pasta de projetos na rede ou no pendrive, auditoria 14/11) vai para projetos/_lixeira/, no mesmo disco:
    mover dentro do disco é instantâneo e dá para recuperar arrastando de volta."""
    import ctypes
    import time
    from ctypes import wintypes
    if not _tem_lixeira(caminho):
        destino = Path(caminho).resolve().parent / LIXEIRA_INTERNA / f"{Path(caminho).name}_{time.strftime('%Y%m%d-%H%M%S')}"
        destino.parent.mkdir(exist_ok=True)
        Path(caminho).resolve().rename(destino)
        return

    class Op(ctypes.Structure):
        _fields_ = [("hwnd", wintypes.HWND), ("wFunc", wintypes.UINT), ("pFrom", wintypes.LPCWSTR), ("pTo", wintypes.LPCWSTR),
                    ("fFlags", ctypes.c_uint16), ("fAnyOperationsAborted", wintypes.BOOL), ("hNameMappings", ctypes.c_void_p),
                    ("lpszProgressTitle", wintypes.LPCWSTR)]
    # FO_DELETE = 3; FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI; pFrom termina em dois zeros.
    # FOF_WANTNUKEWARNING (beta F01): projeto maior que a Lixeira, o Windows pergunta antes de apagar de vez (não apaga calado)
    op = Op(None, 3, str(Path(caminho).resolve()) + "\0", None, 0x40 | 0x10 | 0x04 | 0x400 | 0x4000, False, None, None)
    r = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    if r or op.fAnyOperationsAborted or Path(caminho).exists():
        raise ValueError(f"Não consegui mandar para a Lixeira (código {r}). Feche o que estiver aberto da pasta e tente de novo.")


PALAVRA = "deletar"  # confirmação da exclusão: uma palavra só, no lugar do nome do vídeo


def _comparavel(t) -> str:
    """Nome para conferir a exclusão: sem diferença de maiúscula, espaço ou caractere invisível (o U+FE0F que vem
    grudado em emoji como 🎙️ e não aparece ao digitar; achado T024)."""
    import unicodedata
    t = unicodedata.normalize("NFKC", str(t or ""))  # "…" vira "..." (achado T067: o teclado não tem "…")
    t = "".join(c for c in t if unicodedata.category(c) not in ("Mn", "Cf") or c.isalnum())  # seletores de variação, ZWJ
    t = " ".join(t.split()).casefold()
    return t.rstrip(". ") or t  # nome cortado com "…": vale digitar sem elas; nome só de pontos nunca vira vazio (campo vazio não confirma)


def excluir(pasta: Path, titulo) -> dict:
    from ..projeto import Projeto
    from .web import _pid_vivo
    if _pid_vivo(pasta):
        raise ValueError("Este projeto está produzindo agora: pare na Fila antes de excluir.")
    p = Projeto(pasta)
    certo = p.m.get("nome_exibicao") or p.entrada.get("titulo") or pasta.name
    if _comparavel(titulo) != PALAVRA:
        raise ValueError(f"Escreva {PALAVRA} para confirmar.")
    temp = Path(tempfile.gettempdir()) / "MOTOR_MORPH_imagens" / pasta.name  # imagens da geração no navegador
    lixeira(pasta)
    if temp.is_dir():
        lixeira(temp)
    return {"ok": True, "excluido": certo}


def _gb(pasta: Path) -> float:
    return sum(f.stat().st_size for f in pasta.rglob("*") if f.is_file()) / 2**30


def fechar(pasta: Path) -> dict:
    """"Aprovado e fechar projeto": o vídeo aprovado fica só com a exportação completa, a
    pasta saida/ (vídeo final, legendas, miniatura, créditos, roteiro, relatório, outros idiomas), mais os arquivos
    soltos do projeto (ele continua na lista). Todo o resto (voz, mídia baixada, render, montagem, blocos, versões
    antigas) é apagado DE VEZ, sem Lixeira: é para liberar o disco. Refazer depois é produzir de novo."""
    from ..projeto import Projeto
    from .web import _pid_vivo, video_final
    if _pid_vivo(pasta):
        raise ValueError("Este projeto está produzindo agora: espere terminar ou pare na Fila antes de fechar.")
    if not video_final(pasta):
        raise ValueError("Este projeto ainda não tem o vídeo final: monte o vídeo antes de fechar.")
    antes = _gb(pasta)
    for sub in [x for x in pasta.iterdir() if x.is_dir() and x.name != "saida"] + [pasta / "saida" / "versoes"]:
        _apagar_dir(sub)
    juntar_com_entrega(pasta)
    p = Projeto(pasta)
    p.m["fechado"] = time.strftime("%Y-%m-%d %H:%M")
    p.salvar()
    return {"ok": True, "fechado": p.m["fechado"], "liberado_gb": round(antes - _gb(pasta), 2)}


DIAS_PARA_FECHAR = 3  # vídeo pronto há 3 dias sem o OK da pessoa fecha sozinho
INICIO_CRONOMETRO = 1795057200.0  # 19/11/2026 00:00 (Brasília): os vídeos que já estavam prontos contam 3 dias a partir daqui


def _apagar_dir(sub: Path) -> None:
    if sub.is_junction() or sub.is_symlink():  # atalho de pasta: tira só o atalho, nunca o que ele aponta
        sub.rmdir() if sub.is_junction() else sub.unlink()
    elif sub.is_dir():
        shutil.rmtree(sub)


def juntar_com_entrega(pasta: Path, videos: Path | None = None) -> int:
    """Projeto fechado (nada mais regrava o vídeo): cada .mp4 de saida/ idêntico a um vídeo entregue em 'Vídeos MOTOR MORPH'
    vira um link físico para ele. Os dois caminhos abrem, o disco guarda uma cópia só.
    Só no fechamento: antes disso a montagem ainda pode regravar o arquivo e mudaria a entrega junto."""
    import hashlib
    import os
    if videos is None:
        from ..producao.entrega_canal import VIDEOS as videos
    def sha(p):
        h = hashlib.sha256()
        with open(p, "rb") as f:
            for b in iter(lambda: f.read(8 << 20), b""):
                h.update(b)
        return h.hexdigest()
    entregues = {}
    for v in Path(videos).rglob("*.mp4") if Path(videos).is_dir() else []:
        entregues.setdefault(v.stat().st_size, []).append(v)
    feitos = 0
    for p in (pasta / "saida").rglob("*.mp4"):
        st = p.stat()
        for v in entregues.get(st.st_size, []):
            try:
                if os.path.samefile(p, v) or sha(p) != sha(v):
                    continue
                tmp = p.with_name(p.name + ".link_tmp")
                os.link(v, tmp)  # o link novo nasce antes de tirar o antigo: o projeto nunca fica sem o vídeo
                os.replace(tmp, p)
                feitos += 1
            except OSError:  # outro disco ou sistema sem link físico: fica a cópia, como antes
                pass
            break
    return feitos


def limpar_pesadas(pasta: Path, de_dentro: bool = False) -> float:
    """Vídeo final conferido: apaga DE VEZ render/ e montagem/ e, em blocos/, só os vídeos
    gravados (.mp4) e os quadros de emenda (.npy). O resto dos blocos fica (blocos.json, direção, voz), porque a versão
    em outro idioma parte deles. Refazer um trecho depois grava as cenas de novo. Volta os GB liberados.
    de_dentro=True: chamada pela própria produção no fim (o execucao.pid é dela mesma)."""
    from .web import _pid_vivo, video_final
    if (not de_dentro and _pid_vivo(pasta)) or not video_final(pasta):
        return 0.0
    antes = _gb(pasta)
    for nome in ("render", "montagem"):
        _apagar_dir(pasta / nome)
    blocos = pasta / "blocos"
    if blocos.is_dir() and not (blocos.is_junction() or blocos.is_symlink()):
        for f in [*blocos.rglob("*.mp4"), *blocos.rglob("*.npy")]:
            f.unlink(missing_ok=True)
    return round(antes - _gb(pasta), 2)


def limpar_render(pasta: Path) -> dict:
    """Botão "Limpar render": a produção não apaga mais nada sozinha; o render e a montagem
    de um vídeo pronto só saem por aqui (ou no "Aprovado e fechar")."""
    from .web import _pid_vivo, video_final
    if _pid_vivo(pasta):
        raise ValueError("Este projeto está produzindo agora: espere terminar ou pare na Fila antes de limpar.")
    if not video_final(pasta):
        raise ValueError("Este projeto ainda não tem o vídeo final: o render ainda é necessário para montar.")
    return {"ok": True, "liberado_gb": limpar_pesadas(pasta)}


def fechar_vencidos(agora: float | None = None) -> list[str]:
    """Fecha sozinho ("Aprovado e fechar") o projeto com vídeo final há DIAS_PARA_FECHAR dias sem o OK. Projeto sem
    vídeo final (travado no meio) nunca entra: fica guardado até alguém retomar ou excluir."""
    from ..config import cortes
    from .web import _pid_vivo, video_final
    if "fechar_em_3_dias" in cortes().get("fora", ()):  # versão gratuita: nenhum projeto fecha sozinho
        return []
    agora = agora or time.time()
    fechados = []
    for arq, m in list(_projetos()):
        pasta = arq.parent
        v = video_final(pasta)
        if m.get("fechado") or not v or _pid_vivo(pasta) or agora - max(v.stat().st_mtime, INICIO_CRONOMETRO) < DIAS_PARA_FECHAR * 86400:
            continue
        try:
            fechar(pasta)
            fechados.append(pasta.name)
        except Exception as e:  # noqa: BLE001  um projeto com arquivo preso não impede os outros; tenta de novo na próxima volta
            try:  # o aviso aparece no projeto uma vez só, mesmo com a volta de hora em hora
                from ..projeto import Projeto
                p = Projeto(pasta)
                if not any(a.get("codigo") == "FECHAMENTO_FALHOU" for a in p.m["avisos"]):
                    p.aviso("FECHAMENTO_FALHOU", f"O fechamento automático parou no meio ({e}). Vai tentar de novo na próxima hora; "
                                                 "se persistir, feche pelo botão ou apague o que estiver preso.")
            except Exception as e2:  # noqa: BLE001  o aviso nunca derruba o laço dos outros projetos
                print(f"MOTOR MORPH: não consegui fechar {pasta.name} ({e}) nem avisar no projeto ({e2})", flush=True)
    return fechados


def apagar_pasta_e_projetos(nome, confirmacao) -> dict:
    """Barra lateral › pasta › "Apagar a pasta e os vídeos": todos os projetos da pasta vão para a
    Lixeira do Windows e a pasta some. Confirma pelo nome da pasta; nada é apagado se algum estiver produzindo."""
    from .web import _pid_vivo
    nome = _nome(nome)
    if nome not in pastas():
        raise ValueError(f"Não existe a pasta \"{nome}\".")
    if _comparavel(confirmacao) != PALAVRA:
        raise ValueError(f"Escreva {PALAVRA} para confirmar.")
    dentro = [arq.parent for arq, m in _projetos() if m.get("pasta") == nome]
    vivos = [p.name for p in dentro if _pid_vivo(p)]
    if vivos:
        raise ValueError("Um vídeo desta pasta está produzindo agora: pare na Fila antes de apagar.")
    for p in dentro:
        lixeira(p)
    mexer_pasta("apagar", nome)
    return {"ok": True, "apagados": len(dentro), "pastas": pastas()}


def GET(partes, dados, h):
    if partes == ["api", "pastas"]:
        return {"pastas": pastas()}
    return None


def POST(partes, dados, h):
    if partes == ["api", "pastas"]:
        if dados.get("acao") == "apagar_tudo":
            return apagar_pasta_e_projetos(dados.get("nome"), dados.get("confirmar"))
        return mexer_pasta(str(dados.get("acao") or ""), dados.get("nome"), dados.get("novo"))
    if len(partes) == 4 and partes[:2] == ["api", "projetos"] and partes[3] in ("pasta", "excluir", "fechar", "limpar-render"):
        pasta = h._projeto(partes[2])
        if partes[3] == "limpar-render":
            return limpar_render(pasta)
        if partes[3] == "fechar":
            return fechar(pasta)
        return por_na_pasta(pasta, dados.get("pasta")) if partes[3] == "pasta" else excluir(pasta, dados.get("titulo"))
    return None
