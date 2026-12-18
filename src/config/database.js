// =====================================================================
// src/config/database.js
// ---------------------------------------------------------------------
// CAMADA ÚNICA DE ACESSO AO BANCO.
//
// Toda a aplicação (models/controllers) fala apenas com as funções
// exportadas aqui: all(), get(), run(), exec() e transaction().
// Nenhum model importa "better-sqlite3" ou "pg" diretamente.
//
// Para migrar para PostgreSQL no futuro:
//   1. npm install pg
//   2. DB_CLIENT=pg
//   3. DATABASE_URL=postgres://usuario:senha@host:5432/banco
//   4. Rodar database/schema.postgres.sql
// Nenhuma outra alteração de código é necessária.
// =====================================================================

const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

const DB_CLIENT = (process.env.DB_CLIENT || 'sqlite').toLowerCase();

const CAMINHO_BANCO_SQLITE =
  process.env.DB_PATH || path.join(__dirname, '..', '..', 'database', 'cooperalianca.db');

const CAMINHO_SCHEMA = path.join(
  __dirname,
  '..',
  '..',
  'database',
  DB_CLIENT === 'pg' ? 'schema.postgres.sql' : 'schema.sql'
);
const CAMINHO_SEED = path.join(
  __dirname,
  '..',
  '..',
  'database',
  DB_CLIENT === 'pg' ? 'seed.postgres.sql' : 'seed.sql'
);

// Contexto de transação (permite que queries dentro de transaction()
// usem a MESMA conexão no PostgreSQL).
const contextoTransacao = new AsyncLocalStorage();

let bancoSqlite = null;
let poolPostgres = null;

// Fila simples para serializar transações no SQLite (uma conexão só).
let filaTransacao = Promise.resolve();

// ---------------------------------------------------------------------
// Inicialização dos drivers
// ---------------------------------------------------------------------
function iniciarSqlite() {
  if (bancoSqlite) return bancoSqlite;
  const Database = require('better-sqlite3');
  fs.mkdirSync(path.dirname(CAMINHO_BANCO_SQLITE), { recursive: true });
  bancoSqlite = new Database(CAMINHO_BANCO_SQLITE);
  bancoSqlite.pragma('journal_mode = WAL');
  bancoSqlite.pragma('foreign_keys = ON');
  return bancoSqlite;
}

function iniciarPostgres() {
  if (poolPostgres) return poolPostgres;
  // require tardio: o pacote pg só é necessário se DB_CLIENT=pg
  const { Pool } = require('pg');
  poolPostgres = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
  });
  return poolPostgres;
}

function executorAtual() {
  const transacao = contextoTransacao.getStore();
  if (transacao) return transacao.executor;
  return DB_CLIENT === 'pg' ? iniciarPostgres() : iniciarSqlite();
}

// Converte os placeholders "?" (portáveis) para "$1, $2..." no PostgreSQL.
function converterPlaceholders(sql) {
  let indice = 0;
  return sql.replace(/\?/g, () => `$${++indice}`);
}

function normalizarParametros(params) {
  return (params || []).map((valor) => {
    if (valor === undefined) return null;
    if (typeof valor === 'boolean') return DB_CLIENT === 'pg' ? valor : (valor ? 1 : 0);
    return valor;
  });
}

// ---------------------------------------------------------------------
// API pública de consultas
// ---------------------------------------------------------------------
async function all(sql, params = []) {
  const executor = executorAtual();
  if (DB_CLIENT === 'pg') {
    const resultado = await executor.query(converterPlaceholders(sql), normalizarParametros(params));
    return resultado.rows;
  }
  return executor.prepare(sql).all(normalizarParametros(params));
}

async function get(sql, params = []) {
  const linhas = await all(sql, params);
  return linhas.length > 0 ? linhas[0] : null;
}

async function run(sql, params = []) {
  const executor = executorAtual();
  if (DB_CLIENT === 'pg') {
    const resultado = await executor.query(converterPlaceholders(sql), normalizarParametros(params));
    return { changes: resultado.rowCount, lastInsertRowid: null };
  }
  const resultado = executor.prepare(sql).run(normalizarParametros(params));
  return { changes: resultado.changes, lastInsertRowid: Number(resultado.lastInsertRowid) };
}

async function exec(sql) {
  const executor = executorAtual();
  if (DB_CLIENT === 'pg') {
    await executor.query(sql);
    return;
  }
  executor.exec(sql);
}

/**
 * Executa um bloco dentro de uma transação.
 * Uso: await transaction(async () => { await run(...); await run(...); });
 */
