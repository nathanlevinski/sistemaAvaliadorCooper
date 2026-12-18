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
    `SELECT sm.id AS vinculo_id, sm.cargo, sm.papel_no_setor, sm.data_inicio, sm.data_fim,
            u.id, u.nome, u.cpf, u.tipo_usuario, u.status,
            u.data_admissao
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

/** Vínculos ativos de um usuário (pode ter vários setores). */
async function membrosDoUsuario(usuarioId) {
  return banco.all(
    `SELECT sm.id AS vinculo_id, sm.setor_id, sm.cargo, sm.papel_no_setor, sm.data_inicio,
            s.nome AS setor_nome, s.status AS setor_status
     FROM setor_membros sm
     JOIN setores s ON s.id = sm.setor_id
     WHERE sm.usuario_id = ? AND sm.ativo = 1
     ORDER BY s.nome ASC`,
    [usuarioId]
  );
}

/** Todos os vínculos ativos (para montar rankings por setor). */
async function vinculosAtivosTodos() {
  return banco.all(
    `SELECT sm.setor_id, sm.usuario_id, sm.cargo, sm.papel_no_setor, sm.data_inicio,
            s.nome AS setor_nome
     FROM setor_membros sm
     JOIN setores s ON s.id = sm.setor_id
     JOIN usuarios u ON u.id = sm.usuario_id
     WHERE sm.ativo = 1 AND u.status = 'APROVADO'
     ORDER BY sm.usuario_id ASC, sm.id ASC`
  );
}

/** Linha do vínculo do par (setor, usuário), ativo ou não (UNIQUE no par). */
async function vinculoDoPar(setorId, usuarioId) {
  return banco.get(
    `SELECT * FROM setor_membros
     WHERE setor_id = ? AND usuario_id = ?
     ORDER BY id DESC LIMIT 1`,
    [setorId, usuarioId]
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

/** Setor principal de exibição: vínculo ativo por prioridade de papel. */
async function setorPrincipal(usuarioId) {
  return banco.get(
    `SELECT s.*
     FROM setor_membros sm
     JOIN setores s ON s.id = sm.setor_id
     WHERE sm.usuario_id = ? AND sm.ativo = 1
     ORDER BY CASE sm.papel_no_setor
                WHEN 'GERENTE' THEN 1
                WHEN 'LIDER' THEN 2
                ELSE 3
              END ASC, sm.id ASC
     LIMIT 1`,
    [usuarioId]
  );
}

/** Compatibilidade: o principal agora é derivado; apenas retorna o id. */
async function recalcularSetorPrincipal(usuarioId) {
  const principal = await setorPrincipal(usuarioId);
  return principal ? principal.id : null;
}

/**
 * Cria/reativa o vínculo do par (setor, usuário) com cargo e papel.
 * MOVER, não duplicar: vínculos ativos em outros setores são
 * encerrados (ativo=0, data_fim) — vale para qualquer ativação
 * (inclusão confirmada, reativação e transferência para substituto).
 * A confirmação de "já está em outro setor" continua sendo do
 * controller (Admin) antes de chamar esta função.
 */
async function ativarMembro(dados) {
  const setorId = Number(dados.setorId);
  const usuarioId = Number(dados.usuarioId);
  const papel = String(dados.papel || dados.papel_no_setor || '').toUpperCase();
  const cargo = dados.cargo === undefined || dados.cargo === null ? '' : String(dados.cargo).trim();
  if (!setorId || !usuarioId || !papelValido(papel)) {
    throw new Error('Vínculo setorial inválido.');
  }

  await banco.run(
    `UPDATE setor_membros
     SET ativo = 0, data_fim = ?
     WHERE usuario_id = ? AND ativo = 1 AND setor_id <> ?`,
    [hojeISO(), usuarioId, setorId]
  );

  const existente = await vinculoDoPar(setorId, usuarioId);
  if (existente) {
    await banco.run(
      `UPDATE setor_membros
       SET cargo = ?, papel_no_setor = ?, ativo = 1, data_inicio = ?, data_fim = NULL
       WHERE id = ?`,
      [cargo, papel, hojeISO(), existente.id]
    );
  } else {
    await banco.run(
      `INSERT INTO setor_membros
         (setor_id, usuario_id, cargo, papel_no_setor, ativo, data_inicio, data_fim)
       VALUES (?, ?, ?, ?, 1, ?, NULL)`,
      [setorId, usuarioId, cargo, papel, hojeISO()]
    );
  }

  return setorId;
}

/** Altera cargo/papel de um vínculo ativo (a qualquer momento). */
async function atualizarVinculo(setorId, usuarioId, campos) {
  const sets = [];
  const parametros = [];
  if (Object.prototype.hasOwnProperty.call(campos, 'cargo')) {
    sets.push('cargo = ?');
    parametros.push(campos.cargo);
  }
  if (Object.prototype.hasOwnProperty.call(campos, 'papel')) {
    sets.push('papel_no_setor = ?');
    parametros.push(campos.papel);
  }
  if (sets.length === 0) return 0;
  parametros.push(setorId, usuarioId);
  const resultado = await banco.run(
    `UPDATE setor_membros SET ${sets.join(', ')}
     WHERE setor_id = ? AND usuario_id = ? AND ativo = 1`,
    parametros
  );
  return resultado.changes;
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
      cargo: vinculo.cargo || '',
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
    `SELECT u.id, u.nome, u.tipo_usuario, sm.cargo, sm.setor_id, sm.papel_no_setor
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
    `SELECT u.id, u.nome, u.tipo_usuario, sm.cargo, sm.setor_id, sm.papel_no_setor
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
  vinculosAtivosTodos,
  setoresDoUsuario,
  setorPrincipal,
  vinculoAtivo,
  vinculoDoPar,
  ativarMembro,
  atualizarVinculo,
  desativarMembro,
  desativarTodos,
  transferirVinculos,
  recalcularSetorPrincipal,
  contarPapelAtivo,
  liderAtivo,
  gerenteAtivo
};
