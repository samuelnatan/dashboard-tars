// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { navegadorDe } from "../fila/dados.js";

// Passo a passo do Flow: função pura, só lê o que o MOTOR MORPH já sabe (GET /api/navegador e o último teste de login).
// Nada aqui prova que o Flow gera imagem: isso depende do login dele e ainda não foi conferido.
export const ha = t => { const s = Math.round(Date.now() / 1000 - t); return s < 90 ? s + " s" : s < 5400 ? Math.round(s / 60) + " min" : Math.round(s / 3600) + " h"; };

// estado: "feito" | "falta" | "nao_deu"; teste = o último "Conferir login" desta sessão (undefined | "testando" | {ok, msg})
// instalada = a resposta de "Verificar extensão instalada" (lida no perfil do navegador); só decide enquanto a extensão não falou
export function flowPassos(nav, teste, instalada) {
  const lido = nav && nav !== "erro", f = (lido && nav.flow) || {}, x = (lido && nav.extensao) || {};
  const ok = !!f.login_ok_em || !!(teste && teste.ok), testando = teste === "testando";
  const viva = !!x.vista && Date.now() / 1000 - x.vista < 60, velha = !!x.vista && x.versao !== x.versao_pasta;
  const carregada = !!x.vista || !!x.sem_codigo, conectada = !!x.vista && !x.sem_codigo;
  const inst = instalada && !x.vista ? instalada : null;
  const msgTeste = teste && teste !== "testando" && !teste.ok ? teste.msg : "";
  const p = (id, titulo, estado, texto) => ({ id, titulo, estado, texto });
  const ate = f.teto_por_video ?? 0;
  return [
    p("entrar", "Entrar no Flow", ok ? "feito" : "falta",
      ok ? "Login já conferido neste PC." : f.janela_aberta ? "A janela do MOTOR MORPH está aberta: entre na conta nela, feche a janela e confira." : "Abre uma janela do navegador do MOTOR MORPH, sem automação. Entre na sua conta do Flow nela."),
    p("conferir", "Conferir o login", ok ? "feito" : f.falha_em ? "nao_deu" : "falta",
      testando ? "Conferindo…" : ok ? (f.login_ok_em ? `Conferido há ${ha(f.login_ok_em)}.` : "Conferido agora.") : f.falha_em ? `Não deu há ${ha(f.falha_em)}: ${f.falha_msg || "o login não pegou"}` : msgTeste || "Depois de entrar e fechar a janela, o MOTOR MORPH abre o Flow e vê se a conta pegou. Serve para conferir e para gerar à mão; a fila abaixo não depende dele."),
    p("extensao", "Carregar a extensão", inst && inst.estado === "atencao" ? "nao_deu" : inst && inst.estado === "ok" ? "feito" : !carregada ? "falta" : velha ? "nao_deu" : "feito",
      inst && inst.estado === "ok" ? "Já está no navegador (conferido agora; o detalhe está logo abaixo)." : inst && inst.estado === "atencao" ? "Está no navegador, mas precisa de um ajuste (o detalhe está logo abaixo)." : !carregada ? `Abra as extensões do ${navegadorDe(nav).escolhido?.nome || "navegador"} deste PC e carregue a pasta (modo do desenvolvedor, Carregar sem compactação).` : velha ? `A extensão do navegador é a versão ${x.versao || "antiga"} e a desta instalação é a ${x.versao_pasta}: carregue a pasta de novo.` : `Versão ${x.versao || x.versao_pasta} vista pelo MOTOR MORPH.`),
    p("conectar", "Conectar com o código", conectada ? "feito" : x.sem_codigo && !viva ? "nao_deu" : "falta",
      conectada ? "A extensão leu a lista deste PC." : x.sem_codigo && !viva ? "Uma extensão tentou ler a lista sem o código desta instalação e foi recusada: copie o código e cole nela." : "Copie o código e cole no ícone do MOTOR MORPH Hub. O código já leva a porta deste MOTOR MORPH e nunca aparece na tela."),
    p("fila", "Fila pronta", viva && nav.aceite && !nav.pausado ? "feito" : nav && nav.pausado ? "nao_deu" : "falta",
      nav && nav.pausado ? `Fila pausada${nav.verificacao ? ": " + nav.verificacao : ""}.` : !viva ? "A extensão ainda não leu a lista agora." : !nav.aceite ? "Falta aceitar o risco em Geração no navegador."
        : `A extensão leu a lista; ${ate ? `a produção manda ao Flow até ${ate} ${ate === 1 ? "imagem" : "imagens"} por bloco que passarem do teto dos bancos.` : "o envio de imagens extras ao Flow está desligado."}`),
  ];
}
