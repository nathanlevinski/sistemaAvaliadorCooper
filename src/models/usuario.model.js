// =====================================================================
// src/models/usuario.model.js
// Acesso a dados de usuários e histórico de cargo.
// Somente SQL portável (SQLite/PostgreSQL).
// =====================================================================

const banco = require('../config/database');
const { agoraISO } = require('../utils/datas');

const CAMPOS_PUBLICOS = `
  id, nome, cpf, telefone, setor, cargo, tipo_usuario,
  superior_imediato_id, status, data_admissao, created_at
`;

async function criar(dados) {
  const registro = await banco.get(
    `INSERT INTO usuarios
       (nome, cpf, telefone, setor, cargo, tipo_usuario, superior_imediato_id,
        senha_hash, status, data_admissao, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
    [
      dados.nome,
      dados.cpf,
      dados.telefone || null,
      dados.setor || null,
      dados.cargo || null,
      dados.tipo_usuario,
      dados.superior_imediato_id || null,
      dados.senha_hash,
      dados.status || 'PENDENTE',
      dados.data_admissao || null,
      agoraISO()
    ]
  );
  return registro.id;
}

async function buscarPorCpf(cpf) {
  return banco.get('SELECT * FROM usuarios WHERE cpf = ?', [cpf]);
}

async function buscarPorId(id) {
  return banco.get(`SELECT ${CAMPOS_PUBLICOS} FROM usuarios WHERE id = ?`, [id]);
}

async function buscarPorIdComSenha(id) {
  return banco.get('SELECT * FROM usuarios WHERE id = ?', [id]);
}

async function existeCpf(cpf) {
  const registro = await banco.get('SELECT id FROM usuarios WHERE cpf = ?', [cpf]);
  return Boolean(registro);
}

/**
 * Lista usuários com filtros opcionais.
 * @param {{status?:string, tipo_usuario?:string, setor?:string, busca?:string, limite?:number}} filtros
 */
async function listar(filtros = {}) {
  const condicoes = [];
  const parametros = [];

  if (filtros.status) {
    condicoes.push('status = ?');
    parametros.push(filtros.status);
  }
  if (filtros.tipo_usuario) {
    condicoes.push('tipo_usuario = ?');
    parametros.push(filtros.tipo_usuario);
  }
  if (filtros.setor) {
    condicoes.push('setor = ?');
    parametros.push(filtros.setor);
  }
  if (filtros.busca) {
    condicoes.push('(nome LIKE ? OR cpf LIKE ?)');
    parametros.push(`%${filtros.busca}%`, `%${filtros.busca.replace(/\D/g, '')}%`);
  }

  const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
  const limite = Number.isInteger(filtros.limite) ? ` LIMIT ${filtros.limite}` : '';

  return banco.all(
    `SELECT ${CAMPOS_PUBLICOS} FROM usuarios ${onde} ORDER BY nome ASC${limite}`,
    parametros
  );
}

/** Árvore completa (usada para validar hierarquia e montar times). */
async function listarArvore() {
  return banco.all(
    `SELECT id, nome, tipo_usuario, superior_imediato_id, status,
            setor, cargo, data_admissao
     FROM usuarios
     ORDER BY id ASC`
  );
}

/** Usuários aprovados que podem ser escolhidos como superior imediato. */
async function listarSuperioresDisponiveis() {
  return banco.all(
    `SELECT id, nome, setor, cargo, tipo_usuario
     FROM usuarios
     WHERE status = 'APROVADO'
       AND tipo_usuario <> 'COLABORADOR'
     ORDER BY nome ASC`
  );
}

async function listarPendentes() {
  return banco.all(
    `SELECT ${CAMPOS_PUBLICOS}
     FROM usuarios
     WHERE status = 'PENDENTE'
     ORDER BY created_at ASC`
  );
}

/** Atualiza apenas campos permitidos (nunca senha/tipo por aqui). */
async function atualizar(id, campos) {
  const permitidos = ['nome', 'telefone', 'setor', 'cargo', 'superior_imediato_id', 'data_admissao'];
  const sets = [];
  const parametros = [];

  for (const campo of permitidos) {
    if (Object.prototype.hasOwnProperty.call(campos, campo)) {
      sets.push(`${campo} = ?`);
      parametros.push(campos[campo]);
    }
  }
  if (sets.length === 0) return 0;

  parametros.push(id);
  const resultado = await banco.run(
    `UPDATE usuarios SET ${sets.join(', ')} WHERE id = ?`,
    parametros
  );
  return resultado.changes;
}

async function atualizarTipo(id, tipoNovo) {
  await banco.run('UPDATE usuarios SET tipo_usuario = ? WHERE id = ?', [tipoNovo, id]);
}

async function atualizarStatus(id, status) {
  await banco.run('UPDATE usuarios SET status = ? WHERE id = ?', [status, id]);
}

async function atualizarSenha(id, senhaHash) {
  await banco.run('UPDATE usuarios SET senha_hash = ? WHERE id = ?', [senhaHash, id]);
}

// ---------------------------------------------------------------------
// Histórico de cargo (promoções, rebaixamentos, troca de superior)
// ---------------------------------------------------------------------
async function registrarHistoricoCargo(dados) {
  await banco.run(
    `INSERT INTO historico_cargo
       (usuario_id, tipo_antigo, tipo_novo, superior_antigo_id, superior_novo_id,
        alterado_por, motivo, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dados.usuario_id,
      dados.tipo_antigo || null,
      dados.tipo_novo || null,
      dados.superior_antigo_id || null,
      dados.superior_novo_id || null,
      dados.alterado_por,
      dados.motivo || null,
      agoraISO()
    ]
  );
}

async function listarHistoricoCargo(usuarioId) {
  return banco.all(
    `SELECT h.*,
            ua.nome AS alterado_por_nome,
            sa.nome AS superior_antigo_nome,
            sn.nome AS superior_novo_nome
     FROM historico_cargo h
     LEFT JOIN usuarios ua ON ua.id = h.alterado_por
     LEFT JOIN usuarios sa ON sa.id = h.superior_antigo_id
     LEFT JOIN usuarios sn ON sn.id = h.superior_novo_id
     WHERE h.usuario_id = ?
     ORDER BY h.data DESC, h.id DESC`,
    [usuarioId]
  );
}

/** Contagem simples para o painel admin. */
async function contarPorStatus() {
  return banco.all(
    `SELECT status, COUNT(*) AS total
     FROM usuarios
     GROUP BY status`
  );
}

module.exports = {
  CAMPOS_PUBLICOS,
  criar,
  buscarPorCpf,
  buscarPorId,
  buscarPorIdComSenha,
  existeCpf,
  listar,
  listarArvore,
  listarSuperioresDisponiveis,
  listarPendentes,
  atualizar,
  atualizarTipo,
  atualizarStatus,
  atualizarSenha,
  registrarHistoricoCargo,
  listarHistoricoCargo,
  contarPorStatus
};