async function transaction(executar) {
  if (DB_CLIENT === 'pg') {
    const cliente = await iniciarPostgres().connect();
    try {
      await cliente.query('BEGIN');
      const resultado = await contextoTransacao.run({ executor: cliente }, executar);
      await cliente.query('COMMIT');
      return resultado;
    } catch (erro) {
      await cliente.query('ROLLBACK');
      throw erro;
    } finally {
      cliente.release();
    }
  }

  // SQLite: serializa transações para evitar intercalação entre requisições.
  const execucao = filaTransacao.then(async () => {
    const banco = iniciarSqlite();
    banco.exec('BEGIN IMMEDIATE');
    try {
      const resultado = await executar();
      banco.exec('COMMIT');
      return resultado;
    } catch (erro) {
      banco.exec('ROLLBACK');
      throw erro;
    }
  });
  filaTransacao = execucao.catch(() => {});
  return execucao;
}

// ---------------------------------------------------------------------
// Criação do schema e carga inicial (seed)
// ---------------------------------------------------------------------
async function colunasDaTabela(tabela) {
  if (DB_CLIENT === 'pg') {
    const linhas = await all(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_name = ?`,
      [tabela]
    );
    return linhas.map((linha) => linha.column_name);
  }
  const linhas = await all(`PRAGMA table_info(${tabela})`);
  return linhas.map((linha) => linha.name);
}

function papelDoTipoMigracao(tipo) {
  const normalizado = String(tipo || '').toUpperCase();
  if (normalizado === 'GERENTE') return 'GERENTE';
  if (normalizado === 'LIDER') return 'LIDER';
  return 'COLABORADOR';
}

/**
 * Migração v3 (usuário x setor): usuarios perde setor_id/cargo;
 * setor_membros ganha cargo (copiado do cargo antigo do usuário),
 * UNIQUE(setor_id, usuario_id) e vínculos faltantes a partir do
 * setor principal antigo. Idempotente e sem apagar usuários/vínculos.
 */
async function migrarParaV3() {
  const colunasUsuarios = await colunasDaTabela('usuarios');
  const colunasMembros = await colunasDaTabela('setor_membros');
  if (colunasUsuarios.length === 0 || colunasMembros.length === 0) return;

  if (colunasUsuarios.includes('superior_imediato_id')) {
    throw new Error(
      'Banco no formato v1 (superior_imediato_id). O sistema agora usa o modelo por setores (v3). ' +
        'Como os dados são de teste/fictícios, execute "npm run reset" para recriar o banco.'
    );
  }

  const tinhaCargoUsuario = colunasUsuarios.includes('cargo');
  const tinhaSetorUsuario = colunasUsuarios.includes('setor_id');

  if (DB_CLIENT === 'pg') {
    if (!colunasMembros.includes('cargo')) {
      await run("ALTER TABLE setor_membros ADD COLUMN cargo TEXT NOT NULL DEFAULT ''");
    }
    if (tinhaCargoUsuario) {
      await run(
        `UPDATE setor_membros SET cargo = COALESCE((SELECT cargo FROM usuarios u WHERE u.id = setor_membros.usuario_id), '')
         WHERE cargo = ''`
      );
    }
    if (tinhaSetorUsuario && tinhaCargoUsuario) {
      await run(
        `INSERT INTO setor_membros (setor_id, usuario_id, cargo, papel_no_setor, ativo, data_inicio, data_fim)
         SELECT u.setor_id, u.id, COALESCE(u.cargo, ''),
                CASE WHEN u.tipo_usuario = 'GERENTE' THEN 'GERENTE'
                     WHEN u.tipo_usuario = 'LIDER' THEN 'LIDER' ELSE 'COLABORADOR' END,
                1, CURRENT_DATE::text, NULL
         FROM usuarios u
         WHERE u.setor_id IS NOT NULL
           AND u.tipo_usuario NOT IN ('ADMIN_RH', 'ADMIN_MASTER')
           AND NOT EXISTS (SELECT 1 FROM setor_membros sm WHERE sm.setor_id = u.setor_id AND sm.usuario_id = u.id)`
      );
    }
    // Limpeza v3.1: um só vínculo ativo por usuário (o mais recente).
    await run(
      `UPDATE setor_membros SET ativo = 0, data_fim = CURRENT_DATE::text
       WHERE ativo = 1 AND EXISTS (
         SELECT 1 FROM setor_membros o
         WHERE o.usuario_id = setor_membros.usuario_id AND o.ativo = 1
           AND (o.data_inicio > setor_membros.data_inicio
                OR (o.data_inicio = setor_membros.data_inicio AND o.id > setor_membros.id))
       )`
    );
    await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_setor_membros_unico ON setor_membros (setor_id, usuario_id)');
    if (tinhaSetorUsuario) await run('ALTER TABLE usuarios DROP COLUMN IF EXISTS setor_id');
    if (tinhaCargoUsuario) await run('ALTER TABLE usuarios DROP COLUMN IF EXISTS cargo');
    return;
  }

  // SQLite
  if (!colunasMembros.includes('cargo')) {
    await run("ALTER TABLE setor_membros ADD COLUMN cargo TEXT NOT NULL DEFAULT ''");
  }

  if (tinhaCargoUsuario) {
    await run(
      `UPDATE setor_membros
       SET cargo = COALESCE((SELECT cargo FROM usuarios u WHERE u.id = setor_membros.usuario_id), '')
       WHERE cargo = '' OR cargo IS NULL`
    );
  }

  if (tinhaSetorUsuario) {
    const { hojeISO } = require('../utils/datas');
    const semVinculo = await all(
      `SELECT u.id, u.setor_id, ${tinhaCargoUsuario ? 'u.cargo' : "'' AS cargo"}, u.tipo_usuario
       FROM usuarios u
       WHERE u.setor_id IS NOT NULL
         AND u.tipo_usuario NOT IN ('ADMIN_RH', 'ADMIN_MASTER')
         AND NOT EXISTS (
           SELECT 1 FROM setor_membros sm
           WHERE sm.setor_id = u.setor_id AND sm.usuario_id = u.id
         )`
    );
    for (const linha of semVinculo) {
      await run(
        `INSERT INTO setor_membros
           (setor_id, usuario_id, cargo, papel_no_setor, ativo, data_inicio, data_fim)
         VALUES (?, ?, ?, ?, 1, ?, NULL)`,
        [linha.setor_id, linha.id, linha.cargo || '', papelDoTipoMigracao(linha.tipo_usuario), hojeISO()]
      );
    }
  }

  // Um vínculo por par (setor, usuário): em duplicatas fica o ativo/mais recente.
  await run(
    `DELETE FROM setor_membros
     WHERE EXISTS (
       SELECT 1 FROM setor_membros o
       WHERE o.setor_id = setor_membros.setor_id
         AND o.usuario_id = setor_membros.usuario_id
         AND (o.ativo > setor_membros.ativo
              OR (o.ativo = setor_membros.ativo AND o.id > setor_membros.id))
     )`
  );
  await run(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_setor_membros_unico ON setor_membros (setor_id, usuario_id)'
  );

  // Limpeza v3.1: um só vínculo ativo por usuário (o mais recente por
  // data_inicio/id); os demais são encerrados, histórico preservado.
  const { hojeISO: hojeMigracao } = require('../utils/datas');
  await run(
    `UPDATE setor_membros
     SET ativo = 0, data_fim = ?
     WHERE ativo = 1 AND EXISTS (
       SELECT 1 FROM setor_membros o
       WHERE o.usuario_id = setor_membros.usuario_id AND o.ativo = 1
         AND (o.data_inicio > setor_membros.data_inicio
              OR (o.data_inicio = setor_membros.data_inicio AND o.id > setor_membros.id))
     )`,
    [hojeMigracao()]
  );

  await run('DROP INDEX IF EXISTS idx_usuarios_setor');
  if (tinhaSetorUsuario) await run('ALTER TABLE usuarios DROP COLUMN setor_id');
  if (tinhaCargoUsuario) await run('ALTER TABLE usuarios DROP COLUMN cargo');
}

async function inicializarBanco() {
  const schema = fs.readFileSync(CAMINHO_SCHEMA, 'utf8');
  await exec(schema);

  await migrarParaV3();

  const total = await get('SELECT COUNT(*) AS total FROM usuarios');
  const jaPossuiDados = total && Number(total.total) > 0;

  if (!jaPossuiDados) {
    const seed = fs.readFileSync(CAMINHO_SEED, 'utf8');
    await exec(seed);
    console.log('[banco] Seed inicial aplicado com sucesso.');
  }
}

async function fecharBanco() {
  if (bancoSqlite) {
    bancoSqlite.close();
    bancoSqlite = null;
  }
  if (poolPostgres) {
    await poolPostgres.end();
    poolPostgres = null;
  }
}

module.exports = {
  DB_CLIENT,
  CAMINHO_BANCO_SQLITE,
  all,
  get,
  run,
  exec,
  transaction,
  inicializarBanco,
  fecharBanco
};
