// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Copy, Download, Eye, EyeOff, Info, KeyRound, Lock, LockOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import Breve from "./Breve.jsx";
import EditorLogin from "./EditorLogin.jsx";
import ExportarTxt from "./ExportarTxt.jsx";
import SegundoToque from "./SegundoToque.jsx";
import TirarTrava from "./TirarTrava.jsx";
import { cofreAntigo } from "./dados.js";
import { entrada } from "./comum.js";
import { erroDe } from "./acoes.js";

// os logins do canal (canal.logins, sem trava: é uma anotação organizada); a senha só aparece no Mostrar daquele login
export default function Logins({ canal, gravar, recarregar }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [mostradas, setMostradas] = useState(() => new Set());
  const [editor, setEditor] = useState(null);
  const [exportar, setExportar] = useState(false);
  const [antigo, setAntigo] = useState({ lendo: false, registro: null, erro: "" });
  const contas = canal.logins || [];
  const semLogins = !contas.length;
  // trava antiga: só em canal trazido que nunca abriu os logins. Lista vazia ([]) é canal já destravado ou com tudo apagado
  const nuncaAbriu = canal.logins === undefined;

  const lerAntigo = useCallback(async () => {
    setAntigo({ lendo: true, registro: null, erro: "" });
    try { setAntigo({ lendo: false, registro: await cofreAntigo(canal.id), erro: "" }); }
    catch (e) { setAntigo({ lendo: false, registro: null, erro: erroDe(e) }); }
  }, [canal.id]);
  useEffect(() => { if (nuncaAbriu) lerAntigo(); }, [nuncaAbriu, lerAntigo]);

  const alternar = id => setMostradas(s => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const esconder = id => setMostradas(s => { const n = new Set(s); n.delete(id); return n; });

  const copiar = async conta => {
    try {
      await navigator.clipboard.writeText(conta.password);
      avisar("Senha copiada.");
    } catch {
      avisar("Não deu para copiar. Clique na tela do MOTOR MORPH e tente de novo.", "erro");
    }
  };

  const apagarLogin = async conta => {
    try {
      await gravar(atual => ({ ...atual, logins: (atual.logins || []).filter(x => x.id !== conta.id) }));
      avisar("Login apagado.");
    } catch (e) {
      avisar(erroDe(e), "erro");
      recarregar();
    }
  };

  const trava = nuncaAbriu && antigo.registro;
  return (
    <motion.aside className="cartao compacto on-logins" aria-label="Logins do canal" {...entrada(reduzir, 2, true)}>
      <div className="on-logins-cab">
        <span className="on-logins-ico" aria-hidden="true"><LockOpen className="ico" /></span>
        <div>
          <h2>Logins do canal</h2>
          <p className="texto-p">E-mail, usuário e senha de cada conta de {canal.name}.</p>
        </div>
      </div>

      {semLogins && antigo.lendo && <p className="texto-p" role="status">Abrindo logins…</p>}
      {semLogins && antigo.erro && (
        <div className="oc-erro" role="alert">
          <p>Não consegui ver se há logins antigos com trava: {antigo.erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={lerAntigo}>Tentar de novo</button>
        </div>
      )}

      {trava ? (
        <TirarTrava registro={antigo.registro} gravar={gravar} recarregar={recarregar} aoTirada={() => setAntigo(a => ({ ...a, registro: null }))} />
      ) : (
        <>
          <div className="on-logins-acoes">
            <button type="button" className="bt bt-principal bt-pequeno" data-fn="oraculo_cofre_login" onClick={() => setEditor({})}>
              <Plus className="ico ico-p" aria-hidden="true" />Adicionar login
            </button>
            {contas.length > 0 && (
              <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="oraculo_exportar_txt" onClick={() => setExportar(true)}>
                <Download className="ico ico-p" aria-hidden="true" />Exportar TXT
              </button>
            )}
          </div>
          {contas.length ? (
            <ul className="on-contas">
              {contas.map((c, i) => {
                const mostrada = mostradas.has(c.id);
                return (
                  <motion.li key={c.id} className="on-conta" {...entrada(reduzir, Math.min(i, 8))}>
                    <div className="on-conta-cab"><KeyRound className="ico ico-p" aria-hidden="true" /><h3 className="reticencias">{c.service}</h3></div>
                    <dl className="on-conta-dados">
                      {c.email && <div><dt>E-mail</dt><dd>{c.email}</dd></div>}
                      {c.username && <div><dt>Usuário</dt><dd>{c.username}</dd></div>}
                      {c.password && <div><dt>Senha</dt><dd className="on-senha">{mostrada ? c.password : "••••••••••••"}</dd></div>}
                    </dl>
                    {c.notes && <p className="texto-p on-conta-obs">{c.notes}</p>}
                    <div className="on-conta-acoes">
                      {c.password && (
                        <>
                          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-pressed={mostrada} onClick={() => alternar(c.id)}
                            aria-label={(mostrada ? "Esconder" : "Mostrar") + " a senha de " + c.service} title={mostrada ? "Esconder a senha" : "Mostrar a senha"}>
                            {mostrada ? <EyeOff className="ico ico-p" /> : <Eye className="ico ico-p" />}
                          </button>
                          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" data-fn="oraculo_cofre" onClick={() => copiar(c)}
                            aria-label={"Copiar a senha de " + c.service} title="Copiar a senha sem mostrar">
                            <Copy className="ico ico-p" />
                          </button>
                        </>
                      )}
                      <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" data-fn="oraculo_cofre_login" onClick={() => setEditor({ conta: c })}
                        aria-label={"Editar o login de " + c.service} title="Editar login">
                        <Pencil className="ico ico-p" />
                      </button>
                      <SegundoToque className="bt bt-fantasma bt-icone bt-pequeno oc-perigo" rotuloAria={"Apagar o login de " + c.service}
                        aviso={`Apagar o login de ${c.service}? Isso não pode ser desfeito.`} aoConfirmar={() => apagarLogin(c)} data-fn="oraculo_apagar_login">
                        <Trash2 className="ico ico-p" aria-hidden="true" />
                      </SegundoToque>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          ) : (
            !antigo.lendo && <p className="texto-p on-logins-vazio">Ainda não há logins neste canal. Adicione o primeiro (a conta da plataforma, o e-mail do canal…).</p>
          )}
        </>
      )}

      <Breve className="bt bt-fantasma bt-pequeno on-mestra" data-fn="oraculo_cofre_bloquear">
        <Lock className="ico ico-p" aria-hidden="true" />Senha mestra (trava geral)
      </Breve>
      <p className="texto-p on-logins-aviso">
        <Info className="ico ico-p" aria-hidden="true" />
        <span>Os logins ficam na pasta do MOTOR MORPH, neste computador, sem trava: quem usa este PC consegue ver. O TXT exportado também sai em texto aberto.</span>
      </p>

      {editor && (
        <EditorLogin conta={editor.conta} gravar={gravar} recarregar={recarregar} aoFechar={() => setEditor(null)} aoSalvo={esconder} />
      )}
      {exportar && <ExportarTxt canal={canal} aoFechar={() => setExportar(false)} />}
    </motion.aside>
  );
}
