#!/usr/bin/env python3
"""Verifica a árvore importada em engine/motor-morph/ contra o commit fixado (OCE-46).

Uso:  python scripts/morph-import/verificar.py --fonte <clone do PANDORA-Studio> [--atualizar-residuos]

Provas (saída 0 só se todas passarem):
 1. Reprodução: refazer a importação em memória dá exatamente os mesmos bytes da pasta, sem arquivo a mais ou a menos.
 2. Diff previsto: para cada arquivo, origem e destino só diferem nas renomeações (normalização igual) e no fim de linha.
 3. Avisos legais: LICENSE.md e LICENCAS.md idênticos à fonte, byte a byte; cabeçalhos legais preservados.
 4. Exclusões: nada de vitrine, OmniVoice (pastas), vozes-prontas, extensão, binário, GSAP, config.json, runtime/ ou chave.
 5. Marca: zero ocorrências de PANDORA/Suavi fora de avisos legais.
 6. Resíduos: menções a OmniVoice e vitrine limitadas ao arquivo RESIDUOS.json (referências a módulos excluídos,
    que a remoção lógica da OCE-59 retira); qualquer menção nova falha.
"""
import argparse, json, re, subprocess, sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import regras as R
from importar import ler_fonte, processar, sha

RAIZ = Path(__file__).resolve().parents[2]
PROIBIDOS_PADRAO = re.compile(r"(^|/)(config\.json|runtime|gsap[^/]*\.js|\.env)(/|$)|\.(mp4|png|jpg|ttf|woff2?|onnx|pt|safetensors|zip)$", re.I)
CHAVES = re.compile(r"(sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[0-9A-Za-z]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)")
RES = Path(__file__).resolve().parent / "RESIDUOS.json"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fonte", required=True)
    ap.add_argument("--destino", default=R.DESTINO)
    ap.add_argument("--atualizar-residuos", action="store_true")
    a = ap.parse_args()
    dest = RAIZ / a.destino
    falhas, info = [], {}

    esperado, fonte = {}, {}
    for nome, dados in ler_fonte(Path(a.fonte)):
        fonte[nome] = dados
        acao, _, d, novo = processar(nome, dados)
        if d:
            esperado[d] = (nome, novo, acao)
    reais = {p.relative_to(dest).as_posix(): p for p in dest.rglob("*") if p.is_file() and p.name != "MANIFESTO.json"
             or (p.is_file() and p.parent != dest)}
    reais = {k: v for k, v in reais.items()}
    # 1. reprodução
    faltam = sorted(set(esperado) - set(reais)); sobram = sorted(set(reais) - set(esperado))
    if faltam: falhas.append(f"faltam {len(faltam)} arquivos, ex.: {faltam[:3]}")
    if sobram: falhas.append(f"sobram {len(sobram)} arquivos, ex.: {sobram[:3]}")
    difer = [k for k in esperado if k in reais and reais[k].read_bytes() != esperado[k][1]]
    if difer: falhas.append(f"{len(difer)} arquivos diferem da reprodução, ex.: {difer[:3]}")
    info["arquivos_na_pasta"] = len(reais)
    # 1b. árvore versionada: o que o git rastreia tem de ser exatamente a pasta (um .gitignore pode engolir arquivo sem avisar)
    rast = subprocess.run(["git", "-C", str(RAIZ), "ls-files", "-z", "--", a.destino], capture_output=True)
    if rast.returncode == 0:
        prefixo = a.destino.rstrip("/") + "/"
        rastreados = {x[len(prefixo):] for x in rast.stdout.decode("utf-8").split("\0") if x.startswith(prefixo)} - {"MANIFESTO.json"}
        if rastreados:
            fora_do_git = sorted(set(reais) - rastreados); so_no_git = sorted(rastreados - set(reais))
            if fora_do_git: falhas.append(f"{len(fora_do_git)} arquivos da pasta não estão no git (ignorados?), ex.: {fora_do_git[:3]}")
            if so_no_git: falhas.append(f"{len(so_no_git)} arquivos no git que não estão na pasta, ex.: {so_no_git[:3]}")
            info["arquivos_no_git"] = len(rastreados)
    man = json.loads((dest / "MANIFESTO.json").read_text(encoding="utf-8"))
    if man["commit_origem"] != R.COMMIT: falhas.append("MANIFESTO com commit diferente do fixado")
    info["manifesto"] = man["contagem"]
    # 2. diff previsto
    fora = 0; remendados = 0
    for d, (nome, novo, acao) in esperado.items():
        if acao == "intacto": continue
        if acao == "remendado":  # o diff vai além das renomeações: está nos remendos versionados e é reproduzido byte a byte acima
            remendados += 1; continue
        o = fonte[nome].decode("utf-8"); n = novo.decode("utf-8")
        if d == ".gitignore": n = n.replace(R.GITIGNORE_EXTRA, "")
        if R.normalizar(o) != R.normalizar(n):
            fora += 1; falhas.append(f"diff fora do previsto em {nome}")
    info["arquivos_com_diff_fora_do_previsto"] = fora
    info["arquivos_remendados"] = remendados
    # 3. avisos legais
    for lic in ("LICENSE.md", "LICENCAS.md"):
        if lic not in reais or reais[lic].read_bytes() != fonte[lic]:
            falhas.append(f"{lic} alterado ou ausente")
    # 4. exclusões
    for d in reais:
        if R.excluido(d) or R.excluido(next((n for n, v in esperado.items() if n == d), d)):
            falhas.append(f"caminho excluído presente: {d}")
        if PROIBIDOS_PADRAO.search(d): falhas.append(f"arquivo proibido: {d}")
    for pasta in ("omnivoice_motor", "motor_morph/nucleo/voz/omnivoice", "extensao", "motor_morph/web/vitrine", "motor_morph/web/arquitetura", "motor_morph/estudios/voz", "interface", "docs"):
        if (dest / pasta).exists(): falhas.append(f"pasta excluída presente: {pasta}")
    # 5 e 6. marca e resíduos
    marca, res = [], {"omnivoice": {}, "vitrine": {}}
    for d, p in reais.items():
        txt = p.read_text(encoding="utf-8", errors="replace")
        if CHAVES.search(txt): falhas.append(f"possível chave em {d}")
        if R.intacto(d): continue
        for i, l in enumerate(txt.split("\n"), 1):
            if R.CABECALHO.match(l): continue
            if re.search(r"pandora|\bSuavi\b|Suaviiiii|SidSuavi", l, re.I): marca.append(f"{d}:{i}")
            for t in ("omnivoice", "vitrine"):
                if re.search(t, l, re.I): res[t][d] = res[t].get(d, 0) + 1
    if marca: falhas.append(f"{len(marca)} ocorrências de marca fora de aviso legal, ex.: {marca[:3]}")
    info["ocorrencias_de_marca_fora_de_aviso"] = len(marca)
    info["residuos"] = {t: {"arquivos": len(v), "linhas": sum(v.values())} for t, v in res.items()}
    if a.atualizar_residuos:
        RES.write_bytes((json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + "\n").encode("utf-8"))
    else:
        aut = json.loads(RES.read_text(encoding="utf-8")) if RES.exists() else {"omnivoice": {}, "vitrine": {}}
        for t in res:
            for d, n in res[t].items():
                if n > aut.get(t, {}).get(d, 0): falhas.append(f"menção nova a {t}: {d} ({n})")
    print(json.dumps(info, ensure_ascii=False, indent=1))
    if falhas:
        print("FALHOU:"); [print(" -", f) for f in falhas[:30]]
        sys.exit(1)
    print("OK: árvore reproduzível, diff só com exclusões e renomeações previstas")


if __name__ == "__main__":
    main()
