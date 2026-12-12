# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Leitura tolerante da produção, só leitura: o Reinado olha os arquivos dos vídeos e nunca escreve neles.

Nada aqui usa as rotinas de leitura e trava do `util` (elas esperam até 2 s, travam e trazem o caminho do disco no
texto do erro). Nenhuma função levanta erro para fora e nenhum texto de erro do Python vai para a resposta: só frases fixas.
Guarda-se o RESUMO de cada arquivo (não o JSON inteiro), com cache por (caminho, data, tamanho, inode).
"""
from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path

from ..util import RAIZ, TRAVA_GPU
from . import casas

PASTA_PROJETOS = RAIZ / "projetos"
RELER_VIVO_S = 30  # vídeo com etapa "rodando" é relido a cada 30 s mesmo com a mesma data (dois salvamentos no mesmo tique)
FRASE_ESTRAGADO = "O arquivo do vídeo está estragado e não pôde ser lido."
FRASE_BLOCOS = "O arquivo dos blocos do vídeo está estragado e não pôde ser lido."
FRASE_ORDEM = "Não consegui conferir as etapas de um vídeo; usei a ordem padrão."
CAMPOS_ENTRADA = ("titulo", "canal", "modo", "revisao", "blocos_ao_vivo", "aprovar_roteiro", "audio_importado", "automatico")

_TRAVA = threading.Lock()
_CACHE: dict = {}
_PROCESSOS: dict = {"em": -1e9, "valor": {}}
_DONO: dict = {"chave": None, "em": -1e9, "conteudo": {}}
RELER_DONO_S = 20  # o conteúdo do dono.json só é relido se a data mudou e passaram 20 s desde a última leitura
_CHAVES: dict = {}  # chave_producao.json: caminho -> (data, tamanho, valor)
_CAUDAS: dict = {}  # execucao.log: (caminho, linhas) -> (data, tamanho, linhas lidas)
MAX_CAUDAS = 600
ASSENTA_S = 2  # arquivo mexido há menos que isto não vai para o cache: dois salvamentos no mesmo tique do relógio teriam a mesma data


def assentado(s) -> bool:
    """O arquivo (os.stat) não muda há mais de ASSENTA_S segundos, então (data, tamanho) já identifica o conteúdo."""
    return time.time() - s.st_mtime > ASSENTA_S


def _relogio() -> float:
    return time.monotonic()


def limpar_cache() -> None:
    with _TRAVA:
        _CACHE.clear()
        _CHAVES.clear()
        _CAUDAS.clear()
        _PROCESSOS["em"] = -1e9
        _DONO.update(chave=None, em=-1e9, conteudo={})


# ---------------- arquivos ----------------

def mtime(pasta: Path, nome: str) -> float:
    """Data de modificação do arquivo `nome` dentro de `pasta` (0 se não existir). Arquivos `.trava` nunca entram."""
    try:
        return os.stat(Path(pasta) / nome).st_mtime
    except OSError:
        return 0.0


def _chave(arq: Path):
    s = os.stat(arq)
    return (str(arq), s.st_mtime_ns, s.st_size, s.st_ino)


def _ler_json(arq: Path):
    """(dado, motivo). motivo: None (ok), "ausente", "estragado" ou "preso" (Windows trocando o arquivo: 3 tentativas de 50 ms)."""
    texto = None
    for n in range(3):
        try:
            texto = arq.read_text(encoding="utf-8-sig")
            break
        except FileNotFoundError:
            return None, "ausente"
        except OSError:
            if n == 2:
                return None, "preso"
            time.sleep(0.05)
    try:
        return json.loads(texto), None
    except ValueError:
        return None, "estragado"


def _com_cache(arq: Path, resumir, frase_estragado: str, onde: str):
    """(resumo, pendencia). Ausente: (None, None). Estragado: (None, pendencia). Preso: o último bom do cache."""
    try:
        chave = _chave(arq)
    except OSError:
        return None, None
    with _TRAVA:
        velho = _CACHE.get(str(arq))
    if velho and velho["chave"] == chave and not (velho["resumo"] and velho["resumo"].get("rodando") and _relogio() - velho["lido_em"] > RELER_VIVO_S):
        return velho["resumo"], velho["pendencia"]
    dado, motivo = _ler_json(arq)
    if motivo == "preso" and velho:
        return velho["resumo"], velho["pendencia"]
    if motivo == "ausente":
        return None, None
    if motivo is not None or not isinstance(dado, dict) and not isinstance(dado, list):
        resumo, pendencia = None, {"onde": onde, "texto": frase_estragado if motivo == "estragado" else "Não consegui ler um arquivo do vídeo agora."}
    else:
        try:
            resumo, pendencia = resumir(dado)
        except Exception:  # noqa: BLE001  um arquivo de forma inesperada nunca derruba a lista
            resumo, pendencia = None, {"onde": onde, "texto": frase_estragado}
    if resumo is not None or motivo == "estragado":
        with _TRAVA:
            _CACHE[str(arq)] = {"chave": chave, "lido_em": _relogio(), "resumo": resumo, "pendencia": pendencia}
    return resumo, pendencia


# ---------------- projetos, blocos e filhos ----------------

def listar_projetos() -> list[Path]:
    """As pastas de vídeo (com `projeto.json`), numa só listagem. Pasta de projetos ausente: lista vazia."""
    try:
        with os.scandir(PASTA_PROJETOS) as it:
            return sorted(Path(e.path) for e in it if e.is_dir() and os.path.isfile(os.path.join(e.path, "projeto.json")))
    except OSError:
        return []


def _etapa(v) -> dict:
    v = v if isinstance(v, dict) else {}
    return {"status": v.get("status"), "inicio": v.get("inicio"), "segundos": v.get("segundos"), "erro": str(v.get("erro") or "")[:300],
            "hash_saida": v.get("hash_saida"), "nos_blocos": bool(v.get("nos_blocos"))}


def _resumir(dado: dict, com_ordem: bool, arq: Path):
    if not isinstance(dado, dict):
        raise ValueError
    entrada = dado.get("entrada") if isinstance(dado.get("entrada"), dict) else {}
    etapas = {n: _etapa(v) for n, v in (dado.get("etapas") or {}).items()}
    avisos = [{"codigo": str(a.get("codigo") or ""), "mensagem": str(a.get("mensagem") or "")[:200], "quando": a.get("quando"), "etapa": a.get("etapa")}
              for a in (dado.get("avisos") or []) if isinstance(a, dict)]
    custos = [c for c in (dado.get("custos") or []) if isinstance(c, dict)]
    aprov = (dado.get("aprovacoes") or {}).get("roteiro") if isinstance(dado.get("aprovacoes"), dict) else None
    resumo = {
        "mtime": os.stat(arq).st_mtime,
        "criado": dado.get("criado"), "arquivado": bool(dado.get("arquivado")), "fechado": dado.get("fechado") or None,
        "revisao_aprovada": bool(dado.get("revisao_aprovada")),
        "aprovacao_roteiro": (aprov or {}).get("hash") if isinstance(aprov, dict) else None,
        "entrada": {c: entrada.get(c) for c in CAMPOS_ENTRADA},
        "etapas": etapas, "avisos": avisos,
        "ultimo_passo": str(custos[-1].get("etapa") or "") if custos else None,
        "rodando": any(e["status"] == "rodando" for e in etapas.values()),
    }
    pendencia = None
    if com_ordem:
        # a ordem das etapas vem de `projeto.ordem_de(entrada inteira)`, uma vez, aqui; o resto só usa resumo["ordem"]
        resumo["ordem"], frase = casas.ordem_das_etapas(entrada)
        pendencia = {"onde": arq.parent.name, "texto": frase} if frase else None
    return resumo, pendencia


def ler_projeto(pasta: Path):
    """(resumo, pendencia) do `projeto.json` de um vídeo. Resumo None = vídeo estragado ou ausente."""
    arq = Path(pasta) / "projeto.json"
    return _com_cache(arq, lambda d: _resumir(d, True, arq), FRASE_ESTRAGADO, Path(pasta).name)


def pasta_do_bloco(pasta_video: Path, bloco: dict) -> Path | None:
    """A pasta de um bloco. O nome vem do `blocos.json`: só o último pedaço vale (nunca sai da pasta do vídeo)."""
    nome = Path(str(bloco.get("pasta") or "").replace("\\", "/")).name
    return None if not nome or nome in (".", "..") else Path(pasta_video) / "blocos" / nome


def ler_filho(pasta_video: Path, bloco: dict):
    """(resumo, pendencia) do `projeto.json` de um bloco."""
    pasta = pasta_do_bloco(pasta_video, bloco)
    if pasta is None:
        return None, None
    arq = pasta / "projeto.json"
    return _com_cache(arq, lambda d: _resumir(d, False, arq), FRASE_ESTRAGADO, Path(pasta_video).name)


def _resumir_blocos(dado):
    lista = dado.get("blocos") if isinstance(dado, dict) else None
    if not isinstance(lista, list):
        raise ValueError
    saida = []
    for i, b in enumerate(x for x in lista if isinstance(x, dict)):
        rev = b.get("revisao") if isinstance(b.get("revisao"), dict) else None
        saida.append({"k": b.get("k", i), "estado": b.get("estado"), "decisao": b.get("decisao"), "pasta": b.get("pasta"),
                      "texto_sha": b.get("texto_sha"), "tentativas": b.get("tentativas") or 0, "erro": str(b.get("erro") or "")[:300],
                      "revisao": {"aprovado": rev.get("aprovado"), "refazer": list(rev.get("refazer") or [])} if rev else None})
    return {"blocos": saida}, None


def ler_blocos(pasta: Path):
    """(lista de blocos, pendencia). Sem `blocos.json`: ([], None). Estragado: (None, pendencia)."""
    resumo, pendencia = _com_cache(Path(pasta) / "blocos" / "blocos.json", _resumir_blocos, FRASE_BLOCOS, Path(pasta).name)
    return (resumo["blocos"] if resumo else ([] if pendencia is None else None)), pendencia


def ler_chave(pasta: Path):
    """`chave_producao.json`: True/False (automático ligado ou não) ou None quando o arquivo não existe ou não se lê."""
    arq = Path(pasta) / "chave_producao.json"
    try:
        s = os.stat(arq)
    except OSError:
        return None
    marca = (s.st_mtime_ns, s.st_size)
    with _TRAVA:
        velho = _CHAVES.get(str(arq))
    if velho and velho[0] == marca:
        return velho[1]
    dado, motivo = _ler_json(arq)
    valor = bool(dado.get("automatico")) if motivo is None and isinstance(dado, dict) else None
    if motivo != "preso" and assentado(s):  # arquivo trocado naquele instante ou ainda quente: não guarda, lê de novo na próxima
        with _TRAVA:
            _CHAVES[str(arq)] = (marca, valor)
    return valor


def ler_pid(pasta: Path):
    """(pid, hora de criação do processo) de `execucao.pid`; qualquer defeito (vazio, cortado, não numérico) = (None, None).
    O arquivo não é gravado de forma atômica; sem a hora, devolve (pid, None)."""
    try:
        partes = (Path(pasta) / "execucao.pid").read_text(encoding="utf-8", errors="replace").split()
        pid = int(partes[0])
    except (OSError, ValueError, IndexError):
        return None, None
    try:
        return pid, float(partes[1])
    except (ValueError, IndexError):
        return pid, None


def cauda_do_registro(pasta: Path, n: int = 80) -> list[str]:
    """As `n` últimas linhas não vazias de `execucao.log`, lendo só os últimos 64 KB (os registros de blocos chegam a MBs)."""
    arq = Path(pasta) / "execucao.log"
    try:
        s = os.stat(arq)
    except OSError:
        return []
    marca = (s.st_mtime_ns, s.st_size)
    with _TRAVA:
        velho = _CAUDAS.get((str(arq), n))
    if velho and velho[0] == marca:  # o registro não mudou: não abre de novo
        return list(velho[1])
    try:
        with open(arq, "rb") as f:
            f.seek(0, os.SEEK_END)
            f.seek(max(0, f.tell() - 65536))
            texto = f.read().decode("utf-8", errors="replace")
    except OSError:
        return []
    linhas = [x.rstrip() for x in texto.splitlines() if x.strip()][-n:]
    if assentado(s):
        with _TRAVA:
            if len(_CAUDAS) >= MAX_CAUDAS:
                _CAUDAS.clear()
            _CAUDAS[(str(arq), n)] = (marca, linhas)
    return list(linhas)


def minutos_de_lote(mtimes) -> frozenset:
    """Os minutos em que mais de 10 arquivos mudaram juntos (mudança de pasta, migração): data de lote não é atividade."""
    contagem: dict = {}
    for m in mtimes:
        contagem[int(m // 60)] = contagem.get(int(m // 60), 0) + 1
    return frozenset(k for k, v in contagem.items() if v > 10)


# ---------------- processos, placa e logins ----------------

def processos(forcar: bool = False):
    """{pid: {"cmd", "criado"}} dos processos python, com cache de 10 s. Primeiro só pid e nome (pedir a linha de comando de
    todos os processos do Windows é a parte cara); a linha de comando só dos que têm python no nome.
    Falha do psutil: None (diferente de {}: a cidade então não consegue provar morte de produção)."""
    with _TRAVA:
        if not forcar and _relogio() - _PROCESSOS["em"] < 10:
            return _PROCESSOS["valor"]
    try:
        import psutil
        achados = {}
        for p in psutil.process_iter(["pid", "name"]):
            try:
                if "python" in (p.info.get("name") or "").lower():
                    achados[p.info["pid"]] = {"cmd": " ".join(p.cmdline()), "criado": p.create_time()}
            except (psutil.Error, OSError):
                continue
        valor = achados
    except Exception:  # noqa: BLE001  qualquer falha vira "não sei" (None), nunca alarme
        valor = None
    with _TRAVA:
        _PROCESSOS.update(em=_relogio(), valor=valor)
    return valor


def dono_da_placa():
    """A placa de vídeo está ocupada? None = não (a pasta da trava não existe). Se existe, devolve um dict (nunca vazio):
    o conteúdo de `dono.json` quando já foi lido, ou {"sem_dados": True}. Só olha e nunca toca na pasta da trava.
    A existência vem de os.path.isdir (não segura arquivo). O `dono.json` só é lido quando a data da pasta ou do arquivo
    mudou desde a última leitura, no máximo uma vez a cada 20 s, abrindo, lendo e fechando de uma vez; erro nunca sai daqui."""
    try:
        if not os.path.isdir(TRAVA_GPU):
            with _TRAVA:
                _DONO.update(chave=None, em=-1e9, conteudo={})
            return None
        chave = (os.stat(TRAVA_GPU).st_mtime_ns, _data_do(TRAVA_GPU / "dono.json"))
        with _TRAVA:
            reler = chave != _DONO["chave"] and _relogio() - _DONO["em"] >= RELER_DONO_S
            conteudo = _DONO["conteudo"]
        if reler:
            conteudo = {}
            try:
                with open(TRAVA_GPU / "dono.json", "rb") as f:
                    dado = json.loads(f.read().decode("utf-8-sig"))
                conteudo = dado if isinstance(dado, dict) else {}
            except Exception:  # noqa: BLE001  ausente, preso ou cortado: fica "sem dados" até a próxima leitura
                conteudo = {}
            with _TRAVA:
                _DONO.update(chave=chave, em=_relogio(), conteudo=conteudo)
        return dict(conteudo) if conteudo else {"sem_dados": True}
    except Exception:  # noqa: BLE001  a pasta sumiu no meio da conta, ou qualquer outro defeito
        return None if not os.path.isdir(TRAVA_GPU) else {"sem_dados": True}


def _data_do(arq) -> int:
    try:
        return os.stat(arq).st_mtime_ns
    except OSError:
        return 0


def logins_vencidos_lidos() -> list[str] | None:
    """As IAs cuja última chamada foi recusada por login (a mesma conta de `llm.logins_vencidos`, lida sem espera).
    None quando o arquivo não pôde ser lido: erro de leitura nunca abre chamado."""
    from .. import llm
    dado, motivo = _ler_json(llm.ARQ_LOGIN)
    if motivo == "ausente":
        return []
    if motivo is not None or not isinstance(dado, dict):
        return None
    vencidas: dict[str, str] = {}  # repetidas só na caixa das letras contam uma vez; o nome fica como o llm gravou ("Claude Opus")
    for ia, v in dado.items():
        if isinstance(v, dict) and (v.get("sem_login") or 0) > (v.get("ok") or 0):
            vencidas.setdefault(str(ia).lower(), str(ia))
    return sorted(vencidas.values(), key=str.lower)
