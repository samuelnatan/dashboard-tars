# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa MONTAGEM: junta cenas (já com legenda) + narração + trilha num MP4 validado.

- Vídeo: concatenação sem recodificar (as cenas saem prontas do AMF da GPU).
- Áudio: trilha local opcional misturada NA GPU, abaixando sozinha sob a voz; efeitos sonoros
  sintetizados na GPU nos cortes e gráficos (motor_morph/nucleo/producao/sons.py) e os importados pelo usuário.
  A única etapa de CPU é codificar o áudio em AAC (não existe codificador de
  áudio na GPU) — custo desprezível.
- Validação: decodifica o arquivo final inteiro na GPU e compara com a narração.
"""
from __future__ import annotations

import json
import random
import shutil
from pathlib import Path

from ..config import cfg
from ..util import FPS, RAIZ, RESPIRO_S, dimensoes, gravar_json, ler_json, log, rodar_gpu, run_ffmpeg, sha_arquivo
from . import conferencia_video

EXT_MUSICA = {".mp3", ".wav", ".m4a", ".ogg", ".flac"}
BIBLIOTECA = RAIZ / "biblioteca_audio"  # musica/<clima>/ e efeitos/<tipo>/, fora do git; creditos.json com o crédito de cada faixa


def pasta_musicas() -> Path:
    """Pasta de músicas configurada; sem configuração, a biblioteca do próprio MOTOR MORPH."""
    return Path(cfg()["pasta_musicas"]) if cfg().get("pasta_musicas") else BIBLIOTECA / "musica"


def credito(faixa: Path) -> str:
    """Texto de crédito exigido pela licença (creditos.json da biblioteca), ou vazio."""
    for pa in faixa.parents:
        c = pa / "creditos.json"
        if c.exists():
            return (ler_json(c, {}) or {}).get(faixa.name, "")
    return ""


CLIMAS = ("ambiente", "suspense", "terror", "epica", "triste", "misteriosa", "energia", "calma", "alegre", "corporativa")
# "Automático": o clima sai do estilo do vídeo. Estilo sem entrada aqui = "ambiente" (música de
# fundo calma, em loop, bem baixa; antes sorteava entre todas e um vídeo saiu com uma valsa sombria da pasta "calma")
CLIMA_PADRAO = "ambiente"
MUSICA_REF_DB = -22.0  # volume (RMS, dBFS) a que a faixa é nivelada antes dos dB da música: o de uma valsa sombria e a mediana
# das faixas de ambiente (medidas em 14/11: de -38,6 a -17,7). Assim -26 dB fica 6 dB abaixo do -20 de antes, com qualquer faixa
CLIMA_DO_ESTILO = {"documentario": "ambiente", "dark_cinematic": "suspense", "terror": "terror", "true_crime": "suspense",
                   "misterio_historico": "misteriosa", "curiosidades": "energia", "storyboard_2d": "alegre", "cosmos": "epica"}


OPCOES_MUSICA = ("voz_db", "reduzir_na_fala", "sobe_nas_pausas", "primeiro_minuto", "entrada_s", "saida_s")  # musica_cfg → audio_gpu


def passo_mixar(p, voz_wav: Path, mus_wav: Path, destino: Path) -> list[str]:
    """O passo "mixar" do audio_gpu.py com os ajustes de música do projeto. Um só para o vídeo longo, a prévia da mixagem e o
    vídeo 100% animado (revisão de 11/12: era um bloco copiado nos três, e uma opção nova ficaria de fora de algum)."""
    mc = p.entrada.get("musica_cfg") or {}
    opcoes = {k: mc[k] for k in OPCOES_MUSICA if k in mc}
    opcoes["nivelar_db"] = MUSICA_REF_DB  # a faixa é nivelada antes dos dB: a prévia soa como o vídeo final
    db = mc.get("musica_db", p.entrada.get("volume_musica_db", cfg()["volume_musica_db"]))
    return ["mixar", str(voz_wav), str(mus_wav), str(destino), str(db), json.dumps(opcoes)]


def clima_da_busca(entrada: dict, c: Path) -> str:
    """O clima da faixa que a produção usa ou baixa para a pasta c; vazio se não há clima (o aviso antes de produzir usa a mesma regra)."""
    mc = entrada.get("musica_cfg") or {}
    clima = mc.get("clima") if mc.get("clima") in CLIMAS else ""
    auto = CLIMA_DO_ESTILO.get(entrada.get("estilo"), CLIMA_PADRAO) if not clima else ""  # só vale se a pasta já tem esse clima
    if auto and ((c / auto).is_dir() or (auto == CLIMA_PADRAO and c == BIBLIOTECA / "musica")):  # sem a pasta, baixa uma faixa
        clima = auto
    return clima


def escolher_musica(p, online: bool = True) -> Path | None:
    mc = p.entrada.get("musica_cfg") or {}
    if mc.get("ligada") is False:
        return None
    c = Path(p.entrada.get("musica") or pasta_musicas())
    if c.is_file():
        return c
    clima = clima_da_busca(p.entrada, c)
    if clima and online:  # B: faixa nova da internet se o clima está curto ou o usuário pediu; sem rede, segue com a biblioteca
        pasta_c = c / clima
        curto = sum(f.suffix.lower() in EXT_MUSICA for f in pasta_c.glob("*")) < 3 if pasta_c.is_dir() else True
        if mc.get("buscar_nova") or curto:
            try:
                from .musica_online import baixar_faixa_nova
                nova = baixar_faixa_nova(clima, c)
                if nova:
                    return nova
            except Exception as e:  # nunca falha a produção por causa da rede
                p.aviso("MUSICA_ONLINE", f"busca de faixa nova ({clima}) falhou: {e}; usando a biblioteca local")
    if clima and (c / clima).is_dir():
        c = c / clima
    faixas = sorted(f for f in c.rglob("*") if f.suffix.lower() in EXT_MUSICA) if c.is_dir() else []
    if not faixas:
        p.aviso("SEM_MUSICA", f"nenhuma faixa em {c}")
        return None
    random.seed(p.pasta.name)
    return random.choice(faixas)


VERSOES_MAX = 3  # vídeos anteriores guardados em saida/versoes (cada um tem ~100 MB por minuto)


def insistir(fazer, vezes: int = 5, pausa: float = 2.0):
    """Troca de arquivo com o vídeo aberto em outro programa (player, Explorador, a tela do estúdio): o Windows recusa
    (WinError 32) enquanto ele está aberto; espera um pouco e tenta de novo."""
    import time
    for i in range(vezes):
        try:
            return fazer()
        except PermissionError:
            if i == vezes - 1:
                raise
            time.sleep(pausa)


def guardar_versao(final) -> None:
    """Antes de montar de novo, o vídeo anterior vai para saida/versoes/ com data e hora (o 1º vídeo de teste se perdeu
    assim em 04/11). Ficam as 3 últimas; a mais antiga sai."""
    import time
    from pathlib import Path
    final = Path(final)
    if not final.exists():
        return
    pasta = final.parent / "versoes"
    pasta.mkdir(exist_ok=True)
    # mesma pasta do disco: renomear (o shutil.move copiava e deixava uma cópia quando o vídeo estava aberto)
    insistir(lambda: final.replace(pasta / f"video_{time.strftime('%Y%m%d-%H%M%S', time.localtime(final.stat().st_mtime))}.mp4"))
    for velho in sorted(pasta.glob("video_*.mp4"))[:-VERSOES_MAX]:
        try:
            velho.unlink()
        except OSError as e:  # versão antiga aberta em outro programa: sai na próxima vez; a troca do vídeo segue (revisão 11/12)
            log(f"  versão antiga {velho.name} não saiu ({type(e).__name__}); fica para a próxima montagem")


def promover(p, novo, final, criterios: dict, detalhes: dict) -> None:
    """A tentativa nova só toma o lugar do vídeo entregue depois de aprovada (auditoria 14/11). Reprovada: o vídeo
    anterior continua em saida/, a tentativa sai e fica montagem/relatorio_reprovado.json."""
    reprovados = [k for k, v in criterios.items() if not v]
    if reprovados:
        novo.unlink(missing_ok=True)
        gravar_json(p.caminho("montagem", "relatorio_reprovado.json"), {**detalhes, "criterios": criterios})
        raise RuntimeError(f"vídeo final reprovado em: {reprovados} — o vídeo anterior foi mantido; detalhes em montagem/relatorio_reprovado.json")
    try:
        guardar_versao(final)
        insistir(lambda: novo.replace(final))
    except PermissionError:  # auditoria 11/12: antes saía o erro cru do Windows; o vídeo anterior continua intacto
        raise RuntimeError("o vídeo anterior está aberto em outro programa (player, Explorador ou a tela do estúdio) e o Windows "
                           "não deixa trocar: feche o vídeo e use Retomar, em Fila e pendências. O vídeo novo, já "
                           f"aprovado, ficou em {novo.name}.") from None


def etapa_montagem(p) -> str:
    render = ler_json(p.caminho("render", "render.json"))
    voz = ler_json(p.caminho("audio", "voz.json"))
    from . import linha  # editada pela linha do tempo: ela comanda a montagem (recortes na placa, áudio colado na GPU)
    editada = linha.editada(p)
    plano = None
    if editada:
        from .render import etapa_render  # palavra cortada pela fala: refaz só o acabamento (legenda) das cenas daquela frase
        etapa_render(p)
        editada = linha.editada(p)  # o render novo muda a impressão das cenas: os recortes saem das cenas novas
        render, plano = linha.materializar(p, editada)
        log(f"  montagem pela linha do tempo editada: {len(render)} pedaço(s) de vídeo, {len(plano['trechos'])} trecho(s) de áudio")
    total_q = sum(r["quadros"] for r in render)
    dur_video = total_q / FPS

    lista = p.caminho("montagem", "lista.txt")
    lista.write_text("".join(f"file '../{r['arquivo']}'\n" for r in render), encoding="utf-8")
    mudo = p.caminho("montagem", "video_mudo.mp4")
    run_ffmpeg(["-f", "concat", "-safe", "0", "-i", str(lista), "-c", "copy", str(mudo)])

    audio = p.caminho("audio", "narracao.wav")
    passos = []  # música e efeitos rodam num processo só da GPU (audio_gpu.py lote): uma partida em vez de duas
    if plano:
        arq_plano = p.caminho("montagem", "linha", "audio.json")
        gravar_json(arq_plano, {"duracao_s": dur_video, "trechos": [{**t, "arquivo": str(p.pasta / t["arquivo"])} for t in plano["trechos"]]})
        audio = p.caminho("montagem", "linha", "narracao.wav")
        passos.append(["trechos", str(arq_plano), str(audio)])
    musica = escolher_musica(p) if not plano or plano["musica"] else None
    if musica:
        mus_wav = p.caminho("montagem", "musica.wav")
        run_ffmpeg(["-i", str(musica), "-vn", "-c:a", "pcm_s16le", str(mus_wav)])  # só decodifica
        voz_wav, audio = audio, p.caminho("montagem", "mix.wav")
        passos.append(passo_mixar(p, voz_wav, mus_wav, audio))

    ef = p.entrada.get("efeitos") or {}
    eventos = []
    if plano:  # a linha do tempo já tem os efeitos no lugar (e os que o usuário moveu ou apagou)
        eventos += plano["eventos"]
    elif ef.get("auto", True):  # desenho de som automático (sons sintetizados na GPU, regras sem IA)
        from .sons import planejar
        eventos += planejar(ler_json(p.caminho("direcao", "cenas.json")), render,
                            ler_json(p.caminho("direcao", "sobreposicoes.json"), []) or [],
                            (ler_json(p.caminho("direcao", "gancho.json"), {}) or {}).get("fim", 0.0))
    if ef.get("ligado") and not plano:  # A02: efeitos importados pelo usuário, decodificados para WAV
        for e in ef.get("eventos") or []:
            wav = p.caminho("montagem", "efeitos", Path(e["arquivo"]).stem + ".wav")
            if not wav.exists():
                run_ffmpeg(["-i", str(p.pasta / "efeitos" / e["arquivo"]), "-vn", "-c:a", "pcm_s16le", str(wav)])
            eventos.append({"t": e["t"], "arquivo": str(wav), "ganho_db": e.get("ganho_db", -12)})
    if eventos:
        lista_ef = p.caminho("montagem", "efeitos.json")
        gravar_json(lista_ef, eventos)
        com_ef = p.caminho("montagem", "mix_efeitos.wav")
        passos.append(["efeitos", str(audio), str(lista_ef), str(com_ef)])
        audio = com_ef
    if passos:
        arq_passos = p.caminho("montagem", "passos_audio.json")
        gravar_json(arq_passos, passos)
        rodar_gpu("audio_gpu.py", "lote", arq_passos)
        if eventos:
            log(f"  efeitos sonoros: {len(eventos)} na GPU")

    final = p.caminho("saida", "video_final.mp4")
    acab = {"fade": True, "fade_s": 0.8, **(p.entrada.get("acabamento") or {})}
    fs = float(acab["fade_s"])  # o fade da imagem é feito na GPU; aqui só o volume acompanha (filtro de áudio, custo desprezível)
    # apad: silêncio no respiro final; shortcut: a trilha para junto com a narração, mixar já no tamanho do vídeo se incomodar
    afade = f",afade=t=in:d={fs:.2f},afade=t=out:st={max(0.0, dur_video - fs):.3f}:d={fs:.2f}" if acab["fade"] else ""
    novo = final.with_name("video_final.novo.mp4")
    run_ffmpeg(["-i", str(mudo), "-i", str(audio), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", "apad" + afade,
                "-t", f"{dur_video:.3f}", "-c:a", "aac", "-b:a", "192k",
                "-movflags", "+faststart", str(novo)])

    info = conferencia_video.medir(novo, total_q, p.aviso)
    respiro = RESPIRO_S if dur_video >= voz["duracao"] + RESPIRO_S / 2 else 0.0  # projetos antigos não têm respiro
    diferenca = abs(info["duracao"] - (dur_video if plano else voz["duracao"] + respiro))
    criterios = {
        "decodifica_inteiro": info["ok"],
        "resolucao_1080p": (info["largura"], info["altura"]) == dimensoes(p.entrada),  # 1920x1080 ou 1080x1920 (Shorts)
        "quadros_esperados": info["quadros"] == total_q,
        "duracao_igual_narracao": diferenca <= 1.5 / FPS + 0.05,
        "tem_audio": info["tem_audio"],
    }
    promover(p, novo, final, criterios, {"video": info, "narracao_s": voz["duracao"], "diferenca_s": round(diferenca, 3)})
    midia = ler_json(p.caminho("midia", "midia.json"))
    from .micro_entrega import creditos as conferir_creditos
    from .mapa_obra import credito as credito_obra
    conferir_creditos(p, midia)  # licença que pede atribuição sem autor, licença ou link: aviso visível
    creditos = sorted({(f"“{m['fonte']['titulo']}” — " if m['fonte'].get('titulo') else "") +
                       f"{m['fonte'].get('autor') or '?'} — {m['fonte'].get('licenca')} — {m['fonte'].get('pagina')}"
                       # a troca à mão com arquivo da Commons tem autor e licença de lá (web.fonte_commons): entra também
                       for m in midia if m["tipo"] == "estoque" or (m.get("fonte") or {}).get("provedor") == "wikimedia"})
    rot = ler_json(p.caminho("roteiro.json"))
    p.caminho("saida", "creditos.txt").write_text(
        "Fontes do roteiro:\n" + "\n".join(f"- {f['afirmacao']} ({f['fonte']})" for f in rot.get("fontes", [])) +
        (f"\n\nObra: {ob}" if (ob := credito_obra(p.entrada.get("obra"))) else "") +
        "\n\nImagens e vídeos de banco:\n" + "\n".join(f"- {c}" for c in creditos) +
        (f"\n\nTrilha: {credito(musica) or musica.name}" if musica else "") + "\n", encoding="utf-8")
    srt = p.caminho("saida", "legendas.srt")
    if (p.entrada.get("legenda_cfg") or {}).get("exportar_srt", True):  # tela 05/14: SRT separado é escolha independente
        shutil.copy(p.caminho("legenda", "legenda.srt"), srt)
    else:
        srt.unlink(missing_ok=True)
    shutil.copy(p.caminho("roteiro.txt"), p.caminho("saida", "roteiro.txt"))
    relatorio = {"arquivo": str(final), "sha": sha_arquivo(final), "video": info, "narracao_s": voz["duracao"],
                 "diferenca_s": round(diferenca, 3), "criterios": criterios, "musica": str(musica) if musica else None,
                 "cenas": len(render), "avisos": p.m["avisos"]}
    gravar_json(p.caminho("saida", "relatorio.json"), relatorio)
    if not plano:
        linha.guardar_da_montagem(p, render, eventos, musica)  # sem edição: a linha do tempo é o que acabou de ser montado
    log(f"  vídeo final: {info['duracao']:.2f}s, {info['quadros']} quadros, narração {voz['duracao']:.2f}s — aprovado")
    return relatorio["sha"]
