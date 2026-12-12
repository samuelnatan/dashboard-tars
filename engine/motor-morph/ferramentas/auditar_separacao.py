# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Auditoria da separação: prova que esta pasta (a versão gratuita do MOTOR MORPH) não traz, não importa e não consegue ligar
nenhuma função da versão Pro. Só lê: nada na pasta é alterado. Uso, na raiz do programa:

    python ferramentas/auditar_separacao.py                  # tudo (abre o servidor numa porta livre e fecha)
    python ferramentas/auditar_separacao.py --sem-servidor   # só as conferências de arquivo (não precisa instalar nada)
    python ferramentas/auditar_separacao.py --pasta <outra pasta> --json

Sai com código 1 se alguma conferência falhar. O teste testes/test_separacao.py roda estas mesmas conferências.
O passo a passo, com o que cada conferência prova, está em docs/SEPARACAO.md."""
import ast
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

# arquivos e pastas das funções da versão Pro: nenhum pode existir aqui
PAGOS = (
    # etapas e comandos só da versão Pro
    "motor_morph/nucleo/etapas_pagas.py", "motor_morph/nucleo/comandos_pagos.py", "motor_morph/nucleo/motores_pessoais.py",
    # Shorts, Cortes, personagem e Blocos 3D
    "motor_morph/nucleo/shorts/capricho.py", "motor_morph/nucleo/shorts/kit.py", "motor_morph/nucleo/shorts/modo3.py",
    "motor_morph/nucleo/shorts/idiomas_short.py", "motor_morph/nucleo/shorts/cortes.py", "motor_morph/nucleo/shorts/shorts_recorte.py",
    "motor_morph/nucleo/shorts/personagem.py", "motor_morph/nucleo/shorts/blocos3d.py", "motor_morph/estudios/shorts",
    "gpu/cortes_gpu.py", "gpu/shorts_recorte_gpu.py", "gpu/personagem_gpu.py", "gpu/pandorinha_gpu.py",
    # Mímico
    "motor_morph/nucleo/mimico/estudo.py", "motor_morph/nucleo/mimico/fontes_web.py", "motor_morph/nucleo/mimico/mimico_dna.py",
    "motor_morph/nucleo/mimico/mimico_md.py", "motor_morph/nucleo/servidor/rotas_mimico.py", "motor_morph/estudios/mimico",
    "gpu/mimico_gpu.py", "gpu/mimico_lado_gpu.py",
    # conta por assinatura e passe
    "motor_morph/nucleo/licenca", "motor_morph/nucleo/servidor/rotas_conta.py", "motor_morph/web/conta.html",
    # telas pagas e as interfaces de antes (traziam telas pagas por dentro)
    "interface/src/telas/shorts", "interface/src/telas/mimico", "interface/src/telas/conta", "motor_morph/web/estudio",
    "motor_morph/web/index.html",
    # guias das funções pagas
    "guias/cortes", "guias/mimico", "guias/roteiro/mimico",
)
# pastas em que só pode existir o que está na lista (o resto seria função nova da versão Pro que escapou)
SO_ISTO = {"motor_morph/estudios": {"__init__.py", "longo", "voz"},  # gavetas: o servidor liga toda pasta que achar aqui
           "motor_morph/nucleo/shorts": {"__init__.py", "idiomas.py"},  # idiomas.py é a tradução do vídeo longo
           "motor_morph/nucleo/mimico": {"__init__.py"},
           "motores": {"palito-historia"}}  # vídeo 100% animado: só o História de palito; os outros motores são da versão Pro
# textos que só as telas pagas e a interface de antes carregam: não podem estar na interface já montada
NA_TELA = ('"/api/shorts', '"/api/conta', '"/api/licenca', "/chat#")
FORA = ["shorts", "cortes", "mimico", "conta"]
# impressão digital da licença do MOTOR MORPH Gratuito (ferramentas/licencas/MOTOR MORPH-GRATUITO.md, quebra de linha LF)
SHA_LICENCA = "15ccb4fd0758610e2aed9b223805e2ec468b30aa7676559fe31c8b82fcada054"


def arquivos_pagos(pasta: Path) -> list[str]:
    falhas = [f"existe: {p}" for p in PAGOS if (pasta / p).exists()]
    for rel, pode in SO_ISTO.items():
        if (pasta / rel).is_dir():
            falhas += [f"sobra em {rel}: {x.name}" for x in sorted((pasta / rel).iterdir()) if x.name not in pode and x.name != "__pycache__"]
    return falhas


def _existe(pasta: Path, partes: list[str]) -> bool:
    alvo = pasta.joinpath(*partes)
    return alvo.with_suffix(".py").is_file() or alvo.is_dir()


def imports_soltos(pasta: Path) -> list[str]:
    """Todo import de módulo do próprio programa tem de apontar para um arquivo que existe nesta pasta: um import de função
    paga apontaria para um arquivo que não veio."""
    falhas = []
    for f in sorted((pasta / "motor_morph").rglob("*.py")):
        rel = f.relative_to(pasta)
        pacote = list(rel.parent.parts)
        for no in ast.walk(ast.parse(f.read_text(encoding="utf-8-sig"))):
            if isinstance(no, ast.Import):
                alvos = [(a.name.split("."), []) for a in no.names if a.name.split(".")[0] == "motor_morph"]
            elif isinstance(no, ast.ImportFrom) and (no.level or (no.module or "").split(".")[0] == "motor_morph"):
                base = pacote[:len(pacote) - no.level + 1] if no.level else []
                alvos = [(base + (no.module.split(".") if no.module else []), [a.name for a in no.names])]
            else:
                continue
            for partes, nomes in alvos:
                if not _existe(pasta, partes):
                    falhas.append(f"{rel.as_posix()}:{no.lineno}: importa {'.'.join(partes)}, que não existe aqui")
                    continue
                inicio = pasta.joinpath(*partes) / "__init__.py"
                if inicio.is_file():  # "from pacote import nome": o nome é um arquivo do pacote ou algo escrito no __init__
                    texto = inicio.read_text(encoding="utf-8-sig")
                    falhas += [f"{rel.as_posix()}:{no.lineno}: importa {'.'.join(partes)}.{n}, que não existe aqui" for n in nomes
                               if n != "*" and not _existe(pasta, partes + [n]) and not re.search(rf"\b{re.escape(n)}\b", texto)]
    return falhas


def interface_montada(pasta: Path) -> list[str]:
    nova = pasta / "motor_morph" / "web" / "nova"
    if not (nova / "index.html").is_file():
        return ["a interface montada (motor_morph/web/nova) não está na pasta"]
    js = "\n".join(f.read_text(encoding="utf-8", errors="ignore") for f in nova.rglob("*.js"))
    return [f"a interface montada traz {t!r}" for t in NA_TELA if t in js]


def chaves(pasta: Path) -> list[str]:
    """O arquivo de cortes diz o que fica fora; a separação não depende dele (ver a prova ao vivo), mas ele tem de estar certo."""
    try:
        fora = json.loads((pasta / "beta_cortes.json").read_text(encoding="utf-8")).get("fora") or []
    except (OSError, ValueError):
        return ["beta_cortes.json não existe ou não abre"]
    falhas = [f"beta_cortes.json não lista {k!r} como fora" for k in FORA if k not in fora]
    env = pasta / "interface" / ".env.production"
    if not (env.is_file() and "VITE_SO_NOVA=1" in env.read_text(encoding="utf-8")):
        falhas.append("interface/.env.production sem VITE_SO_NOVA=1 (a interface seria montada com a tela de antes)")
    return falhas


def dependencias(pasta: Path) -> list[str]:
    """Nenhuma dependência pode vir de pasta local, de repositório particular ou de endereço fora das lojas públicas."""
    falhas = []
    for f in [*pasta.glob("requirements*.txt"), *(pasta / "instalador").glob("requisitos*.txt")]:
        falhas += [f"{f.name}: {l.strip()}" for l in f.read_text(encoding="utf-8-sig").splitlines()
                   if re.search(r"git\+|file:|^\s*-e\s|^\s*[./\\]", l)]
    for f in (pasta / "interface" / "package.json", pasta / "motor_html" / "package.json"):
        if f.is_file():
            d = json.loads(f.read_text(encoding="utf-8"))
            falhas += [f"{f.parent.name}/package.json: {k} = {v}" for grupo in ("dependencies", "devDependencies")
                       for k, v in (d.get(grupo) or {}).items() if re.search(r"file:|git|link:|workspace:|https?:", str(v))]
    return falhas


def licenca(pasta: Path) -> list[str]:
    f = pasta / "LICENSE.md"
    if not f.is_file():
        return ["falta o arquivo LICENSE.md (a licença)"]
    igual = hashlib.sha256(f.read_bytes().replace(b"\r\n", b"\n")).hexdigest() == SHA_LICENCA
    return [] if igual else ["o LICENSE.md não é o texto da licença do MOTOR MORPH Gratuito (foi alterado)"]


def historico(pasta: Path) -> list[str]:
    """O histórico do git não pode guardar arquivo pago de versões antigas."""
    if not (pasta / ".git").exists():
        return []
    r = subprocess.run(["git", "log", "--all", "--name-only", "--pretty=format:"], cwd=pasta, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    if r.returncode:
        return []  # repositório ainda sem nenhuma gravação
    nomes = {n.strip().strip('"') for n in r.stdout.splitlines() if n.strip()}
    return sorted(f"no histórico do git: {n}" for n in nomes if any(n == p or n.startswith(p + "/") for p in PAGOS))


# roda em outro processo (-I: nada do computador entra) com a pasta de dados num lugar temporário
AO_VIVO = r"""
import json, os, shutil, sys, tempfile, threading, urllib.error, urllib.request
raiz = sys.argv[1]
os.environ["MOTOR_MORPH_DADOS"] = tempfile.mkdtemp(prefix="motor_morph_auditoria_")
sys.path.insert(0, raiz)
os.chdir(raiz)
from http.server import ThreadingHTTPServer
from motor_morph.nucleo import config, credencial, gavetas, opcionais, projeto
from motor_morph.nucleo.servidor import web
r = {"modulos_pagos": sorted(k for k in opcionais.ONDE if opcionais.modulo(k)),
     "etapas_ou_comandos_pagos": [n for n in ("etapas_pagas", "comandos_pagos", "licenca") if opcionais.modulo(n)],
     "gavetas": sorted(g["id"] for g in gavetas.estudios())}
