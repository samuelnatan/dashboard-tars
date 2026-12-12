# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa MÍDIA: resolve cada cena (busca, juiz, download, reserva em imagem gerada ou motion), a 2.ª chance e o fecho."""
from __future__ import annotations

import contextlib
import random
import shutil
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed, wait
import requests
from PIL import Image
from . import youtube
from ..config import cfg
from ..estilos import estilo
from ..llm import ErroLLM, perguntar
from pathlib import Path
from .usados import do_estudio, norm as norm_prompt, recentes, reciclada, registrar as registrar_usados, video_de
from ..util import gravar_json, info_video, ler_json, log, sha
from . import bancos, julgamento, geografia, geracao, reuso, teto_flow
from .baixar import baixar_arquivo  # noqa: F401  mora lá desde 11/12 (teto de linhas deste arquivo)
from .texto_seguido import quebrar_texto_seguido  # noqa: F401  idem


# ---------------- etapa ----------------

class ImagemReprovada(RuntimeError):
    """As 3 imagens geradas deram 'errado' no juiz: a cena vira motion de palavra-chave (decisão do Diretor, 11/11)."""
    teto = False  # True = parou no teto do gerador lento: a cena ainda procura material real nos bancos


GERADORES_LENTOS = frozenset({"pollinations"})  # gerador da internet: ~4 min por imagem (13/11)
TETO_LENTO = 2  # por plano, no vídeo inteiro: 1 imagem + 1 nova tentativa (13/11: 332 imagens geradas para 71 planos)
_FOLGA_IA: list = [None]  # com Mímico: segundos de imagem gerada que ainda cabem na fatia do painel dele (None = sem teto)
_FOLGA_MOTION: list = [None]  # com Mímico: segundos de reserva que ainda podem virar motion sem passar do teto da faixa do canal


def _so_certo(cena: dict) -> bool:
    """Frase que liga duas ideias: 'genérico' (só um dos lados na imagem) conta como reprovado. Na prova dos dinossauros
    12 de 29 takes foram ao vídeo com mídia que o próprio juiz chamou de genérica ou errada. Fora a cena de lugar: nela a
    foto do lugar, mesmo "genérica" para a frase, vale mais que a imagem gerada (ordem de prioridade)."""
    return bool(cena.get("duas_ideias")) and not cena.get("lugar")


def _gerar_julgada(cena: dict, est: dict, pasta, p) -> tuple[dict, dict | None]:
    """Gera a imagem e passa pelo juiz; se 'errado' (ou 'genérico' em frase de duas ideias), gera de novo com a correção
    (até 2 vezes) e fica a melhor. Se a melhor ainda é 'errado', levanta ImagemReprovada."""
    prompt = cena.get("prompt_ia") or cena["descricao"]
    if cena.get("revisor_visual"):  # o revisor visual recusou a imagem gravada: o motivo corrige o prompt, a semente muda
        prompt = f"{prompt}. IMPORTANT FIX: {cena['revisor_visual']}"
    base = int(sha(p.pasta.name + str(cena["n"]))[:6], 16) + 1000 * (int(cena.get("revisor_tentativas") or 0) + len(cena.get("recusados") or []))
    if norm_prompt(cena.get("prompt_ia") or cena["descricao"]) in julgamento._RECICLADOS[1]:  # nada reciclado: outra semente e outra composição
        prompt, base = f"{prompt}, seen from a different angle, different composition", base + 500000
        log(f"  cena {cena['n']:03d}: prompt já usado num vídeo recente; imagem gerada com outra composição")
    melhor = None
    custos = getattr(p, "m", None)  # as imagens lentas que este plano já gastou, inclusive nas voltas do revisor
    lentas = sum(1 for c in (custos.get("custos") or [] if isinstance(custos, dict) else [])
                 if c.get("etapa") == "midia.imagem" and c.get("cena") == cena["n"] and c.get("provedor") in GERADORES_LENTOS)
    # reserva de plano real: 1 tentativa só (decisão do Diretor, 13/11: numa lista de lugares foram 123 imagens para 22 aprovadas)
    for tent in range(3 if cfg()["juiz_visual"] and not cena.get("reserva") else 1):
        if lentas >= TETO_LENTO:
            break
        tentativa = pasta / f"ia{tent}.jpg"
        t0 = time.time()
        # só a 1ª tentativa do plano importante vai ao Flow: a imagem refeita com a correção do juiz sai do gerador seguinte da ordem
        importante = tent == 0 and (cena["n"] in reuso._FLOW_CENAS or bool(cena.get("teto_flow") and teto_flow.reservar(cena["n"])))
        info = geracao.gerar_ia(prompt, est["prompt_ia"], tentativa, base + tent, bancos.RETRATO, importante=importante, **({"so_flow": True} if cena.get("so_flow") else {}))
        teto_flow.conferir(cena["n"], info)
        lentas += info.get("provedor") in GERADORES_LENTOS
        p.custo("midia.imagem", {"cena": cena["n"], "tentativa": tent, "provedor": info.get("provedor"), "tokens": 0,
                                 "segundos": round(time.time() - t0, 1), "geracao_s": info.get("segundos")})
        if not cfg()["juiz_visual"]:
            melhor = (info, None, tentativa)
            break
        try:
            r = perguntar(
                "Você é o conferente visual de um editor de vídeo. Avalie se a imagem gerada (i=0) "
                f"ilustra ESTA fala:\n\"{cena['fala']}\"\nIntenção do diretor: {cena['descricao']}\n"
                f"Vídeo: {cena.get('titulo', '')} — época e lugar: {cena.get('epoca') or 'não informado'}\n\n"
                "'errado' se contradiz a fala: quantidade de pessoas/objetos diferente da fala, época ou lugar errado, "
                "gênero ou idade da pessoa diferente do dito, texto ou letras deformadas na imagem, anatomia grotesca.\n"
                + julgamento.SENTIDO_JUIZ.format(evitar=", ".join(julgamento.negativos(cena)), antes=cena.get("fala_antes", ""), depois=cena.get("fala_depois", "")) +
                "Em 'observado', descreva o problema concreto para corrigir o prompt.",
                julgamento.S_JUIZ, imagens=[tentativa], projeto=p, etapa=f"midia.juiz_ia{cena['n']}", timeout=300)
            j = next((a for a in r["avaliacoes"] if a["i"] == 0), None)
        except ErroLLM as e:
            from ..llm import motivo
            p.aviso("JUIZ_INDISPONIVEL", f"cena {cena['n']} ({julgamento._tempo(cena)}): {motivo(e)} e a imagem gerada ficou sem a "
                    "conferência da IA. Confira esta cena antes de publicar.")
            j = None
        if j is None:
            melhor = melhor or (info, None, tentativa)
            break
        if melhor is None or julgamento.RANK_ENCAIXE[j["encaixe"]] < julgamento.RANK_ENCAIXE[(melhor[1] or {"encaixe": "errado"})["encaixe"]]:
            melhor = (info, j, tentativa)
        if not julgamento.sem_sentido(j) and (j["encaixe"] == "certo" or not _so_certo(cena)):
            break
        log(f"  cena {cena['n']:03d}: imagem IA reprovada ({j['encaixe']}: {j['observado'][:80]}); gerando de novo")
        prompt = f"{prompt}. IMPORTANT FIX: {j['observado']}"
    # frase que liga duas ideias: "genérico" também reprova no fim, não só nas tentativas (12/11: 9 s de um
    # retrato de mulher onde a fala pedia um manuscrito de 1818; o juiz disse "genérico" 3 vezes e ela entrou)
    # 13/11: "genérico" com 3 problemas apontados pelo próprio juiz (praça qualquer no lugar de um ponto citado) entrava no vídeo
    if melhor is None or (melhor[1] and (julgamento.sem_sentido(melhor[1]) or (melhor[1]["encaixe"] == "generico" and _so_certo(cena)))):  # imagem sem contexto é pior que a palavra na tela
        e = ImagemReprovada("as imagens geradas não passaram no juiz")
        e.teto = lentas >= TETO_LENTO
        p.aviso("IA_REPROVADA", f"cena {cena['n']}: " + (f"o gerador lento da internet já fez {lentas} imagens para este plano e "
                "nenhuma passou no juiz; a cena procura material real nos bancos" if e.teto else "nenhuma das imagens geradas "
                "passou no juiz; a cena fica com a reserva (material real genérico, se houver, ou motion de palavra-chave)"))
        raise e
    shutil.copy(melhor[2], pasta / "midia.jpg")
    return melhor[0], melhor[1]


_TRAVA_USADOS = threading.Lock()


def _folga_mimico(cenas: list[dict], entrada: dict) -> float | None:
    """Com Mímico (pedido de 13/11), a imagem gerada segue a proporção medida no canal (o painel do pacote): devolve os
    segundos que ainda cabem além dos planos que a direção já marcou como imagem gerada. Sem Mímico: None (sem teto)."""
    from ..opcionais import pacote_de, ritmo_do_projeto
    # o painel que a direção seguiu: a proporção medida no canal (dna), ou o painel do projeto se o dna não a tem.
    # Tipo que não está no painel vale 0%: em 13/11 (lista de lugares) o dna tinha foto, filmagem e motion, a chave
    # "imagem_gerada" não existia, o código lia isso como "sem teto" e 54 planos foram ao gerador (22 imagens no vídeo)
    tipos = ritmo_do_projeto(entrada).get("tipos") if pacote_de(entrada) else None
    if not tipos:
        return None
    dur = lambda c: float(c.get("dur") or 0)  # noqa: E731
    return sum(map(dur, cenas)) * float(tipos.get("imagem_gerada") or 0) / 100 - sum(dur(c) for c in cenas if c["tipo"] == "ia")


def _folga_motion(cenas: list[dict], entrada: dict) -> float | None:
    """Decisão do Diretor (13/11): a faixa de 15% do canal vale no resultado final, não só na direção, e o motion nunca
    passa do teto dela. Nos 3 vídeos do Mímico a mídia mexeu em 8 a 20% do tempo depois da direção, e as reservas viravam
    motion por cima do que a direção já tinha planejado (num deles o motion foi a 38,7% com o canal em 29%).
    Devolve os segundos que as reservas ainda podem virar motion; sem Mímico: None (sem teto)."""
    from ..opcionais import faixa, pacote_de, ritmo_do_projeto
    tipos = ritmo_do_projeto(entrada).get("tipos") if pacote_de(entrada) else None
    if not tipos:
        return None
    dur = lambda c: float(c.get("dur") or 0)  # noqa: E731
    teto = faixa(float(tipos.get("motion_inteiro") or 0))[1]
    return sum(dur(c) for c in cenas if c["tipo"] != "preto") * teto / 100 - sum(dur(c) for c in cenas if c["tipo"] == "motion")


