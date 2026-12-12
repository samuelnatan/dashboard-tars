# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Entrega do vídeo longo de um canal (passo final da produção, depois da miniatura; antes era a skill entregar-video).

Projeto com `canal`: copia vídeo, capa, créditos, legenda e roteiro para
  Vídeos MOTOR_MORPH\\Pronto para postar\\Canal <canal>\\<n> - <título>\\
com descricao.txt no idioma do vídeo: o texto (2 a 4 frases e as hashtags) é escrito pela IA de escrita escolhida na
tela Inteligência; o título, as fontes, os créditos CC BY e a música são montados pelo código a partir do projeto.
Entrega antiga com o mesmo título vai para Vídeos MOTOR_MORPH\\Versões antigas\\ (nunca é apagada).
A capa que falhou não segura a entrega (regra de 14/11): o vídeo vai sem ela, com um aviso na pasta, e ela entra depois.
"""
from __future__ import annotations

import json
import re
import shutil
import time
from collections import defaultdict
from pathlib import Path

from ..util import RAIZ, ler_json, log

VIDEOS = RAIZ.parent / "Vídeos MOTOR MORPH"  # ao lado da pasta do MOTOR MORPH: sem caminho fixo, sobrevive a renomear a pasta
LIMITE = 5000  # caracteres da descrição no YouTube
# o Windows não aceita estes sinais em nome de pasta. Antes viravam os sinais "largos" (：？), que parecem os comuns mas
# não são: a pasta não era achada pela busca nem colava certo no YouTube. Agora sai texto comum.
PROIBIDOS = str.maketrans({'?': '', ':': ' -', '/': '-', chr(92): '-', '*': '', '"': "'", '<': '', '>': '', '|': '-'})
# pastas entregues antes de 26/11 têm os sinais largos: voltam aos comuns para a nova versão achar a pasta do mesmo vídeo
LARGOS = str.maketrans({'？': '?', '：': ':', '／': '/', '＼': chr(92), '＊': '*', '＂': '"', '＜': '<', '＞': '>', '｜': '|'})


def nome_de_pasta(titulo: str) -> str:
    return " ".join(titulo.translate(LARGOS).translate(PROIBIDOS).split()).rstrip(". ")
# a linha da obra analisada (créditos em português dentro do MOTOR MORPH) no idioma do vídeo
OBRA = {"pt": "Obra", "es": "Obra", "fr": "Œuvre", "en": "Artwork", "pl": "Dzieło", "ja": "作品", "de": "Werk", "it": "Opera"}
DOMINIO = {"es": "dominio público", "fr": "domaine public", "en": "public domain", "pl": "domena publiczna", "ja": "パブリックドメイン",
           "de": "gemeinfrei", "it": "pubblico dominio"}


def linha_da_obra(creditos: str, idioma: str) -> list[str]:
    """A linha 'Obra:' dos créditos, traduzida: o rótulo e "domínio público" (o resto são nomes, datas e o endereço)."""
    import re
    for l in creditos.splitlines():
        if l.startswith("Obra: "):
            corpo = re.sub(r"dom[ií]nio p[uú]blico", DOMINIO.get(idioma, "domínio público"), l[len("Obra: "):], flags=re.I)
            return [f"{OBRA.get(idioma, OBRA['en'])}: {corpo}"]
    return []


ROTULOS = {  # (fontes, créditos) no idioma do vídeo
    "ja": ("出典", "画像・映像・音楽のクレジット"), "pl": ("Źródła", "Zdjęcia, filmy i muzyka"),
    "es": ("Fuentes", "Créditos de imágenes, videos y música"), "pt": ("Fontes", "Créditos de imagens, vídeos e música"),
    "en": ("Sources", "Image, video and music credits"), "de": ("Quellen", "Bild-, Video- und Musiknachweise"),
    "fr": ("Sources", "Crédits images, vidéos et musique"), "it": ("Fonti", "Crediti di immagini, video e musica")}
_C = r"[^\s\[\]\"'<>）」、。]"  # o ")" entra: a wiki tem link "<kanji>_(<kanji>)"; quem tira o de fora é _links
# colchete só o que abre e fecha dentro do link (API do IBGE: "N6[N3[43]]&classificacao=1[all]"); 04/12: o link saía cortado no 1º "]"
URL = re.compile(rf"https?://(?:{_C}|\[(?:{_C}|\[{_C}*\])*\])+")
REDIRECIONA = "grounding-api-redirect"  # link de redirecionamento da busca do Gemini: não é fonte
S_TEXTO = {"type": "object", "additionalProperties": False, "required": ["texto", "hashtags"], "properties": {
    "texto": {"type": "string", "description": "2 a 4 frases, sem links"},
    "hashtags": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 5}}}


def _links(texto: str) -> list[str]:
    """Os links do texto sem a pontuação colada no fim; o ")" do fim só fica se abriu dentro do link. 18/11: o link
    da wiki terminado em ")" saía cortado e o do roteiro.json (lido do JSON) saía com '",' no fim, repetido."""
    out = []
    for u in URL.findall(texto):
        u = u.rstrip(".,;:")
        while u.endswith(")") and u.count(")") > u.count("("):
            u = u[:-1].rstrip(".,;:")
        out.append(u)
    return out


def _autor_ok(a: str) -> bool:
    a = a.strip()
    return bool(a) and a not in ("?", "-", "—") and len(a) <= 40  # nome longo demais é frase do arquivo, não autor


def ler_creditos(texto: str) -> tuple[list[str], dict, str, bool]:
    """creditos.txt do MOTOR MORPH → (links das fontes do roteiro, licença → autores, linha da música, tem satélite)."""
    fontes, por, musica, satelite, secao = [], defaultdict(set), "", False, ""
    for l in texto.splitlines():
        if l.startswith("Fontes do roteiro"):
            secao = "fontes"
        elif l.startswith("Imagens e vídeos"):
            secao = "banco"
        elif l.startswith("Trilha:"):
            musica = "♪ " + l.split(":", 1)[1].strip()
        elif secao == "fontes":
            fontes += _links(l)
        elif secao == "banco" and l.startswith("- "):
            if "NASA" in l:
                satelite = True
                continue
            partes = [x.strip() for x in l[2:].split(" — ")]
            for i, x in enumerate(partes):
                lic = "CC BY" + x[len("CC BY"):] if x.startswith("CC BY") else "CC BY (YouTube)" if "Creative Commons Attribution" in x else ""
                if lic and i and _autor_ok(partes[i - 1]):
                    por[lic].add(partes[i - 1])
                    break
    return list(dict.fromkeys(fontes)), dict(por), musica, satelite


def com_algarismos(texto: str, idioma: str) -> str:
    """Os números por extenso da narração (escritos assim para a voz) em algarismos na descrição: "duzentos anos" vira
    "200 anos" (18/11). Só de 10 para cima ("um quadro" fica) e só inteiros; japonês e chinês ficam como estão."""
    from .. import numeros
    if idioma[:2] in ("ja", "zh", "ko"):
        return texto
    sep = "," if idioma[:2] == "en" else "." if idioma[:2] in ("pt", "es", "it", "de") else " "
    lidos = numeros.valores(texto, idioma)
    # dois números colados ("mil setecentos | e vinte e sete" lido como 1700 e 27) é leitura partida: ficam por extenso
    colado = {k for k, (a, b) in enumerate(zip(lidos, lidos[1:])) if b[2] - a[3] <= 1} | \
             {k + 1 for k, (a, b) in enumerate(zip(lidos, lidos[1:])) if b[2] - a[3] <= 1}
    for v, _, i, f in sorted((x for k, x in enumerate(lidos) if k not in colado), key=lambda x: -x[2]):
        if v >= 10 and v == int(v) and not re.search(r"\d", texto[i:f]):
            n = f"{int(v):,}".replace(",", sep) if v >= 10000 else str(int(v))  # ano e número pequeno sem separador
            texto = texto[:i] + n + texto[f:]
    return texto


def _sem_tags(html: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<(script|style)\b.*?</\1>|<[^>]+>", " ", html, flags=re.I | re.S)).strip()


def link_confere(pagina: str, inventada: str | None) -> bool | None:
    """A página do link é dela mesma, não a página de "não achei" do site. `pagina` e `inventada` (o mesmo site com o
    fim do endereço trocado por um que não existe; None = o site responde 404 de verdade) já sem as marcas do HTML.
    18/11: a pesquisa inventou o endereço de uma ficha de museu, que abre (200) a mesma página vazia de qualquer endereço
    inventado (26 317 e 26 310 letras); a ficha real tem 28 763. True = existe,
    False = é a de "não achei", None = não dá para dizer (bloqueio de robô, página que só monta com JavaScript)."""
    if len(pagina) < 400:
        return None
    if inventada is None:
        return True
    # mesmas palavras (97%+) = a mesma página; uma lista de anúncios que só troca os itens não é (/anuncios/<cidade>/)
    a, b = set(re.findall(r"\w+", pagina.lower())), set(re.findall(r"\w+", inventada.lower()))
    return len(a & b) < 0.97 * len(a | b)


def links_conferidos(p, fontes: list[dict]) -> set[str]:
    """Os links das fontes do roteiro que NÃO entram na descrição: a página não existe (404) ou é a página de "não achei"
    do site. Sem resposta da rede o link fica, com aviso: não dá para dizer que é inventado."""
    import urllib.error
    import urllib.request
    from concurrent.futures import ThreadPoolExecutor
    from urllib.parse import quote, urlsplit
    links = list(dict.fromkeys(u for f in fontes for u in _links(json.dumps(f, ensure_ascii=False) if isinstance(f, dict) else str(f))
                               if REDIRECIONA not in u))
    def baixar(u):  # (código, texto sem marcas); código None = sem resposta
        try:
            req = urllib.request.Request(quote(u, safe=":/?#[]@!$&'()*+,;=%~"), headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
            with urllib.request.urlopen(req, timeout=15) as r:
                return r.status, _sem_tags(r.read(3 * 2**20).decode(r.headers.get_content_charset() or "utf-8", "replace"))
        except urllib.error.HTTPError as e:
            return e.code, ""
        except Exception:  # sem rede, nome que não existe, tempo esgotado
            return None, ""
    def inventado(u, sem_numero=False):
        s = urlsplit(u)
        if re.fullmatch(r"p=\d+", s.query):  # link curto: a prova é outro número (03/12: o jornal devolvia a capa para
            return f"{s.scheme}://{s.netloc}{s.path}?p=999999999"  # qualquer ?p=; sem a consulta dava 404 e 12 links ficaram)
        partes = s.path.rstrip("/").rsplit("/", 1)
        pasta = partes[0] if len(partes) > 1 else ""
        return f"{s.scheme}://{s.netloc}{re.sub(r'[0-9]+', '0000000', pasta) if sem_numero else pasta}/motor_morph-nao-existe-7q3k{'/' if s.path.endswith('/') else ''}"
    def olhar(u):
        cod, txt = baixar(u)
        if cod in (404, 410):
            return u, False
        if cod != 200:
            return u, None
        cod_f, txt_f = baixar(inventado(u))
        if cod_f not in (200, 404, 410):  # a prova não respondeu: não dá para dizer (antes valia como "existe")
            return u, None
        ok = link_confere(txt, None if cod_f in (404, 410) else txt_f)
        if ok is False and inventado(u, True) != inventado(u):
            # anúncio com o número no MEIO do endereço (/detalhe/946947/apelido): o site ignora o fim, a 1.ª prova devolve o
            # mesmo anúncio e o link de verdade caía (03/12, 2 links). 2.ª prova, com o número trocado: só sai se a página
            # continuar igual; outra página = o link existe; sem resposta ou 404 = não dá para dizer (fica, com aviso)
            cod_b, txt_b = baixar(inventado(u, True))
            ok = link_confere(txt, txt_b) if cod_b == 200 else None
        return u, ok
    with ThreadPoolExecutor(6) as ex:
        res = dict(ex.map(olhar, links))
    for u in [u for u, ok in res.items() if ok is None]:  # 18/11: um museu falhou 2 vezes na entrega e respondia depois
        time.sleep(3)
        res[u] = olhar(u)[1]
    fora = set()
    for u, ok in res.items():
        if ok is False:
            fora.add(u)
            p.aviso("DESCRICAO_LINK_FORA", f"link fora da descrição (a página não existe no site): {u}")
        elif ok is None:
            p.aviso("DESCRICAO_LINK_SEM_CONFERIR", f"link na descrição sem conferir (a página não respondeu, é bloqueio de robô ou o site não deixa provar que ela existe): {u}")
    return fora


def montar_descricao(titulo: str, idioma: str, texto: str, hashtags: list[str], creditos: str, extras: list[str],
                     fora: set[str] = frozenset()) -> str:
    rot_f, rot_c = ROTULOS.get(idioma, ROTULOS["en"])
    fontes, por, musica, satelite = ler_creditos(creditos)
    links = [u for u in dict.fromkeys(fontes + [x.strip() for x in extras if x.strip()]) if URL.fullmatch(u) and REDIRECIONA not in u
             and u not in fora]
    partes = [titulo, texto.strip()]
    if links:
        partes.append(f"{rot_f}:\n" + "\n".join(links))
    cred = linha_da_obra(creditos, idioma)  # o quadro analisado vem primeiro, no idioma do vídeo
    cred += [f"{lic}: {', '.join(sorted(a, key=str.lower))}" for lic, a in sorted(por.items())]
    if satelite:
        cred.append("NASA EOSDIS GIBS (public domain) · © OpenStreetMap contributors")
    if musica:
        cred.append(musica)
    if cred:
        partes.append(f"{rot_c}:\n" + "\n".join(cred))
    tags = " ".join(t if t.startswith("#") else f"#{t}" for t in (h.strip().replace(" ", "") for h in hashtags) if len(t) > 1)
    if tags:
        partes.append(tags)
    return "\n\n".join(p for p in partes if p)


def links_do_roteiro(pasta: Path) -> list[str]:
    rot = ler_json(pasta / "roteiro.json", {}) or {}
    achados = []
    for f in rot.get("fontes") or []:
        achados += _links(json.dumps(f, ensure_ascii=False) if isinstance(f, dict) else str(f))
    return achados


def texto_da_descricao(p, idioma: str) -> tuple[str, list[str]]:
    """A IA de escrita escreve 2 a 4 frases e as hashtags; o código confere (sem link, tamanho, idioma da tela)."""
    from .. import idioma_tela, llm
    from .roteiro_lista import marcador_no_titulo
    rot = (ler_json(p.pasta / "roteiro.json", {}) or {}).get("texto") or ""
    pedido = (f"Escreva o texto da descrição do YouTube deste vídeo, no idioma de código '{idioma}' (o mesmo da narração).\n"
              f"Título: {p.m.get('nome_exibicao') or p.entrada['titulo']}\n\n"
              "Regras: 2 a 4 frases curtas. Frase 1: o que o vídeo mostra (o título com outras palavras). Frase 2: de onde "
              "vêm os números (os nomes das fontes citadas no roteiro: órgão do governo, jornal, prefeitura). Frase 3 "
              "(opcional): um número forte do roteiro, escrito em algarismos (o roteiro escreve por extenso só para a voz).Nada que não esteja no roteiro. Sem links. "
              "Depois, 3 a 5 hashtags (lugar e tema do título).\n\nRoteiro narrado:\n" + rot[:6000])
    for _ in range(2):
        r = llm.perguntar(pedido, S_TEXTO, projeto=p, etapa="entrega.descricao", tentativas=2, timeout=300)
        texto, tags = str(r.get("texto") or "").strip(), [str(h) for h in r.get("hashtags") or []]
        problemas = ([f"tem link ({URL.search(texto)[0][:40]})"] if URL.search(texto) else []) + \
                    (["texto vazio ou longo demais (até 800 caracteres)"] if not 0 < len(texto) <= 800 else []) + \
                    (["texto em português num vídeo de outro idioma"] if idioma != "pt" and idioma_tela.parece_portugues(texto, idioma) else []) + \
                    ([f"tem o marcador {m} no lugar de um dado"] if (m := marcador_no_titulo(texto)) else [])
        if not problemas:
            return texto, tags
        pedido += "\n\nA resposta anterior foi recusada: " + "; ".join(problemas) + ". Corrija."
    raise ValueError("a IA de escrita não escreveu um texto de descrição válido: " + "; ".join(problemas))


SEM_CAPA = "FALTA A CAPA.txt"  # fica na pasta entregue enquanto a capa não sai
AVISO_SEM_CAPA = ("A capa deste vídeo não saiu na produção; o vídeo foi entregue assim mesmo.\r\n\r\nNo MOTOR MORPH: Fila e pendências, "
                  "botão Tentar de novo (ou gere ou importe a capa na tela Miniatura).\r\nQuando a capa sair pelo MOTOR MORPH, ela "
                  "entra nesta pasta sozinha e este aviso some.\r\n")


def _entregue(canal: str, titulo: str, onde: str = "Pronto para postar") -> Path | None:
    """A pasta deste título em Pronto para postar (ou em `onde`), se o vídeo já foi entregue."""
    base, nome = VIDEOS / onde / f"Canal {canal}", nome_de_pasta(titulo)
    return next((d for d in (base.iterdir() if base.exists() else ())
                 if d.is_dir() and nome_de_pasta(re.sub(r"^\d+ - ", "", d.name)) == nome), None)


CONFERIR = "CONFERIR A CAPA.txt"  # auditoria 11/12: a capa saiu sem a conferência da ficha
AVISO_CONFERIR = ("A capa deste vídeo saiu sem a conferência da ficha: nenhuma IA que olha imagem respondeu na hora.\r\n"
                  "Confira se ela mostra o que o título promete antes de postar.\r\n\r\nNo MOTOR MORPH: Fila e pendências, botão "
                  "Tentar de novo, quando a IA voltar (confere a mesma capa, sem gerar outra).\r\nQuando a capa for conferida, "
                  "ela entra nesta pasta sozinha e este aviso some.\r\n")


def _marcar_conferencia(p, d: Path) -> None:
    from .miniatura import sem_conferencia
    if (d / "miniatura.jpg").exists() and sem_conferencia(p):
        (d / CONFERIR).write_bytes(AVISO_CONFERIR.encode("utf-8"))
    else:
        (d / CONFERIR).unlink(missing_ok=True)


def capa_que_faltava(p, sempre: bool = False) -> Path | None:
    """A pasta do MESMO vídeo já entregue sem capa (None se não há). Regra: a capa que falha não
    segura o vídeo. Quando ela sai depois, entra na pasta entregue e o aviso some, sem refazer a entrega.
    `sempre`: a capa mudou depois de uma entrega COM capa (Ajustar texto, imagens aplicadas, conferência que voltou;
    auditoria 11/12): a nova também entra."""
    s, e = p.pasta / "saida", p.entrada
    canal, titulo = str(e.get("canal") or ""), p.m.get("nome_exibicao") or e.get("titulo") or ""
    # o aviso só nasce no fim de uma entrega inteira sem capa: pasta copiada pela metade não passa por aqui (o roteiro.txt
    # é o último copiado). A pasta que ele já levou para "Já postados" também vale: o vídeo postado não volta como "pronto"
    d = next((x for x in (_entregue(canal, titulo), _entregue(canal, titulo, "Já postados"))
              if x and ((x / SEM_CAPA).exists() or (x / CONFERIR).exists() or sempre and (x / "roteiro.txt").exists())),
             None) if canal else None  # CONFERIR: Tentar de novo na capa sem conferência não refaz a entrega (revisão 11/12)
    if not d:
        return None
    v, final = d / f"{d.name.split(' - ', 1)[-1]}.mp4", s / "video_final.mp4"
    if not (v.exists() and final.exists()) or v.stat().st_size != final.stat().st_size or abs(v.stat().st_mtime - final.stat().st_mtime) >= 2:
        return None  # outro vídeo (nova versão): a entrega inteira é refeita
    if (s / "miniatura_1.jpg").exists():
        import filecmp
        nova = not (d / "miniatura.jpg").exists() or not filecmp.cmp(s / "miniatura_1.jpg", d / "miniatura.jpg", shallow=False)
        if nova:
            shutil.copy2(s / "miniatura_1.jpg", d / "miniatura.jpg")
        _marcar_conferencia(p, d)
        (d / SEM_CAPA).unlink(missing_ok=True)
        if nova:  # a mesma capa de antes: sem a linha "a capa nova entrou" no registro
            log(f"ENTREGUE → {d} (a capa nova entrou)")
    return d


def destino(canal: str, titulo: str) -> Path:
    base = VIDEOS / "Pronto para postar" / f"Canal {canal}"
    nome = nome_de_pasta(titulo)
    existentes = [d for d in base.iterdir() if d.is_dir()] if base.exists() else []
    d = _entregue(canal, titulo)
    if d:  # nova versão do mesmo vídeo: a anterior vai para Versões antigas
        velha = VIDEOS / "Versões antigas" / f"{d.name} ({time.strftime('%Y-%m-%d %H%M')})"
        velha.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(d), str(velha))
        log(f"  entrega anterior com o mesmo título foi para {velha}")
        return d
    # o número continua contando os vídeos que já foram para "Já postados": nunca repete
    postados = VIDEOS / "Já postados" / f"Canal {canal}"
    todos = existentes + ([d for d in postados.iterdir() if d.is_dir()] if postados.exists() else [])
    nums = [int(m[1]) for d in todos if (m := re.match(r"(\d+) - ", d.name))]
    return base / f"{max(nums, default=0) + 1} - {nome}"


def entregar(p) -> Path:
    from .. import idioma_tela
    s, e = p.pasta / "saida", p.entrada
    rel = ler_json(s / "relatorio.json", {}) or {}
    ruins = [k for k, v in (rel.get("criterios") or {}).items() if not v]
    if not (s / "video_final.mp4").exists() or not rel or ruins:
        raise ValueError(f"o vídeo final não passou na conferência ({ruins or 'sem saida/relatorio.json'})")
    falta = [f for f in ("creditos.txt", "legendas.srt", "roteiro.txt") if not (s / f).exists()]  # a capa não segura (14/11)
    if falta:
        raise ValueError(f"faltam em saida/: {', '.join(falta)}")
    ja = capa_que_faltava(p)
    if ja:  # o mesmo vídeo já está na pasta do canal, sem capa: só ela entra (ou nada muda, se ainda não saiu)
        return ja
    titulo = p.m.get("nome_exibicao") or e["titulo"]  # o título trocado na tela vale na entrega ("15" virou "10" à mão)
    from .roteiro_lista import marcador_no_titulo
    if marca := marcador_no_titulo(titulo):  # auditoria 11/12: "US$[X]" foi para a pasta e para a descrição (antes da IA)
        raise ValueError(f"o título ainda tem o marcador {marca} no lugar de um dado: troque o título pelo lápis ao lado do nome do vídeo e tente de novo")
    idioma = idioma_tela.codigo(e, p.pasta)
    texto, tags = texto_da_descricao(p, idioma)
    fora = links_conferidos(p, (ler_json(p.pasta / "roteiro.json", {}) or {}).get("fontes") or [])
    desc = montar_descricao(titulo, idioma, com_algarismos(texto, idioma), tags, (s / "creditos.txt").read_text(encoding="utf-8"),
                            links_do_roteiro(p.pasta), fora)
    if len(desc) > LIMITE:
        raise ValueError(f"a descrição ficou com {len(desc)} caracteres (limite {LIMITE}): créditos demais")
    d = destino(str(e["canal"]), titulo)
    d.mkdir(parents=True)
    (d / "descricao.txt").write_text(desc, encoding="utf-8")
    for origem, nome in ((s / "video_final.mp4", f"{d.name.split(' - ', 1)[1]}.mp4"), (s / "miniatura_1.jpg", "miniatura.jpg"),
                         (s / "creditos.txt", "creditos.txt"), (s / "legendas.srt", "legendas.srt"), (s / "roteiro.txt", "roteiro.txt")):
        if origem.exists():  # só a capa pode faltar: os outros foram conferidos acima
            shutil.copy2(origem, d / nome)
    sem_capa = not (d / "miniatura.jpg").exists()
    _marcar_conferencia(p, d)
    if sem_capa and e.get("miniatura", True):  # capa desligada no projeto: não há o que avisar nem tentar de novo
        (d / SEM_CAPA).write_bytes(AVISO_SEM_CAPA.encode("utf-8"))
    log(f"ENTREGUE → {d} (descrição com {len(desc)} caracteres{'; SEM A CAPA, que entra aqui quando sair' if sem_capa else ''})")
    return d
