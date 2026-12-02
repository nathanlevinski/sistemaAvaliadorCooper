// Rotas de ranking e pódio.
const express = require('express');
const controller = require('../controllers/ranking.controller');
const { autenticar } = require('../middlewares/auth.middleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(autenticar);

router.get('/', asyncHandler(controller.ranking));
router.get('/podio', asyncHandler(controller.podio));

module.exports = router;
