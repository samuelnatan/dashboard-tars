// Ajudante do pacote Dossiê. A datilografia e o traço vêm de /motor_morph.webdoc/assets/webdoc.js (WD).
(function () {
  const DS = {
    mesa() { if (!PX.alpha) document.getElementById("root").insertAdjacentHTML("afterbegin", '<div class="mesa"></div>'); },
    // a folha/foto pousa na mesa: vem de cima, girando um pouco, e assenta (power4.out, sem quicar)
    pousar(tl, alvo, ini, giro = -2, dur = 0.55) {
      tl.fromTo(alvo, { y: -PX.H * 0.35, rotation: giro - 7, opacity: 0 },
        { y: 0, rotation: giro, opacity: 1, duration: dur, ease: "power4.out" }, ini);
    },
    // carimbo: grande e transparente, bate seco na folha
    carimbar(tl, alvo, ini) {
      tl.fromTo(alvo, { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.18, ease: "power4.in" }, ini);
    },
    fechar(tl, alvos, dy = -10) {
      tl.fromTo(alvos, { x: 0 }, { x: PX.u(-dy), duration: PX.dur, ease: "none" }, 0);
      tl.to(alvos, { opacity: 0, duration: 0.3, ease: "power2.in" }, PX.dur - 0.33);
      tl.to({}, { duration: Math.max(0, PX.dur - tl.duration()) });
      PX.registrar(tl);
    },
  };
  window.DS = DS;
})();
