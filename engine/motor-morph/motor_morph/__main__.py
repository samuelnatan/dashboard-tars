# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Linha de comando do MOTOR MORPH.

Exemplos:
  python -m motor_morph novo --titulo "O farol que apagou sozinho" --estilo misterio_historico --minutos 3
  python -m motor_morph novo --roteiro meu_texto.txt --titulo "Meu vídeo" --estilo terror
  python -m motor_morph retomar 20261021-153000-o-farol-que-apagou-sozinho
  python -m motor_morph retomar <projeto> --forcar midia     (refaz mídia e tudo depois)
  python -m motor_morph vozes | estilos
"""
from __future__ import annotations

import json
import argparse
import sys
from pathlib import Path

from .nucleo.producao.direcao import etapa_direcao
from .nucleo.estilos import ESTILOS
from .nucleo.producao.legenda import etapa_legenda
from .nucleo.producao.mapa_obra import etapa_mapa_obra
from .nucleo.producao.conferencia_midia import etapa_midia_conferida
from .nucleo.producao.miniatura import etapa_miniatura
from .nucleo.producao.montagem import etapa_montagem
from .nucleo.projeto import ORDEM, TODAS, Projeto, ordem_de, so_o_que_a_versao_faz
from .nucleo.producao.render import etapa_render
from .nucleo.producao.roteiro import chars_por_minuto, etapa_roteiro
from .nucleo.voz.tempos import etapa_tempos
from .nucleo.opcionais import etapa as _so_com, etapa_cenas_claude, modulo
from .nucleo.util import log
from .nucleo.voz.narracao import edge_liberada, etapa_voz, listar_vozes

ETAPAS = {"roteiro": etapa_roteiro, "voz": etapa_voz, "tempos": etapa_tempos, "direcao": etapa_direcao, "cenas_claude": etapa_cenas_claude,
          "midia": etapa_midia_conferida, "render_cenas": etapa_render, "legenda": etapa_legenda,
          "montagem": etapa_montagem, "miniatura": etapa_miniatura,
          "mapa_obra": etapa_mapa_obra,
          "animado": _so_com("producao.animado", "etapa_animado"),  # vídeo 100% animado: só carrega quando o projeto usa
          # funções que não vêm em toda versão: o módulo só é carregado quando a etapa roda (motor_morph/nucleo/opcionais.py)
          **{n: _so_com(m, f) for n, (m, f) in getattr(modulo("etapas_pagas"), "ETAPAS", {}).items()}}

# avisos que pedem um olhar humano antes de montar (os demais são só informativos)
PENDENCIAS = {"ROTEIRO_PENDENCIA", "IA_REPROVADA", "TEMPOS_FRACOS", "VOZLAB_DESLIGADO", "VOZLAB_SEM_PERFIL",
              "JUIZ_INDISPONIVEL", "BANCO_INDISPONIVEL", "REVISOR_VISUAL_FALHOU", "REVISOR_VISUAL_PENDENTE",
              "REVISOR_VISUAL_SEM_RESPOSTA", "VOZ_OUVIR", "ANIMADO_PENDENTE", "ANIMADO_AJUSTES", "ANIMADO_SEM_SOM"}


def _parar_para_revisao(p: Projeto) -> bool:
    """Política da tela 22: 'parar' sempre pausa antes da montagem; 'pendencias' só se houver pendência; 'direto' segue."""
    from .nucleo.projeto import automatico, tem_chave
    pol = ("direto" if automatico(p) else "parar") if tem_chave(p) else p.entrada.get("revisao", "pendencias")
    if p.m["etapas"].get("montagem", {}).get("status") == "ok" or pol == "direto":
        return False
    pend = [a for a in p.m["avisos"] if a["codigo"] in PENDENCIAS]
    if pol == "parar" or pend:
        log(f"⏸ parado para revisão antes da montagem ({'política: parar para conferir' if pol == 'parar' else f'{len(pend)} pendência(s)'}). "
            "Confira na etapa Revisão e clique em Montar o vídeo (tela Produção).")
        return True
    return False


def _esperar_aprovacao(p: Projeto) -> bool:
    """A voz só narra roteiro aprovado (tela 01), salvo na política "direto" ou com narração importada."""
    e, et = p.entrada, p.m["etapas"]
    from .nucleo.projeto import automatico
    if (automatico(p) and not e.get("aprovar_roteiro")) or e.get("audio_importado"):
        return False
    v = et.get("voz", {})
    if v.get("status") == "ok" and v.get("hash_entrada") == p.hash_ate("voz"):
        return False  # narração em dia: nada a narrar
    if (p.m.get("aprovacoes") or {}).get("roteiro", {}).get("hash") == et.get("roteiro", {}).get("hash_saida"):
        return False
    log("⏸ roteiro pronto, aguardando aprovação. Revise na tela Roteiro e clique em Aprovar para narrar.")
    return True


def _miniatura_por_ultimo(p: Projeto, forcar: bool) -> None:
    """Regra: UMA miniatura, por último, com o vídeo já montado; nunca ao lado da voz, da mídia ou
    do render (beta F04: a capa segurou a placa e a narração nunca rodou). Falhou: o vídeo já está entregue, a capa vira
    pendência com Ver log e Tentar de novo."""
    from .nucleo.producao import miniatura
    p.m["avisos"] = [a for a in p.m["avisos"] if a["codigo"] != "MINIATURA_PENDENTE"]  # vale o resultado desta tentativa
    try:
        conferida = False  # a capa que saiu sem a conferência da ficha: confere a mesma antes de gerar outra (11/12)
        if p.m["etapas"].get("miniatura", {}).get("status") == "pendente":
            conferida = miniatura.reconferir(p)
        if conferida is False:
            p.rodar("miniatura", ETAPAS["miniatura"], forcar=forcar)
    except Exception as e:  # noqa: BLE001
        p.m["etapas"]["miniatura"]["status"] = "pendente"
        p.salvar()
        p.aviso("MINIATURA_PENDENTE", f"O vídeo está pronto; só a capa não saiu. {e}. Para tentar de novo: "
                                      "Tentar de novo, em Fila e pendências.")
        log(f"  miniatura ficou pendente (o vídeo já está pronto): {str(e)[:300]}")
        return
    if miniatura.sem_conferencia(p):  # auditoria 11/12: capa que nunca passou na ficha não fica "ok"
        p.m["etapas"]["miniatura"].update(status="pendente", erro=miniatura.ERRO_SEM_CONFERENCIA)
        p.salvar()
        p.aviso("MINIATURA_PENDENTE", "A capa saiu, mas sem a conferência da ficha (nenhuma IA que olha imagem respondeu): "
                                      "confira antes de postar. Quando a IA voltar: Tentar de novo, em Fila e pendências "
                                      "(confere a mesma capa, sem gerar outra).")
        log("  capa sem a conferência da ficha: fica pendente até uma IA que olha imagem conferir")
    elif conferida:
        p.m["etapas"]["miniatura"]["status"] = "ok"
        p.m["etapas"]["miniatura"].pop("erro", None)
        p.salvar()


ESPERAS_CAPA_S = (60, 180, 300)  # auditoria 11/12: 5 de 10 vídeos saíram sem capa numa tentativa só; o limite do gerador passa em minutos
ROBO = ("robô", "verificação", "captcha", "cloudflare")
FIXO = ("marcador", "material próprio")  # erro que não muda esperando: tentar de novo só gastaria os minutos (revisão 11/12)


def _capa_de_novo(p: Projeto) -> None:
    """O vídeo já saiu sem a capa: mais 3 tentativas, com espera (só rede; a placa fica livre). Verificação de robô:
    para na hora e avisa, nunca contorna. A capa que sai entra na pasta entregue."""
    import time
    for n, espera in enumerate(ESPERAS_CAPA_S, 2):
        mini = p.m["etapas"].get("miniatura", {})
        if mini.get("status") != "pendente":
            break
        motivo = " ".join([str(mini.get("erro") or "")] + [a["mensagem"] for a in p.m["avisos"] if a["codigo"] == "MINIATURA_FALHOU"])
        if any(k in motivo.lower() for k in ROBO):
            log("  capa: o gerador pediu verificação de robô; não tento de novo sozinho (resolva no navegador do MOTOR MORPH e "
                "use Tentar de novo, em Fila e pendências)")
            return
        if any(k in motivo.lower() for k in FIXO):
            log("  capa: o motivo não muda esperando (o título ou a escolha da capa); não tento de novo sozinho")
            return
        log(f"  capa: tentativa {n} de {len(ESPERAS_CAPA_S) + 1} daqui a {espera // 60} min")
        time.sleep(espera)
        _miniatura_por_ultimo(p, True)
    _capa_que_faltava(p)


def _capa_que_faltava(p: Projeto) -> None:
    """Vídeo entregue sem capa (regra de 14/11), ou com a capa que mudou depois: a capa de agora entra na pasta do canal."""
    from .nucleo.producao import miniatura
    if p.m["etapas"].get("miniatura", {}).get("status") != "ok" and not miniatura.sem_conferencia(p):
        return
    try:
        from .nucleo.producao import entrega_canal
        entrega_canal.capa_que_faltava(p, sempre=True)
    except Exception as e:  # noqa: BLE001  (a capa já saiu: a cópia que falha não vira "capa falhou" na tela)
        log(f"  a capa saiu, mas não entrou na pasta entregue: {str(e)[:200]}")


def entregar_e_medir(p: Projeto) -> None:
    """Vídeo longo de canal pronto: entrega na pasta de postar (motor_morph/nucleo/producao/entrega_canal.py) e grava a medição contra o
    vídeo anterior do canal em conferencia/relatorio.md (ferramentas/relatorio_prova.py). Falha vira aviso, não derruba."""
    from .nucleo.producao import entrega_canal
    p.m["avisos"] = [a for a in p.m["avisos"] if a["codigo"] != "ENTREGA_PENDENTE"]  # vale o resultado desta tentativa
    p.salvar()
    try:
        entrega_canal.entregar(p)
    except Exception as e:  # noqa: BLE001
        p.aviso("ENTREGA_PENDENTE", f"O vídeo está pronto em saida/, mas a entrega na pasta do canal não saiu: {e}. "
                                    "Para tentar de novo: Tentar de novo, em Fila e pendências.")
        log(f"  entrega pendente: {str(e)[:300]}")
    _medir(p, "relatorio_prova.py", "relatorio.md")


def _medir(p: Projeto, nome: str, saida: str) -> None:
    """Roda uma ferramenta de medição (só lê o projeto) e grava conferencia/<saida>. Falha vira linha no registro."""
    import subprocess
    import sys
    ferr = Path(__file__).resolve().parents[1] / "ferramentas" / nome
    if not ferr.exists():  # a Beta não leva a ferramenta de medição
        log(f"  medição não feita: ferramentas/{nome} não veio no pacote")
        return
    try:
        r = subprocess.run([sys.executable, str(ferr), p.pasta.name],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
    except (subprocess.TimeoutExpired, OSError) as e:  # a medição travada não derruba o vídeo já pronto
        log(f"  medição não saiu: {str(e)[:200]}")
        return
    log(f"  medição gravada em conferencia/{saida}" if r.returncode == 0 else f"  medição não saiu: {(r.stderr or r.stdout)[-200:]}")


def executar(p: Projeto, forcar: str | None = None, ate: str | None = None) -> None:
    from .nucleo.util import registro_do_projeto
    with registro_do_projeto(p.pasta):  # pelo terminal o registro também vai para <projeto>/execucao.log
        _executar(p, forcar, ate)


_LIMITE_DITO: list = []  # a linha do processador sai uma vez por processo (executar roda de novo a cada bloco)


def _executar(p: Projeto, forcar: str | None, ate: str | None) -> None:
    from .nucleo.requisitos import exigir_placa_ok
    log(f"Projeto: {p.pasta}")
    if not _LIMITE_DITO:
        from .nucleo.nucleos_cpu import afinidade_atual
        _LIMITE_DITO.append(log(f"  processador: {afinidade_atual()}"))
    so_o_que_a_versao_faz(p.entrada)
    forcando = regua = False
    ordem = ordem_de(p.entrada)
    from .nucleo.producao import blocos
    em_blocos = blocos.ligado(p, ate)
    for nome in ordem:
        forcando = forcando or nome == forcar
        if nome != "roteiro":  # placa fora do mínimo: o roteiro sai (é da IA de texto); a 1ª etapa da placa para com o aviso
            exigir_placa_ok()
        if nome == "miniatura":  # sempre a última da ordem: só chega aqui com o vídeo montado
            if p.entrada.get("miniatura", True):
                _miniatura_por_ultimo(p, forcar in ("roteiro", "miniatura"))  # a capa depende só do roteiro
            if p.entrada.get("canal") and p.entrada.get("formato", "16:9") == "16:9":
                entregar_e_medir(p)
                regua = True
            if p.entrada.get("miniatura", True):
                _capa_de_novo(p)  # o vídeo já está na pasta: a capa que faltou tenta de novo, com espera
            from .nucleo.producao import avaliador, fim_do_video
            fim_do_video.conferir(p)  # revisão só com as medidas + relatório de defeitos (02/12); falha vira aviso
            avaliador.gravar(p)  # o placar do vídeo pronto (04/12): só soma o que já está gravado; falha vira aviso
            break  # o render fica: a correção de um bloco parte dele; só o botão "Limpar render" apaga (26/11)
        if nome == "montagem" and ate is None and _parar_para_revisao(p):
            break
        if nome == "voz" and _esperar_aprovacao(p):
            break
        if em_blocos and nome == "voz":  # cada bloco faz voz → render sozinho; aqui só junta os aprovados
            if not blocos.produzir(p, blocos.forcar_dos_blocos(forcar, forcando), executar):
                break
            p.rodar("render_cenas", blocos.etapa_juntar, forcar=True)
            blocos.marcar_etapas(p)
        if em_blocos and nome in blocos.DENTRO:
            continue
        p.rodar(nome, ETAPAS[nome], forcar=forcando)
        if nome == ate:
            break
    rel = p.pasta / "saida" / "video_final.mp4"
    if rel.exists():
        log(f"PRONTO → {rel}")
        # a régua da esteira (pedido de 03/12) lê o registro: só depois da linha PRONTO, que fecha a estação "fim"; a gratuita não leva a régua
        if regua and (Path(__file__).resolve().parents[1] / "ferramentas" / "regua_esteira.py").exists():
            _medir(p, "regua_esteira.py", "regua.md")
    if p.m["avisos"]:
        log(f"{len(p.m['avisos'])} aviso(s) registrados em projeto.json")


def main(argv=None) -> int:
    from .nucleo.util import limitar_recursos
    limitar_recursos()  # o MOTOR MORPH e o que ele abre ficam em 2 núcleos do processador e no máximo 80% da memória
    ap = argparse.ArgumentParser(prog="motor_morph", description="Editor automático para canal faceless")
    sub = ap.add_subparsers(dest="cmd", required=True)

    n = sub.add_parser("novo", help="cria e produz um vídeo")
    n.add_argument("--titulo", required=True)
    g = n.add_mutually_exclusive_group()
    g.add_argument("--ideia", help="ideia livre para o roteirista desenvolver")
    g.add_argument("--roteiro", help="arquivo .txt com roteiro pronto (é preservado)")
    n.add_argument("--estilo", default="documentario", choices=list(ESTILOS))
    n.add_argument("--canal", default="", help="canal do vídeo (notas Canal <nome> do cofre): liga a memória do canal")
    n.add_argument("--caracteres", type=int, help="tamanho do roteiro em caracteres com espaços (comanda a geração)")
    n.add_argument("--minutos", type=float, default=3.0, help="usado só se --caracteres faltar (estimativa)")
    n.add_argument("--voz", default="vozlab", choices=["vozlab"] + ([] if edge_liberada() else ["edge"]))  # a voz da nuvem só onde o pacote existe
    n.add_argument("--perfil-voz", help="id do perfil de voz (padrão: config.json)")
    n.add_argument("--audio", help="usar narração própria (wav/mp3) em vez de gerar")
    n.add_argument("--legenda", default="palavra", choices=["palavra", "frase", "nenhuma"])
    n.add_argument("--musica", help="arquivo ou pasta de músicas (licenciadas por você)")
    n.add_argument("--sem-pesquisa", action="store_true", help="não pesquisar na web para o roteiro")
    n.add_argument("--manter-pausas", action="store_true", help="não encurtar silêncios longos")
    n.add_argument("--sem-miniatura", action="store_true")
    n.add_argument("--ate", choices=ORDEM, help="parar depois desta etapa (para revisar)")

    r = sub.add_parser("retomar", help="continua um projeto de onde parou")
    r.add_argument("projeto")
    r.add_argument("--forcar", choices=TODAS, help="refaz esta etapa e todas as seguintes")
    r.add_argument("--ate", choices=TODAS)
    r.add_argument("--so", choices=["miniatura"], help="roda só esta etapa (miniatura independente, sem vídeo)")

    en = sub.add_parser("entregar", help="vídeo longo de canal pronto: entrega na pasta de postar e mede (já roda no fim da produção)")
    en.add_argument("projeto")

    idi = sub.add_parser("idiomas", help="vídeo longo pronto (em blocos) em outro idioma: voz, legenda e textos do motion no idioma")
    idi.add_argument("projeto")
    idi.add_argument("--idiomas", help="en, es ou os dois separados por vírgula (sem isso: os idiomas marcados no projeto)")

    w = sub.add_parser("web", help="abre a interface no navegador (normalmente http://127.0.0.1:4330; o endereço certo aparece na tela)")
    w.add_argument("--sem-navegador", action="store_true", help="só liga o servidor")
    gp = sub.add_parser("gpu", help="confere a placa e ajusta o MOTOR MORPH para ela (guias/otimizar-gpu.md)")
    gp.add_argument("acao", choices=["verificar", "otimizar"], nargs="?", default="verificar")
    sub.add_parser("vozes", help="lista as vozes do motor de voz")
    sub.add_parser("estilos", help="lista estilos visuais")
    sub.add_parser("mcp", help="servidor MCP: a porta para uma IA guia (Antigravity, Codex...) operar o MOTOR MORPH")
    pk = sub.add_parser("pacote", help="valida um pacote de motion (docs/MOTION-PACOTES.md): cenas, folha e prévia")
    pk.add_argument("id")
    pk.add_argument("--cenas", help="só estas cenas, separadas por vírgula")
    pk.add_argument("--original", action="store_true", help="grava o demo original do repositório para comparar")
    pk.add_argument("--edicao", action="store_true", help="grava a identidade de edição com fotos de amostra (folha_edicao.jpg)")

    pagos = modulo("comandos_pagos")  # comandos das funções que não vêm em toda versão (sem o arquivo, nem aparecem)
    if pagos:
        pagos.registrar(sub)
    mo = sub.add_parser("miniatura-modelo", help="modelo de capa de um canal: mapeia as capas do(s) canal(is) de referência (motor_morph/nucleo/producao/miniatura_modelo.py)")
    mo.add_argument("--canal", required=True, help="nome do canal como está no projeto (campo canal)")
    mo.add_argument("--referencia", action="append", default=[], help="link do canal de referência (repita para mais de um); "
                    "sem ele, refaz com as referências guardadas no modelo")
    mo.add_argument("--n", type=int, default=40, help="quantos vídeos longos de cada referência olhar")

    a = ap.parse_args(argv)
    lic = modulo("licenca")  # versão paga com login: a linha de comando também pede a assinatura (o web abre a tela de conta)
    if lic and a.cmd not in ("web", "mcp"):
        lic.exigir_na_linha_de_comando()
    if pagos and (feito := pagos.rodar(a, executar)) is not None:
        return feito
    if a.cmd == "miniatura-modelo":
        from .nucleo.producao.miniatura_modelo import modelar
        m = modelar(a.canal, a.referencia, a.n)
        print(m["modelo"], "\n", m["limites"], "\n", m["arquivo"])
        return 0
    if a.cmd == "web":
        from .nucleo.servidor.web import main as web_main
        web_main(abrir=not a.sem_navegador)
        return 0
    if a.cmd == "pacote":
        from .nucleo.motion.pacotes import validar, validar_edicao
        if a.edicao:
            print(json.dumps(validar_edicao(a.id), ensure_ascii=False, indent=1))
            return 0
        rel = validar(a.id, a.cenas.split(",") if a.cenas else None, a.original)
        print(json.dumps(rel, ensure_ascii=False, indent=1))
        return 1 if rel.get("problemas") else 0
    if a.cmd == "mcp":
        from .nucleo.servidor.mcp import main as mcp_main
        return mcp_main()
    if a.cmd == "gpu":
        from .nucleo.gpu_ajuste import main as gpu_main
        return gpu_main(a.acao)
    if a.cmd == "vozes":
        listar_vozes()
        return 0
    if a.cmd == "estilos":
        for k, v in ESTILOS.items():
            print(f"{k:20} {v['nome']} — mídia {v['midia']}")
        return 0
    if a.cmd == "idiomas":
        from .nucleo.shorts.idiomas import versoes_longas
        versoes_longas(Projeto.abrir(a.projeto), [x.strip() for x in a.idiomas.split(",") if x.strip()] if a.idiomas else None, ETAPAS)
        return 0
    if a.cmd == "entregar":
        from .nucleo.util import registro_do_projeto
        p = Projeto.abrir(a.projeto)
        with registro_do_projeto(p.pasta):
            entregar_e_medir(p)
        return 0
    if a.cmd == "retomar":
        if a.so:
            from .nucleo.util import registro_do_projeto
            p = Projeto.abrir(a.projeto)
            with registro_do_projeto(p.pasta):  # o motivo fica no Ver log
                if a.so == "miniatura":  # auditoria 11/12: falhar de novo deixa a capa pendente, sem pintar o vídeo de "falhou"
                    _miniatura_por_ultimo(p, True)
                    _capa_que_faltava(p)
                else:
                    p.rodar(a.so, ETAPAS[a.so], forcar=True)
            return 0
        executar(Projeto.abrir(a.projeto), a.forcar, a.ate)
        return 0

    if a.roteiro:
        modo, texto = "roteiro", Path(a.roteiro).read_text(encoding="utf-8")
    elif a.ideia:
        modo, texto = "ideia", a.ideia
    else:
        modo, texto = "titulo", ""
    cpm = chars_por_minuto({"voz": a.voz, "voz_perfil": a.perfil_voz, "audio_importado": a.audio})  # velocidade medida da voz
    entrada = {"titulo": a.titulo, "modo": modo, "texto": texto, "estilo": a.estilo, "duracao_min": round(a.caracteres / cpm, 2) if a.caracteres else a.minutos,
               "chars_alvo": a.caracteres or int(a.minutos * cpm), "youtube_modo": "cc",
               "voz": a.voz, "voz_perfil": a.perfil_voz, "audio_importado": a.audio, "legenda": a.legenda,
               "musica": a.musica, "pesquisa": not a.sem_pesquisa, "cortar_silencios": not a.manter_pausas,
               "miniatura": not a.sem_miniatura, **({"canal": a.canal} if a.canal else {})}
    executar(Projeto.criar(entrada), ate=a.ate)
    return 0


if __name__ == "__main__":
    sys.exit(main())
