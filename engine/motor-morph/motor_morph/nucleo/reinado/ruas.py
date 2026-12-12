# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""As ruas do Reinado: uma rua é um canal. Junta o Oráculo, as ruas próprias e os nomes achados nos vídeos, e faz as ações
de criar, renomear, guardar, trazer de volta, registrar no Oráculo e agrupar em bairros (spec §4.18 a §4.21).

Regras que não se quebram aqui:
- Ler nunca grava. `ruas.json` só nasce nas ações; toda gravação passa por `dados.atualizar` (relê dentro da trava).
- O Oráculo só é tocado para criar canal (`adicionar`) e para trocar o `name` (`gravar`, com a revisão lida).
- "Remover" é guardar: nada é apagado (nem canal, nem vídeo, nem memória); dá para trazer de volta.
- Nunca devolve `logins`, `notes`, `briefing` nem caminho de disco: o canal sai por lista branca (`_publico`).
- O `projeto.json` de vídeo nunca é alterado: o vídeo casa com a rua pelo nome, pelo nome antigo (apelido) ou pela chave.
"""
from __future__ import annotations

import functools
import hashlib
import json
import re
import shutil
import threading
import time
import unicodedata
import uuid
from pathlib import Path

from .. import memoria_canal
from . import dados, leitura

ARQ = "ruas.json"
PADRAO = {"versao": 1, "ruas": {}, "ordem": []}
AVULSOS = "avulsos"
MAX_NOME, MAX_BAIRRO, COPIAS = 60, 40, 20
CORES = ("violet", "coral", "teal")
PASTAS_DO_CANAL = ["Planejamento", "Casos de estudo", "Referências", "Anotações rápidas", "Prints"]
_PROIBIDOS = re.compile(r'[\\/:*?"<>|\x00-\x1f]')
F_NAO_ACHADA = "Rua não encontrada."
F_SEM_CANAL = "O canal desta rua não está mais no Oráculo."
F_ORACULO_PARCIAL = "O Oráculo não pôde ser lido por inteiro agora; nada foi criado. Tente de novo."
_RESERVADOS = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)), *(f"lpt{i}" for i in range(1, 10))}  # nomes de dispositivo do Windows
_ACAO = threading.RLock()  # criar, renomear e registrar leem, conferem e gravam: uma de cada vez (o servidor atende em threads)


def _serial(f):
    @functools.wraps(f)
    def g(*a, **k):
        with _ACAO:
            return f(*a, **k)
    return g


# ---------------- nomes ----------------

def slug(texto) -> str:
    """O `_slug` da memória do canal, mas nunca vazio para nome em outro alfabeto (senão juntaria todos numa rua só)."""
    t = str(texto or "").strip()
    s = memoria_canal._slug(t)
    if not s and t:
        s = "u-" + hashlib.sha1(unicodedata.normalize("NFC", t).lower().encode("utf-8")).hexdigest()[:8]
    return s


def _nome_valido(nome) -> str:
    n = str(nome or "").strip()
    if not 1 <= len(n) <= MAX_NOME:
        raise ValueError("O nome da rua precisa ter de 1 a 60 letras.")
    if _PROIBIDOS.search(n) or n.endswith("."):
        raise ValueError('O nome não pode ter \\ / : * ? " < > | nem terminar em ponto.')
    if memoria_canal._slug(n) in _RESERVADOS:
        raise ValueError("Esse nome é reservado pelo Windows; acrescente uma palavra.")
    return n


def _oraculo_inteiro(L: dict) -> None:
    """Um canal ilegível agora não pode virar "rua só de vídeo" e ser criado de novo no Oráculo."""
    if L["oraculo"]["disponivel"] and (L["oraculo"]["erro"] or any(str(p["onde"]).endswith(".json") for p in L["pendencias"])):
        raise ValueError(F_ORACULO_PARCIAL)


def _chaves(r: dict) -> set:
    """Todos os nomes pelos quais um vídeo pode cair nesta rua."""
    return {s for s in (slug(r["nome"]), slug(r["chave"]), *(slug(a) for a in r["apelidos"])) if s}


def _unico(nome: str, todas: list, ignorar=None) -> None:
    s = slug(nome)
    if s == slug("Avulsos") or any(s in _chaves(r) for r in todas if r["id"] != ignorar):
        raise ValueError("Já existe uma rua com esse nome.")


# ---------------- Oráculo (só leitura própria) ----------------

def _num(v) -> float:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else 0.0


def _publico(c: dict) -> dict:
    """Lista branca do canal: nunca logins, notas, briefing nem pastas."""
    posts = [{"id": str(p.get("id") or ""), "title": str(p.get("title") or ""), "date": str(p.get("date") or ""),
              "time": str(p.get("time") or ""), "status": str(p.get("status") or "")} for p in c.get("posts") or [] if isinstance(p, dict)]
    return {"id": str(c["id"]), "name": str(c.get("name") or ""), "platform": str(c.get("platform") or ""),
            "color": str(c.get("color") or ""), "stage": str(c.get("stage") or ""), "posts": posts, "criado": _num(c.get("createdAt")) / 1000}


_CANAIS: dict = {}  # canal do Oráculo já lido: caminho -> ((data, tamanho), canal ou None se estava estragado)


def _ler_canal_do_arquivo(a):
    """O canal de um arquivo, relido só quando a data ou o tamanho mudou. ValueError: estragado; OSError: preso agora."""
    s = a.stat()
    marca = (s.st_mtime_ns, s.st_size)
    velho = _CANAIS.get(str(a))
    if velho and velho[0] == marca:
        if velho[1] is None:
            raise ValueError
        return velho[1]
    quente = not leitura.assentado(s)  # mexido há instantes: não guarda
    try:
        c = json.loads(a.read_text(encoding="utf-8-sig"))
        if not isinstance(c, dict) or not c.get("id"):
            raise ValueError
    except ValueError:
        if not quente:
            _CANAIS[str(a)] = (marca, None)
        raise
    if not quente:
        _CANAIS[str(a)] = (marca, c)
    return c


def _oraculo():
    """(canais públicos, pendências, info). Um canal estragado vira pendência só com o nome do arquivo e os outros continuam."""
    try:
        from .. import oraculo_dados as od
    except Exception:
        return [], [], {"disponivel": False, "canais": 0, "erro": "O Oráculo não está disponível nesta versão."}
    pasta = od.PASTA / "canais"
    try:
        arquivos = sorted(pasta.glob("*.json")) if pasta.is_dir() else []
    except OSError:
        return [], [], {"disponivel": True, "canais": 0, "erro": "A pasta de canais do Oráculo não pôde ser lida."}
    lidos, pend = [], []
    for a in arquivos:
        for tentativa in range(3):  # o Windows prende o arquivo por instantes quando o Oráculo o troca
            try:
                lidos.append(_ler_canal_do_arquivo(a))
                break
            except OSError:
                if tentativa < 2:
                    time.sleep(0.05)
                    continue
                pend.append({"onde": a.name, "texto": f"O canal {a.name} do Oráculo não pôde ser lido."})
            except ValueError:
                pend.append({"onde": a.name, "texto": f"O canal {a.name} do Oráculo não pôde ser lido."})
                break
    lidos.sort(key=lambda c: (_num(c.get("createdAt")), 0 if c.get("notes") else 1, str(c.get("name") or "").casefold()))  # a ordem da carteira
    return [_publico(c) for c in lidos], pend, {"disponivel": True, "canais": len(lidos), "erro": None}


def _ler_canal(od, ident):
    arq = od.PASTA / "canais" / f"{ident}.json"
    try:
        c = json.loads(arq.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        raise ValueError("Não consegui ler o canal no Oráculo; nada foi mudado.") from None
    return c if isinstance(c, dict) else None


# ---------------- juntar as fontes ----------------

def _normal(d) -> dict:
    """O conteúdo de ruas.json em forma segura (ruas por id, ordem em lista de textos)."""
    d = d if isinstance(d, dict) else {}
    ruas = d.get("ruas") if isinstance(d.get("ruas"), dict) else {}
    return {**d, "versao": 1, "ruas": {str(k): v for k, v in ruas.items() if isinstance(v, dict)},
            "ordem": [i for i in d.get("ordem") or [] if isinstance(i, str)]}


def _textos_dos_videos() -> tuple[dict, int]:
    """({slug: nome visto no vídeo mais recente}, quantos vídeos não têm canal). Só leitura, pelo cache de `leitura`."""
    from . import leitura
    vistos: dict[str, tuple] = {}
    sem_canal = 0
    for pasta in leitura.listar_projetos():
        r, _ = leitura.ler_projeto(pasta)
        if not r or r["arquivado"]:
            continue
        texto = str((r["entrada"] or {}).get("canal") or "").strip()
        if not texto:
            sem_canal += 1
        elif slug(texto) not in vistos or pasta.name > vistos[slug(texto)][0]:
            vistos[slug(texto)] = (pasta.name, texto)
    return {s: t for s, (_, t) in vistos.items()}, sem_canal


def _rua(id, e: dict, nome, origem, canal=None) -> dict:
    return {"id": id, "nome": nome, "origem": origem, "sem_registro": origem == "video", "orfa": False, "chave": str(e.get("chave") or nome),
            "bairro": str(e.get("bairro") or ""), "apelidos": [str(a) for a in e.get("apelidos") or []], "arquivado": bool(e.get("arquivado")),
            "arquivado_em": e.get("arquivado_em"), "criado_em": _num(e.get("criado_em")) or (canal or {}).get("criado") or 0.0, "fase": canal["stage"] if canal else None, "canal": canal}


def _juntar(canais: list, textos: dict, d: dict, pend: list, info: dict, sem_canal: int = 0) -> dict:
    ent = d["ruas"]
    ruas: dict[str, dict] = {c["id"]: _rua(c["id"], ent.get(c["id"], {}), c["name"], "oraculo", c) for c in canais}
    lido_inteiro = info["disponivel"] and not info["erro"] and not pend  # só então "canal que sumiu" é órfão de verdade
    for id, e in ent.items():
        if id not in ruas and e.get("origem") != "video":
            r = _rua(id, e, str(e.get("nome") or e.get("chave") or id), e.get("origem") or "proprio")
            r["orfa"] = e.get("origem") == "oraculo" and lido_inteiro
            ruas[id] = r
    usados = set().union(*(_chaves(r) for r in ruas.values()))
    # rua só de vídeo: o nome é o do campo canal do vídeo mais recente (com acento), não o guardado antes
    novas = [(id, _rua(id, e, textos.get(slug(n), n), "video")) for id, e in ent.items() if e.get("origem") == "video"
             for n in [str(e.get("nome") or e.get("chave") or id)]]
    novas += [(f"video:{s}", _rua(f"video:{s}", {}, t, "video")) for s, t in textos.items()]
    for id, r in novas:
        if id not in ruas and not _chaves(r) & usados:  # nome que o Oráculo já tem: o canal fica com os vídeos
            ruas[id] = r
            usados |= _chaves(r)
    ordem = {i: n for n, i in enumerate(d["ordem"])}
    todas = sorted(ruas.values(), key=lambda r: (ordem.get(r["id"], len(ordem)), 0 if r["id"] in ordem else r["criado_em"], slug(r["nome"]), r["id"]))
    ativas = [r for r in todas if not r["arquivado"]]
    for n, r in enumerate(ativas):
        r["indice"] = n
    guardadas = [r for r in todas if r["arquivado"]]
    for r in guardadas:
        r["indice"] = None
    nomes = [slug(r["nome"]) for r in todas]
    repetidos = {slug(r["nome"]): r["nome"] for r in todas if nomes.count(slug(r["nome"])) > 1 and r["origem"] == "oraculo"}
    pend = pend + [{"onde": n, "texto": f"Dois canais com o mesmo nome: {n}."} for n in repetidos.values()]
    return {"ruas": ativas, "guardadas": guardadas, "todas": ativas + guardadas, "pendencias": pend, "oraculo": info, "avulsos_total": sem_canal}


def listar() -> dict:
    """Todas as ruas, só por leitura (nada é gravado): {ruas (ativas, com `indice`), guardadas, todas, pendencias, oraculo, avulsos_total}."""
    canais, pend, info = _oraculo()
    textos, sem_canal = _textos_dos_videos()
    return _juntar(canais, textos, _normal(dados.ler(ARQ, PADRAO)), pend, info, sem_canal)


def rua_do_video(canal_texto, todas: list):
    """O id da rua dona do vídeo (a primeira na ordem, se dois canais têm o mesmo nome) ou None (vai para Avulsos)."""
    s = slug(canal_texto)
    return next((r["id"] for r in todas if s and s in _chaves(r)), None)


def nomes_ativos() -> list[str]:
    """Só os nomes das ruas não guardadas, baratos: lê `ruas.json` e só o id e o nome de cada canal do Oráculo, nunca varre vídeo (usada por memoria_canal.canais)."""
    ent = _normal(dados.ler(ARQ, PADRAO))["ruas"]
    nomes = []
    try:
        from .. import oraculo_dados as od
        for a in sorted((od.PASTA / "canais").glob("*.json")):
            try:
                c = json.loads(a.read_text(encoding="utf-8-sig"))
                if isinstance(c, dict) and c.get("id") and not ent.get(str(c["id"]), {}).get("arquivado"):
                    nomes.append(str(c.get("name") or ""))
            except (OSError, ValueError):
                continue
    except Exception:  # noqa: BLE001  sem Oráculo, só as ruas próprias
        pass
    nomes += [str(e.get("nome") or e.get("chave") or "") for e in ent.values() if e.get("origem") != "oraculo" and not e.get("arquivado")]
    return [n for n in nomes if n]


# ---------------- gravação em ruas.json ----------------

def _achar(L: dict, id) -> dict:
    return next((r for r in L["todas"] if r["id"] == str(id or "")), None) or _erro(F_NAO_ACHADA)


def _erro(texto: str):
    raise ValueError(texto)


def _materializar(d: dict, todas: list) -> tuple[list, list]:
    """Dá entrada em `ruas.json` e lugar em `ordem` a toda rua que ainda não tem (a ordem de hoje fica fixa). Devolve (entradas novas, ids novos na ordem)."""
    novas, na_ordem = [], []
    for r in todas:
        if r["id"] not in d["ruas"]:
            e = {"id": r["id"], "nome": r["nome"], "origem": r["origem"], "chave": r["chave"], "apelidos": [], "arquivado": False, "arquivado_em": None,
                 "bairro": "", "criado_em": (r["canal"] or {}).get("criado") or time.time()}
            if r["origem"] == "oraculo":
                e["oraculo_id"] = r["id"]
            d["ruas"][r["id"]] = e
            novas.append(r["id"])
        if r["id"] not in d["ordem"]:
            d["ordem"].append(r["id"])
            na_ordem.append(r["id"])
    return novas, na_ordem


def _mudar(id, mudar) -> None:
    """Materializa as ruas e aplica `mudar(entrada)` na rua `id`."""
    L = listar()
    r = _achar(L, id)

    def f(d):
        d = _normal(d)
        _materializar(d, L["todas"])
        mudar(d["ruas"][r["id"]])
        return d
    dados.atualizar(ARQ, PADRAO, f)


def _resumo(r: dict) -> dict:
    return {"id": r["id"], "nome": r["nome"], "origem": r["origem"]}


def _nova_cor(n: int) -> str:
    return CORES[n % len(CORES)]


def _registro_novo(nome: str, n_canais: int) -> dict:
    return {"id": str(uuid.uuid4()), "name": nome, "platform": "YouTube", "color": _nova_cor(n_canais), "stage": "active", "posts": [], "notes": [],
            "folders": list(PASTAS_DO_CANAL), "briefing": {}, "logins": [], "createdAt": int(time.time() * 1000)}


# ---------------- ações ----------------

@_serial
def criar(nome) -> dict:
    nome = _nome_valido(nome)
    L = listar()
    _oraculo_inteiro(L)
    _unico(nome, L["todas"])
    reg, avisos = _registro_novo(nome, L["oraculo"]["canais"]), []
    try:
        from .. import oraculo_dados as od
        od.adicionar([reg])
        id, origem = reg["id"], "oraculo"
    except Exception:
        id, origem = "r-" + uuid.uuid4().hex[:8], "proprio"
        avisos.append("O Oráculo não está disponível; a rua ficou só no Reinado.")
    if memoria_canal.NOTAS_CANAIS.is_dir():
        avisos.append(f"A nota 'Canal {nome}' do cofre não foi criada: o programa ainda não cria essa nota.")

    def f(d):
        d = _normal(d)
        _materializar(d, L["todas"])
        d["ruas"][id] = {"id": id, "nome": nome, "origem": origem, "chave": nome, "apelidos": [], "arquivado": False, "arquivado_em": None,
                         "bairro": "", "criado_em": time.time(), **({"oraculo_id": id} if origem == "oraculo" else {})}
        d["ordem"] = [i for i in d["ordem"] if i != id] + [id]
        return d
    dados.atualizar(ARQ, PADRAO, f)
    return {"ok": True, "rua": {"id": id, "nome": nome, "origem": origem}, "avisos": avisos}


def _copia_de_seguranca(ident: str) -> None:
    from .. import oraculo_dados as od
    pasta = od.PASTA / "copias_reinado"
    try:
        pasta.mkdir(parents=True, exist_ok=True)
        agora = time.time()
        shutil.copyfile(od.PASTA / "canais" / f"{ident}.json", pasta / f"{ident}.{time.strftime('%Y%m%d-%H%M%S')}-{int(agora * 1000) % 1000:03d}.json")
        for velha in sorted(pasta.glob(f"{ident}.*.json"))[:-COPIAS]:  # só as cópias do Reinado, só as mais velhas
            velha.unlink()
    except OSError:
        raise ValueError("Não consegui guardar a cópia de segurança do canal; nada foi mudado.") from None


def _gravar_nome(ident: str, novo: str) -> None:
    """Troca só o `name` do canal, com a revisão que acabou de ler. Conflito: relê e tenta mais uma vez."""
    from .. import oraculo_dados as od
    for _ in range(2):
        reg = _ler_canal(od, ident) or _erro(F_SEM_CANAL)
        try:
            od.gravar("channels", {**reg, "name": novo})
            return
        except Exception as e:
            if str(e) != od.CONFLITO:
                raise ValueError("Não consegui gravar o novo nome no Oráculo; nada foi mudado.") from None
    raise ValueError("O Oráculo mudou ao mesmo tempo; tente de novo.")


def _entrega_existe(antigo: str):
    """True/False se existe a pasta de entrega 'Canal <antigo>' (só olha, nunca toca); None se não achar a raiz com segurança."""
    try:
        from ..producao import entrega_canal
        if not entrega_canal.VIDEOS.is_dir():
            return None  # raiz não achada: não dá para afirmar nada
        return any((entrega_canal.VIDEOS / sub / f"Canal {antigo}").exists() for sub in ("Pronto para postar", "Já postados"))
    except Exception:
        return None


def _copiar_se_falta(de: Path, para: Path) -> bool:
    if de.is_file() and not para.exists():
        shutil.copyfile(de, para)
        return True
    return False


@_serial
def renomear(id, nome) -> dict:
    nome = _nome_valido(nome)
    if str(id) == AVULSOS:
        raise ValueError("A rua Avulsos não pode ser renomeada.")
    L = listar()
    r = _achar(L, id)
    if r["origem"] == "video":
        raise ValueError("Registre no Oráculo; depois renomeie.")
    if r["orfa"]:
        raise ValueError(F_SEM_CANAL)
    antigo = r["nome"]
    if nome == antigo:
        return {"ok": True, "rua": _resumo(r), "avisos": []}
    _unico(nome, L["todas"], ignorar=r["id"])
    no_oraculo = r["origem"] == "oraculo"
    if no_oraculo:
        _copia_de_seguranca(r["id"])
    feito = {"apelido": False, "novas": [], "ordem": []}

    def passo2(d):  # ruas.json primeiro: o nome antigo vira apelido antes de o Oráculo mudar
        d = _normal(d)
        feito["novas"], feito["ordem"] = _materializar(d, L["todas"])
        e = d["ruas"][r["id"]]
        if antigo not in e.setdefault("apelidos", []):
            e["apelidos"].append(antigo)
            feito["apelido"] = True
        if not no_oraculo:
            e["nome"] = nome
        return d
    dados.atualizar(ARQ, PADRAO, passo2)

    def desfazer(d):
        d = _normal(d)
        e = d["ruas"].get(r["id"])
        if e and feito["apelido"]:
            e["apelidos"] = [a for a in e["apelidos"] if a != antigo]
        for i in feito["novas"]:
            d["ruas"].pop(i, None)
        d["ordem"] = [i for i in d["ordem"] if i not in feito["ordem"]]
        return d
    if no_oraculo:
        try:
            _gravar_nome(r["id"], nome)
        except ValueError:
            try:
                dados.atualizar(ARQ, PADRAO, desfazer)
            except ValueError:
                pass
            raise
    avisos = ["Os vídeos antigos continuam nesta rua pelo nome antigo (apelido)."]
    try:  # as cópias nunca movem nem apagam o que já existe
        sa, sn = memoria_canal._slug(antigo), memoria_canal._slug(nome)  # slug vazio = sem memória (o `_slug` da casa não a guarda)
        if sa and sn:
            _copiar_se_falta(memoria_canal.PASTA / f"{sa}.json", memoria_canal.PASTA / f"{sn}.json")
        _copiar_se_falta(memoria_canal.NOTAS_CANAIS / f"Canal {antigo}.md", memoria_canal.NOTAS_CANAIS / f"Canal {nome}.md")
    except OSError:
        avisos.append("A memória ou a nota do canal não pôde ser copiada para o nome novo; o nome antigo continua valendo nelas.")
    if _entrega_existe(antigo):
        avisos.append(f"Vídeos novos entregam em 'Canal {nome}' só se o campo canal do vídeo for o nome novo (a entrega usa o texto do vídeo, não o do Oráculo); "
                      f"os que já existem seguem em 'Canal {antigo}' e a numeração recomeça em 1 na pasta nova. Renomear a pasta é um passo à parte, com o seu sim.")
    return {"ok": True, "rua": {"id": r["id"], "nome": nome, "origem": r["origem"]}, "avisos": avisos}


def guardar(id) -> dict:
    if str(id) == AVULSOS:
        raise ValueError("A rua Avulsos não pode ser guardada.")
    hoje = time.strftime("%Y-%m-%d")
    _mudar(id, lambda e: None if e.get("arquivado") else e.update(arquivado=True, arquivado_em=hoje))
    return {"ok": True, "id": str(id)}


def trazer(id) -> dict:
    if str(id) == AVULSOS:
        raise ValueError(F_NAO_ACHADA)
    _mudar(id, lambda e: e.update(arquivado=False, arquivado_em=None))
    return {"ok": True, "id": str(id)}


def _registrar(r: dict, L: dict) -> dict:
    if r["origem"] == "oraculo":
        raise ValueError("Essa rua já está no Oráculo.")
    try:
        _nome_valido(r["nome"])
    except ValueError as e:
        raise ValueError(f"Dê outro nome a esta rua (botão Renomear) antes de registrar. {e}") from None
    _oraculo_inteiro(L)
    reg = _registro_novo(r["nome"], L["oraculo"]["canais"])
    try:
        from .. import oraculo_dados as od
        od.adicionar([reg])
    except Exception:
        raise ValueError("Não consegui criar o canal no Oráculo; nada foi mudado.") from None

    def f(d):  # a rua troca de id: o nome antigo fica como chave e os vídeos continuam casando
        d = _normal(d)
        _materializar(d, L["todas"])
        e = d["ruas"].pop(r["id"])
        d["ruas"][reg["id"]] = {**e, "id": reg["id"], "origem": "oraculo", "oraculo_id": reg["id"], "nome": r["nome"], "chave": e.get("chave") or r["nome"]}
        d["ordem"] = [reg["id"] if i == r["id"] else i for i in d["ordem"]]
        return d
    dados.atualizar(ARQ, PADRAO, f)
    return {"ok": True, "rua": {"id": reg["id"], "nome": r["nome"], "origem": "oraculo"}}


@_serial
def registrar(id) -> dict:
    if str(id) == AVULSOS:
        raise ValueError("A rua Avulsos não pode ser registrada.")
    L = listar()
    return _registrar(_achar(L, id), L)


@_serial
def registrar_todas(confirmar) -> dict:
    if confirmar is not True:
        raise ValueError("Confirme na tela: os canais serão criados no Oráculo e nada é apagado.")
    registradas, falhas = [], []
    for id in [r["id"] for r in listar()["ruas"] if r["sem_registro"]]:  # só as que a tela mostrou: guardada não vai ao Oráculo
        L = listar()  # os ids mudam a cada registro: relê antes de cada um
        r = next((x for x in L["todas"] if x["id"] == id), None)
        if r is None:
            continue
        try:
            nova = _registrar(r, L)["rua"]
            registradas.append({"id": nova["id"], "nome": nova["nome"]})
        except ValueError as e:
            falhas.append({"nome": r["nome"], "texto": str(e)})
            break  # para na primeira falha e diz quais já foram
    return {"ok": not falhas, "registradas": registradas, "falhas": falhas}


def _bairro_valido(texto) -> str:
    b = str(texto or "").strip()
    if len(b) > MAX_BAIRRO:
        raise ValueError("O nome do bairro precisa ter até 40 letras.")
    if "<" in b or ">" in b:
        raise ValueError("O nome do bairro não pode ter < nem >.")
    return b


def bairro(id, texto) -> dict:
    if str(id) == AVULSOS:
        raise ValueError("A rua Avulsos não tem bairro.")
    b = _bairro_valido(texto)
    _mudar(id, lambda e: e.update(bairro=b))
    return {"ok": True}


def renomear_bairro(de, para) -> dict:
    de, para = _bairro_valido(de), _bairro_valido(para)
    if not de:
        raise ValueError("Diga qual bairro mudar.")
    tocadas = []

    def f(d):
        d = _normal(d)
        for id, e in d["ruas"].items():
            if str(e.get("bairro") or "").strip() == de:
                e["bairro"] = para
                tocadas.append(id)
        return d
    dados.atualizar(ARQ, PADRAO, f)
    if not tocadas:
        raise ValueError("Esse bairro não existe.")
    return {"ok": True, "ruas": len(tocadas)}


def ordem(ids) -> dict:
    if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids):
        raise ValueError("A ordem das ruas precisa ser uma lista.")
    if AVULSOS in ids:
        raise ValueError("A rua Avulsos não entra na ordem.")
    L = listar()
    conhecidas = {r["id"] for r in L["todas"]}
    if any(i not in conhecidas for i in ids):
        raise ValueError(F_NAO_ACHADA)

    def f(d):
        d = _normal(d)
        _materializar(d, L["todas"])
        pedidos = list(dict.fromkeys(ids))
        d["ordem"] = pedidos + [i for i in d["ordem"] if i not in pedidos]
        return d
    dados.atualizar(ARQ, PADRAO, f)
    return {"ok": True}


def executar(corpo: dict) -> dict:
    """O que a rota POST /api/reinado/rua chama."""
    corpo = corpo if isinstance(corpo, dict) else {}
    acao = str(corpo.get("acao") or "")
    tabela = {"criar": lambda: criar(corpo.get("nome")), "renomear": lambda: renomear(corpo.get("id"), corpo.get("nome")),
              "guardar": lambda: guardar(corpo.get("id")), "trazer": lambda: trazer(corpo.get("id")),
              "registrar": lambda: registrar(corpo.get("id")), "registrar_todas": lambda: registrar_todas(corpo.get("confirmar")),
              "bairro": lambda: bairro(corpo.get("id"), corpo.get("bairro")), "ordem": lambda: ordem(corpo.get("ids")),
              "renomear_bairro": lambda: renomear_bairro(corpo.get("de"), corpo.get("para"))}
    if acao not in tabela:
        raise ValueError("Ação desconhecida.")
    return tabela[acao]()
