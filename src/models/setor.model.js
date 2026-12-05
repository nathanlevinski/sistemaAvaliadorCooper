// =====================================================================
// src/models/setor.model.js
// Setores e vínculos setoriais (setor_membros).
// O vínculo ativo é a fonte de verdade das permissões de avaliação.
// =====================================================================

const banco = require('../config/database');
const { agoraISO, hojeISO } = require('../utils/datas');

const PAPEIS = ['GERENTE', 'LIDER', 'COLABORADOR'];

function papelValido(papel) {
  return PAPEIS.includes(String(papel || '').toUpperCase());
}

// ---------------------------------------------------------------------
// Setores
// ---------------------------------------------------------------------
async function listar({ incluirPausados = true } = {}) {
  const filtro = incluirPausados ? '' : "WHERE s.status = 'ATIVO'";
  return banco.all(
    `SELECT s.id, s.nome, s.descricao, s.status, s.created_at,
            (SELECT COUNT(*) FROM setor_membros sm
              WHERE sm.setor_id = s.id AND sm.ativo = 1) AS total_membros,
            (SELECT COUNT(*) FROM setor_membros sm
              JOIN usuarios u ON u.id = sm.usuario_id
              WHERE sm.setor_id = s.id AND sm.ativo = 1
                AND sm.papel_no_setor = 'LIDER' AND u.status = 'APROVADO') AS total_lideres,
            (SELECT COUNT(*) FROM setor_membros sm
              JOIN usuarios u ON u.id = sm.usuario_id
              WHERE sm.setor_id = s.id AND sm.ativo = 1
                AND sm.papel_no_setor = 'GERENTE' AND u.status = 'APROVADO') AS total_gerentes
     FROM setores s
     ${filtro}
     ORDER BY s.nome ASC`
  );
}

async function buscarPorId(id) {
  return banco.get('SELECT * FROM setores WHERE id = ?', [id]);
}

async function buscarPorNome(nome) {
  return banco.get('SELECT * FROM setores WHERE nome = ?', [nome]);
}

async function criar(dados) {
  const registro = await banco.get(
    `INSERT INTO setores (nome, descricao, status, created_at)
     VALUES (?, ?, ?, ?)
     RETURNING id`,
    [dados.nome, dados.descricao || null, dados.status || 'ATIVO', agoraISO()]
  );
  return registro.id;
}

async function atualizar(id, campos) {
  const permitidos = ['nome', 'descricao', 'status'];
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
    `UPDATE setores SET ${sets.join(', ')} WHERE id = ?`,
    parametros
  );
  return resultado.changes;
}

async function contarPorStatus() {
  return banco.all('SELECT status, COUNT(*) AS total FROM setores GROUP BY status');
}

// ---------------------------------------------------------------------
// Vínculos
// ---------------------------------------------------------------------
async function membrosAtivos(setorId) {
  return banco.all(
    `SELECT sm.id AS vinculo_id, sm.papel_no_setor, sm.data_inicio, sm.data_fim,
            u.id, u.nome, u.cpf, u.cargo, u.tipo_usuario, u.status,
            u.data_admissao, u.setor_id
     FROM setor_membros sm
     JOIN usuarios u ON u.id = sm.usuario_id
     WHERE sm.setor_id = ? AND sm.ativo = 1
     ORDER BY CASE sm.papel_no_setor
                WHEN 'GERENTE' THEN 1
                WHEN 'LIDER' THEN 2
                ELSE 3
              END ASC,
              u.nome ASC`,
    [setorId]
  );
}

async function todosMembros(setorId) {
  return banco.all(
    `SELECT sm.*, u.nome, u.tipo_usuario, u.status
     FROM setor_membros sm
     JOIN usuarios u ON u.id = sm.usuario_id
     WHERE sm.setor_id = ?
     ORDER BY sm.ativo DESC, sm.data_inicio DESC`,
    [setorId]
  );
}

/** Vínculos ativos de um usuário (GERENTE pode ter vários setores). */
async function membrosDoUsuario(usuarioId) {
  return banco.all(
    `SELECT sm.id AS vinculo_id, sm.setor_id, sm.papel_no_setor, sm.data_inicio,
            s.nome AS setor_nome, s.status AS setor_status
     FROM setor_membros sm
     JOIN setores s ON s.id = sm.setor_id
     WHERE sm.usuario_id = ? AND sm.ativo = 1
     ORDER BY s.nome ASC`,
    [usuarioId]
  );
}

