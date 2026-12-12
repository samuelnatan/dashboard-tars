# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Reaproveitamento dentro do vídeo: quadros nítidos dos vídeos já baixados e a repetição controlada da foto do lugar."""
from __future__ import annotations

import threading
from PIL import Image
from pathlib import Path
from .usados import reciclada
from ..util import gravar_json, ler_json, log
from . import julgamento, geografia


_QUADROS: list[dict] = []  # quadros nítidos dos vídeos livres já baixados neste VÍDEO (imagem parada para outra cena)
_FLOW_CENAS: set[int] = set()  # planos de imagem gerada desta mídia que vão ao Flow (os FLOW_POR_ETAPA mais longos)
_PRE: dict[int, dict] = {}  # cena de foto -> quadro do estoque escolhido antes da busca (etapa_midia)
_TRAVA_QUADROS = threading.Lock()
QUADROS_POR_VIDEO = 2  # de um vídeo de ~5 s; vídeo mais longo rende mais (quadros_do_video)
QUADROS_AMOSTRAS = 8


def quadros_do_video(dur: float) -> int:
    """2 quadros a cada ~5 s de vídeo baixado, até as 8 amostras (12/11)."""
    return max(QUADROS_POR_VIDEO, min(QUADROS_AMOSTRAS, round(dur / 2.5)))


def _arq_quadros(p) -> Path:
    """O estoque é do vídeo inteiro: os blocos de um longo dividem o mesmo arquivo (antes cada bloco começava do zero)."""
    raiz = p.pasta.parent.parent if p.pasta.parent.name == "blocos" else p.pasta
    return raiz / "midia_quadros.json"


def _guardar_quadros(arq, esc: dict, cena: dict, pasta, p) -> None:
    """Do vídeo baixado (licença livre), os 2 quadros mais nítidos (nitidez medida na GPU) entram no estoque da mídia
    para cobrir outra cena em vez de buscar ou gerar mais uma imagem."""
    import subprocess
    from ..util import ErroGPU, duracao_midia, ffmpeg_exe, rodar_gpu
    if esc["provedor"] == "youtube" and not esc.get("livre"):
        return  # trecho transformado do YouTube não vira foto em outra cena (regras do YouTube)
    dur = duracao_midia(arq) or 0
    quadros = []
    for k in range(QUADROS_AMOSTRAS):
        q = pasta / f"quadro_{k}.jpg"
        r = subprocess.run([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va",
                            "-ss", f"{dur * (0.08 + 0.84 * k / 7):.2f}", "-i", str(arq), "-frames:v", "1", "-q:v", "2", str(q)],
                           capture_output=True, timeout=60)
        if r.returncode == 0 and q.exists():
            quadros.append(q)
    if len(quadros) < QUADROS_POR_VIDEO:
        return
    ent = pasta / "nitidez_entrada.json"
    gravar_json(ent, [{"id": cena["n"], "quadros": [str(q) for q in quadros]}])
    try:
        rodar_gpu("nitidez_gpu.py", ent, ent.with_name("nitidez_saida.json"), timeout=600, tentativas=2)
    except ErroGPU as e:
        log(f"  cena {cena['n']:03d}: nitidez dos quadros indisponível ({str(e)[:120]}); sem quadros reaproveitados")
        return
    notas = (ler_json(ent.with_name("nitidez_saida.json"), {}) or {}).get("itens", {}).get(str(cena["n"])) or []
    with _TRAVA_QUADROS:
        for nota, q in sorted(zip(notas, quadros), reverse=True)[:quadros_do_video(dur)]:
            _QUADROS.append({"provedor": esc["provedor"], "id": f"{esc['id']}#{q.stem}", "meio": "foto", "local": str(q),
                             "miniatura": str(q), "pagina": esc.get("pagina"), "autor": esc.get("autor"),
                             "licenca": esc.get("licenca"), "titulo": f"quadro de {esc.get('titulo') or 'vídeo'}", "sobre": esc.get("sobre"),
                             "origem_cena": cena["n"], "origem_ini": cena.get("ini", 0), "origem_bloco": p.pasta.name, "nitidez": nota})
        gravar_json(_arq_quadros(p), _QUADROS)


