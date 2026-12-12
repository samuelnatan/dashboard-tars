# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Filmagens do YouTube via yt-dlp.

Modo 'cc' (padrão): Creative Commons e canais liberados primeiro; trecho de outros canais só na reserva da mídia
(midia._outros_canais). "Só Creative Commons" de verdade é o `busca.so_cc` do projeto. Modo 'fair_use' (opção do usuário):
qualquer vídeo, sempre TRANSFORMADO e creditado (guias/regras-youtube.md):
o MOTOR MORPH tira o áudio original, põe voz e música próprias e edita por cima (legenda, motion, moldura);
assim cada trecho vai até 7 s; somados, até 28 s de um vídeo de origem curto e até 2 min de um de 10 min ou mais
(teto, não meta). Cópia 100% idêntica (imagem + áudio originais, sem edição) só até 7 s, e só em formato de react.
Vídeo com "NCR" / "No Copyright" no título é livre (vale em qualquer modo): sem teto de tempo.

Fluxo por cena:
1. Busca no YouTube com o filtro Creative Commons (e nos canais liberados no config).
2. Confere a licença nos metadados de cada vídeo: só 'Creative Commons' ou canal liberado.
3. Tira alguns quadros do vídeo (sem baixá-lo inteiro) e o juiz visual escolhe o momento que
   combina com a fala.
4. Baixa SÓ o trecho escolhido, em até 1080p, e registra título, canal, licença, link e trecho
   para os créditos.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from ..config import cfg
from ..util import RUNTIME, exe_valido, ffmpeg_exe, log

FILTRO_CC = "EgIwAQ%253D%253D"  # filtro "Creative Commons" da busca do YouTube
NODES = [str(RUNTIME / "node" / "node.exe"), r"C:\Program Files\nodejs\node.exe"]


def _js_runtime() -> list[str]:
    """O YouTube exige um motor JavaScript; usa o configurado ou um Node já existente na máquina."""
    rt = cfg().get("youtube_js_runtime")
    if rt:
        return ["--js-runtimes", rt]
    for n in NODES:
        if exe_valido(n):
            return ["--js-runtimes", f"node:{n}"]
    if exe_valido(shutil.which("node")):
        return ["--js-runtimes", "node"]
    return []


def ytdlp(*args: str, timeout: int = 120) -> subprocess.CompletedProcess:
    """yt-dlp com prazo de verdade (auditoria 11/12): no estouro a árvore inteira sai, com o FFmpeg que ele abre (antes o
    FFmpeg órfão segurava os canos e a cena esperava para sempre); a rede tem prazo próprio por leitura."""
    from ..util import rodar_com_prazo
    return rodar_com_prazo([sys.executable, "-m", "yt_dlp", "--no-warnings", "--socket-timeout", "30", *_js_runtime(), *args],
                           text=True, encoding="utf-8", errors="replace", timeout=timeout)


FORCAR_CC = False  # o projeto pediu "só clipes com licença Creative Commons" (vale para esta execução)


MODO_PROJETO = None  # "cc" | "fair_use" escolhido no projeto; None (projeto antigo) = vale o config.json


TRECHO_MAX_S = 7.0        # trecho de outro canal: no máximo 7 s, sem o áudio original (padrão do estúdio)
TRECHOS_POR_VIDEO = 4     # vídeo de origem curto: 4 trechos de 7 s viram 28 s editados
TOTAL_CURTO_S = TRECHOS_POR_VIDEO * TRECHO_MAX_S
TOTAL_LONGO_S = 120.0     # vídeo de origem de 10 min ou mais: até 2 min somados, com MUITA edição (teto, não meta)
LONGO_A_PARTIR_S = 600.0
IDENTICO_MAX_S = 7.0      # cópia sem nenhuma mudança (imagem + áudio originais): só react, até 7 s
NCR = re.compile(r"\bNCR\b|no[\s_-]*copyright|copyright[\s_-]*free|sem direitos autorais", re.I)


# Vídeo de imobiliária ou de notícia/TV (estudo dos bancos): risco de logo. Num vídeo de teste, um dos logos veio de
# "Casa a la venta..." (canal "La Casa Propiedades", descrição com "Whatsapp"). Na cena de lugar fica de fora; nas outras a
# nota da placa não basta, a IA confere (midia._falta_o_juiz). O "#" do título e o "@" soltos ficaram de fora da lista: no
# teste estavam em vídeos de passeio limpos. Hoje o vlog que só pede seguidores (Instagram, "suscríbete") entra
# (vlog de rua é material verídico do lugar): rosto em destaque
# e marca continuam barrados pela conferência de imagem.
COMERCIAL = re.compile(r"inmobiliaria|imobili[aá]ria|propiedades|im[oó]veis|real[\s-]*estate|realtor|\bfor sale\b|\ben venta\b|"
                       r"a la venta|\bse vende\b|en alquiler|whats\s*app|wa\.me|noticias|\bnews\b|\btv\b", re.I)


