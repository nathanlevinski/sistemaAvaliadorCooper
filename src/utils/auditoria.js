// =====================================================================
// src/utils/auditoria.js
// Registro de auditoria. Nunca é apagado.
// =====================================================================

const banco = require('../config/database');
const { agoraISO } = require('./datas');

/**
 * Grava um evento de auditoria.
 * @param {number|null} usuarioIdAcao quem executou a ação
 * @param {string} acao identificador curto (ex.: "APROVAR_USUARIO")
 * @param {object|string} detalhes dados complementares
 */
async function registrar(usuarioIdAcao, acao, detalhes = null) {
  const detalhesTexto =
    detalhes === null || detalhes === undefined
      ? null
      : typeof detalhes === 'string'
        ? detalhes
        : JSON.stringify(detalhes);

  await banco.run(
    `INSERT INTO auditoria (usuario_id_acao, acao, detalhes, data)
     VALUES (?, ?, ?, ?)`,
    [usuarioIdAcao || null, acao, detalhesTexto, agoraISO()]
  );
}

module.exports = { registrar };
