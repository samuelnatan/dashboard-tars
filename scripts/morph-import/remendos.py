"""Camada de remendos do Motor MORPH (OCE-59): o que a importação muda DEPOIS de renomear a marca.

Cada remendo é uma troca exata e versionada (nada de editar a árvore à mão). Se o texto de origem não bater, a importação
para: um remendo que não casa é um remendo que ficou velho.

Objetivo: tirar o OmniVoice e a vitrine paga da lógica do motor sem quebrar o resto:
  - GET /api/estado deixa de depender do OmniVoice;
  - a voz local (clonagem) some; a Fish Audio usa só uma voz já registrada na conta (reference_id), nunca clona;
  - POST /api/projetos não inicia a produção sozinho (só com "iniciar": true);
  - rotas /api/vozlab/**, vitrine paga e instalador de voz saem.

Operações:  ("sub", antigo, novo)            troca um trecho que ocorre exatamente uma vez
            ("todos", antigo, novo, n)       troca um trecho que ocorre exatamente n vezes
            ("regiao", inicio, fim, novo)    troca de `inicio` até (sem incluir) `fim`; ambos ocorrem uma vez
Só biblioteca padrão do Python.
"""

NAO_FAZ_PARTE = "a voz local (clonagem) não faz parte do Motor MORPH (D-03)"

_VOZ_FALTA = (
    '"""Sem voz local: a narração vem de uma voz de conta (Fish Audio com reference_id, Google, ElevenLabs, Gemini, Edge)\n'
    'ou de uma locução importada. Nunca clona e nunca troca a voz oficial do canal."""\n'
)

NARRACAO = [
    ("sub", "narração pelo VozLab (OmniVoice/Voicebox local) com Edge TTS de reserva.", "narração por voz de conta (Fish Audio, Google, ElevenLabs, Gemini, Edge) ou locução importada."),
    ("regiao", "def vozlab_ok() -> bool:", "def _vozlab_aberto() -> bool:",
     'def vozlab_ok() -> bool:\n    """Não há voz local no Motor MORPH (D-03): sempre falso."""\n    return False\n\n\n'),
    ("regiao", "def vozlab_perfis() -> list[dict]:", "def _vozlab_gerar(",
     'def vozlab_perfis() -> list[dict]:\n    return []  # sem biblioteca de vozes clonadas (D-03, D-05)\n\n\n'),
    ("regiao", "# ---------- OmniVoice (pelo VozLab) ----------", "LIMITE_PEDIDO = 45_000",
     "# ---------- Voz local removida (D-03) ----------\n\n"
     "def voz_usada(perfil: str | None, vc: dict | None) -> dict:\n"
     '    """A voz que foi de fato ao provedor, para o histórico e as telas (nunca uma voz trocada em silêncio)."""\n'
     "    vc = vc or {}\n"
     "    vid = vc.get(\"voz_id\") or perfil\n"
     "    return {\"perfil\": vid, \"voz_nome\": vid}\n\n\n"
     "# pausas por tamanho de texto (usadas pelos provedores de nuvem)\n"
     "PAUSAS = {\"curtas\": {\"pause_oracao_ms\": 90, \"pause_frase_ms\": 180, \"pause_paragrafo_ms\": 450}, \"padrao\": {},\n"
     "          \"longas\": {\"pause_oracao_ms\": 160, \"pause_frase_ms\": 350, \"pause_paragrafo_ms\": 900}, \"modelo\": None}\n\n\n"),
    # Fish Audio: só voz já registrada na conta (reference_id). Clonar a partir de uma amostra local não é permitido.
    ("sub", '    """Narra na Fish Audio com a voz escolhida na tela de Voz (a mesma amostra da clonagem local)."""\n    from .omnivoice import painel\n',
     '    """Narra na Fish Audio com uma voz JÁ registrada na conta (reference_id). Nunca envia amostra: não clona voz."""\n'),
    ("sub", '''    try:
        ref, ref_txt = painel._resolver_voz(pedido_omnivoice("", perfil, vc))
    except ValueError as e:
        raise VozIndisponivel(f"FISH_SEM_VOZ: {e}")
    corpo = {"text": texto, "references": [{"audio": Path(ref).read_bytes(), "text": ref_txt or ""}], "format": "wav",
             "latency": "normal", "normalize": True, "chunk_length": 300}
''', '''    referencia = str(vc.get("fish_voz") or c.get("fish_voz") or "").strip()
    if not referencia:
        raise VozIndisponivel("FISH_SEM_VOZ: nenhuma voz da conta Fish Audio foi escolhida para este canal. "
                              "Escolha a voz oficial do canal (reference_id); o Motor MORPH não clona nem troca a voz sozinho.")
    corpo = {"text": texto, "reference_id": referencia, "format": "wav",
             "latency": "normal", "normalize": True, "chunk_length": 300}
'''),
    ("regiao", "def _voz_vozlab(e, fala, bruto) -> dict:", "def _voz_fish(e, fala, bruto)",
     "def _voz_vozlab(e, fala, bruto) -> dict:\n"
     f"    raise RuntimeError(\"VOZ_LOCAL_REMOVIDA: {NAO_FAZ_PARTE}. Escolha Fish Audio, Google, ElevenLabs, Gemini ou importe a locução.\")\n\n\n"),
    ("sub", 'motor = e.get("voz") or cfg().get("voz_motor") or "vozlab"  # o projeto escolhe; sem escolha, o padrão das Configurações',
     'motor = e.get("voz") or cfg().get("voz_motor") or "vozlab"  # o projeto escolhe; sem escolha, falha clara (nunca uma voz qualquer)'),
    ("regiao", "def listar_vozes() -> None:", "\x00fim\x00",
     "def listar_vozes() -> None:\n    print(\"Sem biblioteca de voz local no Motor MORPH: use as vozes da conta (Fish Audio, Google, ElevenLabs, Gemini).\")\n"),
]

