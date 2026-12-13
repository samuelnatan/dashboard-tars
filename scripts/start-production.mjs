// Loaded before main.js by npm start; keep main.js as Node's entrypoint so its listener starts.
const requestedMode = process.env.PAINEL_EXECUTION_MODE?.toLowerCase();
const explicitNonProduction = (requestedMode !== undefined && requestedMode !== 'production')
  || process.env.NODE_TEST_CONTEXT !== undefined
  || process.env.NODE_ENV === 'test'
  || process.env.PAINEL_REVIEW_TEST === '1'
  || process.env.PAINEL_PREVIEW === '1'
  || process.env.PAINEL_MODE?.toLowerCase() === 'preview';
if (!explicitNonProduction) process.env.PAINEL_EXECUTION_MODE = 'production';
