// Rotas de fechamento mensal e prêmios.
const express = require('express');
const controller = require('../controllers/fechamento.controller');
const { autenticar } = require('../middlewares/auth.middleware');
const { exigirAdmin, exigirMaster } = require('../middlewares/permissao.middleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(autenticar);

router.get('/', ...exigirAdmin, asyncHandler(controller.listar));
router.get('/:mes/status', asyncHandler(controller.status));
router.get('/:mes/preview', ...exigirAdmin, asyncHandler(controller.preview));
router.get('/:mes/resultados', asyncHandler(controller.resultados));
router.get('/:mes/resumo', ...exigirAdmin, asyncHandler(controller.resumo));

router.post('/:mes/fechar', ...exigirAdmin, asyncHandler(controller.fechar));
router.post('/:mes/reabrir', ...exigirMaster, asyncHandler(controller.reabrir));

router.put(
  '/resultados/:id/premio',
  ...exigirAdmin,
  asyncHandler(controller.editarPremio)
);

module.exports = router;
