// Rotas de pontos: motivos, lançamentos, extrato e painel.
const express = require('express');
const controller = require('../controllers/pontos.controller');
const dashboardController = require('../controllers/dashboard.controller');
const { autenticar } = require('../middlewares/auth.middleware');
const { exigirAdmin, exigirMaster } = require('../middlewares/permissao.middleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(autenticar);

router.get('/motivos', asyncHandler(controller.listarMotivos));
router.post('/motivos', ...exigirMaster, asyncHandler(controller.criarMotivo));
router.put('/motivos/:id', ...exigirMaster, asyncHandler(controller.atualizarMotivo));
router.delete('/motivos/:id', ...exigirMaster, asyncHandler(controller.desativarMotivo));

router.post('/lancamentos', asyncHandler(controller.lancar));
router.get('/lancamentos', asyncHandler(controller.listarLancamentos));
router.delete(
  '/lancamentos/:id',
  ...exigirAdmin,
  asyncHandler(controller.excluirLancamento)
);

router.get('/extrato', asyncHandler(controller.extrato));
router.get('/painel', asyncHandler(controller.painel));
router.get('/dashboard', asyncHandler(dashboardController.dashboard));

module.exports = router;