WEB = [
    ("sub", '''    """Pausa no meio da voz: o modelo do OmniVoice ficaria na placa (~2 GB). Só descarrega com a placa livre (ninguém
    mais usando); o motor é o mesmo para todos os chats."""
    from ..voz.omnivoice import motor
    from ..util import TRAVA_GPU
    try:
        if not TRAVA_GPU.exists() and motor.status().get("model_loaded"):
            motor.controle("unload")
    except Exception:
        pass  # motor desligado: nada a soltar
''', '''    """Sem voz local no Motor MORPH: não há modelo de voz para descarregar da placa."""
    return None
'''),
    ("sub", 'raise ValueError("Ajustes do OmniVoice inválidos.")', 'raise ValueError("Ajustes de voz inválidos.")'),
    ("regiao", "VOZLAB_PERMITIDO = (", "AUDIO_OK = (", "VOZLAB_PERMITIDO = ()  # sem rotas de voz local (D-03)\n"),
    ("regiao", "def _usar_narracao(pasta: Path, d: dict) -> dict:", "def _importar_audio(",
     'def _usar_narracao(pasta: Path, d: dict) -> dict:\n    raise ValueError("Narração gerada pela voz local não existe no Motor MORPH: importe a locução (WAV, MP3, FLAC, OGG, M4A ou AAC).")\n\n\n'),
    ("sub", '''            from ..voz.omnivoice import motor
            st = motor.status()
            return {"ok": motor.instalado(), "msg": f"OmniVoice interno: {'ligado' if st['status'] == 'online' else 'pronto (liga ao gerar)'}"
                    if motor.instalado() else st["message"]}
''', '''            return {"ok": False, "msg": "Sem voz local no Motor MORPH: use uma voz por API ou importe a locução."}
'''),
    ("regiao", "    def _vozlab(self, metodo: str, resto: list[str], corpo: bytes | None):", "    def _projeto(self, nome: str) -> Path:",
     "    def _vozlab(self, metodo: str, resto: list[str], corpo: bytes | None):\n"
     '        """As rotas da voz local foram removidas (D-03): a resposta é sempre 410."""\n'
     '        return self._erro("a voz local não faz parte do Motor MORPH", 410)\n\n'),
    ("sub", '    # demonstração das funções da versão Pro (vídeo e imagens) e o diagrama animado do programa: arquivos do próprio programa\n'
            '    ("vitrine/*/**", lambda h, p, u: h._arquivo(PROGRAMA / "motor_morph" / "web" / "vitrine", "/".join(p[1:]))),  # e vitrine/motores/\n', ''),
    ("sub", "# pacote-: vitrine dos pacotes de motion", "# pacote-: prévia dos pacotes de motion"),
    # POST /api/projetos não inicia a produção sozinho: só quando o chamador pede "iniciar": true
    ("sub", '    if d.get("iniciar", True):\n        _iniciar(p.pasta.name)', '    if d.get("iniciar", False):\n        _iniciar(p.pasta.name)'),
]

