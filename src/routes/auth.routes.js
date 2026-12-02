// Rotas públicas e de sessão.
const express = require('express');
const controller = require('../controllers/auth.controller');
const { autenticar, identificarSessao } = require('../middlewares/auth.middleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.post('/cadastro', asyncHandler(controller.cadastrar));
router.post('/login', asyncHandler(controller.login));
router.post('/logout', asyncHandler(controller.logout));
router.get('/sessao', identificarSessao, asyncHandler(controller.sessao));
router.get('/me', autenticar, asyncHandler(controller.me));
router.get('/superiores', asyncHandler(controller.listarSuperiores));
router.get('/opcoes-cadastro', asyncHandler(controller.opcoesCadastro));

module.exports = router;
