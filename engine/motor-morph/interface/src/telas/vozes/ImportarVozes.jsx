// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Download, FolderOpen } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { enviarPacote, escolherPasta, importarPacote, importarPasta, verPasta } from "./dadosBiblioteca.js";

const ROT = { nova: "nova", ja_existe: "já está aqui", invalida: "não dá" };

export default function ImportarVozes({ aoFechar, aoImportado, avisar, erroAviso }) {
  const [etapa, setEtapa] = useState("opcoes"); // opcoes | zip | pasta
  const [r, setR] = useState(null);
  const [autorizo, setAutorizo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const zip = useRef(null);

  const mandarZip = async f => {
    if (!f) return;
    setOcupado(true);
    try { setR(await enviarPacote(f)); setAutorizo(false); setEtapa("zip"); }
    catch (e) { erroAviso(e); }
    finally { setOcupado(false); }
  };
  const escolher = async () => {
    setOcupado(true);
    try {
      const { pasta } = await escolherPasta();
      if (!pasta) return;
      setR({ ...(await verPasta(pasta)), pasta }); setAutorizo(false); setEtapa("pasta");
    } catch (e) { erroAviso(e); }
    finally { setOcupado(false); }
  };
  const importar = async () => {
    if (!autorizo) { avisar("Marque que você tem autorização para usar essas vozes.", "erro"); return; }
    setOcupado(true);
    try {
      const x = etapa === "zip" ? await importarPacote(r.token, r.nome) : await importarPasta(r.pasta);
      avisar(`${x.importadas} voz(es) nova(s) na biblioteca.`);
      aoImportado();
      aoFechar();
    } catch (e) { erroAviso(e); setOcupado(false); }
  };

  const confirmar = etapa !== "opcoes";
  const pe = (
    <>
      <input ref={zip} type="file" accept=".zip" hidden aria-label="Escolher o pacote .zip" onChange={ev => { mandarZip(ev.target.files[0]); ev.target.value = ""; }} />
      <button type="button" className="bt bt-fantasma" onClick={aoFechar}>{confirmar ? "Cancelar" : "Fechar"}</button>
      {confirmar && <button type="button" className="bt bt-principal" disabled={!r.novas || ocupado} onClick={importar}>{ocupado ? "Importando…" : `Importar ${r.novas}`}</button>}
    </>
  );

  return (
    <Janela titulo={etapa === "pasta" ? "Importar vozes de uma pasta" : "Importar pacote de vozes"} aoFechar={aoFechar} pe={pe}>
      {etapa === "opcoes" && (
        <div className="pilha">
          <p className="texto-2">Traga vozes prontas para a biblioteca. Nada entra sem você ver a lista e confirmar a autorização.</p>
          <div className="vb-opcoes-import">
            <div className="vb-opcao" data-fn="vz_importar_zip">
              <span className="vb-arq-ico" aria-hidden="true"><Download className="ico" /></span>
              <strong>Importar pacote .zip</strong>
              <span className="texto-p">Um .zip com os áudios e um .txt com o que cada áudio diz. Só as vozes novas entram.</span>
              <button type="button" className="bt bt-pequeno" disabled={ocupado} onClick={() => zip.current && zip.current.click()}>{ocupado ? "Lendo o pacote…" : "Escolher o .zip"}</button>
            </div>
            <div className="vb-opcao" data-fn="vz_importar_banco">
              <span className="vb-arq-ico" aria-hidden="true"><FolderOpen className="ico" /></span>
              <strong>Importar banco de vozes</strong>
              <span className="texto-p">Uma pasta com várias vozes de uma vez. Cada áudio precisa de um .txt com o mesmo nome.</span>
              <button type="button" className="bt bt-pequeno" disabled={ocupado} onClick={escolher}>{ocupado ? "Lendo a pasta…" : "Escolher a pasta"}</button>
            </div>
          </div>
        </div>
      )}
      {confirmar && (
        <div className="pilha">
          <p className="texto-p">{r.nome}: só as vozes novas entram. As que já estão aqui não mudam.</p>
          <div className="linhas vb-lista-rolar">
            {r.vozes.length ? r.vozes.map((x, i) => (
              <div className="linha" key={i}>
                <div className="linha-texto">
                  <p className="linha-titulo">{x.nome}</p>
                  <p className="linha-meta">{ROT[x.estado] || x.estado}{x.motivo ? " · " + x.motivo : ""}{x.texto ? "" : " · sem .txt do que é falado"}</p>
                </div>
              </div>
            )) : <p className="texto-p">{etapa === "pasta" ? "Nenhum áudio na pasta." : "Nenhum áudio no pacote."}</p>}
          </div>
          <p className="texto-p">Total: {r.vozes.length} áudio(s) · {r.novas} nova(s)</p>
          <label className="vb-confirma">
            <input type="checkbox" checked={autorizo} onChange={ev => setAutorizo(ev.target.checked)} />
            <span>Tenho autorização de cada pessoa dona dessas vozes para usá-las</span>
          </label>
        </div>
      )}
    </Janela>
  );
}