def comercial(info: dict) -> bool:
    return bool(COMERCIAL.search(" ".join(str(info.get(k) or "") for k in ("title", "channel", "uploader", "description"))))


def livre_ncr(info: dict) -> bool:
    """Título com "NCR" / "No Copyright": o autor liberou o uso total (o risco de o autor mentir sobre a licença é de quem baixa e usa o vídeo)."""
    return bool(NCR.search(info.get("title") or ""))


def orcamento_s(duracao_video) -> float:
    return TOTAL_LONGO_S if float(duracao_video or 0) >= LONGO_A_PARTIR_S else TOTAL_CURTO_S


def segundos_usados(usados: set, video_id) -> float:
    return sum(u[3] for u in usados if len(u) > 3 and u[:2] == ("youtube_video", video_id))


def restante_s(usados: set, video_id, duracao_video) -> float:
    """Quanto ainda dá para tirar deste vídeo de origem no projeto (fair use)."""
    return orcamento_s(duracao_video) - segundos_usados(usados, video_id)


def modo_fair_use() -> bool:
    return not FORCAR_CC and (MODO_PROJETO or cfg().get("youtube_modo", "cc")) == "fair_use"


def transformado(c: dict) -> bool:
    """Trecho sem reuso permitido (uso justo, ou o passo "outros canais" da reserva): valem TRECHO_MAX_S e o total por vídeo."""
    return not c.get("livre") and (modo_fair_use() or bool(c.get("outros_canais")))


OUTROS_CANAIS = "trecho curto transformado com crédito (outros canais, reserva da mídia; decisão do usuário)"


def trechos_usados(usados: set, video_id) -> int:
    """Quantos trechos deste vídeo de origem o projeto já usou."""
    return sum(1 for u in usados if u[:2] == ("youtube_video", video_id))


FORA = {"falhas": 0, "fora": False, "avisado": False, "quedas": 0}  # YouTube sem resposta nesta mídia (a etapa de mídia zera no começo)
FORA_FALHAS = 2
_TRAVA_FORA = threading.Lock()


class ErroYoutube(RuntimeError):
    pass


ROBO = re.compile(r"not a bot|sign in to confirm(?! your age)|\b429\b|too many requests", re.I)  # idade não é robô
ULTIMO_ERRO = [""]  # a última linha de erro do yt-dlp ao abrir um vídeo: o motivo do aviso quando nenhum abre
PASSAGEIRO = re.compile(r"timed out|connection (reset|aborted|refused)|remote end closed|getaddrinfo|HTTP Error 5\d\d|temporarily", re.I)


def sem_resposta(p, motivo: str, robo: bool = False) -> None:
    """O yt-dlp falhou (YouTube pedindo confirmação de robô, limite de pedidos, yt-dlp desatualizado). Antes o código de
    saída não era olhado: a busca virava lista vazia e o YouTube sumia do vídeo inteiro sem aviso. Agora é UM aviso
    por mídia e, com 2 falhas seguidas (ou o robô no download do trecho), as cenas seguintes nem abrem o yt-dlp."""
    with _TRAVA_FORA:
        FORA["falhas"] += 1
        avisar = not FORA["avisado"]
        FORA["avisado"] = True
        if FORA["falhas"] >= FORA_FALHAS or robo:
            FORA["fora"] = True
            FORA["quedas"] = FORA.get("quedas", 0) + 1  # a mídia dá uma 2ª chance aos planos que caíram na reserva
    if avisar and ROBO.search(motivo):  # auditoria 11/12: a verificação de robô vinha como "atualize o yt-dlp"
        p.aviso("YOUTUBE_FORA", f"o YouTube pediu verificação de robô ou limitou o acesso ({motivo[-160:]}): o MOTOR MORPH não "
                "contorna isso; as cenas seguem com os bancos e o YouTube é tentado de novo mais tarde.")
    elif avisar:
        p.aviso("YOUTUBE_FORA", f"o YouTube não respondeu ({motivo[:160]}): as cenas seguem com os bancos. Se repetir, "
                "atualize o yt-dlp ou confira o acesso ao YouTube.")


