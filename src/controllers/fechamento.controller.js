// =====================================================================
// src/controllers/fechamento.controller.js
// Fechamento mensal, reabertura formal e prêmios.
// =====================================================================

const banco = require('../config/database');
const fechamentoModel = require('../models/fechamento.model');
const usuarioModel = require('../models/usuario.model');
const setorModel = require('../models/setor.model');
const rankingController = require('./ranking.controller');
const hierarquia = require('../utils/hierarquia');
const auditoria = require('../utils/auditoria');
const { ErroHttp } = require('../utils/http');
const { mesAtual, mesValido, descreverMes } = require('../utils/datas');
const { texto, inteiro, TIPOS_ADMIN } = require('../utils/validacao');

function validarMes(mes) {
  if (!mesValido(mes)) throw new ErroHttp(400, 'Mês inválido. Use o formato AAAA-MM.');
}

async function prepararFechamento(mes) {
  const { fechado, itens, ranking, setores } = await rankingController.montarRankingDoMes(mes);
  if (fechado) {
    throw new ErroHttp(409, `O mês ${descreverMes(mes)} já está fechado.`);
  }

  // Posição dentro de cada setor (Top 3 por setor), por usuário+setor.
  const posicoesSetor = new Map();
  for (const setor of setores) {
    for (const item of setor.ranking.lista) {
      posicoesSetor.set(`${Number(item.usuario_id)}:${Number(item.setor_id)}`, item.posicao);
    }
  }

  const posicoesGerais = new Map(
    ranking.lista.map((item) => [Number(item.usuario_id), item.posicao])
  );

  const lideresPorSetor = new Map();
  for (const setor of setores) {
    const lider = await setorModel.liderAtivo(setor.setor_id);
    lideresPorSetor.set(Number(setor.setor_id), lider ? Number(lider.id) : null);
  }

  const resultados = itens.map((item) => ({
    usuario_id: item.usuario_id,
    setor_id: item.setor_id || null,
    total_descontos: item.total_descontos,
    total_bonus: item.total_bonus,
    pontuacao_final: item.pontuacao_final,
    posicao_setor:
      posicoesSetor.get(`${Number(item.usuario_id)}:${Number(item.setor_id)}`) || null,
    posicao_geral: posicoesGerais.get(Number(item.usuario_id)) || null,
    premio: null,
    setor_lider_id: item.setor_id
      ? lideresPorSetor.get(Number(item.setor_id)) || null
      : null,
    total_faltas: item.total_faltas,
    advertido: item.advertido,
    data_admissao: item.data_admissao
  }));

  return { itens, ranking, setores, resultados };
}

// ---------------------------------------------------------------------
// GET /api/fechamentos  (admin)
// ---------------------------------------------------------------------
async function listar(req, res) {
  const fechamentos = await fechamentoModel.listar();
  const mesCorrente = mesAtual();
  const atual = await fechamentoModel.buscarPorMes(mesCorrente);

  return res.json({
    fechamentos,
    mes_atual: mesCorrente,
    mes_atual_status: atual && atual.status === 'FECHADO' ? 'FECHADO' : 'ABERTO'
  });
}

// ---------------------------------------------------------------------
// GET /api/fechamentos/:mes/status
// ---------------------------------------------------------------------
async function status(req, res) {
  const mes = req.params.mes;
  validarMes(mes);
  const fechamento = await fechamentoModel.buscarPorMes(mes);
  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    status: fechamento && fechamento.status === 'FECHADO' ? 'FECHADO' : 'ABERTO'
  });
}

// ---------------------------------------------------------------------
// GET /api/fechamentos/:mes/preview  (admin)
// ---------------------------------------------------------------------
async function preview(req, res) {
  const mes = req.params.mes;
  validarMes(mes);

  const { ranking, setores, resultados } = await prepararFechamento(mes);
  const semAdvertencia = resultados.filter((resultado) => !Number(resultado.advertido)).length;

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    total_avaliados: resultados.length,
    elegiveis_top3: semAdvertencia,
    podio: ranking.podio,
    ranking: ranking.lista,
    setores: setores.map((setor) => ({
      setor_id: setor.setor_id,
      setor: setor.setor,
      podio: setor.podio,
      total: setor.total
    })),
    resultados
  });
}

// ---------------------------------------------------------------------
// POST /api/fechamentos/:mes/fechar  (admin)
// ---------------------------------------------------------------------
async function fechar(req, res) {
  const mes = req.params.mes;
  validarMes(mes);

  if (mes > mesAtual()) {
    throw new ErroHttp(400, 'Não é possível fechar um mês futuro.');
  }

  const existente = await fechamentoModel.buscarPorMes(mes);
  if (existente && existente.status === 'FECHADO') {
    throw new ErroHttp(409, `O mês ${descreverMes(mes)} já está fechado.`);
  }

  const { ranking, resultados } = await prepararFechamento(mes);

  if (resultados.length === 0) {
    throw new ErroHttp(400, 'Não há funcionários avaliáveis para fechar este mês.');
  }

  await banco.transaction(async () => {
    await fechamentoModel.salvarResultados(mes, resultados);
    await fechamentoModel.fechar(mes, req.usuario.id);
    await auditoria.registrar(req.usuario.id, 'MES_FECHADO', {
      mes,
      total_avaliados: resultados.length,
      podio: ranking.podio.map((item) => ({
        posicao: item.posicao,
        nome: item.nome,
        pontos: item.pontuacao_final
      }))
    });
  });

  return res.json({
    mensagem: `Mês ${descreverMes(mes)} fechado. Resultados publicados.`,
    mes,
    total_avaliados: resultados.length,
    podio: ranking.podio
  });
}