def _pool_quadros(cena: dict, p, usados: set) -> list[dict]:
    """Quadros do estoque que esta cena pode usar: nunca usado, nunca na própria cena nem a menos de VISTO_S da cena de
    onde veio (quadro de outro bloco do mesmo vídeo está sempre longe)."""
    if cena.get("duas_ideias"):  # frase com 2 ideias vai sempre ao Claude; o quadro só passa pela GPU
        return []
    fora = usados | {(x["provedor"], x["id"]) for n, x in list(_PRE.items()) if n != cena["n"]}  # usado, ou reservado para outra cena (03/12: o mesmo quadro em duas)
    with _TRAVA_QUADROS:
        return [dict(q) for q in _QUADROS if (q["provedor"], q["id"]) not in fora
                and geografia._vale_para_o_lugar(q, cena) and not julgamento._video_cheio(q, usados)
                and (q.get("origem_bloco", p.pasta.name) != p.pasta.name
                     or (q["origem_cena"] != cena["n"] and abs(q["origem_ini"] - cena.get("ini", 0)) > julgamento.VISTO_S))]


def _quadros_primeiro(cenas: list[dict], p, usados: set) -> None:
    """Antes de buscar na internet, as cenas de FOTO tentam o estoque de quadros dos vídeos que este vídeo já baixou
    (10 min de vídeo baixado rendem muitas fotos boas e poupam a busca). Uma passada só da
    placa para todas as cenas; cada quadro serve uma cena; quem ficou sem quadro "certo" e limpo segue para a busca."""
    grupos = []
    for c in cenas:
        pool = _pool_quadros(c, p, usados)
        if pool:
            julgamento._miniaturas(pool, p.caminho("midia", f"{c['n']:03d}", "x").parent)
            grupos.append((c, [x for x in pool if x.get("mini_ok")]))
    if not grupos:
        return
    julgamento._lote_gpu(grupos, p, "_quadros")
    tomados: set = set()
    for c, ok in grupos:
        aptos = [x for x in ok if x.get("mini_ok") and x.get("nota", 0) >= julgamento.NOTA_CERTO and not julgamento._problemas_qc(x)
                 and x["id"] not in tomados and not julgamento.parecida(x.get("dhash"), c)]
        if aptos:
            x = max(aptos, key=lambda x: x["nota"])
            x["juiz"] = {**julgamento._juiz_gpu(x["nota"]), "quadro": True}  # quadro de vídeo que este vídeo já aprovou: a nota basta
            tomados.add(x["id"])
            _PRE[c["n"]] = x
    if _PRE:
        log(f"  estoque de quadros: {len(_PRE)} de {len(grupos)} cena(s) de foto resolvida(s) sem buscar na internet")


def _quadro_para(cena: dict, p, usados: set, minimo: float | None = None) -> dict | None:
    """Melhor quadro do estoque para esta cena, julgado na GPU como qualquer candidata ("certo" e sem problema grave).
    Não repete: cada quadro uma vez, nunca na própria cena nem a menos de VISTO_S da cena de onde veio.
    `minimo`: nota mínima; a reserva de plano real aceita o quadro que tem a ver com a cena sem chegar a "certo"."""
    minimo = julgamento.NOTA_CERTO if minimo is None else minimo
    pool = _pool_quadros(cena, p, usados)
    if not pool:
        return None
    julgamento._miniaturas(pool, p.caminho("midia", f"{cena['n']:03d}", "x").parent)
    ok = [x for x in pool if x.get("mini_ok")]
    julgamento._lote_gpu([(cena, ok)], p, f"_quadros{cena['n']}")
    aptos = [x for x in ok if x.get("mini_ok") and x.get("nota", 0) >= minimo and not julgamento._problemas_qc(x) and not julgamento.parecida(x.get("dhash"), cena)]
    if not aptos:
        return None
    x = max(aptos, key=lambda x: x["nota"])
    x["juiz"] = {**julgamento._juiz_gpu(x["nota"]), "quadro": True}
    return x


USOS_MAX = 2  # a mesma foto entra no vídeo no máximo duas vezes, a 2.ª longe da 1.ª (REPETE_S)
REPETE_S = 2 * julgamento.VISTO_S  # com 30 s a mesma foto voltava a cada ~8 cenas e a repetição ficava visível
_USOS: dict[tuple, list[float]] = {}  # (provedor, id) da foto de lugar -> início das cenas que a mostram (a etapa zera)
# O que foi recusado em QUALQUER cena desta produção (troca à mão, revisão) não entra em cena nenhuma: no refazer de
# um vídeo (18/11) os 8 hidrantes tirados das cenas voltaram iguais duas vezes
_RECUSADOS: set[str] = set()


_CANAL: list = [None]  # o canal do vídeo em produção: as lições são de cada canal (etapa_midia preenche)


def _licoes(cena: dict) -> set[str]:
    """O material que a conferência recusou em vídeos anteriores DESTE canal, para o lugar desta cena (motor_morph/licoes.py)."""
    from ..producao import licoes
    return licoes.recusados(cena.get("lugar"), _CANAL[0])