def _cabe_motion(cena: dict) -> bool:
    """A reserva desta cena pode virar motion? Com Mímico, só enquanto o motion não passar do teto da faixa do canal."""
    with _TRAVA_USADOS:
        if _FOLGA_MOTION[0] is None:
            return True
        if _FOLGA_MOTION[0] < float(cena.get("dur") or 0):
            return False
        _FOLGA_MOTION[0] -= float(cena.get("dur") or 0)
        return True


def _cabe_gerada(cena: dict) -> bool:
    """O plano de material real que não achou nada pode virar imagem gerada? Com Mímico, só enquanto couber na fatia."""
    with _TRAVA_USADOS:
        if _FOLGA_IA[0] is None:
            return True
        if _FOLGA_IA[0] < float(cena.get("dur") or 0):
            return False
        _FOLGA_IA[0] -= float(cena.get("dur") or 0)
        return True


def _reservar(esc: dict, avaliados: list[dict], cena: dict, usados: set) -> dict | None:
    """As cenas correm juntas: entre escolher e marcar "usado", outra cena podia pegar o mesmo material (material repetido
    é queixa). Quem chega primeiro fica; a outra escolhe de novo, já com o material contado como usado."""
    with _TRAVA_USADOS:
        if (esc["provedor"], esc["id"]) in usados or julgamento._video_cheio(esc, usados):  # o teto conta só aqui, dentro da trava
            esc = julgamento.escolher(avaliados, cena, usados)
            if esc and _so_certo(cena) and esc["juiz"]["encaixe"] != "certo":
                return None
            if esc and esc["juiz"].get("quadro") and (esc["provedor"], esc["id"]) in usados:  # quadro do estoque: uma vez só
                return None
        if esc:
            usados.add((esc["provedor"], esc["id"]))
        return esc


def _reservar_trecho(esc: dict, cena: dict, usados: set, marcas: list | None = None) -> tuple[float, float]:
    """Conferir quanto resta do vídeo do YouTube e marcar o trecho é um passo só (mesma trava do material): duas cenas
    juntas liam o mesmo "resta" e passavam do teto, e duas marcas iguais viravam uma só no conjunto (contava a menos)."""
    ini = max(0.0, esc["instante"] - 0.5)
    teto = cena["dur"] + 1.5
    with _TRAVA_USADOS:
        if youtube.transformado(esc):  # transformado: até 10 s e dentro do total do vídeo
            resta = youtube.restante_s(usados, esc["video_id"], esc.get("duracao_video"))
            if resta < 1:  # outra cena acabou de usar o que restava: esta segue para a reserva
                raise RuntimeError("o teto de uso deste vídeo do YouTube foi atingido por outra cena")
            teto = min(teto, youtube.TRECHO_MAX_S, resta)
        fim = min(float(esc.get("duracao_video") or 1e9), ini + teto)
        marca = ("youtube_video", esc["video_id"], youtube.trechos_usados(usados, esc["video_id"]), fim - ini)
        usados.add(marca)
        if marcas is not None:  # quem baixa devolve o trecho ao orçamento se o download falhar
            marcas.append(marca)
    return ini, fim


class TrechoReprovado(RuntimeError):
    """O quadro cheio do trecho baixado mostrou o que a miniatura não mostrava (marca, legenda, pessoa em destaque)."""


_VIDEOS_COM_MARCA: set[str] = set()  # vídeos do YouTube cujo trecho baixado mostrou marca d'água ou legenda (a etapa zera)
_JULGADO = ("nota", "qc", "vista", "nao_vista", "juiz", "neg", "assunto_errado", "tipo_img", "logo_canto", "sem_cor")


def _conferir_trecho(arq, esc: dict, cena: dict, pasta, p) -> None:
    """Filmagem do YouTube já baixada: um quadro do meio do trecho, no tamanho cheio, passa pelo mesmo checklist e pelo
    mesmo controle local das miniaturas. A miniatura dela é um quadro de 320 px de OUTRO instante: não mostra a marca
    d'água nem quem entra em cena depois. Prova de 17/11: das 21 filmagens escolhidas, 6 foram trocadas à mão (3 com um
    logo de site, uma selfie de vlog com legenda, 2 com gente na frente) e o quadro cheio acusa as 6.
    Reprovado: levanta TrechoReprovado e a próxima candidata entra (_baixar_a_melhor). Sem quadro ou sem a placa: fica
    valendo a conferência da miniatura."""
    import subprocess
    from ..util import duracao_midia, ffmpeg_exe
    if not (cfg()["juiz_visual"] and cfg().get("juiz_gpu", True)):
        return
    q = pasta / "quadro_do_trecho.jpg"
    r = subprocess.run([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va",
                        "-ss", f"{(duracao_midia(arq) or 0) / 2:.2f}", "-i", str(arq), "-frames:v", "1", "-q:v", "2", str(q)],
                       capture_output=True, timeout=60)
    if r.returncode != 0 or not q.exists():
        return
    with Image.open(q) as img:
        x = {**{k: v for k, v in esc.items() if k not in _JULGADO}, "mini": str(q), "mini_ok": True, "sem_cor": geografia.sem_cor(img)}
    julgamento._lote_gpu([(cena, [x])], p, f"_t{cena['n']}")
    if "qc" not in x and not julgamento._problemas_qc(x):  # a nota do quadro ficou baixa e o lote não leu o texto dele: lê agora
        julgamento._qc_gpu([(cena["n"], [x])], p, p.caminho("midia", f"qc_gpu_entrada_t{cena['n']}.json"))
    pr = julgamento._problemas_qc(x)
    if pr:
        if esc.get("video_id") and {"marca d'agua", "legenda queimada"} & set(pr):
            _VIDEOS_COM_MARCA.add(esc["video_id"])  # é do vídeo inteiro: os outros momentos dele saem da escolha
        raise TrechoReprovado(f"o trecho baixado de '{str(esc.get('titulo'))[:50]}' tem {', '.join(pr)}, que a miniatura não mostrava")


def _baixar_escolhida(esc: dict, cena: dict, pasta, p, usados: set, res: dict) -> bool:
    """Põe na pasta da cena o material real escolhido (foto, vídeo, trecho do YouTube ou do acervo, quadro já no disco)
    e preenche `res`. Falha de download vira aviso e devolve False: quem chama segue para a reserva."""
    if esc.get("dhash") is not None:
        with julgamento._TRAVA_VISTOS:
            julgamento._VISTOS[cena["n"]] = (cena.get("ini", 0), esc["dhash"])
    ext = ".mp4" if esc["meio"] == "video" else ".jpg"
    arq = pasta / f"midia{ext}"
    # a reserva da cena (2ª chance: o mapa, a imagem gerada) sai do caminho: o download de mesmo nome não a apaga, e ela
    # volta se ele falhar (revisão 11/12: o trecho reprovado e a foto que não abre já tinham gravado por cima)
    reserva = arq.with_name(arq.name + ".reserva")
    reserva.unlink(missing_ok=True)
    with contextlib.suppress(FileNotFoundError):
        arq.replace(reserva)
    reservas = []
    try:
        if esc["provedor"] in ("archive", "wikimedia") and esc["meio"] == "video":  # filme do acervo: só o trecho do momento escolhido
            ini = max(0.0, esc["instante"] - 0.5)
            t0 = time.time()
            bancos.baixar_trecho_url(esc["arquivo_url"], ini, cena["dur"] + 1.5, arq)
            p.custo("midia.archive_trecho", {"cena": cena["n"], "segundos": round(time.time() - t0, 1), "tokens": 0})
            iv = info_video(arq)
            if not iv["ok"] or iv["quadros"] < 10:
                raise RuntimeError(f"trecho do acervo sem quadros válidos ({iv['quadros']})")
            esc["trecho"] = [round(ini, 1), round(ini + cena["dur"] + 1.5, 1)]
        elif esc["provedor"] == "youtube" and esc["meio"] == "video":  # o quadro guardado de um vídeo livre (foto) já está no disco
            ini, fim = _reservar_trecho(esc, cena, usados, reservas)
            t0 = time.time()
            youtube.baixar_trecho(esc["video_id"], ini, fim, arq)
            p.custo("midia.youtube_trecho", {"cena": cena["n"], "segundos": round(time.time() - t0, 1), "tokens": 0})
            esc["trecho"] = [round(ini, 1), round(fim, 1)]
            _conferir_trecho(arq, esc, cena, pasta, p)
        elif esc.get("local"):  # quadro reaproveitado: já está no disco
            shutil.copy(esc["local"], arq)
        else:
            t0 = time.time()
            baixar_arquivo(esc["arquivo_url"], arq)
            p.custo("midia.baixar", {"cena": cena["n"], "meio": esc["meio"], "segundos": round(time.time() - t0, 1), "tokens": 0})
            if esc["meio"] == "video":
                iv = info_video(arq)
                if not iv["ok"] or iv["quadros"] < 10:
                    raise RuntimeError(f"vídeo baixado sem quadros válidos ({iv['quadros']})")
        if esc["meio"] == "foto":
            Image.open(arq).verify()  # decodifica de verdade; não confia em extensão/tamanho
        else:
            try:
                reuso._guardar_quadros(arq, esc, cena, pasta, p)
            except Exception as e:  # os quadros são um extra: antes a falha deles jogava fora o vídeo já baixado e aprovado
                log(f"  cena {cena['n']:03d}: quadros do vídeo não guardados ({type(e).__name__}: {str(e)[:100]})")
        res.update(tipo="estoque", meio=esc["meio"], arquivo=str(arq.relative_to(p.pasta)),
                   fonte={k: esc.get(k) for k in ("provedor", "id", "pagina", "autor", "licenca", "titulo", "trecho")},
                   # o que a fonte diz da imagem, para a conferência da mídia (conferencia_midia.py) ler ao lado da frase
                   origem={k: (str(esc[k])[:200] if k == "sobre" else esc[k]) for k in ("sobre", "categorias", "perto", "achada_por") if esc.get(k)},
                   juiz=esc["juiz"], dhash=esc.get("dhash"))  # a assinatura visual fica para a retomada (_ja_no_video)
        if geografia._ITENS and cena.get("lugar"):  # vídeo de estabelecimentos: o material já cita o item (_do_item)
            res["do_lugar"] = "lugar" if cena.get("item") else "regiao"
        elif cena.get("lugar_herdado") == "regiao":  # material de um dos lugares do vídeo numa fala da região inteira
            res["do_lugar"] = "regiao"
        elif cena.get("lugar") and (nivel := geografia._nivel_do_lugar(esc, cena)) is not None:
            res["do_lugar"] = ("lugar", "regiao")[nivel]
        if esc["meio"] == "foto" and res.get("do_lugar") in ("lugar", "regiao"):
            reuso._mostrada(cena, esc, arq)
        reserva.unlink(missing_ok=True)
        return True
    except TrechoReprovado as e:  # não é falha de download nem pendência: a próxima candidata entra no lugar
        arq.unlink(missing_ok=True)
        log(f"  cena {cena['n']:03d}: {e}")
    except Exception as e:
        arq.unlink(missing_ok=True)
        cod = getattr(getattr(e, "response", None), "status_code", None) or 0
        passageira = cod == 429 or cod >= 500 or isinstance(e, (bancos.BancoBloqueado, youtube.ErroYoutube, requests.ConnectionError,
                                                                requests.Timeout, requests.exceptions.ChunkedEncodingError))
        # o trecho reservado do YouTube volta ao orçamento do vídeo; o material só volta a ficar livre na falha que passa
        # (rede, 5xx, limite): o 404 ou a foto que não abre seriam pegos de novo por outra cena
        with _TRAVA_USADOS:
            if passageira:
                usados.discard((esc["provedor"], esc["id"]))
            usados.difference_update(reservas)
        if isinstance(e, youtube.ErroYoutube):  # verificação de robô no trecho: o aviso do YouTube e as cenas seguintes sem ele
            youtube.sem_resposta(p, str(e), robo=True)
        else:
            p.aviso("DOWNLOAD_FALHOU", f"cena {cena['n']}: {str(e)[:120]}")
    with contextlib.suppress(FileNotFoundError):
        reserva.replace(arq)
    return False


