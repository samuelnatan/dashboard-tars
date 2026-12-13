"""Regras da importação do Motor MORPH (OCE-46). Usadas por importar.py e verificar.py.

Fonte: github.com/Suaviiiii/PANDORA-Studio, commit fixado abaixo. Uso privado e interno (D-01).
Só biblioteca padrão do Python.
"""
import re

COMMIT = "8ea525b62651d3cd618de88edeed20f969befdf6"
DESTINO = "engine/motor-morph"

# (prefixo ou caminho exato, motivo). Prefixo termina com "/".
EXCLUSOES = [
    ("pandora/web/vitrine/", "vitrine: demonstrações da versão paga"),
    ("motion_pacotes/_vitrine/", "vitrine: vídeos de demonstração da versão paga"),
    ("interface/src/telas/vozes/VitrinePro.jsx", "vitrine: tela da versão paga"),
    ("interface/src/telas/mapa/vitrineDados.js", "vitrine: dados da versão paga"),
    ("interface/src/estilo/vitrine.css", "vitrine: estilo da versão paga"),
    ("omnivoice_motor/", "OmniVoice excluído (D-03, spec)"),
    ("pandora/nucleo/voz/omnivoice/", "OmniVoice excluído (D-03, spec)"),
    ("instalador/requisitos_omnivoice.txt", "OmniVoice excluído (D-03, spec)"),
    ("pacotes/vozes-prontas.zip", "vozes prontas só servem à clonagem do OmniVoice (D-05)"),
    ("extensao/", "extensão de navegador bloqueada na 1.0 (D-07)"),
    ("docs/readme/", "imagens de divulgação da versão paga"),
    ("ATUALIZAR_PANDORA.bat", "atualizador por git fetch removido (D-08)"),
    ("pandora/web/nova/", "interface compilada (artefato de build, 2 MB); o Dashboard é a interface (D-18)"),
    ("interface/", "código-fonte da interface do motor: o Dashboard é a interface e a tela de voz/vitrine dela citava OmniVoice (D-18, OCE-59)"),
    ("docs/", "documentação do motor externo: cita o OmniVoice e a versão paga; a documentação do MORPH vive em docs/morph (OCE-59)"),
    ("README.md", "README do motor externo: cita o OmniVoice; ver engine/PROVENIENCIA.md (OCE-59)"),
    ("pandora/web/arquitetura/", "diagrama animado do motor externo: descreve o OmniVoice (OCE-59)"),
    ("pandora/estudios/voz/", "gaveta de estúdio de Voz: biblioteca de vozes clonadas e ajustes do OmniVoice (D-03, D-05, OCE-59)"),
]

# Binários: nunca entram no git (extensão) e qualquer arquivo que não decodifica como UTF-8.
EXT_BINARIAS = {
    ".mp4", ".webm", ".mov", ".mp3", ".wav", ".ogg", ".flac", ".png", ".jpg", ".jpeg", ".gif", ".webp",
    ".ico", ".ttf", ".otf", ".woff", ".woff2", ".zip", ".gz", ".tar", ".7z", ".exe", ".dll", ".pyd", ".so",
    ".onnx", ".pt", ".pth", ".safetensors", ".bin", ".ckpt", ".pdf", ".glb", ".gltf", ".hdr", ".exr",
}

# Intactos (aviso legal): bytes idênticos à fonte, sem renomear nem trocar fim de linha.
def intacto(caminho: str) -> bool:
    nome = caminho.rsplit("/", 1)[-1].upper()
    return (caminho in ("LICENSE.md", "LICENCAS.md") or caminho.startswith("licencas/")
            or nome.startswith(("LICENSE", "LICENCA", "NOTICE", "COPYING")))

# Linhas de cabeçalho legal em cada arquivo: ficam como estão (crédito ao criador).
CABECALHO = re.compile(r"^\s*(#|//|/\*|\*|<!--)?\s*(PANDORA \(versão gratuita\)|SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito)")

def excluido(caminho: str):
    for pre, motivo in EXCLUSOES:
        if caminho == pre or (pre.endswith("/") and caminho.startswith(pre)):
            return motivo
    return None

# Renomeação de marca. Ordem importa.
URL_ORIGEM = re.compile(r"https?://[^\s\"'`)<>\]]*(?:Suaviiiii|SidSuavi)[^\s\"'`)<>\]]*", re.I)
NOME_CRIADOR = re.compile(r"\b(?:Suaviiiii|SidSuavi|Suavi)\b")

def _marca(m, caminho=False):
    """Escolhe a forma da marca. Perto de hífen, barra, sublinhado, letra ou ponto-e-extensão, usa a forma de identificador
    (sem espaço): cabeçalhos HTTP, caminhos, nomes de arquivo e variáveis não podem ter espaço."""
    t = m.group(0)
    s = m.string
    prox = s[m.end():m.end() + 1]
    prox2 = s[m.end() + 1:m.end() + 2]
    ant = s[m.start() - 1:m.start()] if m.start() else ""
    cola_dir = prox.isalnum() or prox in "_-/\\" or (prox == "." and prox2.isalpha())
    cola_esq = ant.isalnum() or ant in "_-/\\"
    ident = cola_dir or cola_esq or caminho
    if t.isupper():
        return "MOTOR_MORPH" if ident else "MOTOR MORPH"
    if t == "Pandora":
        return ("MotorMorph" if (prox.isalnum() or ant.isalnum()) else "Motor_MORPH") if ident else "Motor MORPH"
    # minúscula
    if prox.isupper():
        return "motorMorph"
    return "motor_morph"

MARCA = re.compile(r"pandora", re.I)

def renomear_texto(txt: str, caminho: str = "") -> str:
    out = []
    for linha in txt.split("\n"):
        if CABECALHO.match(linha):
            out.append(linha)
            continue
        linha = URL_ORIGEM.sub("https://origem.invalid/", linha)
        linha = NOME_CRIADOR.sub("criador original", linha)
        linha = MARCA.sub(lambda m: _marca(m), linha)
        out.append(linha)
    return "\n".join(out)

def renomear_caminho(caminho: str) -> str:
    return "/".join(MARCA.sub(lambda m: _marca(m, True), parte) for parte in caminho.split("/"))

# Normalização para a verificação: tudo que a renomeação troca vira um marcador, e o fim de linha é LF.
_NORM = re.compile(r"pandora|motor[ _-]?morph|criador original|https://origem\.invalid/|Suaviiiii|SidSuavi|Suavi", re.I)

def normalizar(txt: str) -> str:
    txt = txt.replace("\r\n", "\n")
    out = []
    for linha in txt.split("\n"):
        out.append(linha if CABECALHO.match(linha) else _NORM.sub("@@", re.sub(r"https?://[^\s\"'`)<>\]]*(?:Suaviiiii|SidSuavi)[^\s\"'`)<>\]]*", "@@", linha, flags=re.I)))
    return "\n".join(out)

GITIGNORE_EXTRA = """
# --- Bloco do dashboard-tars (OCE-46): nada binário, modelo, chave ou dado de uso entra no git ---
*.mp4
*.webm
*.mov
*.wav
*.mp3
*.png
*.jpg
*.jpeg
*.ttf
*.woff
*.woff2
*.onnx
*.pt
*.pth
*.safetensors
*.zip
node_modules/
.env
.env.*
**/gsap*.js
motion_pacotes/_vendor/gsap/
"""
