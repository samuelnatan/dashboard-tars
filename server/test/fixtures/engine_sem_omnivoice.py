"""Prova, importando o Motor MORPH de verdade, que a voz local não existe e que a Fish nunca clona.
Uso: python -I engine_sem_omnivoice.py <raiz de engine/motor-morph>. Saída 0 = provado; 3 = dependência do motor ausente (teste pulado).
Sem rede: requests.post é trocado por um falso que registra o corpo."""
import importlib, json, os, sys, tempfile
from pathlib import Path

raiz = sys.argv[1]
os.environ["MOTOR_MORPH_DADOS"] = tempfile.mkdtemp(prefix="morph_sem_omnivoice_")
sys.path.insert(0, raiz)
try:
    import requests  # noqa: F401
    narracao = importlib.import_module("motor_morph.nucleo.voz.narracao")
except ModuleNotFoundError as e:
    if e.name and not e.name.startswith("motor_morph"):
        print("dependência ausente:", e.name); sys.exit(3)
    raise

resultado = {}
for modulo in ("motor_morph.nucleo.voz.omnivoice", "motor_morph.nucleo.voz.omnivoice.motor", "omnivoice_motor"):
    try:
        importlib.import_module(modulo); resultado[modulo] = "IMPORTOU"
    except ModuleNotFoundError:
        resultado[modulo] = "ausente"
assert all(v == "ausente" for v in resultado.values()), resultado

assert narracao.vozlab_ok() is False
assert narracao.vozlab_perfis() == []
try:
    narracao._voz_vozlab({}, "texto", Path("x.wav")); raise SystemExit("a voz local não deveria narrar")
except RuntimeError as e:
    assert "VOZ_LOCAL_REMOVIDA" in str(e), e
assert not hasattr(narracao, "pedido_omnivoice") and not hasattr(narracao, "_omnivoice_gerar")

# Fish: sem reference_id registrado não há chamada; com ele o corpo leva reference_id e nenhuma amostra de voz.
chamadas = []
class Resp:
    status_code = 200; content = b"RIFFfalso"; text = ""
def post(url, data=None, **k):
    chamadas.append(data); return Resp()
narracao.requests.post = post
narracao.cfg = lambda: {"fish_chave": "chave-de-teste", "fish_modelo": "s2.1-pro-free", "fish_ate": ""}
narracao.run_ffmpeg = lambda *a, **k: None
try:
    narracao._fish_gerar("Olá", Path(tempfile.gettempdir()) / "f.wav", None, {})
    raise SystemExit("Fish sem voz registrada não deveria chamar a API")
except narracao.VozIndisponivel as e:
    assert str(e).startswith("FISH_SEM_VOZ"), e
assert chamadas == [], "nenhuma chamada paga sem voz registrada"
narracao._fish_gerar("Olá", Path(tempfile.gettempdir()) / "f.wav", None, {"fish_voz": "1a975db6f1be40f4bed2bcc5e495301d"})
assert len(chamadas) == 1 and b"reference_id" in chamadas[0] and b"references" not in chamadas[0], "a Fish deve receber só o reference_id"
print(json.dumps({"ok": True, "imports": resultado}))