def _trecho_do_youtube(c: dict) -> bool:
    return c.get("provedor") == "youtube" and c.get("meio") == "video"


def _escolher_com_o_juiz(cena: dict, lista: list[dict], avaliados: list[dict], pasta, p, usados: set) -> dict | None:
    """escolher() e, se não sobrou nada apto (ou só material que o vídeo já usou) e na lista há candidatas que só a nota
    da placa aprovou (_falta_o_juiz), a IA julga as melhores delas agora (uma pergunta) e a cena escolhe de novo."""
    esc = julgamento.escolher(avaliados, cena, usados)
    if esc and (esc["provedor"], esc["id"]) not in usados:
        return esc
    if any(c.get("juiz") and julgamento._falta_o_juiz(c, cena) and not julgamento.sem_sentido(c["juiz"]) and not julgamento._problemas_qc(c)
           and not reciclada(c, julgamento._RECICLADOS[0]) for c in lista):
        julgamento.julgar(cena, lista, pasta, p, pendentes=True)  # os vereditos entram nas próprias candidatas (as mesmas de `avaliados`)
        esc = julgamento.escolher(avaliados, cena, usados)
    return esc


def _satelite(cena: dict, pasta, p, res: dict) -> bool:
    """Mergulho do espaço até o lugar da cena (motion 'local'). Falha vira aviso e devolve False: fica o motion comum."""
    from . import satelite
    from ..util import dimensoes
    try:
        sat = satelite.cena(cena, pasta, *dimensoes(p.entrada), feitos=geografia._SATELITES)
    except Exception as e:
        p.aviso("SATELITE_FALHOU", f"cena {cena['n']}: {str(e)[:150]}")
        sat = None
    if sat:
        res.update(sat, arquivo=str((pasta / "midia.mp4").relative_to(p.pasta)))
    return bool(sat)


DOWNLOADS_POR_CENA = 3  # a escolhida e mais duas: com o banco fora do ar a cena não fica presa nele


def _baixar_a_melhor(esc: dict | None, avaliados: list[dict], cena: dict, pasta, p, usados: set, res: dict) -> bool:
    """Baixa a candidata escolhida; se o download falhar, a próxima aprovada entra no lugar. Antes uma falha de download
    mandava a cena direto para a reserva (13/11, lista de lugares: 3 cenas com material aprovado viraram imagem gerada ou
    motion porque o 1.º download falhou e as outras candidatas nem foram tentadas)."""
    for _ in range(DOWNLOADS_POR_CENA):
        if esc and youtube.FORA["fora"] and _trecho_do_youtube(esc):  # o YouTube saiu desta mídia: nem tenta, sem gastar a vez
            avaliados = [c for c in avaliados if not _trecho_do_youtube(c)]
            esc = julgamento.escolher(avaliados, cena, usados)
            if esc and _so_certo(cena) and esc["juiz"]["encaixe"] != "certo":
                return False
        esc = esc and _reservar(esc, avaliados, cena, usados)
        if not esc:
            return False
        if _baixar_escolhida(esc, cena, pasta, p, usados, res):
            return True
        # fora a que falhou e os outros momentos do mesmo vídeo (o download dele falharia igual)
        avaliados = [c for c in avaliados if c is not esc and not (esc.get("video_id") and c.get("video_id") == esc["video_id"])]
        esc = julgamento.escolher(avaliados, cena, usados)
        if esc and _so_certo(cena) and esc["juiz"]["encaixe"] != "certo":
            return False
    return False


def _reserva_final(cena: dict, pasta, p, res: dict) -> dict:
    """O que os chats punham à mão no lugar da foto errada (num vídeo de teste, 76 cenas): na cena de lugar, o mapa com
    o nome (um mergulho de satélite por lugar, e longe de outro cartão do mesmo lugar); nas outras, a frase da fala."""
    r = cena.get("reserva") or {}  # a troca que o Diretor escolheu (conferencia_midia.diretor)
    if r.get("tipo") == "frase" and r.get("texto"):
        res.update(tipo="motion", meio="motion", motion={"modelo": "palavra_chave", "texto": r["texto"]})
        return res
    if r.get("tipo") == "mapa" and r.get("texto"):  # o lugar que o Diretor nomeou vale como lugar da própria cena
        cena = {**cena, "lugar": r["texto"], "lugar_herdado": None, "item": None, "lugar_dito": None}
    # cartão só do lugar que a própria cena nomeia: o herdado do trecho saiu errado no gêmeo de 25/11 (cartão de um
    # lugar numa fala de outro); nesses casos fica a frase da fala
    if cena.get("lugar") and not cena.get("lugar_herdado") and not reuso._cartao_perto(cena):
        mapa = {"modelo": "local", "texto": cena.get("item") or cena.get("lugar_dito") or cena["lugar"], "rotulo": geografia._rotulo_do_lugar(cena, p)}
        with _TRAVA_USADOS:
            primeiro = cena["lugar"] not in geografia._MAPAS
            geografia._MAPAS.add(cena["lugar"])
        pt = geografia._PONTOS.get(cena["lugar"])
        if primeiro and bancos._ligada("nasa") and (pt or not cena.get("item")) and _satelite({**cena, "motion": mapa, **({"ponto": (pt["lat"], pt["lon"])} if pt else {})}, pasta, p, res):
            res["do_lugar"] = "mapa"
            return res
        res.update(tipo="motion", meio="motion", motion=mapa, do_lugar="mapa")
        return res
    res.update(tipo="motion", meio="motion", motion={"modelo": "palavra_chave", "texto": reuso._frase_na_tela(cena, p)})
    return res


# ---- 2.º passo da reserva e canal de pessoa famosa ----
# "primeiro busca vídeos e imagens reais, se não acha, baixa mídia de outros canais, e se não acha, usa o Flow"
VARIACOES_PESSOA = ("{} entrevista", "{} melhores momentos", "{} bastidores", "{} interview")
# shortcut: português e inglês fixos; o idioma do país ou do clube da pessoa vem das buscas da direção (guia direcao.md)
_YT_EXTRA: dict[tuple, list[dict]] = {}  # (tipo, nome, outros canais) -> vídeos buscados uma vez nesta mídia
_TRAVA_YT_EXTRA = threading.Lock()
_PESSOA_DO_VIDEO: list = [None]  # canal de pessoa: o nome da pessoa do vídeo (a etapa de mídia preenche)


def canal_de_pessoa(entrada: dict) -> bool:
    """Canal sobre UMA pessoa famosa (jogador, piloto): o molde do Mímico diz, no pacote.json, "midia": {"pessoa": true}."""
    from ..opcionais import PACOTES, pacote_de
    pid = pacote_de(entrada)
    return bool(pid) and bool(((ler_json(PACOTES / pid / "pacote.json", {}) or {}).get("midia") or {}).get("pessoa"))


def pessoa_do_video(cenas: list[dict], titulo: str) -> str | None:
    """A 'pessoa' da direção mais citada que o título nomeia (o pai da pessoa pode ter o mesmo nome); sem título que
    nomeie, a mais citada."""
    nomes = Counter(str(c["pessoa"]).strip() for c in cenas if str(c.get("pessoa") or "").strip())
    no_titulo = [n for n, _ in nomes.most_common() if julgamento._fonte_cita({"sobre": titulo}, n)]
    return (no_titulo or [n for n, _ in nomes.most_common(1)] or [None])[0]


def _busca_extra(cena: dict) -> tuple[tuple, list[str]] | None:
    """A busca do YouTube que serve a várias cenas: a do lugar (passeio de rua) ou a da pessoa do vídeo (as filmagens
    fáceis dela). None = só as buscas da própria cena."""
    if cena.get("lugar") and not cena.get("item"):
        dono = geografia._dono(cena)
        return ("lugar", dono), geografia.buscas_de_rua(geografia._com_pais(dono, cena))
    nome = _PESSOA_DO_VIDEO[0]
    if nome and julgamento._fonte_cita({"sobre": " ".join(map(str, [*(cena.get("busca") or []), cena.get("pessoa") or ""]))}, nome):
        return ("pessoa", nome), [v.format(nome) for v in VARIACOES_PESSOA]
    return None


def _yt_extra(cena: dict, pasta, p, chave: tuple, buscas: list[str], outros: bool) -> list[dict]:
    """Os vídeos da busca que serve a várias cenas, buscados UMA vez nesta mídia (o YouTube bloqueia com muitas buscas
    seguidas); cada cena recebe a sua cópia, sem as notas que outra cena deu."""
    with _TRAVA_YT_EXTRA:
        if chave not in _YT_EXTRA:
            try:
                _YT_EXTRA[chave] = youtube.candidatos({"n": cena["n"], "busca": buscas}, pasta, p, geografia.ACERVO_VIDEOS, outros_canais=outros)
            finally:  # erro inesperado: as outras cenas da mesma busca não repetem a espera (auditoria 11/12)
                _YT_EXTRA.setdefault(chave, [])
        return [{k: v for k, v in c.items() if k not in _JULGADO} for c in _YT_EXTRA[chave]]