# vira a chave: faz de conta que alguém apagou a lista "fora" do beta_cortes.json, para todo o programa
de_verdade = config.cortes
ligado = lambda: {**de_verdade(), "fora": []}
for m in list(sys.modules.values()):
    if getattr(m, "cortes", None) is de_verdade:
        setattr(m, "cortes", ligado)
def recusa(entrada):
    try:
        projeto.so_o_que_a_versao_faz(entrada)
    except ValueError as e:
        return str(e)
    return None
r["recusa_9x16"] = recusa({"formato": "9:16"})
r["recusa_cortes"] = recusa({"formato": "16:9", "modo": "cortes"})
s = ThreadingHTTPServer(("127.0.0.1", 0), web.Handler)
web.PORTA = s.server_address[1]
threading.Thread(target=s.serve_forever, daemon=True).start()
def bater(caminho, corpo=None):
    dados = json.dumps(corpo).encode("utf-8") if corpo is not None else None
    ped = urllib.request.Request(f"http://127.0.0.1:{web.PORTA}{caminho}", data=dados,
                                 headers={"Content-Type": "application/json", **credencial.cabecalho()})  # a credencial desta instalação de teste
    try:
        with urllib.request.urlopen(ped, timeout=30) as resp:
            return [resp.status, resp.read(300).decode("utf-8", "replace")]
    except urllib.error.HTTPError as e:
        return [e.code, e.read(300).decode("utf-8", "replace")]
    except Exception as e:
        return [0, str(e)]
