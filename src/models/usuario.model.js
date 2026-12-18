// =====================================================================
// src/models/usuario.model.js
// Acesso a dados de usuários e histórico de cargo/setor.
// Somente SQL portável (SQLite/PostgreSQL).
// =====================================================================

const banco = require('../config/database');
const { agoraISO } = require('../utils/datas');

// Usuário não tem setor/cargo próprios (v3). Os campos setor/setor_id/
// cargo abaixo são derivados SOMENTE para exibição, a partir do vínculo
// principal (papel GERENTE > LIDER > COLABORADOR, depois o mais antigo).
const ORDEM_VINCULO_PRINCIPAL = `CASE sm.papel_no_setor
        WHEN 'GERENTE' THEN 1
        WHEN 'LIDER' THEN 2
        ELSE 3
      END ASC, sm.id ASC`;

const CAMPOS_PUBLICOS = `
  u.id, u.nome, u.cpf, u.telefone,
  (SELECT sm.setor_id FROM setor_membros sm
    WHERE sm.usuario_id = u.id AND sm.ativo = 1
    ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS setor_id,
  (SELECT s.nome FROM setor_membros sm
    JOIN setores s ON s.id = sm.setor_id
    WHERE sm.usuario_id = u.id AND sm.ativo = 1
    ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS setor,
  (SELECT s.status FROM setor_membros sm
    JOIN setores s ON s.id = sm.setor_id
    WHERE sm.usuario_id = u.id AND sm.ativo = 1
    ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS setor_status,
  (SELECT sm.cargo FROM setor_membros sm
    WHERE sm.usuario_id = u.id AND sm.ativo = 1
    ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS cargo,
  u.tipo_usuario, u.status, u.data_admissao, u.created_at
`;