_FOTOS_DO_LUGAR: dict[str, dict[tuple, dict]] = {}  # lugar -> as fotos aprovadas que o vídeo já mostra dele, já no disco
_DA_FONTE = ("provedor", "id", "pagina", "autor", "licenca", "titulo", "sobre", "categorias", "perto", "coord", "achada_por", "dhash", "juiz")


def _mostrada(cena: dict, esc: dict, arq) -> None:
    """A foto do lugar que entrou numa cena fica guardada para as outras cenas do mesmo lugar (_repetir_do_lugar)."""
    chave, ini = (esc.get("provedor"), esc.get("id")), cena.get("ini", 0)
    with etapa._TRAVA_USADOS:
        if ini not in _USOS.setdefault(chave, []):
            _USOS[chave].append(ini)
        _FOTOS_DO_LUGAR.setdefault(julgamento._plano(cena.get("item") or cena.get("lugar")), {})[chave] = {**{k: esc.get(k) for k in _DA_FONTE}, "meio": "foto", "local": str(arq)}


CARTAO_S = 120.0  # o cartão do mesmo lugar não volta antes disso: no gêmeo de 25/11 o programa pôs 35 cartões de lugar
# (16 repetidos em menos de 90 s) onde o vídeo conferido à mão tinha 17; no lugar do cartão repetido fica a frase da fala


def _frase_na_tela(cena: dict, p) -> str:
    """A frase que vai para a tela quando a cena fica sem imagem: a frase-chave da direção (ou o começo da fala), com
    os números em algarismos ("dieciocho mil dólares" → "18.000 dólares": o roteiro escreve por extenso só para a voz)."""
    texto = cena.get("frase_chave") or " ".join(cena["fala"].split()[:5])
    try:
        from ..producao.entrega_canal import com_algarismos
        from ..idioma_tela import codigo
        return com_algarismos(texto, codigo(p.entrada, p.pasta))
    except Exception:  # noqa: BLE001  sem o idioma (ou número que não se lê): a frase como veio
        return texto


def _cartao_perto(cena: dict) -> bool:
    """Já há cartão (ou mergulho) do mesmo lugar a menos de CARTAO_S desta cena? Se não, a vaga fica com ela."""
    with etapa._TRAVA_USADOS:
        cartoes = geografia._CARTOES.setdefault(cena["lugar"], [])
        if any(abs(cena.get("ini", 0) - t) < CARTAO_S for t in cartoes):
            return True
        cartoes.append(cena.get("ini", 0))
        return False


FOTO_DO_VIZINHO = False  # exemplo real: um povoado levou 13 fotos de outro, vizinho; foto de outro lugar é
# falha (regra de edição): sem foto do próprio lugar fica o Flow ou o mapa com o nome (commit 80525631)


def _vizinhos(cena: dict) -> list[dict]:
    """As fotos já mostradas dos outros lugares do vídeo a até LONGE_KM deste (o município, o condado), o mais perto primeiro."""
    pt = geografia._PONTOS.get(cena["lugar"])
    if not pt or not FOTO_DO_VIZINHO:
        return []
    perto = sorted((geografia._km((pt["lat"], pt["lon"]), (q["lat"], q["lon"])), l) for l, q in geografia._PONTOS.items() if q and l != cena["lugar"])
    return [_FOTOS_DO_LUGAR.get(julgamento._plano(l), {}) for d, l in perto if d <= geografia.LONGE_KM]


