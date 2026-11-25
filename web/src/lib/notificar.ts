/** Notificações do navegador para o fim do pomodoro e da pausa. */
export function pedirPermissaoNotificacao(): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  void Notification.requestPermission().catch(() => undefined);
}

/** Mostra a notificação uma única vez por `chave`, mesmo com várias abas ou recarga. */
export function notificarUmaVez(chave: string, titulo: string, corpo: string): void {
  const marca = `tars.notificado.${chave}`;
  try {
    if (localStorage.getItem(marca)) return;
    localStorage.setItem(marca, String(Date.now()));
  } catch {
    /* sem storage: notifica assim mesmo */
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(titulo, { body: corpo, tag: chave, icon: '/icone.svg' });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* alguns navegadores só notificam via service worker */
  }
}
