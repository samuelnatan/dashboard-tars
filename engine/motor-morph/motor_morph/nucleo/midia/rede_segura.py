# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Download de endereço que veio de fora (tela, juiz) com o IP preso ao que foi conferido (auditoria do amigo, item Alta:
"janela entre conferir o IP e conectar").

Antes: conferia o domínio e que o DNS dava IP público, e depois o `requests` resolvia o nome DE NOVO para conectar. Entre
as duas consultas, um DNS trocado podia apontar para 127.0.0.1 ou para a rede de casa. Aqui, em cada salto (o endereço e
cada redirecionamento): https, domínio permitido, todos os IPs do nome públicos, e a conexão vai DIRETO ao IP conferido.
O certificado continua conferido contra o NOME (SNI e verificação de nome), então não dá para trocar o servidor no meio.
Teto de tamanho e arquivo .parcial até o fim. Quem chama decide o que é domínio permitido (midia.DOMINIOS_BANCO).
"""
from __future__ import annotations

import ipaddress
import socket
import time
import urllib.parse
from typing import Callable

REDIRECIONAMENTOS = 5
PRAZO_TOTAL_S = 30 * 60  # o arquivo escolhido na tela: banco que pinga bytes não segura o download sem fim (auditoria 11/12)
REDIRECIONA = (301, 302, 303, 307, 308)


class Recusado(ValueError):
    pass


def ip_conferido(host: str, porta: int = 443) -> str:
    """O IP para conectar: TODOS os IPs do nome têm de ser públicos (um só privado já recusa); prefere IPv4."""
    try:
        ips = [a[4][0] for a in socket.getaddrinfo(host, porta, proto=socket.IPPROTO_TCP)]
    except OSError as e:
        raise Recusado(f"o endereço {host} não resolveu ({e})") from e
    if not ips:
        raise Recusado(f"o endereço {host} não resolveu")
    for ip in ips:
        if not ipaddress.ip_address(ip.split("%")[0]).is_global:
            raise Recusado(f"o endereço {host} aponta para um IP que não é público ({ip})")
    return next((ip for ip in ips if ":" not in ip), ips[0])


def _abrir(ip: str, host: str, porta: int, caminho: str, cabecalhos: dict, timeout: float):
    """GET pelo IP já conferido, com o certificado conferido contra o nome (sem nova consulta de DNS)."""
    import certifi
    import urllib3
    pool = urllib3.HTTPSConnectionPool(ip, port=porta, server_hostname=host, assert_hostname=host,
                                       cert_reqs="CERT_REQUIRED", ca_certs=certifi.where(), timeout=timeout, retries=False)
    return pool.urlopen("GET", caminho, headers={**cabecalhos, "Host": host}, redirect=False, preload_content=False)


def baixar(url: str, destino, permitido: Callable[[str], bool], limite: int, cabecalhos: dict | None = None,
           timeout: float = 120) -> str:
    """Baixa `url` para `destino` (gravando em .parcial até o fim). Devolve o endereço final. Recusa (ValueError) o
    que não é https, domínio fora de `permitido`, IP não público, redirecionamentos demais e arquivo acima do `limite`."""
    tmp = destino.with_suffix(destino.suffix + ".parcial")
    for _ in range(REDIRECIONAMENTOS + 1):
        u = urllib.parse.urlparse(str(url or ""))
        host = (u.hostname or "").lower().rstrip(".")
        if u.scheme != "https" or not host or not permitido(host):
            raise Recusado("Endereço fora do banco escolhido.")
        ip = ip_conferido(host, u.port or 443)
        caminho = (u.path or "/") + (f"?{u.query}" if u.query else "")
        r = _abrir(ip, host, u.port or 443, caminho, cabecalhos or {}, timeout)
        try:
            if r.status in REDIRECIONA:
                url = urllib.parse.urljoin(url, r.headers.get("Location", ""))
                continue  # o próximo salto passa de novo por domínio, DNS e IP
            if r.status != 200:
                raise Recusado(f"o banco respondeu {r.status}")
            total, fim = 0, time.monotonic() + PRAZO_TOTAL_S
            with open(tmp, "wb") as f:
                for b in r.stream(1 << 16):
                    total += len(b)
                    if total > limite or time.monotonic() > fim:
                        break
                    f.write(b)
            if total > limite:
                tmp.unlink(missing_ok=True)
                raise Recusado("Arquivo grande demais.")
            if time.monotonic() > fim:
                tmp.unlink(missing_ok=True)
                raise Recusado(f"O banco ficou lento demais (passou de {PRAZO_TOTAL_S // 60} min). Tente de novo.")
            tmp.replace(destino)
            return url
        finally:
            r.release_conn()
    raise Recusado("Redirecionamentos demais.")