async function vinculoAtivo(setorId, usuarioId) {
  return banco.get(
    `SELECT * FROM setor_membros
     WHERE setor_id = ? AND usuario_id = ? AND ativo = 1
     ORDER BY id DESC LIMIT 1`,
    [setorId, usuarioId]
  );
}

async function setoresDoUsuario(usuarioId) {
  return membrosDoUsuario(usuarioId);
}

/** Setor principal de exibição (usuarios.setor_id, com fallback no vínculo). */
async function setorPrincipal(usuarioId) {
  const registro = await banco.get(
    `SELECT s.*
     FROM usuarios u
     JOIN setores s ON s.id = u.setor_id
     WHERE u.id = ?`,
    [usuarioId]
  );
  if (registro) return registro;

  return banco.get(
    `SELECT s.*
     FROM setor_membros sm
     JOIN setores s ON s.id = sm.setor_id
     WHERE sm.usuario_id = ? AND sm.ativo = 1
     ORDER BY CASE sm.papel_no_setor
                WHEN 'GERENTE' THEN 1
                WHEN 'LIDER' THEN 2
                ELSE 3
              END ASC, s.nome ASC
     LIMIT 1`,
    [usuarioId]
  );
}

async function recalcularSetorPrincipal(usuarioId) {
  const atual = await banco.get('SELECT setor_id FROM usuarios WHERE id = ?', [usuarioId]);
  if (!atual) return null;

  if (atual.setor_id) {
    const aindaAtivo = await vinculoAtivo(atual.setor_id, usuarioId);
    if (aindaAtivo) return atual.setor_id;
  }

  const proximo = await banco.get(
    `SELECT setor_id FROM setor_membros
     WHERE usuario_id = ? AND ativo = 1
     ORDER BY CASE papel_no_setor
                WHEN 'GERENTE' THEN 1
                WHEN 'LIDER' THEN 2
                ELSE 3
              END ASC,
              id ASC
     LIMIT 1`,
    [usuarioId]
  );
  const setorId = proximo ? proximo.setor_id : null;
  await banco.run('UPDATE usuarios SET setor_id = ? WHERE id = ?', [setorId, usuarioId]);
  return setorId;
}

/**
 * Cria/reativa um vínculo.
 * - Colaborador/Líder: encerra outros vínculos ativos (1 setor por vez).
 * - Gerente: pode manter vários setores.
 */
async function ativarMembro(dados) {
  const setorId = Number(dados.setorId);
  const usuarioId = Number(dados.usuarioId);
  const papel = String(dados.papel || dados.papel_no_setor || '').toUpperCase();
  if (!setorId || !usuarioId || !papelValido(papel)) {
    throw new Error('Vínculo setorial inválido.');
  }

  if (papel !== 'GERENTE') {
    await banco.run(
      `UPDATE setor_membros
       SET ativo = 0, data_fim = ?
       WHERE usuario_id = ? AND ativo = 1 AND setor_id <> ?`,
      [hojeISO(), usuarioId, setorId]
    );
  }

  const existente = await vinculoAtivo(setorId, usuarioId);
  if (existente) {
    if (existente.papel_no_setor !== papel) {
      await banco.run('UPDATE setor_membros SET papel_no_setor = ? WHERE id = ?', [
        papel,
        existente.id
      ]);
    }
  } else {
    await banco.run(
      `INSERT INTO setor_membros
         (setor_id, usuario_id, papel_no_setor, ativo, data_inicio, data_fim)
       VALUES (?, ?, ?, 1, ?, NULL)`,
      [setorId, usuarioId, papel, hojeISO()]
    );
  }

  if (papel !== 'GERENTE' || dados.definirPrincipal !== false) {
    await banco.run('UPDATE usuarios SET setor_id = ? WHERE id = ?', [setorId, usuarioId]);
  } else {
    await banco.run('UPDATE usuarios SET setor_id = ? WHERE id = ? AND setor_id IS NULL', [
      setorId,
      usuarioId
    ]);
  }

  return setorId;
}

