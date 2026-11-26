/// <reference lib="webworker" />
// Timers dentro de um Worker sofrem bem menos throttling que os da aba quando
// ela está em segundo plano. O worker só bate o compasso; o tempo exibido é
// sempre recalculado a partir dos carimbos da sessão.
let timer: ReturnType<typeof setInterval> | undefined;
self.onmessage = (e: MessageEvent<{ intervalo: number } | 'parar'>) => {
  clearInterval(timer);
  if (e.data === 'parar') return;
  timer = setInterval(() => self.postMessage(Date.now()), e.data.intervalo);
};