def _outros_canais(cena: dict, cands: list[dict] | None, pasta, p, usados: set, res: dict) -> bool:
    """2.º passo da reserva: sem material real com reuso permitido, o trecho de vídeo de outros canais (YouTube sem
    reuso, transformado: os tetos de youtube.transformado), ainda só do lugar ou do assunto certo (_vale_para_o_lugar e
    o juiz, como no 1.º passo). Pulado com "só Creative Commons" no projeto (so_cc) ou licença exigida (Beta), e quando
    o uso justo já está ligado (o 1.º passo já os trouxe). Cada desistência fica em res["reserva_passos"]."""
    passos = res.setdefault("reserva_passos", [])
    if youtube.FORCAR_CC or bancos.EXIGIR_LICENCA:
        passos.append("outros canais: pulado (o projeto pede só material com reuso permitido)")
        return False
    if not (cfg().get("youtube") and bancos._ligada("youtube")):
        passos.append("outros canais: YouTube desligado")
        return False
    if youtube.modo_fair_use():
        passos.append("outros canais: já entraram na busca do YouTube (uso justo ligado)")
        return False
    vistos = {(c["provedor"], c["id"]) for c in cands or []}
    try:
        yt = youtube.candidatos({**cena, "busca": (cena.get("busca") or [])[:1]}, pasta, p, outros_canais=True)
        extra = _busca_extra(cena)
        if extra:
            yt += _yt_extra(cena, pasta, p, (*extra[0], True), extra[1], True)
    except Exception as e:
        p.aviso("YOUTUBE_FALHOU", f"cena {cena['n']}: {str(e)[:150]}")
        passos.append(f"outros canais: o YouTube falhou ({str(e)[:80]})")
        return False
    yt = list({(c["provedor"], c["id"]): c for c in yt if (c["provedor"], c["id"]) not in vistos and geografia._vale_para_o_lugar(c, cena)}.values())
    if not yt:
        passos.append("outros canais: nenhum vídeo" + (f" que a fonte ligue a {cena['lugar']}" if cena.get("lugar") else ""))
        return False
    avaliados = julgamento.julgar(cena, yt, pasta, p)
    if _baixar_a_melhor(_escolher_com_o_juiz(cena, yt, avaliados, pasta, p, usados), avaliados, cena, pasta, p, usados, res):
        log(f"  cena {cena['n']:03d}: sem material com reuso permitido; ficou o trecho de outro canal ({str((res.get('fonte') or {}).get('autor'))[:40]})")
        return True
    passos.append("outros canais: nenhum trecho aprovado")
    return False


def destino_da_reserva(r: dict) -> str:
    """Para onde a cena foi depois de desistir do material real (a conferência final conta: "X para o Flow, Y para o mapa")."""
    f = r.get("fonte") or {}
    if r.get("tipo") == "estoque":
        return "outros canais" if youtube.OUTROS_CANAIS in str(f.get("licenca")) else "material real da reserva"
    if r.get("tipo") == "ia":
        return "Flow" if f.get("provedor") in ("externo", "flow") else "imagem gerada"
    return "mapa" if r.get("do_lugar") == "mapa" else "motion"


# ---- foto certa recusada só pela marca d'água → versão do Flow (guia marca-dagua.md) ----
_MARCA_FLOW: dict = {"tentou": set(), "trocou": 0, "falhou": 0}  # nesta mídia (a etapa zera)
PEDIDO_SIMILAR = ("Create a similar image: a new photograph with the same subject, the same kind of place and a similar "
                  "framing as the reference image. {descricao}. {estilo}, no text, no logo, no watermark")


def _so_marca(c: dict) -> bool:
    """A marca d'água é o único problema grave da candidata (legenda queimada, texto na imagem etc. continuam recusando)."""
    pr = [str(x).lower() for x in [*((c.get("juiz") or {}).get("problemas") or []), *julgamento._problemas_qc(c)]]
    marca = [x for x in pr if "marca d" in x]
    return bool(marca) and not any(g in x for x in pr if x not in marca for g in julgamento.GRAVES)


def _mostra_pessoa(c: dict, cena: dict) -> bool:
    """Pessoa real como assunto: a direção pôs uma 'pessoa' na cena, a placa viu rosto, ou o juiz citou rosto/pessoa."""
    pr = " ".join(map(str, (c.get("juiz") or {}).get("problemas") or [])).lower()
    return bool(cena.get("pessoa") or c.get("rosto_alheio") or (c.get("qc") or {}).get("rostos") or "rosto" in pr or "pessoa" in pr)


def _versao_flow(cena: dict, avaliados: list[dict], pasta, p, est: dict, usados: set, res: dict) -> bool:
    """A foto certa da cena, recusada SÓ pela marca d'água, vai ao Flow como referência e volta uma imagem NOVA similar
    (nunca "a mesma sem a marca"). Fora: aceitar_marca, só material real, canal de pessoa e pessoa real na foto (imagem
    gerada de gente real não entra como filmagem). Uma tentativa por cena, no teto do Flow por mídia (FLOW_POR_ETAPA) e
    no disjuntor dele (FLOW_PAROU, _PULAR); falhou = a cena segue a reserva de sempre."""
    if julgamento.ACEITAR_MARCA or julgamento.SO_REAL or cfg().get("imagem_ia") == "desligado" or canal_de_pessoa(p.entrada):
        return False
    from ..producao.qualidade import recusado
    recusa = set(cena.get("recusados") or []) | reuso._RECUSADOS | reuso._licoes(cena)
    c = next((c for c in sorted(avaliados, key=lambda c: -float(c.get("nota") or 0))
              if c.get("meio") == "foto" and c.get("juiz") and c["juiz"].get("encaixe") == "certo" and not julgamento.sem_sentido(c["juiz"])
              and _so_marca(c) and not _mostra_pessoa(c, cena) and geografia._vale_para_o_lugar(c, cena)
              and (c["provedor"], c["id"]) not in usados and recusado(c["provedor"], c["id"]) not in recusa
              and not reciclada(c, julgamento._RECICLADOS[0])), None)
    if not c:
        return False
    geracao._PULAR.update(geracao.sem_login_recente())
    with _TRAVA_USADOS:
        if cena["n"] in _MARCA_FLOW["tentou"] or len(_MARCA_FLOW["tentou"]) >= geracao.FLOW_POR_ETAPA or geracao.FLOW_PAROU[0] or "flow" in geracao._PULAR:
            return False
        _MARCA_FLOW["tentou"].add(cena["n"])
        usados.add((c["provedor"], c["id"]))  # outra cena não faz versão da mesma foto
    passos = res.setdefault("reserva_passos", [])
    if not _cabe_gerada(cena):  # conta na fatia de imagem gerada do molde
        passos.append("versão do Flow: pulada (a fatia de imagem gerada do molde está cheia)")
        return False
    ref, arq = pasta / "marca_ref.jpg", pasta / "midia.jpg"
    texto = PEDIDO_SIMILAR.format(descricao=str(cena.get("descricao") or "").rstrip(". "), estilo=est.get("prompt_ia") or "photograph")
    try:
        if c.get("local"):
            shutil.copy(c["local"], ref)
        else:
            baixar_arquivo(c["arquivo_url"], ref)
        t0 = time.time()
        info = geracao.gerar_navegador("flow", texto, arq, bancos.RETRATO, referencia=[ref])
        p.custo("midia.imagem", {"cena": cena["n"], "tentativa": 0, "provedor": "flow", "tokens": 0,
                                 "segundos": round(time.time() - t0, 1), "versao_flow": True})
    except Exception as e:
        if any(m in str(e) for m in ("sem login", "robô", "não encontrado", "não instalado")):  # como em gerar_ia
            geracao.pular("flow", str(e))
            if "sem login" in str(e):
                geracao.marcar_sem_login("flow", True)
        with _TRAVA_USADOS:
            _MARCA_FLOW["falhou"] += 1
            if _FOLGA_IA[0] is not None:  # a fatia não foi usada
                _FOLGA_IA[0] += float(cena.get("dur") or 0)
        passos.append(f"versão do Flow da foto com marca d'água: {str(e)[:100]}")
        return False
    with _TRAVA_USADOS:
        _MARCA_FLOW["trocou"] += 1
    res.update(tipo="ia", meio="foto", arquivo=str(arq.relative_to(p.pasta)), juiz=None, versao_flow=True,
               fonte={**info, "referencia": {k: c.get(k) for k in ("provedor", "id", "pagina", "autor", "licenca", "titulo")}},
               **({"do_lugar": "gerada"} if cena.get("lugar") else {}))
    passos.append("versão do Flow: a foto certa tinha só marca d'água; entrou uma imagem nova similar")
    log(f"  cena {cena['n']:03d}: foto certa com marca d'água; ficou a versão similar do Flow")
    return True