JUNTOS = 3  # consultas do yt-dlp ao mesmo tempo (só rede). Em fila: 4,6 s por vídeo; juntas: 4,6 s as três (11/11).
# shortcut: 3 por cena × 3 cenas = até 9 processos curtos; subir só com folga de RAM medida


def buscar(q: str, n: int = 6, outros: bool = False) -> list[str]:
    """IDs de vídeos: busca (com filtro Creative Commons no modo 'cc') + canais liberados
    + a "biblioteca NCR" (busca "<assunto> no copyright", fica só o que tem NCR/No Copyright no título).
    `outros`: só a busca sem filtro (o NCR e os canais liberados já vieram no passo com reuso permitido)."""
    filtro = "" if modo_fair_use() or outros else f"&sp={FILTRO_CC}"
    urls = [(f"https://www.youtube.com/results?search_query={urllib.parse.quote_plus(q)}{filtro}", False),
            (f"https://www.youtube.com/results?search_query={urllib.parse.quote_plus(q + ' no copyright')}", True)]
    for canal in cfg().get("youtube_canais_permitidos") or []:
        urls.append((f"https://www.youtube.com/{canal.strip('/')}/search?query={urllib.parse.quote_plus(q)}", False))
    if outros:
        urls = urls[:1]
    ids = []
    try:
        with ThreadPoolExecutor(JUNTOS) as ex:  # só rede: as pesquisas saem juntas; a ordem do resultado é a mesma
            saidas = list(ex.map(lambda u: ytdlp("--flat-playlist", "--print", "%(id)s\t%(duration)s\t%(title)s",
                                                  "--playlist-end", str(n), u[0]), urls))
    except subprocess.TimeoutExpired as e:  # conta como "YouTube sem resposta" (2 seguidas: fica de fora), não cena a cena
        raise ErroYoutube(f"a busca não respondeu em {e.timeout:.0f} s") from None
    if saidas[0].returncode != 0 and not saidas[0].stdout.strip():  # a busca principal falhou (não é "nada achado": isso sai com código 0)
        raise ErroYoutube((saidas[0].stderr or "").strip().splitlines()[-1][:200] if (saidas[0].stderr or "").strip() else "yt-dlp saiu com erro")
    for (u, so_ncr), r in zip(urls, saidas):
        for linha in r.stdout.splitlines():
            vid, dur, titulo = (linha.split("\t", 2) + ["", ""])[:3]
            try:
                d = float(dur)
            except ValueError:
                continue
            if so_ncr and not livre_ncr({"title": titulo}):
                continue
            if 8 <= d <= 3600 and vid not in ids:  # descarta lives e vídeos curtos demais
                ids.append(vid)
    return ids


def metadados(vid: str) -> dict | None:
    """Os dados do vídeo; None se não abriu (sem resposta no prazo também: 3 assim seguidos contam como YouTube fora)."""
    try:
        r = ytdlp("-j", "--skip-download", f"https://www.youtube.com/watch?v={vid}")
        if r.returncode != 0 and (r.stderr or "").strip():
            ULTIMO_ERRO[0] = r.stderr.strip().splitlines()[-1][:200]
        return json.loads(r.stdout.splitlines()[0]) if r.returncode == 0 and r.stdout.strip() else None
    except (subprocess.TimeoutExpired, ValueError):
        return None


def licenca_ok(info: dict) -> tuple[bool, str]:
    lic = info.get("license") or ""
    canal = info.get("uploader_id") or info.get("channel_id") or ""
    liberados = [c.strip("/").lower() for c in cfg().get("youtube_canais_permitidos") or []]
    if "creative commons" in lic.lower():
        return True, lic
    if canal.lower() in liberados or (info.get("channel_url") or "").lower().rstrip("/").split("/")[-1] in liberados:
        return True, "canal liberado no config (responsabilidade do usuário)"
    if livre_ncr(info):
        return True, "livre: NCR / No Copyright declarado no título pelo autor (responsabilidade do usuário)"
    if modo_fair_use():
        return True, f"trecho curto transformado com crédito (fair use, decisão do usuário); licença original: {lic or 'padrão do YouTube'}"
    return False, lic or "licença padrão do YouTube (sem reuso)"


