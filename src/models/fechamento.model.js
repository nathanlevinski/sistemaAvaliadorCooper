// =====================================================================
// src/models/fechamento.model.js
// Fechamento de mês, resultados publicados e histórico.
// =====================================================================

const banco = require('../config/database');
const { agoraISO } = require('../utils/datas');

async function buscarPorMes(mesAno) {
  return banco.get('SELECT * FROM fechamentos_mes WHERE mes_ano = ?', [mesAno]);
}

async function listar() {
  return banco.all(
    `SELECT f.*, u.nome AS fechado_por_nome, r.nome AS reaberto_por_nome
     FROM fechamentos_mes f
     LEFT JOIN usuarios u ON u.id = f.fechado_por
     LEFT JOIN usuarios r ON r.id = f.reaberto_por
     ORDER BY f.mes_ano DESC`
  );
}

/** Marca o mês como FECHADO (cria ou atualiza o registro). */
async function fechar(mesAno, usuarioId) {
  const agora = agoraISO();
  await banco.run(
    `INSERT INTO fechamentos_mes (mes_ano, status, fechado_por, data_fechamento)
     VALUES (?, 'FECHADO', ?, ?)
     ON CONFLICT (mes_ano) DO UPDATE SET
       status = 'FECHADO',
       fechado_por = ?,
       data_fechamento = ?`,
    [mesAno, usuarioId, agora, usuarioId, agora]
  );
}

/** Reabertura formal (somente Admin Master) - fica registrada. */
async function reabrir(mesAno, usuarioId, motivo) {
  await banco.run(
    `UPDATE fechamentos_mes
     SET status = 'ABERTO', reaberto_por = ?, data_reabertura = ?, motivo_reabertura = ?
     WHERE mes_ano = ?`,
    [usuarioId, agoraISO(), motivo, mesAno]
  );
}

/** Substitui os resultados do mês (chamado dentro de uma transação). */
async function salvarResultados(mesAno, resultados) {
  await banco.run('DELETE FROM resultados_mes WHERE mes_ano = ?', [mesAno]);

  for (const item of resultados) {
    await banco.run(
      `INSERT INTO resultados_mes
         (usuario_id, mes_ano, total_descontos, total_bonus, pontuacao_final,
          posicao_time, posicao_geral, premio, time_lider_id, total_faltas,
          advertido, data_admissao)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.usuario_id,
        mesAno,
        item.total_descontos,
        item.total_bonus,
        item.pontuacao_final,
        item.posicao_time || null,
        item.posicao_geral || null,
        item.premio || null,
        item.time_lider_id || null,
        item.total_faltas || 0,
        item.advertido || 0,
        item.data_admissao || null
      ]
    );
  }
}

/** Resultados publicados de um mês (com dados do usuário). */
async function listarResultados(mesAno) {
  return banco.all(
    `SELECT r.*, u.nome, u.cpf, u.setor, u.cargo, u.tipo_usuario
     FROM resultados_mes r
     JOIN usuarios u ON u.id = r.usuario_id
     WHERE r.mes_ano = ?
     ORDER BY r.posicao_geral ASC, u.nome ASC`,
    [mesAno]
  );
}

async function resultadoDoUsuario(usuarioId, mesAno) {
  return banco.get(
    `SELECT r.*, u.nome, u.setor, u.cargo
     FROM resultados_mes r
     JOIN usuarios u ON u.id = r.usuario_id
     WHERE r.usuario_id = ? AND r.mes_ano = ?`,
    [usuarioId, mesAno]
  );
}

/** Histórico completo de um funcionário, do mês mais recente ao mais antigo. */
async function historicoDoUsuario(usuarioId) {
  return banco.all(
    `SELECT r.*, u.nome
     FROM resultados_mes r
     JOIN usuarios u ON u.id = r.usuario_id
     WHERE r.usuario_id = ?
     ORDER BY r.mes_ano DESC`,
    [usuarioId]
  );
}

async function atualizarPremio(resultadoId, premio) {
  const resultado = await banco.run(
    'UPDATE resultados_mes SET premio = ? WHERE id = ?',
    [premio, resultadoId]
  );
  return resultado.changes;
}

async function listarPremiacoes() {
  return banco.all(
    `SELECT r.*, u.nome, u.setor, u.cargo, u.cpf
     FROM resultados_mes r
     JOIN usuarios u ON u.id = r.usuario_id
     WHERE r.posicao_geral <= 3
     ORDER BY r.mes_ano DESC, r.posicao_geral ASC`
  );
}

async function ultimoMesFechado() {
  return banco.get(
    `SELECT mes_ano FROM fechamentos_mes
     WHERE status = 'FECHADO'
     ORDER BY mes_ano DESC
     LIMIT 1`
  );
}

module.exports = {
  buscarPorMes,
  listar,
  fechar,
  reabrir,
  salvarResultados,
  listarResultados,
  resultadoDoUsuario,
  historicoDoUsuario,
  atualizarPremio,
  listarPremiacoes,
  ultimoMesFechado
};
