// =====================================================================
// server.js
// Ponto de entrada do Sistema de Avaliação Cooperaliança.
// Executar: npm install && npm start  ->  http://localhost:3000
// =====================================================================

const fs = require('fs');
const path = require('path');

// Carregador simples de .env (sem dependência externa).
(function carregarEnv() {
  const arquivo = path.join(__dirname, '.env');
  if (!fs.existsSync(arquivo)) return;

  const conteudo = fs.readFileSync(arquivo, 'utf8');
  for (const linha of conteudo.split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const separador = limpa.indexOf('=');
    if (separador === -1) continue;
    const chave = limpa.slice(0, separador).trim();
    const valor = limpa.slice(separador + 1).trim().replace(/^["']|["']$/g, '');
    if (process.env[chave] === undefined) process.env[chave] = valor;
  }
})();

const express = require('express');
const cookieParser = require('cookie-parser');

const banco = require('./src/config/database');
const { ErroHttp } = require('./src/utils/http');
const { resolverIp } = require('./src/utils/rede');

const app = express();
const PORTA = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Cabeçalhos básicos de segurança (servidor interno / versão teste).
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Arquivos estáticos (HTML, CSS, JS).
app.use(
  express.static(path.join(__dirname, 'public'), {
    extensions: ['html'],
    maxAge: 0
  })
);

// ---------------------------------------------------------------------
// API
// ---------------------------------------------------------------------
app.use('/api/auth', require('./src/routes/auth.routes'));
app.use('/api/usuarios', require('./src/routes/usuarios.routes'));
app.use('/api/setores', require('./src/routes/setores.routes'));
app.use('/api/pontos', require('./src/routes/pontos.routes'));
app.use('/api/ranking', require('./src/routes/ranking.routes'));
app.use('/api/fechamentos', require('./src/routes/fechamento.routes'));
app.use('/api/admin', require('./src/routes/admin.routes'));

app.get('/api/saude', (req, res) => {
  res.json({ ok: true, servico: 'avaliacao-cooperalianca', banco: banco.DB_CLIENT });
});

// Raiz -> tela de login.
app.get('/', (req, res) => res.redirect('/pages/login.html'));

// 404 de API em JSON (evita devolver HTML para fetch).
app.use('/api', (req, res) => {
  res.status(404).json({ erro: 'Rota de API não encontrada.' });
});

// 404 de páginas.
app.use((req, res) => {
  res.status(404).send('Página não encontrada. Volte ao sistema em /pages/login.html');
});

// ---------------------------------------------------------------------
// Tratamento central de erros
// ---------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((erro, req, res, next) => {
  if (res.headersSent) return next(erro);

  let status = erro.status || 500;
  let mensagem = erro.message || 'Erro interno no servidor.';

  if (erro.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    status = 409;
    mensagem = 'Já existe um registro com este valor único (CPF ou código).';
  }
  if (erro.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    status = 400;
    mensagem = 'Registro vinculado a outro cadastro. Verifique os dados.';
  }

  if (status >= 500) {
    console.error('[erro]', erro);
    mensagem = 'Erro interno no servidor. Tente novamente.';
  }

  const corpo = { erro: mensagem };
  if (erro.detalhes) corpo.detalhes = erro.detalhes;
  return res.status(status).json(corpo);
});

// ---------------------------------------------------------------------
// Inicialização
// ---------------------------------------------------------------------
async function iniciar() {
  await banco.inicializarBanco();

  app.listen(PORTA, HOST, () => {
    const ip = resolverIp();
    console.log('');
    console.log('  Sistema de Avaliação Cooperaliança');
    console.log('  ----------------------------------');
    console.log(`  Local:   http://localhost:${PORTA}`);
    if (ip) console.log(`  Rede:    http://${ip}:${PORTA}`);
    console.log(`  Banco:   ${banco.DB_CLIENT}`);
    console.log('');
  });
}

if (require.main === module) {
  iniciar().catch((erro) => {
    console.error('[startup] Falha ao iniciar:', erro);
    process.exit(1);
  });
}

module.exports = app;
