import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Evento } from '../../shared/contrato.js';

const limite = 1000;
type NovoEvento = Omit<Evento, 'id' | 'em'>;

export class Barramento {
  private readonly listeners = new EventEmitter().setMaxListeners(0);

  constructor(private readonly db: DatabaseSync, private readonly visivel: (evento: Evento) => boolean = () => true) {
    db.exec('CREATE TABLE IF NOT EXISTS evento (id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL)');
  }

  get cursor(): number {
    return Number(this.db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM evento').get()?.id);
  }

  registrar(novo: NovoEvento): Evento {
    const payload = { ...novo, em: new Date().toISOString() };
    const { lastInsertRowid } = this.db.prepare('INSERT INTO evento(payload) VALUES (?)').run(JSON.stringify(payload));
    const id = Number(lastInsertRowid);
    this.db.prepare('DELETE FROM evento WHERE id <= ?').run(id - limite);
    return { ...payload, id };
  }

  publicar(evento: Evento) {
    if (this.visivel(evento)) this.listeners.emit('evento', evento);
  }

  emitir(evento: NovoEvento) {
    this.publicar(this.registrar(evento));
  }

  recentes(): Evento[] {
    return this.db.prepare('SELECT * FROM evento ORDER BY id DESC').all().map(this.ler).filter(this.visivel).slice(0, 50);
  }

  private ler(row: Record<string, unknown>): Evento {
    return { ...JSON.parse(String(row.payload)), id: Number(row.id) };
  }

  replay(desde: number): Evento[] {
    const ultimo = this.cursor;
    const primeiro = Number(this.db.prepare('SELECT COALESCE(MIN(id), 1) AS id FROM evento').get()?.id);
    if (!Number.isSafeInteger(desde) || desde < primeiro - 1 || desde > ultimo) {
      return [{
        id: ultimo, em: new Date().toISOString(), fonte: 'painel', tipo: 'reset',
        entidade: 'painel', entidade_id: 'painel', dados: {},
      }];
    }
    return this.db.prepare('SELECT * FROM evento WHERE id > ? ORDER BY id').all(desde).map(this.ler).filter(this.visivel);
  }

  conectar(res: ServerResponse, desde: number) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    const escrever = (value: string) => {
      if (res.destroyed) return;
      if (!res.write(value) && res.writableLength > 256 * 1024) res.destroy();
    };
    const enviar = (evento: Evento) => {
      escrever(`id: ${evento.id}\nevent: ${evento.tipo}\ndata: ${JSON.stringify(evento)}\n\n`);
    };
    escrever('retry: 3000\n: conectado\n\n');
    for (const evento of this.replay(desde)) enviar(evento);
    this.listeners.on('evento', enviar);
    const heartbeat = setInterval(() => escrever(': heartbeat\n\n'), 15000);
    res.once('close', () => {
      clearInterval(heartbeat);
      this.listeners.off('evento', enviar);
    });
  }
}
