// Rotas de usuários (cadastro administrativo, aprovação, promoção, time).
const express = require('express');
const controller = require('../controllers/usuarios.controller');
const { autenticar } = require('../middlewares/auth.middleware');
const { exigirAdmin, exigirMaster } = require('../middlewares/permissao.middleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

// Todas as rotas exigem sessão válida.
router.use(autenticar);

router.get('/', ...exigirAdmin, asyncHandler(controller.listar));
router.get('/busca', ...exigirAdmin, asyncHandler(controller.buscar));
router.get('/pendentes', ...exigirAdmin, asyncHandler(controller.pendentes));
router.get('/avaliaveis', asyncHandler(controller.avaliaveis));
router.get('/meu-setor', asyncHandler(controller.meuSetor));
router.get('/meu-time', asyncHandler(controller.meuTime));

router.post('/', ...exigirAdmin, asyncHandler(controller.criar));

router.get('/:id/historico', asyncHandler(controller.historico));
router.get('/:id', asyncHandler(controller.buscarPorId));

router.put('/:id', ...exigirAdmin, asyncHandler(controller.atualizar));
router.put('/:id/senha', ...exigirAdmin, asyncHandler(controller.redefinirSenha));
router.patch('/:id/tipo', ...exigirAdmin, asyncHandler(controller.alterarTipo));
router.patch('/:id/status', ...exigirAdmin, asyncHandler(controller.alterarStatus));

router.post('/:id/aprovar', ...exigirAdmin, asyncHandler(controller.aprovar));
router.post('/:id/reprovar', ...exigirAdmin, asyncHandler(controller.reprovar));

router.delete('/:id', ...exigirMaster, asyncHandler(controller.excluir));

module.exports = router;
