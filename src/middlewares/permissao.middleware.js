// =====================================================================
// src/middlewares/permissao.middleware.js
// Controle de acesso por tipo de usuário (item 4.5 e 4.8).
// =====================================================================

const { TIPOS_ADMIN } = require('../utils/validacao');
const { ErroHttp } = require('../utils/http');

function ehAdmin(usuario) {
  return Boolean(usuario && TIPOS_ADMIN.includes(usuario.tipo_usuario));
}

function ehMaster(usuario) {
  return Boolean(usuario && usuario.tipo_usuario === 'ADMIN_MASTER');
}

/**
 * Exige que o usuário logado tenha um dos tipos informados.
 * Uso: router.get('/', exigirTipos('ADMIN_MASTER', 'ADMIN_RH'), handler)
 */
function exigirTipos(...tipos) {
  return (req, res, next) => {
    if (!req.usuario) return next(new ErroHttp(401, 'Não autenticado.'));
    if (!tipos.includes(req.usuario.tipo_usuario)) {
      return next(new ErroHttp(403, 'Você não tem permissão para esta ação.'));
    }
    next();
  };
}

const exigirAdmin = [
  (req, res, next) => {
    if (!req.usuario) return next(new ErroHttp(401, 'Não autenticado.'));
    if (!ehAdmin(req.usuario)) {
      return next(new ErroHttp(403, 'Ação restrita aos administradores.'));
    }
    next();
  }
];

const exigirMaster = [
  (req, res, next) => {
    if (!req.usuario) return next(new ErroHttp(401, 'Não autenticado.'));
    if (!ehMaster(req.usuario)) {
      // Mensagem oficial exigida pela regra de negócio.
      return next(new ErroHttp(403, 'Ação restrita ao Admin Master'));
    }
    next();
  }
];

module.exports = { ehAdmin, ehMaster, exigirTipos, exigirAdmin, exigirMaster };
