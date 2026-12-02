// Apaga o banco SQLite local e recria schema + seed.
// Uso: npm run reset  (ATENÇÃO: apaga todos os dados de teste)
const fs = require('fs');
const path = require('path');

const caminhoBanco =
  process.env.DB_PATH || path.join(__dirname, '..', '..', 'database', 'cooperalianca.db');

for (const sufixo of ['', '-wal', '-shm']) {
  const arquivo = `${caminhoBanco}${sufixo}`;
  if (fs.existsSync(arquivo)) {
    fs.unlinkSync(arquivo);
    console.log(`[reset] Removido: ${arquivo}`);
  }
}

const banco = require('../config/database');
(async () => {
  try {
    await banco.inicializarBanco();
    console.log('[reset] Banco recriado com schema + seed.');
    await banco.fecharBanco();
  } catch (erro) {
    console.error('[reset] Falha:', erro);
    process.exitCode = 1;
  }
})();
