// Rotas de setores: CRUD, status e vínculos de membros.
const express = require('express');
const controller = require('../controllers/setores.controller');
const { autenticar } = require('../middlewares/auth.middleware');
const { exigirAdmin } = require('../middlewares/permissao.middleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(autenticar, ...exigirAdmin);

router.get('/', asyncHandler(controller.listar));
router.post('/', asyncHandler(controller.criar));

router.get('/:id', asyncHandler(controller.buscarPorId));
router.put('/:id', asyncHandler(controller.atualizar));
router.patch('/:id/status', asyncHandler(controller.alterarStatus));
router.get('/:id/historico', asyncHandler(controller.historico));

router.post('/:id/membros', asyncHandler(controller.adicionarMembro));
router.put('/:id/membros/:usuarioId', asyncHandler(controller.editarMembro));
router.delete('/:id/membros/:usuarioId', asyncHandler(controller.removerMembro));

module.exports = router;