async function desativarMembro(setorId, usuarioId) {
  const resultado = await banco.run(
    `UPDATE setor_membros
     SET ativo = 0, data_fim = ?
     WHERE setor_id = ? AND usuario_id = ? AND ativo = 1`,
    [hojeISO(), setorId, usuarioId]
  );
  await recalcularSetorPrincipal(usuarioId);
  return resultado.changes;
}

async function desativarTodos(usuarioId, excetoSetorId = null) {
  if (excetoSetorId) {
    await banco.run(
      `UPDATE setor_membros SET ativo = 0, data_fim = ?
       WHERE usuario_id = ? AND ativo = 1 AND setor_id <> ?`,
      [hojeISO(), usuarioId, excetoSetorId]
    );
  } else {
    await banco.run(
      `UPDATE setor_membros SET ativo = 0, data_fim = ?
       WHERE usuario_id = ? AND ativo = 1`,
      [hojeISO(), usuarioId]
    );
  }
  await recalcularSetorPrincipal(usuarioId);
}

/**
 * Transfere os vínculos de um usuário para outro (substituição de
 * Líder/Gerente). Retorna os vínculos transferidos.
 */
async function transferirVinculos(deUsuarioId, paraUsuarioId, papeis = ['LIDER', 'GERENTE']) {
  const vinculos = await membrosDoUsuario(deUsuarioId);
  const filtrados = vinculos.filter((vinculo) => papeis.includes(vinculo.papel_no_setor));
  const transferidos = [];

  for (const vinculo of filtrados) {
    await banco.run(
      `UPDATE setor_membros SET ativo = 0, data_fim = ?
       WHERE setor_id = ? AND usuario_id = ? AND ativo = 1`,
      [hojeISO(), vinculo.setor_id, deUsuarioId]
    );
    await ativarMembro({
      setorId: vinculo.setor_id,
      usuarioId: paraUsuarioId,
      papel: vinculo.papel_no_setor
    });
    transferidos.push({
      setor_id: vinculo.setor_id,
      setor_nome: vinculo.setor_nome,
      papel_no_setor: vinculo.papel_no_setor
    });
  }

  await recalcularSetorPrincipal(deUsuarioId);
  await recalcularSetorPrincipal(paraUsuarioId);
  return transferidos;
}

async function contarPapelAtivo(setorId, papel) {  const registro = await banco.get(
    `SELECT COUNT(*) AS total
     FROM setor_membros sm
     JOIN usuarios u ON u.id = sm.usuario_id
     WHERE sm.setor_id = ? AND sm.ativo = 1
       AND sm.papel_no_setor = ? AND u.status = 'APROVADO'`,
    [setorId, papel]
  );
  return registro ? Number(registro.total) : 0;
}

async function liderAtivo(setorId) {
  return banco.get(
    `SELECT u.id, u.nome, u.tipo_usuario, u.cargo, u.setor_id
     FROM setor_membros sm
     JOIN usuarios u ON u.id = sm.usuario_id
     WHERE sm.setor_id = ? AND sm.ativo = 1
       AND sm.papel_no_setor = 'LIDER' AND u.status = 'APROVADO'
     ORDER BY sm.data_inicio ASC, u.nome ASC
     LIMIT 1`,
    [setorId]
  );
}

async function gerenteAtivo(setorId) {
  return banco.get(
    `SELECT u.id, u.nome, u.tipo_usuario, u.cargo, u.setor_id
     FROM setor_membros sm
     JOIN usuarios u ON u.id = sm.usuario_id
     WHERE sm.setor_id = ? AND sm.ativo = 1
       AND sm.papel_no_setor = 'GERENTE' AND u.status = 'APROVADO'
     ORDER BY sm.data_inicio ASC, u.nome ASC
     LIMIT 1`,
    [setorId]
  );
}

module.exports = {
  PAPEIS,
  papelValido,
  listar,
  buscarPorId,
  buscarPorNome,
  criar,
  atualizar,
  contarPorStatus,
  membrosAtivos,
  todosMembros,
  membrosDoUsuario,
  setoresDoUsuario,
  setorPrincipal,
  vinculoAtivo,
  ativarMembro,
  desativarMembro,
  desativarTodos,
  transferirVinculos,
  recalcularSetorPrincipal,
  contarPapelAtivo,
  liderAtivo,
  gerenteAtivo
};