r["rotas"] = {c: bater(c) for c in ("/api/shorts", "/api/shorts/estilos", "/api/cortes", "/api/mimico", "/api/mimico/estudos",
                                    "/api/conta", "/api/licenca")}
r["rotas"]["POST /api/mimico/enviar"] = bater("/api/mimico/enviar", {"url": "https://exemplo.invalid/video"})
r["rotas"]["POST /api/gestao/cortes-legenda/x"] = bater("/api/gestao/cortes-legenda/x", {})
r["criar_short"] = bater("/api/projetos", {"titulo": "Auditoria da separação", "formato": "9:16", "caracteres": 900})
r["criar_cortes"] = bater("/api/projetos", {"titulo": "Auditoria da separação", "modo": "cortes"})
r["nova"] = bater("/nova")[0]
# controle: com a mesma credencial o vídeo longo responde e cria; sem isso um "não" das rotas pagas não provaria nada
r["lista_projetos"] = bater("/api/projetos")[0]
r["criar_longo"] = bater("/api/projetos", {"titulo": "Auditoria da separação", "formato": "16:9", "caracteres": 900})[0]
print(json.dumps(r, ensure_ascii=False))
sys.stdout.flush()
shutil.rmtree(os.environ["MOTOR_MORPH_DADOS"], ignore_errors=True)  # a instalação de teste (com a credencial dela) não fica no computador
os._exit(0)
"""


def ao_vivo(pasta: Path) -> list[str]:
    """Abre o programa de verdade, liga todas as áreas como se o beta_cortes.json tivesse sido editado e tenta usar o que é pago."""
    r = subprocess.run([sys.executable, "-I", "-B", "-c", AO_VIVO, str(pasta)], cwd=pasta, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=300)
    try:
        d = json.loads(r.stdout.strip().splitlines()[-1])
    except (IndexError, ValueError):
        return ["o programa não abriu para a prova ao vivo (instale primeiro, ou use --sem-servidor): " + (r.stderr or r.stdout)[-400:].strip()]
    falhas = [f"módulo pago que abriu: {m}" for m in d["modulos_pagos"] + d["etapas_ou_comandos_pagos"]]
    falhas += [f"gaveta que não é do vídeo longo: {g}" for g in d["gavetas"] if g not in ("longo", "voz")]
    falhas += [f"{nome} não foi recusado com a chave virada" for nome in ("recusa_9x16", "recusa_cortes") if not d[nome]]
    falhas += [f"rota paga respondeu {st}: {c}" for c, (st, _) in d["rotas"].items() if 200 <= st < 300 or st in (0, 401)]
    falhas += [f"controle: {nome} respondeu {d[nome]} (esperado {certo}); sem ele a prova não vale" for nome, certo in
               (("lista_projetos", 200), ("criar_longo", 201)) if d[nome] != certo]
    falhas += [f"{nome}: o servidor respondeu {d[nome][0]} em vez de recusar" for nome in ("criar_short", "criar_cortes")
               if d[nome][0] != 400 or "só vídeo longo" not in d[nome][1]]
    if d["nova"] != 200:
        falhas.append(f"a interface não abriu (/nova respondeu {d['nova']})")
    return falhas


CONFERENCIAS = (
    ("Nenhum arquivo de função paga na pasta", arquivos_pagos),
    ("Nenhum import aponta para arquivo que não veio", imports_soltos),
    ("A interface montada não traz tela paga", interface_montada),
    ("As chaves de corte estão no lugar", chaves),
    ("Nenhuma dependência particular", dependencias),
    ("LICENSE.md é o texto da licença, sem alteração", licenca),
    ("O histórico do git não guarda arquivo pago", historico),
    ("Ao vivo, com as chaves viradas: nada pago abre, cria ou responde", ao_vivo),
)


def conferir(pasta: Path, servidor: bool = True) -> list[tuple[str, list[str]]]:
    return [(nome, fn(pasta)) for nome, fn in CONFERENCIAS if servidor or fn is not ao_vivo]


def main() -> int:
    args = sys.argv[1:]
    pasta = Path(args[args.index("--pasta") + 1]).resolve() if "--pasta" in args else Path(__file__).resolve().parent.parent
    resultado = conferir(pasta, servidor="--sem-servidor" not in args)
    if "--json" in args:
        print(json.dumps({"pasta": str(pasta), "conferencias": [{"nome": n, "falhas": f} for n, f in resultado]}, ensure_ascii=False, indent=1))
    else:
        print(f"Auditoria da separação: {pasta}\n")
        for nome, falhas in resultado:
            print(("  OK     " if not falhas else "  FALHOU ") + nome)
            for f in falhas[:40]:
                print("           - " + f)
        ruins = sum(1 for _, f in resultado if f)
        print("\n" + ("Tudo certo: esta pasta é só a versão gratuita." if not ruins else f"{ruins} conferência(s) falharam."))
    return 1 if any(f for _, f in resultado) else 0


if __name__ == "__main__":
    sys.exit(main())
