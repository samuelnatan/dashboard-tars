// npm start is the documented production launcher; preserve explicit preview/test modes.
if (!process.env.PAINEL_EXECUTION_MODE) process.env.PAINEL_EXECUTION_MODE = 'production';
await import('../dist/server/src/main.js');
