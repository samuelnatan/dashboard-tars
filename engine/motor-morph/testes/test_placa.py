# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Placa de vídeo da Beta: detecção AMD/NVIDIA num ponto só (util.placa) e codificador certo para cada uma.
Sem placa NVIDIA neste PC: a detecção é simulada (MOTOR_MORPH_PLACA ou nomes do Windows inventados)."""
import os
import unittest
from unittest import mock

from motor_morph.nucleo import util
from motor_morph.nucleo.servidor.rotas_beta import config_sem_chaves, sem_chaves


class TestEscolherPlaca(unittest.TestCase):
    def test_nomes_do_windows(self):
        casos = {("AMD Radeon RX 7600",): "amd",
                 ("NVIDIA GeForce RTX 4060",): "nvidia",
                 ("AMD Radeon(TM) Graphics", "NVIDIA GeForce RTX 3060 Laptop GPU"): "nvidia",  # notebook Ryzen + RTX
                 ("Intel(R) UHD Graphics 770",): None,
                 (): None}
        for nomes, esperado in casos.items():
            self.assertEqual(util.escolher_placa(nomes), esperado, nomes)


class TestCodificador(unittest.TestCase):
    def _com(self, placa):
        return mock.patch.dict(os.environ, {"MOTOR_MORPH_PLACA": placa})

    def test_nvidia_usa_nvenc(self):
        with self._com("nvidia"):
            self.assertEqual(util.placa(), "nvidia")
            self.assertEqual(util.codificador()[:2], ["-c:v", "h264_nvenc"])
            self.assertEqual(util.codificador("hevc")[:2], ["-c:v", "hevc_nvenc"])

    def test_amd_continua_amf(self):
        with self._com("amd"):
            self.assertEqual(util.codificador(), ["-c:v", "h264_amf", "-quality", "quality", "-rc", "vbr_peak"])

    def test_nenhum_codificador_de_processador(self):
        for p in util.PLACAS.values():
            for arg in (p["h264"], p["hevc"], *p["args"]):
                self.assertNotIn(arg, util.CODIFICADORES_CPU)

    def test_sem_placa_avisa_e_nao_cai_no_processador(self):
        with self._com(""):
            self.assertIsNone(util.placa())
            with self.assertRaises(util.ErroGPU) as e:
                util.codificador()
            self.assertIn("SEM_PLACA", str(e.exception))

    def test_worker_recebe_o_codificador_pronto(self):
        """rodar_gpu passa o codificador da placa ao worker (render_gpu lê MOTOR_MORPH_CODIFICADOR)."""
        visto = {}

        def falso(cmd, env, *a):
            visto.update(env)
            return 0, "", ""
        with self._com("nvidia"), mock.patch.object(util, "_executar_vigiado", falso), \
                mock.patch.object(util, "python_gpu", lambda: "python"), mock.patch.object(util, "esperar_ram", lambda *a: None):
            util._rodar_gpu("render_gpu.py", "x.json")
        self.assertIn("h264_nvenc", visto["MOTOR_MORPH_CODIFICADOR"])


class TestHsaOverride(unittest.TestCase):
    """HSA_OVERRIDE_GFX_VERSION da voz: só na AMD e pelo modelo; nada fixo na NVIDIA nem em AMD desconhecida."""
    def _com(self, placa, nomes, cfg=None):
        return (mock.patch.dict(os.environ, {"MOTOR_MORPH_PLACA": placa}), mock.patch.object(util, "_placas_windows", lambda: nomes),
                mock.patch("motor_morph.nucleo.config.cfg", lambda: cfg or {}))

    def test_por_placa(self):
        for placa, nomes, cfg, esperado in (("nvidia", ("NVIDIA GeForce RTX 4060",), None, None),
                                            ("amd", ("AMD Radeon RX 7600",), None, "11.0.0"),
                                            ("amd", ("AMD Radeon RX 9070 XT",), None, None),
                                            ("amd", ("AMD Radeon RX 9070 XT",), {"hsa_override": "12.0.1"}, "12.0.1")):
            a, b, c = self._com(placa, nomes, cfg)
            with a, b, c:
                self.assertEqual(util.hsa_override(), esperado, (placa, nomes, cfg))


class TestAjusteGpu(unittest.TestCase):
    """python -m motor_morph gpu otimizar: escolhe o preset do NVENC pela medida e o codificador passa a usá-lo."""
    def test_escolher_preset(self):
        from motor_morph.nucleo.gpu_ajuste import escolher_preset
        self.assertEqual(escolher_preset({"p7": 300, "p5": 400, "p4": 500}), "p7")
        self.assertEqual(escolher_preset({"p7": 60, "p5": 130, "p4": 200}), "p5")
        self.assertEqual(escolher_preset({"p7": 40, "p5": 60, "p4": 90}), "p4")  # nenhum rápido: o mais rápido
        self.assertEqual(escolher_preset({"p7": None, "p5": None, "p4": None}), "p5")

    def test_perfil_so_vale_para_a_mesma_placa(self):
        perfil = {"perfil_gpu": {"placa": "nvidia", "args": ["-preset", "p7", "-tune", "hq", "-rc", "vbr"]}}
        with mock.patch("motor_morph.nucleo.config.cfg", lambda: perfil):
            with mock.patch.dict(os.environ, {"MOTOR_MORPH_PLACA": "nvidia"}):
                self.assertEqual(util.codificador(), ["-c:v", "h264_nvenc", "-preset", "p7", "-tune", "hq", "-rc", "vbr"])
            with mock.patch.dict(os.environ, {"MOTOR_MORPH_PLACA": "amd"}):  # trocou de placa: volta ao padrão dela
                self.assertEqual(util.codificador(), ["-c:v", "h264_amf", "-quality", "quality", "-rc", "vbr_peak"])


class TestDownloads(unittest.TestCase):
    """B20: revisão fixa e resumo conferido em cada download do instalador."""
    def _baixar_modelos(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("baixar_modelos", util.PROGRAMA / "instalador" / "baixar_modelos.py")
        m = importlib.util.module_from_spec(spec)
        with mock.patch.dict(os.environ):  # o módulo grava HF_HUB_CACHE e HF_HOME ao carregar
            spec.loader.exec_module(m)
        return m

    def test_tudo_fixo(self):
        import re
        m = self._baixar_modelos()
        for repo, rev, _ in m.HF:
            self.assertRegex(rev, r"^[0-9a-f]{40}$", repo)
        for nome, _, sha in m.ARQUIVOS:
            self.assertTrue(re.fullmatch(r"[0-9a-f]{64}", sha), nome)

    def test_instalador_confere_todo_download(self):
        import re
        ps = (util.PROGRAMA / "instalador" / "instalar.ps1").read_text(encoding="utf-8-sig")
        resumos = dict(re.findall(r'"([^"]+)" = "([0-9a-f]{64}|[0-9a-f]{128})"', ps))
        nomes = set(re.findall(r'"([^"\s/]+\.(?:nupkg|zip|whl|tar\.gz))"', ps))
        nomes = {n.replace("%2B", "+").replace("$cu", cu) for n in nomes for cu in ("cu126", "cu128")}
        self.assertTrue(nomes)
        self.assertEqual(sorted(nomes - set(resumos)), [])

    def test_resumo_diferente_apaga(self):
        import tempfile
        from pathlib import Path
        m = self._baixar_modelos()
        with tempfile.TemporaryDirectory() as d:
            a = Path(d) / "x.bin"
            a.write_bytes(b"motor_morph")
            m.conferir(a, m.resumo(a))  # igual: fica
            self.assertTrue(a.exists())
            with self.assertRaises(SystemExit):
                m.conferir(a, "0" * 64)
            self.assertFalse(a.exists())

class TestDiagnosticoSemChaves(unittest.TestCase):
    def test_tira_chaves(self):
        c = {"pexels_chave": "abc123segredo", "placa": "nvidia"}
        txt = sem_chaves("falhou com abc123segredo e sk-ant-api03-xxxxxxxxxxxxxxxx e AIzaSyA1234567890123456789", c)
        self.assertNotIn("abc123segredo", txt)
        self.assertNotIn("sk-ant", txt)
        self.assertNotIn("AIza", txt)
        self.assertEqual(config_sem_chaves(c), {"pexels_chave": "***", "placa": "nvidia"})


if __name__ == "__main__":
    unittest.main()