async function criar(dados) {
  const registro = await banco.get(
    `INSERT INTO usuarios
       (nome, cpf, telefone, tipo_usuario,
        senha_hash, status, data_admissao, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
    [
      dados.nome,
      dados.cpf,
      dados.telefone || null,
      dados.tipo_usuario,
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
  return banco.get(
    `SELECT ${CAMPOS_PUBLICOS} FROM usuarios u WHERE u.id = ?`,
    [id]
  );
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
 * @param {{status?:string, tipo_usuario?:string, setor?:string|number,
 *          setor_id?:number, busca?:string, limite?:number}} filtros
 */
async function listar(filtros = {}) {
  const condicoes = [];
  const parametros = [];

  if (filtros.status) {
    condicoes.push('u.status = ?');
    parametros.push(filtros.status);
  }
  if (filtros.tipo_usuario) {
    condicoes.push('u.tipo_usuario = ?');
    parametros.push(filtros.tipo_usuario);
  }
  // Filtro por setor considera QUALQUER vínculo ativo (não só o principal).
  if (filtros.setor_id) {
    condicoes.push(
      'EXISTS (SELECT 1 FROM setor_membros sm WHERE sm.usuario_id = u.id AND sm.ativo = 1 AND sm.setor_id = ?)'
    );
    parametros.push(filtros.setor_id);
  } else if (filtros.setor) {
    const comoNumero = Number(filtros.setor);
    if (Number.isInteger(comoNumero) && String(comoNumero) === String(filtros.setor).trim()) {
      condicoes.push(
        'EXISTS (SELECT 1 FROM setor_membros sm WHERE sm.usuario_id = u.id AND sm.ativo = 1 AND sm.setor_id = ?)'
      );
      parametros.push(comoNumero);
    } else {
      condicoes.push(
        `EXISTS (SELECT 1 FROM setor_membros sm
                 JOIN setores s ON s.id = sm.setor_id
                 WHERE sm.usuario_id = u.id AND sm.ativo = 1 AND s.nome = ?)`
      );
      parametros.push(filtros.setor);
    }
  }
  if (filtros.busca) {
    condicoes.push('(u.nome LIKE ? OR u.cpf LIKE ?)');
    parametros.push(`%${filtros.busca}%`, `%${filtros.busca.replace(/\D/g, '')}%`);
  }

  const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
  const limite = Number.isInteger(filtros.limite) ? ` LIMIT ${filtros.limite}` : '';

  return banco.all(
    `SELECT ${CAMPOS_PUBLICOS},
            (SELECT sm.papel_no_setor
               FROM setor_membros sm
              WHERE sm.usuario_id = u.id AND sm.ativo = 1
              ORDER BY CASE sm.papel_no_setor
                         WHEN 'GERENTE' THEN 1
                         WHEN 'LIDER' THEN 2
                         ELSE 3
                       END ASC, sm.id ASC
              LIMIT 1) AS papel_no_setor
     FROM usuarios u
     ${onde}
     ORDER BY u.nome ASC${limite}`,
    parametros
  );
}

/** Dados leves para montar mapas e rankings (setor/cargo derivados do vínculo principal). */
async function listarArvore() {
  return banco.all(
    `SELECT u.id, u.nome, u.tipo_usuario, u.status, u.data_admissao,
            (SELECT sm.setor_id FROM setor_membros sm
              WHERE sm.usuario_id = u.id AND sm.ativo = 1
              ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS setor_id,
            (SELECT s.nome FROM setor_membros sm
              JOIN setores s ON s.id = sm.setor_id
              WHERE sm.usuario_id = u.id AND sm.ativo = 1
              ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS setor,
            (SELECT s.status FROM setor_membros sm
              JOIN setores s ON s.id = sm.setor_id
              WHERE sm.usuario_id = u.id AND sm.ativo = 1
              ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS setor_status,
            (SELECT sm.cargo FROM setor_membros sm
              WHERE sm.usuario_id = u.id AND sm.ativo = 1
              ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS cargo,
            (SELECT sm.papel_no_setor FROM setor_membros sm
              WHERE sm.usuario_id = u.id AND sm.ativo = 1
              ORDER BY ${ORDEM_VINCULO_PRINCIPAL} LIMIT 1) AS papel_no_setor
     FROM usuarios u
     ORDER BY u.id ASC`
  );
}

async function listarPendentes() {
  return banco.all(
    `SELECT ${CAMPOS_PUBLICOS}
     FROM usuarios u
     WHERE u.status = 'PENDENTE'
     ORDER BY u.created_at ASC`
  );
}

/** Normaliza para busca: minúsculo, sem acentos, espaços colapsados. */
function normalizarTextoBusca(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Busca de usuários ATIVOS por nome OU CPF (autocomplete de
 * "Adicionar membro"). Sem filtro por tipo/papel/setor e sem limite:
 * retorna TODOS os ativos que casam com o trecho, comparando com
 * normalização (minúsculo, sem acento no nome; só dígitos no CPF).
 * Quem decide duplicidade/outro setor/administrador é o controller
 * de setores ao adicionar.
 */
async function buscarAtivos(termo) {
  const termoNome = normalizarTextoBusca(termo);
  const termoDigitos = String(termo || '').replace(/\D/g, '');

  const todos = await banco.all(
    `SELECT u.id, u.nome, u.cpf, u.telefone, u.tipo_usuario, u.data_admissao
     FROM usuarios u
     WHERE u.status = 'APROVADO'
     ORDER BY u.nome ASC`
  );

  if (!termoNome && !termoDigitos) return todos;

  return todos.filter((usuario) => {
    const nomeNormalizado = normalizarTextoBusca(usuario.nome);
    const cpfDigitos = String(usuario.cpf || '').replace(/\D/g, '');
    return (
      (termoNome && nomeNormalizado.includes(termoNome)) ||
      (termoDigitos && cpfDigitos.includes(termoDigitos))
    );
  });
}

/** Atualiza apenas campos do cadastro (nunca senha/tipo/setor/cargo). */
async function atualizar(id, campos) {
  const permitidos = ['nome', 'telefone', 'data_admissao'];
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
// Histórico de cargo / setor
// ---------------------------------------------------------------------
async function registrarHistoricoCargo(dados) {
  await banco.run(
    `INSERT INTO historico_cargo
       (usuario_id, tipo_antigo, tipo_novo, setor_antigo_id, setor_novo_id,
        papel_antigo, papel_novo, alterado_por, motivo, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dados.usuario_id,
      dados.tipo_antigo || null,
      dados.tipo_novo || null,
      dados.setor_antigo_id || null,
      dados.setor_novo_id || null,
      dados.papel_antigo || null,
      dados.papel_novo || null,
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
            sa.nome AS setor_antigo_nome,
            sn.nome AS setor_novo_nome
     FROM historico_cargo h
     LEFT JOIN usuarios ua ON ua.id = h.alterado_por
     LEFT JOIN setores sa ON sa.id = h.setor_antigo_id
     LEFT JOIN setores sn ON sn.id = h.setor_novo_id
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
  listarPendentes,
  buscarAtivos,
  normalizarTextoBusca,
  atualizar,
  atualizarTipo,
  atualizarStatus,
  atualizarSenha,
  registrarHistoricoCargo,
  listarHistoricoCargo,
  contarPorStatus
};