# o Python ou o texto muda; a marca de voz padrão dos projetos novos deixa de ser a voz local
WEB += [
    ("sub", 'if d["voz"] in ("edge", "fish", "elevenlabs", "google_tts", "gemini_tts") else "vozlab"',
     'if d["voz"] in ("edge", "fish", "elevenlabs", "google_tts", "gemini_tts") else ""'),
    ("sub", '"chars_alvo": 10000, "voz": "vozlab", "voz_perfil": None,', '"chars_alvo": 10000, "voz": "", "voz_perfil": None,'),
]

PEQUENOS = {
    "config.exemplo.json": [("sub", '"vozlab_motor": "omnivoice"', '"vozlab_motor": "desligado"')],
    "motor_morph/nucleo/config.py": [
        ("sub", '"vozlab_motor": "omnivoice",', '"vozlab_motor": "desligado",'),
        ("sub", '# "omnivoice" (leve, ~2 GB na GPU, clona a voz do perfil) ou "voicebox" (motor do perfil)', '# voz local removida (D-03)'),
        ("sub", '"voz_motor": "vozlab",', '"voz_motor": "",'),
        ("sub", 'projetos sem escolha: "vozlab" (OmniVoice na placa), "fish", "elevenlabs", "google_tts" ou "edge"',
         'projetos sem escolha: vazio (o projeto escolhe), "fish", "elevenlabs", "google_tts", "gemini_tts" ou "edge"'),
        ("sub", '"fish_chave": "",', '"fish_voz": "",                  # reference_id da voz oficial na conta Fish Audio (nunca clonada pelo programa)\n    "fish_chave": "",'),
    ],
    "motor_morph/nucleo/config_tela.py": [("sub", '"vozlab_motor": ("omnivoice", "voicebox")', '"vozlab_motor": ("desligado",)')],
    "motor_morph/nucleo/conserto.py": [
        ("sub", '    if placa_ok():\n        partes["o ambiente da voz"] = "runtime/venv_omnivoice/Scripts/python.exe"\n', "")],
    "motor_morph/nucleo/gpu_ajuste.py": [
        ("sub", ', "voz": RUNTIME / "venv_omnivoice" / "Scripts" / "python.exe"}', "}")],
    "motor_morph/nucleo/producao/blocos.py": [("sub", "O OmniVoice às vezes sai falando outra coisa", "A voz às vezes sai falando outra coisa")],
    "motor_morph/nucleo/servidor/rotas_chat.py": [
        ("sub", "(narrar texto, clonar vozes e ajustar o motor OmniVoice)", "(narrar texto com as vozes da conta e importar locução)"),
        ("sub", '''        from ..voz.omnivoice import vozes
        vz = [v for v in vozes.perfis() if tem(v["name"])]
    except Exception:  # biblioteca de vozes ausente: a busca segue sem ela
        vz = []''', '''        vz = []  # sem biblioteca de vozes locais (D-03)
    except Exception:
        vz = []'''),
    ],
    "motor_morph/nucleo/servidor/mcp.py": [
        ("sub", 'vs = _api("/api/vozlab/omnivoice/voices").get("voices") or []', 'vs = []  # sem biblioteca de vozes locais (D-03): as vozes são as da conta do provedor')],
    "motor_morph/nucleo/util.py": [
        ("sub", '"""HSA_OVERRIDE_GFX_VERSION da voz (OmniVoice): só na AMD;', '"""HSA_OVERRIDE_GFX_VERSION da placa: só na AMD;'),
        ("sub", "Falha da voz (OmniVoice ou revisor) por memória", "Falha da voz (ou revisor) por memória"),
        ("sub", "solta o OmniVoice parado e espera a VRAM voltar", "espera a VRAM voltar"),
        ("sub", '''    try:
        from .voz.omnivoice import motor
        if motor.status().get("model_loaded"):
            motor.controle("unload")
            log(f"  memória da placa ocupada ({script}): soltei o modelo de voz que estava parado")
    except Exception:
        pass  # motor desligado ou fora do ar: só espera
''', ""),
        ("sub", '''    try:
        from .voz.omnivoice import motor
        est = motor.gpu_estado().get("omnivoice") or {}
        if est.get("modelo_carregado") and not est.get("gerando"):
            motor.controle("unload")
            soltou = True
            log(f"  RAM curta: modelo de voz parado solto antes de abrir {script}")
    except Exception as e:  # motor desligado ou sem resposta: nada a soltar
        log(f"  RAM curta e o motor de voz não respondeu ({str(e)[:80]})")
''', ""),
    ],
    "motor_morph/nucleo/voz/idioma_fala.py": [("sub", "(narracao.pedido_omnivoice)", "(narracao.py)")],
    "motor_morph/nucleo/voz/tempos.py": [
        ("regiao", "def _soltar_voz() -> bool:", "def reconhecer(",
         'def _soltar_voz() -> bool:\n    """Sem motor de voz local (D-03): nada a soltar da placa antes do Whisper dos tempos."""\n    return False\n\n\n')],
    "gpu/mapa_obra_gpu.py": [("sub", "(VozLab/OmniVoice usando?)", "(outro programa usando?)")],
    "gpu/render_gpu.py": [("sub", "(VozLab/OmniVoice usando?)", "(outro programa usando?)")],
    "gpu/revisor_gpu.py": [("sub", "(texto longo do OmniVoice)", "(revisão da narração)")],
    "motor_morph/nucleo/motion/pacotes.py": [
        ("sub", 'VITRINE = PROGRAMA / "motion_pacotes" / "_vitrine"  # prévias leves que vêm com o programa (pasta "_": não é estilo)\n',
         'PREVIAS_LEVES = PROGRAMA / "motion_pacotes" / "_previas"  # prévias leves (pasta "_": não é estilo); sem demonstrações pagas\n'),
        ("sub", "p.get('vitrine', 'numero')", "p.get('cena_previa', 'numero')"),
        ("sub", "(ferramentas/previas_vitrine.py)", "(ferramentas/previas_leves.py)"),
        ("sub", "leve = VITRINE / ", "leve = PREVIAS_LEVES / "),
    ],
    "motor_morph/nucleo/motion/motion_estilos.py": [
        ("sub", "a vitrine é gravada na 1ª vez", "a prévia é gravada na 1ª vez"),
        ("sub", 'p.get("vitrine") or', 'p.get("cena_previa") or'),
        ("sub", "# vitrine de 5 s gravada pelo validador", "# prévia de 5 s gravada pelo validador"),
    ],
    "motor_morph/nucleo/motion/importar_estilo.py": [
        ("sub", 'if d.get("vitrine") and d["vitrine"] not in nomes:', 'if d.get("cena_previa") and d["cena_previa"] not in nomes:'),
        ("sub", "A cena de vitrine do pacote", "A cena de prévia do pacote"),
    ],
    "motor_morph/nucleo/motion/sugestao.py": [
        ("sub", "Quadro final da cena-vitrine", "Quadro final da cena de prévia"),
        ("sub", 'pacotes.pacote(pid).get("vitrine")) if pacotes.pacote(pid).get("vitrine") in nomes', 'pacotes.pacote(pid).get("cena_previa")) if pacotes.pacote(pid).get("cena_previa") in nomes'),
    ],
    "motores/palito-historia/motor.json": [
        ("sub", '  "imagem": "/vitrine/motores/palito-historia.jpg",\n  "video": "/vitrine/motores/palito-historia.mp4",\n', "")],
    # instalador: sem ambiente de voz, sem modelo de voz, sem vozes prontas
    "instalador/baixar_modelos.py": [
        ("sub", '      ("k2-fsa/OmniVoice", "c5fdb5ccb189668d56333f77ba2629f4cd7535f4", PESOS),                 # voz\n', "")],
    "instalador/instalar.ps1": [
        ("sub", '$PyVoz = Join-Path $RT "venv_omnivoice\\Scripts\\python.exe"\n', ""),
        ("sub", "(Test-Path $PyVoz)", "(Test-Path $PyGpu)"),
        ("regiao", '        if (-not $Leve) { $Ambientes += @{py = $PyVoz;', "        foreach ($v in $Ambientes) {", ""),
        ("regiao", '        if (Test-Path (Join-Path $Raiz "pacotes/vozes-prontas.zip")) {', '        if ($NomeAtalho -ne "MOTOR MORPH") {', ""),
        ("regiao", "        # o pydub, dentro do omnivoice,", "        # sonda de verdade:", ""),
        ("todos", "@($PyGpu, $PyVoz)", "@($PyGpu)", 2),
    ],
    "instalador/venv.ps1": [
        ("sub", "O MOTOR MORPH não usa o PyTorch nem o OmniVoice de fora:", "O MOTOR MORPH não usa o PyTorch de fora:"),
        ("regiao", "        $o = (& $c.Source -c \"import importlib.util as u; print('ok' if u.find_spec('omnivoice')", "    }\n    if ($achou) {", ""),
        ("sub", "nenhum PyTorch ou OmniVoice no Python do PC", "nenhum PyTorch no Python do PC"),
    ],
    "instalador/diagnosticar.ps1": [
        ("sub", 'voz = "venv_omnivoice\\Scripts\\python.exe"; ', ""),
        ("sub", '@("venv_omnivoice", (Join-Path $RT "venv_omnivoice")), ', ""),
        ("sub", '; voz = "venv_omnivoice\\Lib\\site-packages"', ""),
    ],
    "instalador/problemas_conhecidos.json": [
        ("sub", "(venv_gpu, venv_omnivoice ou .venv)", "(venv_gpu ou .venv)"),
        ("sub", "runtime\\\\venv_gpu ou runtime\\\\venv_omnivoice:", "runtime\\\\venv_gpu:"),
    ],
}