def _repetir_do_lugar(cena: dict, avaliados: list[dict], usos_max: int = USOS_MAX, vizinhos: bool = False) -> dict | None:
    """Sem foto NOVA do lugar: uma que o vídeo já mostrou volta uma 2.ª vez (USOS_MAX), longe da 1.ª (VISTO_S), antes da
    imagem gerada do tipo, do banco genérico e do cartão. Primeiro entre as candidatas desta cena; depois entre as fotos
    aprovadas do lugar que OUTRAS cenas já mostraram (copiada do disco, sem pedir nada ao banco), a menos usada e a
    mais longe. Prova de 18/11 (lista de cidades): 18 cenas de cidade real, a capital da região entre elas, terminaram em
    imagem gerada com 215 fotos aprovadas usadas uma vez só, porque cada cena enxerga só as 6 candidatas dela.
    shortcut: a conta é por mídia; num vídeo em blocos a mesma foto pode voltar uma vez em cada bloco."""
    from ..producao.qualidade import recusado
    ini, recusa = cena.get("ini", 0), set(cena.get("recusados") or []) | _RECUSADOS | _licoes(cena)

    def usos(c):
        return _USOS.get((c["provedor"], c["id"]), [])

    def livre(c):
        return (c["meio"] == "foto" and len(usos(c)) < usos_max and all(abs(t - ini) >= REPETE_S for t in usos(c))
                and not julgamento.parecida(c.get("dhash"), cena))
    with etapa._TRAVA_USADOS:
        esc = julgamento.escolher([c for c in avaliados if livre(c)], cena, set())
        if not esc:
            meu = _FOTOS_DO_LUGAR.get(julgamento._plano(cena.get("item") or cena["lugar"]), {})
            # só a fala da região inteira (abertura, fecho) aceita a foto já aprovada de outro lugar do vídeo. A que herdou
            # o lugar do TRECHO fica com as dele: foto de outro povoado no trecho de um é falha
            todos = cena.get("lugar_herdado") == "regiao" or (geografia._ITENS and not cena.get("item"))
            # `vizinhos`: a vila sem foto livre leva a de um lugar vizinho do vídeo antes da imagem gerada (caso real de 18/11: casas
            # inventadas num povoado com 22 fotos do vizinho, a 8 km, já aprovadas)
            grupos = _vizinhos(cena) if vizinhos else _FOTOS_DO_LUGAR.values() if todos else [meu]
            livres = [(k, c) for k, g in enumerate(grupos) for c in g.values() if livre(c) and recusado(c["provedor"], c["id"]) not in recusa]
            esc = min(livres, key=lambda kc: (len(usos(kc[1])), (kc[1]["provedor"], kc[1]["id"]) not in meu, kc[0] if vizinhos else 0,
                                              -min((abs(t - ini) for t in usos(kc[1])), default=float("inf"))), default=None)
            esc = esc and dict(esc[1])
        if esc:  # marcada já: a cena vizinha, que corre junto, não pega a mesma
            _USOS.setdefault((esc["provedor"], esc["id"]), []).append(ini)
        return esc


def repetida_na_tela(pasta, n: int, arq) -> tuple[int, str | None]:
    """Troca pela tela: (assinatura da imagem, motivo para recusar ou None). Compara pela IMAGEM, não pelo nome do
    arquivo: a mesma foto baixada duas vezes tem nomes diferentes. Em 18/11 uma troca pôs na cena 386 a foto da 389, a
    3 cenas, e a mesma foto de escola acabou em 6 cenas."""
    with Image.open(arq) as img:
        h = julgamento.dhash(img)
    cenas = {c["n"]: c for c in ler_json(Path(pasta) / "direcao" / "cenas.json", []) or []}
    iguais = [r["n"] for r in ler_json(Path(pasta) / "midia" / "midia.json", []) or []
              if r["n"] != n and r.get("dhash") is not None and bin(h ^ r["dhash"]).count("1") <= 10]
    perto = [m for m in iguais if m in cenas and n in cenas and abs(cenas[m].get("ini", 0) - cenas[n].get("ini", 0)) < julgamento.VISTO_S]
    if perto:
        return h, f"Essa imagem já está na cena {perto[0] + 1}, a menos de {julgamento.VISTO_S:.0f} s desta. Escolha outra."
    if len(iguais) >= USOS_MAX:
        return h, f"Essa imagem já aparece {len(iguais)} vezes no vídeo (cenas {', '.join(str(m + 1) for m in iguais[:6])}). Escolha outra."
    return h, None


def _ja_usada(cena: dict, lista: list[dict], avaliados: list[dict], pasta, p, usados: set) -> dict | None:
    """Último recurso antes do motion (padrão do estúdio): material aprovado que um vídeo recente já mostrou, só
    quando não há material novo. Numa série sobre o mesmo assunto a regra "nada reciclado" secava o banco: no
    uma lista de lugares 16 planos tinham material bom, já usado nos vídeos anteriores, e caíram na reserva. Vale a mesma régua
    do material novo: a que só a nota da placa aprovou passa antes pela IA."""
    if not any(reciclada(c, julgamento._RECICLADOS[0]) for c in avaliados):
        return None
    esc = julgamento.escolher(avaliados, cena, usados, reciclados=True)
    if not esc and any(reciclada(c, julgamento._RECICLADOS[0]) and c.get("juiz") and julgamento._falta_o_juiz(c, cena) and not julgamento.sem_sentido(c["juiz"])
                       and not julgamento._problemas_qc(c) for c in lista):
        julgamento.julgar(cena, lista, pasta, p, pendentes=True, reciclados=True)
        esc = julgamento.escolher(avaliados, cena, usados, reciclados=True)
    return None if esc and etapa._so_certo(cena) and esc["juiz"]["encaixe"] != "certo" else esc


# no fim de propósito: eles importam este arquivo; em cima seria importação circular
from . import etapa  # noqa: E402
