// Script de inicialização do banco (schema + seed na primeira execução).
const banco = require('../config/database');

(async () => {
  try {
    await banco.inicializarBanco();
    console.log(`[banco] Pronto (${banco.DB_CLIENT}).`);
    if (banco.DB_CLIENT === 'sqlite') {
      console.log(`[banco] Arquivo: ${banco.CAMINHO_BANCO_SQLITE}`);
    }
    await banco.fecharBanco();
  } catch (erro) {
    console.error('[banco] Falha na inicialização:', erro);
    process.exitCode = 1;
  }
})();