def _processar(cena: dict, p, est: dict, usados: set, segunda: bool = False) -> dict | None:
    """`segunda`: a 2ª chance de um plano que caiu na reserva; devolve None se de novo não houver material real."""
    pasta = p.caminho("midia", f"{cena['n']:03d}", "x").parent
    res = {"n": cena["n"], "tipo_pedido": cena["tipo"]}
    tipo = cena["tipo"]
    cands = avaliados = None
    generico = None  # material real que só era "genérico" numa frase de duas ideias: reserva se a imagem gerada não sair

    if tipo == "obra":  # análise de pintura (motor_morph/mapa_obra.na_obra): a fala trata do próprio quadro, sem busca nem juiz
        res.update(tipo="obra", meio="foto", arquivo="obra/obra.jpg")
        return res

    if tipo == "preto":  # tela preta de fim (painel dos vídeos longos): um quadro preto, sem busca nem geração
        from ..util import dimensoes
        arq = pasta / "midia.jpg"
        Image.new("RGB", dimensoes(p.entrada)).save(arq, quality=95)
        res.update(tipo="preto", meio="foto", arquivo=str(arq.relative_to(p.pasta)))
        return res

    if tipo == "motion" and (cena.get("motion") or {}).get("modelo") == "local" and bancos._ligada("nasa") and _satelite(cena, pasta, p, res):
        return res

    if cena.get("so_reserva"):  # a conferência da mídia recusou todas as voltas desta cena: reserva final, sem nova busca
        reuso._PRE.pop(cena["n"], None)  # o quadro guardado para ela volta ao estoque das outras cenas
        return _reserva_final(cena, pasta, p, res)

    if tipo == "estoque":
        pre = reuso._PRE.pop(cena["n"], None)  # quadro do estoque escolhido antes da busca (_quadros_primeiro)
        if pre and (pre["provedor"], pre["id"]) in usados:  # outra cena mostrou este quadro antes desta chegar
            pre = None
        esc = julgamento.escolher([pre], cena, usados) if pre else None
        cands, avaliados = ([pre], [pre]) if esc else (None, None)
        if esc:
            log(f"  cena {cena['n']:03d}: quadro do estoque ({esc['titulo'][:60]})")
        else:
            cands = julgamento._CANDS.pop(cena["n"], None)
            if not cands:
                cands = bancos.buscar(cena, p)
                if cena.get("lugar_herdado"):
                    # o acervo do lugar acabou (num vídeo de teste, o lugar deu 0 do 3.º bloco em diante e o vídeo saiu com 72%
                    # de motion): vale a busca da própria fala, só com o que a fonte liga ao lugar (nada de banco genérico)
                    cands = [c for c in cands if geografia._vale_para_o_lugar(c, cena)]
            avaliados = julgamento.julgar(cena, cands, pasta, p) if cands else []
            esc = _escolher_com_o_juiz(cena, cands, avaliados, pasta, p, usados)
        if not pre and cfg()["youtube"] and bancos._ligada("youtube") and (not esc or esc["juiz"]["encaixe"] != "certo"):
            try:
                yt = julgamento._YT.pop(cena["n"], None)
                if yt is None:  # fora do lote (ex.: os bancos acharam "certo" pela GPU, mas a escolha final não ficou)
                    yt = youtube.candidatos(cena, pasta, p)
                if cena.get("lugar_herdado"):  # a busca da fala traria o genérico: só o vídeo que a fonte liga ao lugar
                    yt = [c for c in yt or [] if geografia._vale_para_o_lugar(c, cena)]
                if yt:
                    avaliados = [c for c in avaliados] + julgamento.julgar(cena, yt, pasta, p)
                    cands = cands + yt
                    esc = _escolher_com_o_juiz(cena, yt, avaliados, pasta, p, usados)
            except Exception as e:
                p.aviso("YOUTUBE_FALHOU", f"cena {cena['n']}: {str(e)[:150]}")
        if (not pre and _PESSOA_DO_VIDEO[0] and (not esc or esc["juiz"]["encaixe"] != "certo") and cfg().get("youtube") and bancos._ligada("youtube")
                and (extra := _busca_extra(cena)) and extra[0][0] == "pessoa"):
            # canal de pessoa: as buscas da direção não acharam a pessoa; uma 2.ª leva diferente, com as
            # filmagens fáceis dela (entrevista, melhores momentos, bastidores), antes de desistir
            try:
                vistos = {(c["provedor"], c["id"]) for c in cands}
                yt = [c for c in _yt_extra(cena, pasta, p, (*extra[0], False), extra[1], False)
                      if (c["provedor"], c["id"]) not in vistos and geografia._vale_para_o_lugar(c, cena)]
                if yt:
                    log(f"  cena {cena['n']:03d}: 2.ª leva de buscas de {extra[0][1]} ({len(yt)} quadros)")
                    avaliados = [*avaliados, *julgamento.julgar(cena, yt, pasta, p)]
                    cands = cands + yt
                    esc = _escolher_com_o_juiz(cena, yt, avaliados, pasta, p, usados)
            except Exception as e:
                p.aviso("YOUTUBE_FALHOU", f"cena {cena['n']}: {str(e)[:150]}")
        if not pre and (not esc or esc["juiz"]["encaixe"] != "certo"):  # um quadro nítido de outro vídeo já baixado, se servir melhor
            q = reuso._quadro_para(cena, p, usados)
            if q:
                esc = q
                log(f"  cena {cena['n']:03d}: quadro reaproveitado ({q['titulo'][:60]}, cena {q['origem_cena']})")
        gravar_json(pasta / ("candidatos_2.json" if segunda else "candidatos.json"), cands)
        if esc and _so_certo(cena) and esc["juiz"]["encaixe"] != "certo":
            log(f"  cena {cena['n']:03d}: banco só trouxe material genérico para uma frase de duas ideias; vai para a imagem gerada")
            grave = any(g in pr.lower() for g in julgamento.GRAVES for pr in esc["juiz"].get("problemas") or [])
            generico, esc = (None if grave else esc), None
        if _baixar_a_melhor(esc, avaliados or [], cena, pasta, p, usados, res):
            return res
        # ordem da reserva: real com reuso permitido → outros canais → imagem gerada → mapa → motion
        res["reserva_passos"] = [f"real: {'nenhum candidato aprovado' if cands else 'nenhum resultado nos bancos'}"]
        if _versao_flow(cena, avaliados or [], pasta, p, est, usados, res):  # a foto certa existe, só tem marca d'água
            return res
        if _outros_canais(cena, cands, pasta, p, usados, res):
            return res
        if segunda:
            return None
        res["motivo_reserva"] = "nenhum candidato aprovado" if cands else "nenhum resultado nos bancos"
        if cena.get("lugar") and geografia._SO_VISTAS[0]:  # canal de tema: sem vista da cidade vale a paisagem do assunto, antes do mapa
            log(f"  cena {cena['n']:03d}: sem vista de {cena['lugar']}; busca a paisagem do assunto nos bancos")
            return _processar({**cena, "lugar": None, "lugar_citado": cena["lugar"]}, p, est, usados, segunda)
        if cena.get("lugar"):  # a reserva da cena de lugar é a do lugar, mais abaixo: nunca a imagem gerada comum
            log(f"  cena {cena['n']:03d}: sem foto nem filmagem nova de {cena['lugar']}")
        elif (p.entrada.get("busca") or {}).get("origem") == "real":  # F06: "só material real" nunca vira imagem gerada
            p.aviso("SEM_MATERIAL_REAL", f"cena {cena['n']}: nenhum material real novo aprovado; fica o material real genérico ou já "
                    "usado em vídeo recente, se houver, ou um motion")
            res["reserva_passos"].append("imagem gerada: pulada (o projeto pede só material real)")
        elif not _cabe_gerada(cena):
            p.aviso("SEM_MATERIAL_REAL", f"cena {cena['n']}: nenhum material real aprovado e a fatia de imagem gerada do "
                    "Mímico já está cheia; fica o material real genérico, se houver, ou um motion")
            res["reserva_passos"].append("imagem gerada: pulada (a fatia de imagem gerada do molde está cheia)")
        else:
            p.aviso("SEM_MATERIAL_REAL", f"cena {cena['n']}: os bancos gratuitos não acharam material real aprovado{julgamento._minis_falhas(cands)}; "
                    "coberta com imagem gerada")
            tipo = "ia"
            cena["prompt_ia"], cena["reserva"], cena["teto_flow"] = cena.get("prompt_ia") or cena["descricao"], True, True

    if tipo == "ia" and cena.get("material") == "video_gerado" and cfg().get("video_ia") == "externo":
        # vídeo gerado na conta do usuário: gasta créditos dele, por isso só roda com "video_ia" ligado na configuração
        arqv = pasta / "midia.mp4"
        try:
            info = geracao._gerar_externo(cena.get("prompt_ia") or cena["descricao"], arqv, bancos.RETRATO, video=True)
            if not info_video(arqv)["ok"]:
                raise RuntimeError("o vídeo recebido não decodifica")
            res.update(tipo="ia", meio="video", arquivo=str(arqv.relative_to(p.pasta)), fonte=info, juiz=None)
            return res
        except Exception as e:  # sem vídeo, a cena segue como imagem gerada com movimento de câmera
            p.aviso("VIDEO_IA_FALHOU", f"cena {cena['n']}: {str(e)[:150]}")

    if tipo == "ia":
        arq = pasta / "midia.jpg"
        try:
            info, juiz = _gerar_julgada(cena, est, pasta, p)
            res.update(tipo="ia", meio="foto", arquivo=str(arq.relative_to(p.pasta)), fonte=info, juiz=juiz)
            return res
        except ImagemReprovada as e:  # reprovadas: sem a busca nos bancos, salvo se parou no teto do gerador lento
            res["motivo_reserva"], nos_bancos = str(e), e.teto
        except Exception as e:
            p.aviso("IMAGEM_IA_FALHOU", f"cena {cena['n']}: {e}")
            res["motivo_reserva"], nos_bancos = str(e)[:150], True
        if "reserva_passos" in res:  # a imagem gerada era a reserva de uma cena de material real
            res["reserva_passos"].append(f"imagem gerada: {res['motivo_reserva'][:120]}")
        if nos_bancos and cena["tipo"] == "ia" and cena.get("busca"):  # reserva: os bancos, com as buscas do diretor
            # rodízio: foto real → imagem gerada → vídeo real. Sem a imagem gerada, vale o vídeo real
            cena = {**cena, "preferir_video": True}
            cands = bancos.buscar(cena, p)
            avaliados = julgamento.julgar(cena, cands, pasta, p) if cands else []
            # mesmo caminho do material real: antes este trecho baixava o filme inteiro do acervo e não conferia o vídeo
            if _baixar_a_melhor(julgamento.escolher(avaliados, cena, usados), avaliados, cena, pasta, p, usados, res):
                return res

    # 13/11: sem imagem gerada (gerador fora do ar, ou as imagens reprovadas), a foto ou filmagem real que só era "genérica"
    # vale mais que um motion: em 12/11, 83 planos viraram motion assim e o vídeo saiu com 39% do tempo em animação
    if generico:
        with _TRAVA_USADOS:
            livre = (generico["provedor"], generico["id"]) not in usados
            usados.add((generico["provedor"], generico["id"]))
        if livre and _baixar_escolhida(generico, cena, pasta, p, usados, res):
            log(f"  cena {cena['n']:03d}: sem imagem gerada; ficou o material real genérico ({generico['provedor']})")
            return res

    # Reserva de plano real com Mímico (decisão do Diretor, 13/11): primeiro foto ou filmagem real, depois motion, e o
    # motion nunca passa do teto da faixa do canal. O real da reserva é um quadro dos vídeos que este vídeo já aprovou
    # (do lugar e do assunto dele), com nota acima de "errado" para a cena
    if cena["tipo"] == "estoque":
        if _FOLGA_MOTION[0] is not None:
            q = reuso._quadro_para(cena, p, usados, julgamento.NOTA_ERRADO)
            q = q and _reservar(q, [], cena, usados)
            if q and _baixar_escolhida(q, cena, pasta, p, usados, res):
                log(f"  cena {cena['n']:03d}: reserva em quadro real ({str(q.get('titulo'))[:60]}, cena {q.get('origem_cena')})")
                return res
        # último recurso antes do motion: material aprovado que um vídeo recente já mostrou (padrão do estúdio)
        rec = reuso._ja_usada(cena, cands or [], avaliados or [], pasta, p, usados)
        rec = rec and _reservar(rec, [], cena, usados)
        if rec and _baixar_escolhida(rec, cena, pasta, p, usados, res):
            log(f"  cena {cena['n']:03d}: sem material novo; ficou material já usado em vídeo recente ({rec['provedor']})")
            return res
        if cena.get("lugar"):
            rep = reuso._repetir_do_lugar(cena, avaliados or [])
            if rep and _baixar_escolhida(rep, cena, pasta, p, usados, res):
                log(f"  cena {cena['n']:03d}: sem foto nova de {cena['lugar']}; uma que o vídeo já mostrou volta uma vez")
                res["repetida"] = True
                return res
            viz = reuso._repetir_do_lugar(cena, [], vizinhos=True)
            if viz and _baixar_escolhida(viz, cena, pasta, p, usados, res):
                log(f"  cena {cena['n']:03d}: sem foto livre de {cena['lugar']}; ficou a de um lugar vizinho do vídeo")
                res.update(do_lugar="regiao", repetida=True)
                return res
            # 4.º da ordem de prioridade: imagem gerada do TIPO do lugar (casa típica do país, rua do interior, paisagem), no estilo da
            # referência. "Mesmo que sejam imagens geradas ruins, é melhor do que deixar coisa aleatória passando": não
            # passa pelo juiz de sentido (ele reprovaria a cidade inventada) e vale mesmo com o dna em 0% de imagem
            # gerada. Com "só material real" (F06) ela não entra: a cena segue para o mapa
            so_real = (p.entrada.get("busca") or {}).get("origem") == "real"
            if not so_real:
                try:
                    arq = pasta / "midia.jpg"
                    # semente nova a cada troca à mão: a mesma semente devolvia a mesma imagem no refazer (caso real de 18/11)
                    semente = int(sha(p.pasta.name + str(cena["n"]))[:6], 16) + 1000 * len(cena.get("recusados") or [])
                    # cena de lugar sem material vai ao Flow: o gerador local (já retirado) fazia "casas europeias
                    # inventadas"; sem o Flow, a cena fica no mapa do lugar (nunca imagem inventada)
                    info = geracao.gerar_ia(geografia._prompt_do_tipo(cena), est["prompt_ia"], arq, semente, bancos.RETRATO, importante=True, so_flow=True)
                    p.custo("midia.imagem", {"cena": cena["n"], "tentativa": 0, "provedor": info.get("provedor"), "tokens": 0, "do_tipo": True})
                    res.update(tipo="ia", meio="foto", arquivo=str(arq.relative_to(p.pasta)), fonte=info, juiz=None, do_lugar="gerada")
                    return res
                except Exception as e:
                    p.aviso("IMAGEM_IA_FALHOU", f"cena {cena['n']}: {str(e)[:150]}")
                    res.setdefault("reserva_passos", []).append(f"Flow: {str(e)[:120]}")
            else:
                res.setdefault("reserva_passos", []).append("Flow: pulado (o projeto pede só material real)")
            # banco genérico nunca numa cena de lugar (foto genérica no lugar errado engana quem conhece o lugar): sem foto do lugar e
            # sem o Flow, fica o mapa ou o nome do lugar abaixo, com o aviso FAIXA_MOTION se passar da faixa do canal
            cabe = None  # None = a conta do teto de motion ainda não foi feita para esta cena
            # 5.º: só então o motion com o nome e o mapa do lugar (um mergulho de satélite por lugar). Dois cartões do mesmo
            # lugar ficam a VISTO_S um do outro: 9 cartões iguais em 43 s em 18/11. Perto de um, a foto do lugar volta uma 3.ª
            # vez (longe das outras) e, sem ela, fica o motion da própria fala
            if reuso._cartao_perto(cena):
                rep = reuso._repetir_do_lugar(cena, avaliados or [], reuso.USOS_MAX + 1)
                if rep and _baixar_escolhida(rep, cena, pasta, p, usados, res):
                    log(f"  cena {cena['n']:03d}: perto de outro cartão de {cena['lugar']}; uma foto dele volta uma 3.ª vez")
                    res["repetida"] = True
                    return res
            else:
                # na cena de um estabelecimento o cartão leva o nome dele (18/11: o nome do país na fala de uma província)
                mapa = {"modelo": "local", "texto": cena.get("item") or cena.get("lugar_dito") or cena["lugar"], "rotulo": geografia._rotulo_do_lugar(cena, p)}
                with _TRAVA_USADOS:
                    primeiro = cena["lugar"] not in geografia._MAPAS
                    geografia._MAPAS.add(cena["lugar"])
                pt = geografia._PONTOS.get(cena["lugar"])
                # cena de estabelecimento sem o ponto do lugar: sem mergulho (ele buscaria o nome da loja no mapa)
                if primeiro and bancos._ligada("nasa") and (pt or not cena.get("item")) and _satelite({**cena, "motion": mapa, **({"ponto": (pt["lat"], pt["lon"])} if pt else {})}, pasta, p, res):
                    res["do_lugar"] = "mapa"
                    return res
                if cabe is not True and not _cabe_motion(cena):
                    p.aviso("FAIXA_MOTION", f"cena {cena['n']}: sem material de {cena['lugar']} e o motion já está no teto da faixa do "
                            "canal; a cena ficou no motion do lugar e a mistura sai da faixa")
                res.update(tipo="motion", meio="motion", motion=mapa, do_lugar="mapa")
                return res
        if not _cabe_motion(cena):
            p.aviso("FAIXA_MOTION", f"cena {cena['n']}: sem material real para a reserva e o motion já está no teto da faixa "
                    "do canal; a cena ficou em motion e a mistura sai da faixa")

    m = cena.get("motion") or {"modelo": "palavra_chave", "texto": reuso._frase_na_tela(cena, p)}
    res.update(tipo="motion", meio="motion", motion=m)
    return res


