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
async function colunasDaTabelaUsuarios() {
  if (DB_CLIENT === 'pg') {
    const linhas = await all(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_name = 'usuarios'`
    );
    return linhas.map((linha) => linha.column_name);
  }
  const linhas = await all('PRAGMA table_info(usuarios)');
  return linhas.map((linha) => linha.name);
}

async function garantirSchemaV2() {
  const colunas = await colunasDaTabelaUsuarios();
  if (colunas.length === 0) return;

  if (colunas.includes('superior_imediato_id') && !colunas.includes('setor_id')) {
    throw new Error(
      'Banco no formato v1 (superior_imediato_id). O sistema agora usa setores. ' +
        'Como os dados são de teste/fictícios, execute "npm run reset" para recriar o banco no modelo v2.'
    );
  }
}

async function inicializarBanco() {
  const schema = fs.readFileSync(CAMINHO_SCHEMA, 'utf8');
  await exec(schema);

  await garantirSchemaV2();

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
