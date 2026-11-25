import { caminhos } from '../lib/rota';

export function EmBreve({ area, versao, oQue }: { area: string; versao: string; oQue: string }) {
  return (
    <div className="tela em-breve">
      <p className="em-breve-selo">em breve · {versao}</p>
      <h1>{area}</h1>
      <p>{oQue}</p>
      <a className="botao botao-secundario" href={caminhos.home}>
        Voltar para a Home
      </a>
    </div>
  );
}
