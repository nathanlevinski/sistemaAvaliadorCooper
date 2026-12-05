// Rotas administrativas: estatísticas, auditoria e relatórios CSV.
const express = require('express');
const controller = require('../controllers/admin.controller');
const { autenticar } = require('../middlewares/auth.middleware');
const { exigirAdmin } = require('../middlewares/permissao.middleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(autenticar, ...exigirAdmin);

router.get('/estatisticas', asyncHandler(controller.estatisticas));
router.get('/auditoria', asyncHandler(controller.auditoria));
router.get('/usuarios-visiveis', asyncHandler(controller.usuariosParaRelatorio));

router.get('/relatorios/mensal.csv', asyncHandler(controller.relatorioMensalCsv));
router.get('/relatorios/funcionario.csv', asyncHandler(controller.relatorioFuncionarioCsv));
router.get('/relatorios/premiacoes.csv', asyncHandler(controller.relatorioPremiacoesCsv));
router.get('/relatorios/auditoria.csv', asyncHandler(controller.relatorioAuditoriaCsv));
router.get('/relatorios/setor.csv', asyncHandler(controller.relatorioSetorCsv));

module.exports = router;
