// =====================================================================
// src/middlewares/auth.middleware.js
// Autenticação via JWT em cookie httpOnly (versão teste).
//
// TODO: integrar LDAP/AD futuramente. O ponto de integração é a função
// autenticarCredenciais() em src/controllers/auth.controller.js.
// =====================================================================

const jwt = require('jsonwebtoken');
const usuarioModel = require('../models/usuario.model');
const { ErroHttp } = require('../utils/http');

const NOME_COOKIE = 'cooper_token';
const SEGREDO = process.env.JWT_SECRET || 'cooper-dev-secret-troque-antes-de-producao';
const VALIDADE_SEGUNDOS = 60 * 60 * 12; // 12 horas

function gerarToken(usuario) {
  return jwt.sign({ sub: Number(usuario.id) }, SEGREDO, { expiresIn: VALIDADE_SEGUNDOS });
}

function opcoesCookie() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: VALIDADE_SEGUNDOS * 1000,
    path: '/'
  };
}

function definirCookieSessao(res, token) {
  res.cookie(NOME_COOKIE, token, opcoesCookie());
}

function limparCookieSessao(res) {
  res.clearCookie(NOME_COOKIE, { ...opcoesCookie(), maxAge: undefined });
}

function extrairToken(req) {
  if (req.cookies && req.cookies[NOME_COOKIE]) return req.cookies[NOME_COOKIE];
  const autorizacao = req.headers.authorization || '';
  if (autorizacao.startsWith('Bearer ')) return autorizacao.slice(7).trim();
  return null;
}

/** Exige sessão válida e usuário APROVADO. */
async function autenticar(req, res, next) {
  try {
    const token = extrairToken(req);
    if (!token) throw new ErroHttp(401, 'Não autenticado.');

    let payload;
    try {
      payload = jwt.verify(token, SEGREDO);
    } catch (erroToken) {
      throw new ErroHttp(401, 'Sessão inválida ou expirada.');
    }

    const usuario = await usuarioModel.buscarPorId(payload.sub);
    if (!usuario) throw new ErroHttp(401, 'Usuário não encontrado.');

    if (usuario.status !== 'APROVADO') {
      const mensagens = {
        PENDENTE: 'Seu cadastro ainda está pendente de aprovação.',
        REPROVADO: 'Seu cadastro foi reprovado. Procure o RH.',
        INATIVO: 'Seu usuário está inativo.'
      };
      throw new ErroHttp(403, mensagens[usuario.status] || 'Usuário sem acesso.');
    }

    req.usuario = usuario;
    next();
  } catch (erro) {
    next(erro);
  }
}

/**
 * Identifica a sessão quando ela existe, mas nunca bloqueia a requisição.
 * Usado pelo login para saber se deve redirecionar ao dashboard sem
 * gerar um erro 401 no console do navegador.
 */
async function identificarSessao(req, res, next) {
  try {
    const token = extrairToken(req);
    if (!token) return next();

    const payload = jwt.verify(token, SEGREDO);
    const usuario = await usuarioModel.buscarPorId(payload.sub);
    if (usuario && usuario.status === 'APROVADO') req.usuario = usuario;
  } catch (erro) {
    // Sessão ausente ou inválida: segue como visitante.
  }
  return next();
}

module.exports = {
  NOME_COOKIE,
  gerarToken,
  definirCookieSessao,
  limparCookieSessao,
  autenticar,
  identificarSessao
};
