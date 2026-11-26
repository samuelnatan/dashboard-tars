import '@fontsource-variable/inter';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { escolherFonte } from './dados/escolher';
import './estilos/tokens.css';
import './estilos/app.css';

const fonte = escolherFonte();

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App fonte={fonte} />
  </StrictMode>,
);