PARALELO_IA = 6  # imagens IA pedidas juntas (um bloco tem até ~6); mais que isso são muitas conferências da IA ao mesmo tempo


_UMA_POR_VEZ = threading.RLock()  # a etapa guarda estado no módulo: duas ao mesmo tempo (bloco adiantado + refazer do revisor) se atropelariam


SEGUNDA_ESPERA_MAX_S = 600  # quanto a etapa espera o bloqueio passar, e o teto de tempo das buscas da 2ª chance


def _segunda_chance(cenas: list[dict], resultados: dict[int, dict], feitas: set, p, usados: set, refazer) -> tuple[int, int]:
    """Plano de material real que caiu na reserva (motion, mapa, imagem gerada) quando a Wikimedia estava bloqueada, ou
    sem vaga no ritmo dela, volta a buscar nela antes de ficar na reserva: espera o bloqueio passar, refaz o acervo do
    lugar (o que já baixou não é pedido de novo) e a busca da cena, e só troca o resultado se achar material real.
    `refazer(cena)` devolve o resultado novo ou None. Devolve (planos que voltaram a buscar, planos que saíram da reserva)."""
    busca, imagem = bancos._RITMO_WIKI["busca"], bancos._RITMO_WIKI["imagem"]
    wiki = bool(busca.bloqueios or busca.pulados or imagem.bloqueios) and bancos._ligada("wikimedia")
    yt = bool(cfg().get("youtube") and bancos._ligada("youtube") and youtube.FORA.get("quedas"))  # o YouTube parou de responder no meio
    caidos = {b for b in bancos.QUEDAS if bancos._ligada(b)}  # bancos que caíram no meio (rede, 5xx): auditoria 11/12
    if not (wiki or yt or caidos):
        return 0, 0
    na_reserva = lambda r: r["tipo"] != "estoque" or r.get("do_lugar") in ("mapa", "gerada")  # noqa: E731  (o mapa de satélite conta como material: é reserva)
    voltam = sorted((c for c in cenas if c["tipo"] == "estoque" and c["n"] in feitas and na_reserva(resultados[c["n"]])),
                    key=lambda c: -float(c.get("dur") or 0))[:int(SEGUNDA_ESPERA_MAX_S / max(1.0, busca.intervalo_s))]
    if not voltam:
        return 0, 0
    espera = max(busca.falta(), imagem.falta()) if wiki else 0.0
    if espera > SEGUNDA_ESPERA_MAX_S:
        p.aviso("BANCO_BLOQUEADO", f"a Wikimedia mandou esperar {espera / 60:.0f} min (excesso de pedidos): {len(voltam)} plano(s) "
                "ficaram na reserva sem a nova busca nela; refaça a mídia mais tarde")
        return 0, 0
    if espera > 0:
        log(f"  Wikimedia bloqueada por mais {espera:.0f} s: esperando para a nova busca de {len(voltam)} plano(s) da reserva")
        time.sleep(espera)
    # só os bancos que faltaram: os outros já responderam na 1ª passada
    faltaram = {b for b, ok in (("wikimedia", wiki), ("youtube", yt)) if ok} | caidos
    antes, bancos.FONTES, bancos._SEGUNDA[0] = bancos.FONTES, faltaram, True
    if yt:  # nova chance ao YouTube (ele volta sozinho em ~10 min); se ainda estiver fora, 2 falhas o desligam de novo
        youtube.FORA.update(falhas=0, fora=False, avisado=False)
    try:
        with bancos._TRAVA_BANCOS:
            for k in [k for k in bancos._BANCOS if k[0] in faltaram]:
                bancos._BANCOS.pop(k)
        for c in voltam:
            julgamento._CANDS.pop(c["n"], None)
            julgamento._YT.pop(c["n"], None)
        julgamento.notas_gpu(voltam, p, usados)
        julgamento._juiz_em_lote(voltam, p)
        with ThreadPoolExecutor(max_workers=cfg()["max_paralelo_midia"]) as ex:
            novos = [(c, r) for c, r in zip(voltam, ex.map(refazer, voltam)) if r]
    finally:
        bancos.FONTES, bancos._SEGUNDA[0] = antes, False
        bancos.QUEDAS.clear()
    for c, r in novos:
        resultados[c["n"]] = {**r, "segunda_chance": True}
    log(f"  2ª chance ({', '.join(sorted(faltaram))}): {len(voltam)} plano(s) da reserva buscaram de novo e {len(novos)} saíram dela")
    return len(voltam), len(novos)


PEQUENA_PX = 1600  # lado maior abaixo disso: o render estica a imagem e o rosto borra (o Pollinations grátis devolve ~1024)


def imagens_pequenas(pasta: Path, lista: list[dict]) -> tuple[int, list[int]]:
    """Teste da Beta 2 (22/11): 55 imagens de 940 x 529 esticadas para 1920 x 1080. Lê só o cabeçalho de cada foto do
    vídeo. Devolve quantas ficaram abaixo de 1080p e as cenas abaixo de PEQUENA_PX, que ficam marcadas para trocar.
    shortcut: o MOTOR MORPH não tem ampliador de FOTO na placa (o RealESRGAN dele é o de desenho, do personagem) e nunca
    amplia no processador; com um modelo de foto com licença comercial, ampliar aqui na GPU em vez de marcar."""
    abaixo, trocar = 0, []
    for r in lista:
        if r.get("meio") != "foto" or not r.get("arquivo") or r.get("tipo") in ("preto", "obra"):
            continue
        try:
            with Image.open(pasta / r["arquivo"]) as im:
                w, h = im.size
        except OSError:
            continue
        abaixo += min(w, h) < 1080
        if max(w, h) < PEQUENA_PX:
            r["trocar"] = f"imagem pequena ({w} x {h}): o render estica e borra; troque em Cenas"
            trocar.append(r["n"])
    return abaixo, trocar


def exigir_licenca(bf: dict) -> bool:
    """Sem escolha no projeto: a Beta (dos amigos) exige licença preenchida; o programa completo segue como antes."""
    return bool(bf.get("exigir_licenca", bool(cfg().get("beta"))))


def etapa_midia(p) -> str:
    with _UMA_POR_VEZ:
        return _etapa_midia(p)