# arquivos pacote.json dos estilos de motion: o campo "vitrine" (cena usada na prévia) vira "cena_previa"
REGEX_GLOBAIS = [("motion_pacotes/", "pacote.json", '"vitrine":', '"cena_previa":')]

REMENDOS = {
    "motor_morph/nucleo/voz/narracao.py": NARRACAO,
    "motor_morph/nucleo/servidor/web.py": WEB,
    **PEQUENOS,
}


class RemendoVelho(Exception):
    pass


def _aplicar(caminho: str, texto: str, ops) -> str:
    for op in ops:
        tipo = op[0]
        if tipo == "sub":
            _, a, b = op
            if texto.count(a) != 1:
                raise RemendoVelho(f"{caminho}: trecho ocorre {texto.count(a)}x (esperado 1): {a[:70]!r}")
            texto = texto.replace(a, b)
        elif tipo == "todos":
            _, a, b, n = op
            if texto.count(a) != n:
                raise RemendoVelho(f"{caminho}: trecho ocorre {texto.count(a)}x (esperado {n}): {a[:70]!r}")
            texto = texto.replace(a, b)
        elif tipo == "regiao":
            _, ini, fim, novo = op
            if texto.count(ini) != 1:
                raise RemendoVelho(f"{caminho}: início da região ocorre {texto.count(ini)}x: {ini[:70]!r}")
            i = texto.index(ini)
            if fim == "\x00fim\x00":
                j = len(texto)
            else:
                if texto.count(fim) < 1:
                    raise RemendoVelho(f"{caminho}: fim da região não existe: {fim[:70]!r}")
                j = texto.index(fim, i + len(ini))
            texto = texto[:i] + novo + texto[j:]
        else:
            raise RemendoVelho(f"operação desconhecida: {tipo}")
    return texto


def remendar(caminho: str, texto: str):
    """Devolve (texto remendado, ids dos remendos aplicados ou None)."""
    ops = REMENDOS.get(caminho)
    marcou = None
    if ops:
        texto = _aplicar(caminho, texto, ops)
        marcou = len(ops)
    for pre, nome, a, b in REGEX_GLOBAIS:
        if caminho.startswith(pre) and caminho.endswith("/" + nome) and a in texto:
            texto = texto.replace(a, b)
            marcou = (marcou or 0) + 1
    return texto, marcou