// ---------------------------------------------------------------------
// POST /api/fechamentos/:mes/reabrir  (SOMENTE Admin Master)
// ---------------------------------------------------------------------
async function reabrir(req, res) {
  const mes = req.params.mes;
  const motivo = texto(req.body.motivo);

  validarMes(mes);
  if (!motivo || motivo.length < 5) {
    throw new ErroHttp(400, 'Informe o motivo da reabertura (mínimo 5 caracteres).');
  }

  const fechamento = await fechamentoModel.buscarPorMes(mes);
  if (!fechamento || fechamento.status !== 'FECHADO') {
    throw new ErroHttp(400, 'Este mês não está fechado.');
  }

  await fechamentoModel.reabrir(mes, req.usuario.id, motivo);
  await auditoria.registrar(req.usuario.id, 'MES_REABERTO', { mes, motivo });

  return res.json({
    mensagem: `Mês ${descreverMes(mes)} reaberto. Lançamentos liberados novamente.`
  });
}

// ---------------------------------------------------------------------
// GET /api/fechamentos/:mes/resultados
// ---------------------------------------------------------------------
async function resultados(req, res) {
  const mes = req.params.mes;
  validarMes(mes);

  const fechamento = await fechamentoModel.buscarPorMes(mes);
  if (!fechamento || fechamento.status !== 'FECHADO') {
    throw new ErroHttp(404, 'Este mês ainda não foi fechado.');
  }

  const lista = await fechamentoModel.listarResultados(mes);
  const admin = TIPOS_ADMIN.includes(req.usuario.tipo_usuario);

  if (admin) {
    return res.json({ mes, fechado: true, resultados: lista });
  }

  // Não-admin: pódio geral + Top 3 do próprio setor + próprio resultado
  // + setores que gerencia (GERENTE/LÍDER).
  const vinculos = await hierarquia.membrosDoUsuario(req.usuario.id);
  const meusSetores = new Set(vinculos.map((vinculo) => Number(vinculo.setor_id)));

  const visiveis = [];
  for (const resultado of lista) {
    const proprio = Number(resultado.usuario_id) === Number(req.usuario.id);
    const podioGeral =
      Number(resultado.posicao_geral) >= 1 && Number(resultado.posicao_geral) <= 3;
    const podioDoMeuSetor =
      meusSetores.has(Number(resultado.setor_id)) &&
      Number(resultado.posicao_setor) >= 1 &&
      Number(resultado.posicao_setor) <= 3;
    const naCadeia = await hierarquia.podeVisualizar(req.usuario, resultado.usuario_id);
    if (proprio || podioGeral || podioDoMeuSetor || naCadeia) visiveis.push(resultado);
  }

  return res.json({ mes, fechado: true, resultados: visiveis });
}

// ---------------------------------------------------------------------
// PUT /api/fechamentos/resultados/:id/premio  (admin)
// ---------------------------------------------------------------------
async function editarPremio(req, res) {
  const id = inteiro(req.params.id);
  if (!id) throw new ErroHttp(400, 'ID inválido.');

  const premio = texto(req.body.premio);

  const resultadosDoMes = await banco.get(
    'SELECT id, mes_ano, usuario_id FROM resultados_mes WHERE id = ?',
    [id]
  );
  if (!resultadosDoMes) throw new ErroHttp(404, 'Resultado não encontrado.');

  await fechamentoModel.atualizarPremio(id, premio);
  await auditoria.registrar(req.usuario.id, 'PREMIO_ATUALIZADO', {
    resultado_id: id,
    mes: resultadosDoMes.mes_ano,
    premio
  });

  return res.json({ mensagem: 'Prêmio atualizado.' });
}

// ---------------------------------------------------------------------
// GET /api/fechamentos/:mes/resumo  (admin) - totais do mês
// ---------------------------------------------------------------------
async function resumo(req, res) {
  const mes = req.params.mes;
  validarMes(mes);

  const fechamento = await fechamentoModel.buscarPorMes(mes);
  if (!fechamento || fechamento.status !== 'FECHADO') {
    throw new ErroHttp(404, 'Mês não fechado.');
  }

  const lista = await fechamentoModel.listarResultados(mes);
  const soma = lista.reduce(
    (acumulado, item) => {
      acumulado.descontos += Number(item.total_descontos);
      acumulado.bonus += Number(item.total_bonus);
      acumulado.pontos += Number(item.pontuacao_final);
      if (Number(item.advertido)) acumulado.advertidos += 1;
      return acumulado;
    },
    { descontos: 0, bonus: 0, pontos: 0, advertidos: 0 }
  );

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    total_funcionarios: lista.length,
    media_pontuacao: lista.length > 0 ? Number((soma.pontos / lista.length).toFixed(1)) : 0,
    ...soma
  });
}

module.exports = {
  listar,
  status,
  preview,
  fechar,
  reabrir,
  resultados,
  editarPremio,
  resumo
};
