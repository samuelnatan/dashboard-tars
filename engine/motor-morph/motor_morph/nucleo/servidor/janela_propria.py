# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Janela própria do MOTOR MORPH, sem a barra de título do navegador (WebView2 do Windows, pelo pacote pywebview).

- A borda da janela é a do estúdio (cantos arredondados pelo Windows 11).
- Passar o mouse no topo mostra três botões: minimizar, maximizar e fechar. A faixa deles arrasta a janela.
- Fechar esconde a janela na bandeja do Windows (os ícones ao lado do relógio). Fechar de verdade é só pelo
  menu do ícone da bandeja. O servidor continua ligado, como antes: a produção não para.

`abrir(url)` devolve False quando não dá para usar a janela própria (pacote ou WebView2 ausentes, erro ao criar):
quem chamou abre a janela de antes (`abrir_janela`). Nada aqui é trabalho pesado: é só a moldura da página.
"""
from __future__ import annotations

import ctypes
import logging
import os
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
TITULO = "MOTOR MORPH"
_MARCA = RAIZ / "cache" / "janela_propria.hwnd"  # a janela aberta, para o segundo clique no atalho só trazê-la de volta
_registro = logging.getLogger("motor_morph.janela")
_janela = None
_estado = {"saindo": False, "bandeja": None, "avisou": False, "hwnd": 0}

# faixa retrátil no topo da página: aparece ao passar o mouse, arrasta a janela e traz os três botões
BARRA_JS = r"""
(() => {
  if (document.getElementById('motor_morph-janela-barra')) return;
  const estilo = document.createElement('style');
  estilo.textContent = `
    #motor_morph-janela-zona{position:fixed;top:0;left:0;right:0;height:7px;z-index:2147483646}
    #motor_morph-janela-barra{position:fixed;top:0;left:0;right:0;height:36px;z-index:2147483647;display:flex;justify-content:flex-end;
      align-items:center;gap:4px;padding:0 12px;transform:translateY(-100%);transition:transform .16s ease;cursor:grab;
      background:linear-gradient(rgba(24,14,42,.96),rgba(24,14,42,.78));border-bottom:1px solid rgba(240,185,85,.22);
      -webkit-user-select:none;user-select:none}
    #motor_morph-janela-barra.aberta{transform:none}
    #motor_morph-janela-barra button{all:unset;width:34px;height:26px;border-radius:8px;display:grid;place-items:center;cursor:pointer;color:#d9cdf0}
    #motor_morph-janela-barra button:hover{background:rgba(139,92,246,.35);color:#fff}
    #motor_morph-janela-barra button:focus-visible{outline:2px solid #f0b955}
    #motor_morph-janela-barra button.fechar:hover{background:#c0392b;color:#fff}
    #motor_morph-janela-barra svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round}
  `;
  document.head.appendChild(estilo);
  const zona = document.createElement('div'); zona.id = 'motor_morph-janela-zona';
  const barra = document.createElement('div'); barra.id = 'motor_morph-janela-barra';
  const botao = (classe, rotulo, desenho, acao) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = classe; b.title = rotulo; b.setAttribute('aria-label', rotulo);
    b.innerHTML = `<svg viewBox="0 0 14 14" aria-hidden="true">${desenho}</svg>`;
    b.addEventListener('mousedown', e => e.stopPropagation());
    b.addEventListener('click', () => window.pywebview && window.pywebview.api[acao]());
    barra.appendChild(b);
  };
  botao('minimizar', 'Minimizar', '<path d="M2 7h10"/>', 'minimizar');
  botao('maximizar', 'Maximizar ou voltar ao tamanho de antes', '<rect x="2.5" y="2.5" width="9" height="9" rx="1.5"/>', 'maximizar');
  botao('fechar', 'Fechar: o MOTOR MORPH continua na bandeja do Windows', '<path d="M3 3l8 8M11 3l-8 8"/>', 'fechar');
  let espera = 0;
  const abre = () => { clearTimeout(espera); barra.classList.add('aberta'); };
  const fecha = () => { clearTimeout(espera); espera = setTimeout(() => barra.classList.remove('aberta'), 450); };
  zona.addEventListener('mouseenter', abre); barra.addEventListener('mouseenter', abre);
  zona.addEventListener('mouseleave', fecha); barra.addEventListener('mouseleave', fecha);
  barra.addEventListener('focusin', abre); barra.addEventListener('focusout', fecha);  // pelo teclado (Tab) a faixa também aparece
  barra.addEventListener('mousedown', e => { if (e.button === 0 && window.pywebview) window.pywebview.api.arrastar(); });
  barra.addEventListener('dblclick', () => window.pywebview && window.pywebview.api.maximizar());
  document.body.append(zona, barra);
})();
"""


def _na_interface(funcao):
    """Roda na linha (thread) da janela: é onde o Windows aceita mexer nela."""
    from System import Action  # do pythonnet, que o pywebview já carregou
    forma = _janela.native
    if forma.InvokeRequired:
        forma.Invoke(Action(funcao))
    else:
        funcao()


def minimizar() -> None:
    _janela.minimize()


def maximizar() -> None:
    (_janela.restore if ctypes.windll.user32.IsZoomed(_estado["hwnd"]) else _janela.maximize)()


def fechar() -> None:
    """O botão de fechar não encerra: esconde a janela, que continua na bandeja do Windows."""
    _janela.hide()
    bandeja = _estado["bandeja"]
    if bandeja is not None and not _estado["avisou"]:
        _estado["avisou"] = True
        from System.Windows.Forms import ToolTipIcon
        sem_icone = getattr(ToolTipIcon, "None")
        _na_interface(lambda: bandeja.ShowBalloonTip(4000, TITULO, "O MOTOR MORPH continua aberto aqui na bandeja. "
                                                     "Clique no ícone para voltar; para fechar de vez, use o botão direito.", sem_icone))


def arrastar() -> None:
    """Arrasta a janela pela faixa do topo: entrega ao Windows como se fosse a barra de título."""
    def puxar():
        ctypes.windll.user32.ReleaseCapture()
        ctypes.windll.user32.SendMessageW(_estado["hwnd"], 0x00A1, 2, 0)  # WM_NCLBUTTONDOWN em HTCAPTION
    _na_interface(puxar)


def _mostrar() -> None:
    _janela.show()
    u = ctypes.windll.user32
    if u.IsIconic(_estado["hwnd"]):
        u.ShowWindow(_estado["hwnd"], 9)  # estava minimizada: restaura
    u.SetForegroundWindow(_estado["hwnd"])


def _sair() -> None:
    _estado["saindo"] = True
    bandeja = _estado["bandeja"]
    if bandeja is not None:
        bandeja.Visible = False
        bandeja.Dispose()
    _janela.destroy()


def _ao_fechar():
    """Alt+F4 e o fechar do Windows também mandam para a bandeja; só o menu da bandeja encerra."""
    # 0x2000 = o Windows está desligando ou reiniciando: segurar a janela aqui travaria o desligar do computador
    if _estado["saindo"] or ctypes.windll.user32.GetSystemMetrics(0x2000):
        _MARCA.unlink(missing_ok=True)
        return True
    fechar()
    return False


def _preparar() -> None:
    """Depois que a janela existe: ícone, cantos arredondados, área de maximizar e o ícone da bandeja."""
    _janela.events.shown.wait(20)

    def montar():
        import clr
        clr.AddReference("System.Windows.Forms")
        clr.AddReference("System.Drawing")
        from System.Drawing import Icon
        from System.Windows.Forms import ContextMenuStrip, MouseButtons, NotifyIcon, Screen
        forma = _janela.native
        hwnd = _estado["hwnd"] = forma.Handle.ToInt64()
        _MARCA.parent.mkdir(parents=True, exist_ok=True)
        _MARCA.write_text(f"{hwnd} {os.getpid()}", encoding="ascii")
        icone = Icon(str(RAIZ / "motor_morph.ico")) if (RAIZ / "motor_morph.ico").is_file() else None
        if icone is not None:
            forma.Icon = icone
        # Windows 11: cantos arredondados na própria janela (no Windows 10 o pedido é ignorado e ela fica reta)
        ctypes.windll.dwmapi.DwmSetWindowAttribute(ctypes.c_void_p(hwnd), 33, ctypes.byref(ctypes.c_int(2)), 4)
        ctypes.windll.dwmapi.DwmSetWindowAttribute(ctypes.c_void_p(hwnd), 34, ctypes.byref(ctypes.c_int(0x00240D15)), 4)  # borda na cor do estúdio
        area = Screen.FromHandle(forma.Handle).WorkingArea
        forma.MaximizedBounds = area  # maximizar sem cobrir a barra de tarefas
        if forma.Width > area.Width or forma.Height > area.Height:  # tela menor que a janela: cabe e centraliza
            forma.Width, forma.Height = min(forma.Width, area.Width), min(forma.Height, area.Height)
        forma.Left, forma.Top = area.Left + (area.Width - forma.Width) // 2, area.Top + (area.Height - forma.Height) // 2
        bandeja = NotifyIcon()
        bandeja.Text = TITULO
        if icone is not None:
            bandeja.Icon = icone
        menu = ContextMenuStrip()
        menu.Items.Add("Abrir o MOTOR MORPH").Click += lambda *_: _mostrar()
        menu.Items.Add("Fechar o MOTOR MORPH").Click += lambda *_: _sair()
        bandeja.ContextMenuStrip = menu
        bandeja.MouseClick += lambda _, e: _mostrar() if e.Button == MouseButtons.Left else None
        bandeja.Visible = True
        _estado["bandeja"] = bandeja
        _registro.info("janela própria aberta, com ícone na bandeja")

    try:
        _na_interface(montar)
    except Exception:  # sem bandeja a janela ainda serve: fechar passa a encerrar de verdade
        _registro.exception("bandeja ou moldura da janela")
        _estado["saindo"] = True


def _trazer_a_que_ja_existe() -> bool:
    """Segundo clique no atalho com a janela na bandeja: mostra a mesma, em vez de abrir outra."""
    try:
        hwnd, pid = map(int, _MARCA.read_text(encoding="ascii").split())
    except (OSError, ValueError):
        return False
    u = ctypes.windll.user32
    dono = ctypes.c_ulong()
    u.GetWindowThreadProcessId(hwnd, ctypes.byref(dono))
    # marca que sobrou de uma queda de luz: o mesmo número pode ser hoje a janela de outro programa
    if not u.IsWindow(hwnd) or dono.value != pid:
        return False
    u.ShowWindow(hwnd, 9 if u.IsIconic(hwnd) else 5)  # restaurar se minimizada; senão só mostrar
    u.SetForegroundWindow(hwnd)
    return True


def abrir(url: str) -> bool:
    """Abre a janela própria e só volta quando o MOTOR MORPH é fechado pela bandeja. False = use a janela de antes."""
    global _janela
    if not _registro.handlers:  # o atalho roda sem console: o motivo de uma falha fica em cache/logs/janela.log
        (RAIZ / "cache" / "logs").mkdir(parents=True, exist_ok=True)
        _registro.addHandler(logging.FileHandler(RAIZ / "cache" / "logs" / "janela.log", encoding="utf-8"))
        _registro.setLevel(logging.INFO)
    if _trazer_a_que_ja_existe():
        return True
    try:
        import webview
        webview.settings["ALLOW_DOWNLOADS"] = True  # baixar a narração e a legenda: sem isto o clique não fazia nada
        _janela = webview.create_window(TITULO, url, width=1500, height=1080, min_size=(960, 620), frameless=True, easy_drag=False,
                                        background_color="#150d24", text_select=True)
        _janela.expose(minimizar, maximizar, fechar, arrastar)
        _janela.events.loaded += lambda: _janela.evaluate_js(BARRA_JS)
        _janela.events.closing += _ao_fechar
        webview.start(_preparar, gui="edgechromium", private_mode=False, storage_path=str(RAIZ / "cache" / "janela_propria"))
        return True
    except Exception:
        _registro.exception("janela própria")
        return _estado["hwnd"] != 0  # se chegou a abrir, não abre a de antes por cima
    finally:
        _MARCA.unlink(missing_ok=True)