def _etapa_midia(p) -> str:
    bancos.RETRATO = p.entrada.get("formato") == "9:16"
    from ..estilos_arte import texto_imagem
    est = estilo(p.entrada["estilo"])
    est = {**est, "prompt_ia": texto_imagem(p.entrada, p) or est["prompt_ia"]}  # galeria artística (F04) troca o sufixo das imagens
    busca = p.entrada.get("busca") or {}
    julgamento.ACEITAR_MARCA = bool(busca.get("aceitar_marca"))
    bf = p.entrada.get("busca_fontes") or {}
    bancos.FONTES = {k for k, v in (bf.get("fontes") or {}).items() if v} if bf.get("fontes") else None
    for nova in ("archive", "openverse", "mapillary", "unsplash", "europeana"):  # fontes novas (10/11 a 24/11): ligadas até o projeto desligar
        if bancos.FONTES is not None and (bf.get("fontes") or {}).get(nova) is not False:
            bancos.FONTES.add(nova)
    bancos.EXIGIR_LICENCA = exigir_licenca(bf)
    youtube.FORCAR_CC = bool(busca.get("so_cc"))
    cenas = ler_json(p.caminho("direcao", "cenas.json"))
    # O Pexels parou de dar chave nova (14/11): sem a chave dele não é pendência, é o estado normal; fica só no registro.
    # O aviso em todo vídeo virava alarme que ninguém pode resolver. O Pixabay continua avisando (a chave dele é grátis)
    if bancos._ligada("pexels") and not cfg().get("pexels_chave"):
        log("  Pexels sem chave (ele não dá mais chave nova): a busca segue nos outros bancos")
    sem_chave = [nome for nome, k in (("Pixabay", "pixabay_chave"),) if bancos._ligada(nome.lower()) and not cfg().get(k)]
    if sem_chave and any(c["tipo"] == "estoque" for c in cenas):  # serviço ausente vira pendência visível
        p.aviso("BANCO_SEM_CHAVE", f"{' e '.join(sem_chave)} sem chave em Configurar APIs: a busca de material real fica sem "
                f"{'esses bancos' if len(sem_chave) > 1 else 'esse banco'} (a chave é grátis) e mais planos caem na reserva")
    julgamento.ARTE = bool(p.entrada.get("obra"))  # vídeo de arte: pintura é material de contexto, nunca "desenho/animação"
    julgamento.SO_REAL = busca.get("origem") == "real" and not julgamento.ARTE
    julgamento.SEM_PESSOAS = bool(busca.get("sem_pessoas"))
    julgamento._ASSUNTO = julgamento._assunto_do_video(cenas)
    if julgamento.SO_REAL or julgamento._ASSUNTO:
        log(f"  filtro de mídia: só real={julgamento.SO_REAL}; assunto={julgamento._ASSUNTO}")
    anterior = {r["n"]: r for r in (ler_json(p.caminho("midia", "midia.json"), []) or [])}
    usados: set = julgamento.ja_usados(p.pasta)
    julgamento._RECICLADOS[:] = recentes(video_de(p.pasta)) if do_estudio(p.pasta) else (set(), set())
    if julgamento._RECICLADOS[0] or julgamento._RECICLADOS[1]:
        log(f"  nada reciclado: {len(julgamento._RECICLADOS[0])} mídia(s) e {len(julgamento._RECICLADOS[1])} prompt(s) dos últimos vídeos ficam de fora")
    julgamento._VISTOS.clear()
    julgamento._CANDS.clear()
    julgamento._YT.clear()
    julgamento._CITAM.clear()
    julgamento._CITAM.update({c["n"]: str(c["pessoa"]) for c in cenas if str(c.get("pessoa") or "").strip()})
    _YT_EXTRA.clear()
    _PESSOA_DO_VIDEO[0] = pessoa_do_video(cenas, str(p.entrada.get("titulo") or "")) if canal_de_pessoa(p.entrada) else None
    if _PESSOA_DO_VIDEO[0]:
        log(f"  canal de pessoa: {_PESSOA_DO_VIDEO[0]} (sem a pessoa nas buscas da direção, vai uma 2.ª leva antes de desistir)")
    geografia._MAPAS.clear()
    geografia._CARTOES.clear()
    reuso._USOS.clear()
    reuso._RECUSADOS.clear()
    reuso._RECUSADOS.update(r for c in cenas for r in c.get("recusados") or [])
    reuso._CANAL[0] = p.entrada.get("canal")
    reuso._FOTOS_DO_LUGAR.clear()
    _VIDEOS_COM_MARCA.clear()
    _MARCA_FLOW.update(tentou=set(), trocou=0, falhou=0)
    geografia._lugares_com_algarismo(cenas)
    geografia._regioes_dos_lugares(cenas)
    geografia._PONTOS.clear()
    geografia._SO_VISTAS[0] = geografia.so_vistas(p.entrada)
    if geografia._SO_VISTAS[0]:  # canal de tema: nada herda lugar, e só a vista da cidade fica presa ao material dela
        geografia._LUGARES_DO_VIDEO.clear()
        log(f"  canal de tema: {geografia.soltar_temas(cenas)} plano(s) buscam o assunto nos bancos; só a vista de cidade pede material do lugar")
    elif herdaram := geografia.herdar_lugar(cenas, geografia._principais(p, cenas)):
        log(f"  vídeo de lugar ({geografia.lugar_do_video(cenas)}): {herdaram} plano(s) sem lugar herdaram o do trecho deles")
    raiz = p.pasta.parent.parent if p.pasta.parent.name == "blocos" else p.pasta
    if marcados := geografia.marcar_itens(cenas, geografia._itens_do_plano(ler_json(raiz / "roteiro" / "plano.json", None) or {})):
        log(f"  lista de estabelecimentos ({len(geografia._ITENS)} itens): {marcados} plano(s) buscam pelo item do trecho, com o lugar para desempatar")
    with bancos._TRAVA_BANCOS:  # cada mídia (bloco) dá uma nova chance ao banco que caiu; o limite da chave (1 h) continua
        for k in [k for k, v in bancos._BANCOS.items() if not (v.get("limite") and bancos.banco_fora(k))]:
            del bancos._BANCOS[k]
    youtube.ULTIMO_ERRO[0] = ""  # o motivo do aviso é desta mídia, não de um vídeo de horas atrás
    bancos.QUEDAS.clear()
    geracao._TROCAS.clear()
    geracao._POLLI[0] = 0
    bancos._MINIS.clear()
    bancos._RITMO_WIKI["busca"].intervalo_s = bancos.WIKI_BUSCA_COM_CONTATO_S if str(cfg().get("wikimedia_contato") or "").strip() else bancos.WIKI_BUSCA_S
    for g in bancos._RITMO_WIKI.values():  # as contagens são desta mídia; a porta fechada por um bloqueio anterior continua fechada
        g.recusas = g.bloqueios = g.pulados = 0
    youtube.FORA.update(falhas=0, fora=False, avisado=False, quedas=0)
    reuso._QUADROS[:] = [q for q in ler_json(reuso._arq_quadros(p), []) or [] if Path(q.get("local", "")).exists()]
    reuso._PRE.clear()
    resultados: dict[int, dict] = {}
    if any(c["tipo"] == "ia" for c in cenas):
        geracao.avisar_pulados(p)
    _FOLGA_IA[0] = _folga_mimico(cenas, p.entrada)
    _FOLGA_MOTION[0] = _folga_motion(cenas, p.entrada)
    reuso._FLOW_CENAS.clear()
    reuso._FLOW_CENAS.update(c["n"] for c in sorted((c for c in cenas if c["tipo"] == "ia"), key=lambda c: -float(c.get("dur") or 0))[:geracao.FLOW_POR_ETAPA])
    geracao.FLOW_PAROU[0], geracao.FLOW_SEGUIDAS[0] = False, 0  # cada mídia dá uma chance nova ao Flow
    geracao.limpar_atrasadas()
    teto_flow.zerar()

    ficam = julgamento._ficam(cenas, anterior)
    if ficam:
        log(f"  a direção foi refeita: {len(ficam)} cena(s) com a mesma fala e o mesmo tipo ficam com a mídia que já tinham")

    def resolvida(c):
        velho = anterior.get(c["n"])
        pronto = velho and (velho.get("meio") == "motion" or (velho.get("arquivo") and (p.pasta / velho["arquivo"]).exists()))
        mesmo_estilo = velho and (velho.get("tipo") != "ia" or velho.get("estilo_ia", est["prompt_ia"]) == est["prompt_ia"])
        return pronto and mesmo_estilo and (velho.get("assinatura") == sha(repr(c)) or c["n"] in ficam)

    julgamento._ja_no_video([(c, anterior[c["n"]]) for c in cenas if resolvida(c)], usados, p.pasta)
    geografia._SATELITES.clear()  # os mergulhos dos blocos anteriores e das cenas que ficaram: o mesmo ponto não volta
    geografia._SATELITES.update(u[1] for u in usados if u[0] == "nasa" and str(u[1]).startswith("gibs:"))
    if _FOLGA_MOTION[0] is not None:  # retomada: a reserva que já virou motion numa rodada anterior conta no teto
        _FOLGA_MOTION[0] -= sum(float(c.get("dur") or 0) for c in cenas
                                if c["tipo"] != "motion" and resolvida(c) and anterior[c["n"]].get("tipo") == "motion")
    if cfg()["juiz_visual"] and cfg().get("juiz_gpu", True):
        reuso._quadros_primeiro([c for c in cenas if c["tipo"] == "estoque" and c.get("material") == "imagem_real" and not resolvida(c)], p, usados)
        julgamento.notas_gpu([c for c in cenas if c["tipo"] == "estoque" and not resolvida(c) and c["n"] not in reuso._PRE], p, usados)
        julgamento._juiz_em_lote(cenas, p)

    feitas: set = set()  # cenas resolvidas nesta rodada (as da retomada não voltam a buscar)

    def tarefa(c, segunda=False):
        if resolvida(c) and not segunda:  # o material dela já entrou em `usados` antes das buscas (_ja_no_video)
            # retomada: cena já resolvida com a mesma direção (e, se gerada, com o mesmo estilo artístico)
            return {**anterior[c["n"]], "assinatura": sha(repr(c))}
        i = cenas.index(c)  # vizinhas: o juiz lê a frase com a de antes e a de depois (fora da assinatura da cena)
        viz = {"fala_antes": (cenas[i - 1].get("fala") or "")[:200] if i else "",
               "fala_depois": (cenas[i + 1].get("fala") or "")[:200] if i + 1 < len(cenas) else ""}
        r = _processar({**c, **viz}, p, est, usados, **({"segunda": True} if segunda else {}))
        if r is None:  # 2ª chance sem material real: a cena fica como estava
            return None
        if julgamento.ARTE and c.get("obra") == "contexto":
            from ..producao.mapa_obra import contexto_nomeado
            if not contexto_nomeado(c, r, (p.entrada.get("obra") or {}).get("pintor")):  # a fonte não cita o que a fala nomeia: o quadro, em vez de imagem genérica
                log(f"  cena {c['n']:03d}: contexto sem o nome citado na fonte ({(r.get('fonte') or {}).get('titulo') or r.get('tipo')}); fica a obra")
                r = {"n": c["n"], "tipo_pedido": c["tipo"], "tipo": "obra", "meio": "foto", "arquivo": "obra/obra.jpg",
                     "contexto_recusado": (r.get("fonte") or {}).get("pagina") or r.get("tipo")}
        feitas.add(c["n"])
        if r.get("reserva_passos"):  # cada desistência com o motivo e o destino (a conferência final conta os destinos)
            p.aviso("RESERVA_MIDIA", f"cena {c['n']} → {destino_da_reserva(r)}: {'; '.join(r['reserva_passos'])[:300]}")
        r["assinatura"], r["fala_sha"] = sha(repr(c)), julgamento._marca_da_fala(c)
        if r["tipo"] == "ia":
            r["estilo_ia"] = est["prompt_ia"]
        log(f"  cena {c['n']:03d}: {r['tipo']}" + (f" ({r['fonte'].get('provedor')})" if r.get("fonte") else ""))
        return r

    random.seed(0)
    # só a cena de material real sem "certo" espera: os vídeos das que têm "certo" enchem o estoque de quadros para ela.
    # A imagem IA, motion e preto começam na hora (antes esperavam a fase do material real: ~2 min por bloco)
    tem_certo = {c["n"] for c in cenas if any(x.get("nota", 0) >= julgamento.NOTA_CERTO and not julgamento._problemas_qc(x)
                                              for x in (julgamento._CANDS.get(c["n"]) or []) + (julgamento._YT.get(c["n"]) or []) if x.get("mini_ok"))}
    espera = {c["n"] for c in cenas if c["tipo"] == "estoque" and c["n"] not in tem_certo}
    # o registro parcial leva também as cenas antigas ainda não refeitas, e a cena que falha não leva junto as que
    # terminaram ao lado dela: antes uma queda deixava o midia.json só com as primeiras e o resto era gerado de novo
    guardadas = {c["n"]: anterior[c["n"]] for c in cenas if c["n"] in anterior}
    # a cena de imagem IA só espera (navegador ou internet): fila própria, para não ocupar as vagas das outras cenas
    with ThreadPoolExecutor(max_workers=cfg()["max_paralelo_midia"]) as ex, ThreadPoolExecutor(max_workers=PARALELO_IA) as ex_ia:
        fase1 = [c for c in cenas if c["n"] not in espera]
        fs = [(ex_ia if c["tipo"] == "ia" else ex).submit(tarefa, c) for c in fase1]
        # a 2ª fase só precisa dos vídeos reais da 1ª (estoque de quadros); antes esperava também as imagens IA
        # (num teste, bloco 1: a cena 6 ficou parada de 240 a 492 s)
        reais = [f for f, c in zip(fs, fase1) if c["tipo"] != "ia"]
        wait(reais)
        if not any(f.exception() for f in reais):  # falha no material real: como antes, a 2ª fase não começa
            fs += [ex.submit(tarefa, c) for c in cenas if c["n"] in espera]
        erro = None
        for f in as_completed(fs):
            try:
                r = f.result()
            except Exception as e:
                erro = erro or e
                continue
            resultados[r["n"]] = r
            juntas = {**guardadas, **resultados}
            gravar_json(p.caminho("midia", "midia.json"), [juntas[k] for k in sorted(juntas)])
        if erro:
            raise erro
    voltaram, salvos = _segunda_chance(cenas, resultados, feitas, p, usados, lambda c: tarefa(c, True))
    vizinhas = 0
    # a vila que ficou na imagem gerada leva, com o vídeo inteiro já escolhido, a foto aprovada de um lugar vizinho: na
    # passada das cenas o vizinho que vem depois ainda não tinha foto (caso real de 18/11)
    for c in cenas:
        r = resultados.get(c["n"])
        if c["n"] not in feitas or (r or {}).get("do_lugar") != "gerada" or not c.get("lugar"):
            continue
        mesmo = reuso._repetir_do_lugar(c, [])  # a foto do próprio lugar que outra cena mostrou depois desta, senão a do vizinho
        viz, novo = mesmo or reuso._repetir_do_lugar(c, [], vizinhos=True), {"n": c["n"], "tipo_pedido": c["tipo"]}
        if viz and _baixar_escolhida(viz, c, p.caminho("midia", f"{c['n']:03d}", "x").parent, p, usados, novo):
            log(f"  cena {c['n']:03d}: a imagem gerada saiu; ficou a foto " + ("de " if mesmo else "de um lugar vizinho de ") + c["lugar"])
            resultados[c["n"]] = {**novo, **({} if mesmo else {"do_lugar": "regiao"}), "repetida": True, "assinatura": r["assinatura"],
                                  "fala_sha": r.get("fala_sha")}
            vizinhas += 1
    vizinhas += quebrar_texto_seguido(cenas, resultados, p)  # com o vídeo inteiro escolhido: o teto olha a sequência
    if salvos or vizinhas:
        juntas = {**guardadas, **resultados}
        gravar_json(p.caminho("midia", "midia.json"), [juntas[k] for k in sorted(juntas)])
    recusados = bancos._RITMO_WIKI["busca"].bloqueios + bancos._RITMO_WIKI["imagem"].bloqueios
    if recusados or bancos._RITMO_WIKI["busca"].pulados:  # pendência visível: o limite do banco mudou o que entrou no vídeo
        p.aviso("BANCO_LIMITE", f"Wikimedia: {recusados} pedido(s) recusado(s) por excesso e {bancos._RITMO_WIKI['busca'].pulados} busca(s) por "
                f"cena deixada(s) para depois, para respeitar o limite dela; {voltaram} plano(s) da reserva buscaram de novo e "
                f"{salvos} saíram dela."
                + ("" if str(cfg().get("wikimedia_contato") or "").strip() else
                   " Sem o contato do seu canal (tela Conexões) o MOTOR MORPH busca nela 10 vezes por minuto; com ele, 200."))
    geracao.avisar_trocas(p)
    if _MARCA_FLOW["tentou"]:
        p.aviso("MARCA_VERSAO_FLOW", f"{_MARCA_FLOW['trocou']} cena(s) com a foto certa só com marca d'água ficaram com uma "
                f"imagem nova similar feita no Flow; {_MARCA_FLOW['falhou']} tentativa(s) falharam e seguiram a reserva "
                f"(de {len(_MARCA_FLOW['tentou'])} tentada(s))")
    lista = [resultados[c["n"]] for c in cenas]
    abaixo, trocar = imagens_pequenas(p.pasta, lista)
    if trocar and teto_flow.trocar_pequenas(cenas, resultados, trocar, p, est["prompt_ia"], lambda c, pasta: _gerar_julgada(c, est, pasta, p),
                                            lambda c: not canal_de_pessoa(p.entrada) and not julgamento.SO_REAL
                                            and (p.entrada.get("busca") or {}).get("origem") != "real" and _cabe_gerada(c)):
        abaixo, trocar = imagens_pequenas(p.pasta, lista)  # as trocadas saíram da lista
        juntas = {**guardadas, **resultados}
        gravar_json(p.caminho("midia", "midia.json"), [juntas[k] for k in sorted(juntas)])
    teto_flow.avisar(p)
    if abaixo:  # pendência visível no relatório da mídia
        p.aviso("IMAGEM_PEQUENA", f"{abaixo} imagem(ns) abaixo de 1080p; {len(trocar)} com menos de {PEQUENA_PX} px ficaram marcadas "
                f"para trocar (o render estica e o rosto borra): cenas {', '.join(map(str, trocar[:30])) or '—'}")
        juntas = {**guardadas, **resultados}
        gravar_json(p.caminho("midia", "midia.json"), [juntas[k] for k in sorted(juntas)])
    if do_estudio(p.pasta):
        registrar_usados(video_de(p.pasta), lista, cenas)
    cont = {t: sum(1 for r in lista if r["tipo"] == t) for t in ("estoque", "ia", "motion")}
    log(f"  mídia resolvida: {cont}")
    destinos = Counter(destino_da_reserva(r) for r in lista if r.get("reserva_passos"))
    if destinos:
        p.aviso("RESERVA_MIDIA_RESUMO", f"{sum(destinos.values())} cena(s) sem material real com reuso permitido: "
                + ", ".join(f"{n} para {d}" for d, n in destinos.most_common()) + " (o motivo de cada uma está nos avisos RESERVA_MIDIA)")
    from ..idioma_tela import codigo, nome as nome_do_idioma
    fora = [t for r in lista if r.get("do_lugar") == "mapa" for t in ((r.get("motion") or {}).get("texto"), (r.get("motion") or {}).get("rotulo"))
            if geografia._fora_da_escrita(t, codigo(p.entrada))]
    if fora:  # a trava do idioma da tela olha a direção; o cartão do lugar nasce aqui
        p.aviso("TEXTO_TELA_IDIOMA", f"{len(fora)} texto(s) de cartão de lugar em letras latinas num vídeo em {nome_do_idioma(p.entrada)}: "
                + "; ".join(dict.fromkeys(fora))[:300] + ". Corrija na Direção visual antes do render.")
    genericas = [r["n"] for r in lista if r.get("do_lugar") == "generica"]
    if genericas:  # pendência visível: num vídeo de lugar, material que não é do lugar é falha
        p.aviso("MIDIA_GENERICA", f"{len(genericas)} cena(s) deste vídeo de lugar ficaram com material genérico de banco, sem foto "
                f"do lugar nem imagem gerada do tipo dele: cenas {', '.join(map(str, genericas[:30]))}. Confira antes de publicar.")
    lugar = geografia.medida_do_lugar(cenas, resultados)
    if lugar:
        p.custo("midia.lugar", {**lugar, "tokens": 0})
        log(f"  material do lugar: {lugar['lugar_pct']}% do tempo de tela com foto ou filmagem do próprio lugar, {lugar['regiao_pct']}% "
            f"da região, {lugar['gerada_pct']}% em imagem gerada do tipo do lugar, {lugar['mapa_pct']}% no mapa ou no nome do lugar")
        sem = round(lugar["gerada_pct"] + lugar["mapa_pct"] + lugar["fora_pct"], 1)
        if sem:  # pendência visível: a cena fala de um lugar e os bancos não tinham foto nem filmagem dele
            p.aviso("LUGAR_SEM_MATERIAL", f"{sem}% do tempo de tela é de cenas de lugar sem foto nem filmagem do lugar ou da região: "
                    f"{lugar['gerada_pct']}% ficou em imagem gerada do tipo do lugar, {lugar['mapa_pct']}% no mapa ou no nome dele"
                    + (f" e {lugar['fora_pct']}% sem nada do lugar" if lugar["fora_pct"] else ""))
    from ..producao.mistura import medir  # meta × medido por tempo de tela (real × IA × motion); fora da meta vira aviso
    mx = medir(p)
    log(f"  mistura na tela: real {mx['efetivo']['real']}% · IA {mx['efetivo']['ia']}% · motion {mx['efetivo'].get('motion')}%"
        + (f" (meta real {mx['meta']['real']}%)" if mx["meta"]["real"] is not None else ""))
    return sha(repr([(r["n"], r.get("arquivo"), r["tipo"]) for r in lista]))