def storyboard(info: dict, pasta: Path, prefixo: str, n: int = 8) -> list[tuple[Path, float]]:
    """n quadros tirados das grades de miniaturas do YouTube (sb0: 320×180, uma a cada ~5 s): poucas imagens pequenas
    cobrem o vídeo inteiro, sem abrir o stream. Vazio se o vídeo não tiver storyboard."""
    import io
    import urllib.request
    from PIL import Image
    sbs = [f for f in info.get("formats", []) if str(f.get("format_id", "")).startswith("sb") and f.get("fragments")
           and f.get("rows") and f.get("columns") and f.get("fps")]
    if not sbs:
        return []
    sb = max(sbs, key=lambda f: f.get("width") or 0)
    dur = float(info.get("duration") or 0)
    grades, ini = [], 0.0  # (início em s, duração, url) de cada imagem-grade
    for fr in sb["fragments"]:
        grades.append((ini, float(fr.get("duration") or 0), fr["url"]))
        ini += float(fr.get("duration") or 0)
    cache, out = {}, []
    for k in range(n):
        t = dur * (0.12 + 0.76 * k / max(1, n - 1))
        g = next((g for g in grades if g[0] <= t < g[0] + g[1]), grades[-1])
        idx = min(int((t - g[0]) * sb["fps"]), sb["rows"] * sb["columns"] - 1)
        try:
            if g[2] not in cache:
                req = urllib.request.Request(g[2], headers={"User-Agent": "Mozilla/5.0"})
                cache[g[2]] = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=30).read())).convert("RGB")
            img = cache[g[2]]
            w, h = img.width // sb["columns"], img.height // sb["rows"]
            x, y = (idx % sb["columns"]) * w, (idx // sb["columns"]) * h
            arq = pasta / f"{prefixo}sb{k}.jpg"
            img.crop((x, y, x + w, y + h)).save(arq, quality=90)
            out.append((arq, g[0] + idx / sb["fps"]))  # instante real da miniatura, não o pedido
        except (OSError, ValueError):
            continue
    return out


_FILA_QUADROS = threading.Semaphore(3)  # vídeo sem storyboard decodifica na placa: no máximo 3 ao mesmo tempo, como antes


def quadros(info: dict, pasta: Path, prefixo: str, n: int = 4) -> list[tuple[Path, float]]:
    """Extrai n quadros espalhados pelo vídeo direto do stream de baixa resolução (sem baixar o vídeo).
    Primeiro tenta o storyboard do YouTube (o dobro de momentos, sem abrir o vídeo)."""
    sb = storyboard(info, pasta, prefixo, n * 2)
    if sb:
        return sb
    fmts = [f for f in info.get("formats", []) if f.get("vcodec") not in (None, "none") and f.get("url")
            and (f.get("height") or 9999) <= 480 and f.get("protocol", "").startswith("http")]
    if not fmts:
        return []
    url = sorted(fmts, key=lambda f: -(f.get("height") or 0))[0]["url"]
    dur = float(info.get("duration") or 0)
    out = []
    for k in range(n):
        t = dur * (0.12 + 0.76 * k / max(1, n - 1))
        arq = pasta / f"{prefixo}{k}.jpg"
        with _FILA_QUADROS:
            try:
                p = subprocess.run([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va",
                                    "-ss", f"{t:.2f}", "-i", url, "-frames:v", "1", "-q:v", "4", str(arq)],
                                   capture_output=True, timeout=60)
            except subprocess.TimeoutExpired:  # o quadro que não veio fica de fora; os outros seguem
                continue
        if p.returncode == 0 and arq.exists():
            out.append((arq, t))
    return out


def baixar_trecho(vid: str, ini: float, fim: float, destino: Path) -> None:
    ff = ffmpeg_exe()
    base = destino.with_suffix("")
    # H.264 primeiro (decodificação garantida na GPU); AV1/VP9 só se não houver
    fmt = "bv*[height<=1080][vcodec^=avc1]/bv*[height<=1080][ext=mp4]/bv*[height<=1080]"
    for espera in (5, None):  # falha de rede passageira: mais uma tentativa (auditoria 11/12); robô ou vídeo fora: nunca
        r = ytdlp("-q", "-f", fmt, "--download-sections", f"*{ini:.2f}-{fim:.2f}",
                   "--ffmpeg-location", ff, "--force-overwrites", "-o", f"{base}.%(ext)s",
                   f"https://www.youtube.com/watch?v={vid}", timeout=300)
        feitos = [f for f in base.parent.glob(base.name + ".*") if f.suffix in (".mp4", ".webm", ".mkv")]
        erro = r.stderr or ""
        if (r.returncode == 0 and feitos) or espera is None or ROBO.search(erro) or not PASSAGEIRO.search(erro):
            break
        time.sleep(espera)
    if r.returncode != 0 or not feitos:
        raise (ErroYoutube if ROBO.search(erro) else RuntimeError)(f"yt-dlp não baixou o trecho: {(r.stderr or r.stdout)[-300:]}")
    if feitos[0] != destino:
        feitos[0].replace(destino)
    from ..util import info_video
    info = info_video(destino)
    if not info["ok"] or info["quadros"] < 10:  # arquivo vazio ou corrompido: não aceita
        destino.unlink(missing_ok=True)
        raise RuntimeError(f"trecho baixado sem quadros válidos ({info['quadros']} quadros)")


def candidatos(cena: dict, pasta: Path, p, max_videos: int = 3, outros_canais: bool = False) -> list[dict]:
    """Candidatos já com quadro local, licença conferida e instante do quadro. `outros_canais` (2.º passo da reserva da
    mídia): entram também os vídeos sem reuso permitido, marcados 'outros_canais' (tetos de trecho de `transformado`);
    com "só Creative Commons" no projeto (FORCAR_CC) nada muda."""
    global MODO_PROJETO
    MODO_PROJETO = p.entrada.get("youtube_modo")
    outros_canais = outros_canais and not FORCAR_CC
    out, vistos, consultados, com_dados = [], 0, 0, 0
    if FORA["fora"]:
        return out
    for q in (cena.get("busca") or [])[:4]:  # o acervo do lugar manda 4 (passeio de rua primeiro); a cena manda 2
        try:
            ids = buscar(q, outros=True) if outros_canais else buscar(q)
        except ErroYoutube as e:
            sem_resposta(p, str(e))
            return out
        for i in range(0, len(ids), JUNTOS):  # dados dos vídeos de 3 em 3; a escolha é a mesma da fila (ordem da busca)
            if vistos >= max_videos:
                break
            with ThreadPoolExecutor(JUNTOS) as ex:
                infos = list(ex.map(metadados, ids[i:i + JUNTOS]))
            consultados += len(infos)
            com_dados += sum(1 for x in infos if x)
            aceitos = []
            for vid, info in zip(ids[i:i + JUNTOS], infos):
                if vistos >= max_videos:
                    break
                if not info:
                    continue
                ok, lic = licenca_ok(info)
                outro = not ok and outros_canais
                if outro:
                    ok, lic = True, f"{OUTROS_CANAIS}; licença original: {lic}"
                if not ok:
                    continue
                vistos += 1
                aceitos.append((vid, info, lic, outro))
            with ThreadPoolExecutor(JUNTOS) as ex:  # os quadros dos vídeos aceitos saem juntos (3 em fila: 10,7 s; juntos: 2,4 s)
                grupos = list(ex.map(lambda a: quadros(a[1], pasta, f"yt{a[0]}_"), aceitos))
            for (vid, info, lic, outro), grupo in zip(aceitos, grupos):
                for arq, t in grupo:
                    out.append({"provedor": "youtube", "meio": "video", "id": f"{vid}@{int(t)}", "video_id": vid,
                                "instante": t, "duracao_video": info.get("duration"), "local": str(arq), "livre": livre_ncr(info),
                                "pagina": f"https://www.youtube.com/watch?v={vid}&t={int(t)}s",
                                "autor": info.get("channel") or info.get("uploader"), "titulo": info.get("title"),
                                "sobre": str(info.get("description") or "")[:300], "licenca": lic, "comercial": comercial(info),
                                **({"outros_canais": True} if outro else {})})
        if vistos >= max_videos:
            break
    if consultados >= JUNTOS and not com_dados:  # a busca achou vídeos e nenhum abriu: bloqueio na página do vídeo
        sem_resposta(p, f"{consultados} vídeos achados e nenhum abriu" + (f": {ULTIMO_ERRO[0]}" if ULTIMO_ERRO[0] else ""))
    elif com_dados and FORA["falhas"]:
        with _TRAVA_FORA:
            FORA.update(falhas=0, avisado=False)  # voltou a responder
    if out:
        de = f"cena {cena['n']:03d}" if "n" in cena else f"acervo de '{cena['busca'][0]}'"  # a busca do lugar não é de uma cena só
        log(f"  {de}: {len(out)} quadros de {vistos} vídeo(s) do YouTube "
            + ("(outros canais, trecho transformado)" if outros_canais else "com reuso permitido"))
    return out
