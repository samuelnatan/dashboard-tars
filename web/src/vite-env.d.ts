/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `mock` usa os dados de src/mocks; `api` fala com o servidor em /api. */
  readonly VITE_DADOS?: 'mock' | 'api';
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
