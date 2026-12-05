// =====================================================================
// src/controllers/pontos.controller.js
// Lançamento de eventos, extrato, painel do colaborador e motivos.
// =====================================================================

const pontoModel = require('../models/ponto.model');
const fechamentoModel = require('../models/fechamento.model');
const usuarioModel = require('../models/usuario.model');
const hierarquia = require('../utils/hierarquia');
const auditoria = require('../utils/auditoria');
const rankingController = require('./ranking.controller');
const { ErroHttp } = require('../utils/http');
const { hojeISO, mesAtual, mesValido, mesDeData, dataValida, descreverMes } = require('../utils/datas');
const { TIPOS_ADMIN, texto, inteiro } = require('../utils/validacao');
const { calcularPontuacao, BONUS_MAXIMO_MENSAL } = require('../utils/calcularPontos');
const { ehAdmin } = require('../middlewares/permissao.middleware');

const MAX_OBSERVACAO = 500;

function usuarioEhAdmin(usuario) {
  return TIPOS_ADMIN.includes(usuario.tipo_usuario);
}

function validarMes(mes) {
  if (!mesValido(mes)) throw new ErroHttp(400, 'Mês inválido. Use o formato AAAA-MM.');
}

async function garantirMesAberto(mes) {
  const fechamento = await fechamentoModel.buscarPorMes(mes);
  if (fechamento && fechamento.status === 'FECHADO') {
    throw new ErroHttp(
      409,
      `O mês ${descreverMes(mes)} está fechado. Reabra o mês antes de lançar ou corrigir pontos.`
    );
  }
}

// ---------------------------------------------------------------------
// GET /api/pontos/motivos
// ---------------------------------------------------------------------
async function listarMotivos(req, res) {
  const incluirInativos =
    String(req.query.todos || '') === '1' && usuarioEhAdmin(req.usuario);
  const motivos = await pontoModel.listarMotivos(incluirInativos);
  return res.json({ motivos });
}

// ---------------------------------------------------------------------
// POST /api/pontos/motivos  (Admin Master)
// ---------------------------------------------------------------------
function gerarCodigo(descricao) {
  return String(descricao || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .slice(0, 60);
}

function validarMotivo(dados, tipoAtual, pontosAtuais) {
  const tipo = String(dados.tipo || tipoAtual || '').toUpperCase();
  if (!['DESCONTO', 'BONUS'].includes(tipo)) {
    throw new ErroHttp(400, 'Tipo do motivo deve ser DESCONTO ou BONUS.');
  }

  const pontos = inteiro(dados.pontos !== undefined ? dados.pontos : pontosAtuais);
  if (pontos === null || pontos === 0) {
    throw new ErroHttp(400, 'Informe uma pontuação diferente de zero.');
  }
  if (tipo === 'DESCONTO' && pontos > 0) {
    throw new ErroHttp(400, 'Motivo de desconto deve ter pontuação negativa.');
  }
  if (tipo === 'BONUS' && pontos < 0) {
    throw new ErroHttp(400, 'Motivo de bônus deve ter pontuação positiva.');
  }

  return { tipo, pontos };
}

async function criarMotivo(req, res) {
  const descricao = texto(req.body.descricao);
  if (!descricao) throw new ErroHttp(400, 'Informe a descrição do motivo.');

  const { tipo, pontos } = validarMotivo(req.body);
  const codigo = texto(req.body.codigo)
    ? gerarCodigo(req.body.codigo)
    : gerarCodigo(descricao);

  if (!codigo) throw new ErroHttp(400, 'Código do motivo inválido.');
  if (await pontoModel.buscarMotivoPorCodigo(codigo)) {
    throw new ErroHttp(409, 'Já existe um motivo com este código.');
  }

  const id = await pontoModel.criarMotivo({
    codigo,
    descricao,
    tipo,
    pontos,
    ativo: 1,
    grupo_limite: texto(req.body.grupo_limite),
    limite_mensal: inteiro(req.body.limite_mensal)
  });

  await auditoria.registrar(req.usuario.id, 'MOTIVO_CRIADO', {
    motivo_id: id,
    codigo,
    descricao,
    tipo,
    pontos
  });

  return res.status(201).json({ mensagem: 'Motivo criado com sucesso.', motivo_id: id });
}

async function atualizarMotivo(req, res) {
  const id = inteiro(req.params.id);
  const atual = await pontoModel.buscarMotivoPorId(id);
  if (!atual) throw new ErroHttp(404, 'Motivo não encontrado.');

  const { tipo, pontos } = validarMotivo(req.body, atual.tipo, atual.pontos);

  await pontoModel.atualizarMotivo(id, {
    descricao: texto(req.body.descricao) || atual.descricao,
    tipo,
    pontos,
    ativo:
      req.body.ativo === undefined
        ? atual.ativo
        : req.body.ativo
          ? 1
          : 0,
    grupo_limite:
      req.body.grupo_limite === undefined ? atual.grupo_limite : texto(req.body.grupo_limite),
    limite_mensal:
      req.body.limite_mensal === undefined
        ? atual.limite_mensal
        : inteiro(req.body.limite_mensal)
  });

  await auditoria.registrar(req.usuario.id, 'MOTIVO_ATUALIZADO', {
    motivo_id: id,
    antes: { descricao: atual.descricao, tipo: atual.tipo, pontos: atual.pontos },
    depois: req.body
  });

  return res.json({ mensagem: 'Motivo atualizado.' });
}

async function desativarMotivo(req, res) {
  const id = inteiro(req.params.id);
  const atual = await pontoModel.buscarMotivoPorId(id);
  if (!atual) throw new ErroHttp(404, 'Motivo não encontrado.');

  await pontoModel.desativarMotivo(id);
  await auditoria.registrar(req.usuario.id, 'MOTIVO_DESATIVADO', {
    motivo_id: id,
    descricao: atual.descricao
  });

  return res.json({ mensagem: 'Motivo desativado.' });
}

// ---------------------------------------------------------------------
// POST /api/pontos/lancamentos
// ---------------------------------------------------------------------
async function lancar(req, res) {
  const avaliadoId = inteiro(req.body.avaliado_id);
  const motivoId = inteiro(req.body.motivo_id);
  const dataEvento = texto(req.body.data_evento) || hojeISO();
  const observacao = texto(req.body.observacao);

  if (!avaliadoId) throw new ErroHttp(400, 'Selecione o funcionário.');
  if (!motivoId) throw new ErroHttp(400, 'Selecione o motivo.');
  if (!dataValida(dataEvento)) throw new ErroHttp(400, 'Data do evento inválida.');
  if (dataEvento > hojeISO()) throw new ErroHttp(400, 'Não é possível lançar evento com data futura.');
  if (observacao && observacao.length > MAX_OBSERVACAO) {
    throw new ErroHttp(400, `A observação deve ter no máximo ${MAX_OBSERVACAO} caracteres.`);
  }

  const mes = mesDeData(dataEvento);
  validarMes(mes);

  const avaliado = await usuarioModel.buscarPorId(avaliadoId);
  if (!avaliado) throw new ErroHttp(404, 'Funcionário não encontrado.');
  if (avaliado.status !== 'APROVADO') {
    throw new ErroHttp(400, 'Este funcionário não está ativo.');
  }
  if (usuarioEhAdmin(avaliado)) {
    throw new ErroHttp(400, 'Administradores não recebem lançamento de pontos.');
  }
  if (Number(avaliado.id) === Number(req.usuario.id)) {
    throw new ErroHttp(400, 'Você não pode lançar pontos para si mesmo.');
  }

  // REGRA DE OURO validada no BACKEND (não apenas no frontend).
  const pode = await hierarquia.podeAvaliar(req.usuario.id, avaliadoId);
  if (!pode) {
    throw new ErroHttp(
      403,
      'Você só pode avaliar pessoas do seu setor: Gerente avalia Líder e Colaborador; Líder avalia Colaborador. Avaliação de baixo para cima é proibida.'
    );
  }

  // Trava de setor pausado / sem Líder ativo (regra 4.5).
  const setorDaAvaliacao = await hierarquia.validarSetorLancamento(
    req.usuario,
    avaliadoId
  );

  const motivo = await pontoModel.buscarMotivoPorId(motivoId);
  if (!motivo || !Number(motivo.ativo)) {
    throw new ErroHttp(400, 'Motivo inválido ou desativado.');
  }

  await garantirMesAberto(mes);

  // Teto global de bônus: +30 por mês.
  if (motivo.tipo === 'BONUS') {
    const bonusAtual = await pontoModel.somarBonusTotal(avaliadoId, mes);
    if (bonusAtual + Number(motivo.pontos) > BONUS_MAXIMO_MENSAL) {
      const disponivel = Math.max(0, BONUS_MAXIMO_MENSAL - bonusAtual);
      throw new ErroHttp(
        400,
        `Limite de bônus mensal de +${BONUS_MAXIMO_MENSAL} pontos atingido. ` +
          `Ainda é possível lançar +${disponivel} ponto(s) de bônus neste mês.`
      );
    }

    // Teto por grupo (ex.: elogios: máximo +15/mês).
    if (motivo.grupo_limite && motivo.limite_mensal) {
      const grupoAtual = await pontoModel.somarBonusGrupo(
        avaliadoId,
        mes,
        motivo.grupo_limite
      );
      if (grupoAtual + Number(motivo.pontos) > Number(motivo.limite_mensal)) {
        throw new ErroHttp(
          400,
          `Limite do grupo "${motivo.grupo_limite}" é de +${motivo.limite_mensal} pontos por mês.`
        );
      }
    }
  }

  const id = await pontoModel.criarLancamento({
    avaliador_id: req.usuario.id,
    avaliado_id: avaliadoId,
    setor_id: setorDaAvaliacao.id,
    motivo_id: motivo.id,
    pontos: Number(motivo.pontos),
    data_evento: dataEvento,
    mes_ano: mes,
    observacao,
    criado_por: req.usuario.id
  });

  await auditoria.registrar(req.usuario.id, 'PONTO_LANCADO', {
    lancamento_id: id,
    avaliado_id: avaliadoId,
    avaliado_nome: avaliado.nome,
    motivo: motivo.descricao,
    pontos: motivo.pontos,
    data_evento: dataEvento
  });

  const resumo = await pontoModel.resumoUsuarioMes(avaliadoId, mes);
  const calculo = calcularPontuacao(
    resumo ? resumo.total_descontos : 0,
    resumo ? resumo.total_bonus : 0
  );

  return res.status(201).json({
    mensagem: `${motivo.descricao} (${motivo.pontos > 0 ? '+' : ''}${motivo.pontos}) lançado para ${avaliado.nome}.`,
    lancamento_id: id,
    resumo: calculo
  });
}

// ---------------------------------------------------------------------
// DELETE /api/pontos/lancamentos/:id  (correção por Admin)
// ---------------------------------------------------------------------
async function excluirLancamento(req, res) {
  const id = inteiro(req.params.id);
  const lancamento = await pontoModel.buscarLancamento(id);
  if (!lancamento) throw new ErroHttp(404, 'Lançamento não encontrado.');

  await garantirMesAberto(lancamento.mes_ano);
  await pontoModel.excluirLancamento(id);

  await auditoria.registrar(req.usuario.id, 'PONTO_EXCLUIDO', {
    lancamento_id: id,
    avaliado_id: lancamento.avaliado_id,
    motivo: lancamento.motivo_descricao,
    pontos: lancamento.pontos,
    data_evento: lancamento.data_evento
  });

  return res.json({ mensagem: 'Lançamento excluído. A pontuação foi recalculada.' });
}

// ---------------------------------------------------------------------
// GET /api/pontos/lancamentos
// ---------------------------------------------------------------------
async function listarLancamentos(req, res) {
  const mes = String(req.query.mes || '').trim() || mesAtual();
  validarMes(mes);

  const avaliadoId = inteiro(req.query.usuario_id) || null;

  if (avaliadoId) {
    const autorizado =
      Number(avaliadoId) === Number(req.usuario.id) ||
      usuarioEhAdmin(req.usuario) ||
      (await hierarquia.podeVisualizar(req.usuario, avaliadoId));
    if (!autorizado) throw new ErroHttp(403, 'Sem acesso aos lançamentos deste usuário.');
  } else if (!usuarioEhAdmin(req.usuario)) {
    throw new ErroHttp(403, 'Informe o usuário ou use o painel pessoal.');
  }

  const lancamentos = await pontoModel.listarLancamentos({
    avaliadoId,
    mes,
    avaliadorId: inteiro(req.query.avaliador_id) || null,
    limite: 500
  });

  return res.json({ mes, lancamentos });
}

// ---------------------------------------------------------------------
// GET /api/pontos/extrato?usuario_id=&mes=
// ---------------------------------------------------------------------
async function extrato(req, res) {
  const usuarioId = inteiro(req.query.usuario_id) || Number(req.usuario.id);
  const mes = String(req.query.mes || '').trim() || mesAtual();
  validarMes(mes);

  const autorizado =
    Number(usuarioId) === Number(req.usuario.id) ||
    usuarioEhAdmin(req.usuario) ||
    (await hierarquia.podeVisualizar(req.usuario, usuarioId));
  if (!autorizado) throw new ErroHttp(403, 'Sem acesso ao extrato deste usuário.');

  const alvo = await usuarioModel.buscarPorId(usuarioId);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');

  const [resumo, lancamentos, fechamento, resultado] = await Promise.all([
    pontoModel.resumoUsuarioMes(usuarioId, mes),
    pontoModel.listarLancamentos({ avaliadoId: usuarioId, mes, limite: 500 }),
    fechamentoModel.buscarPorMes(mes),
    fechamentoModel.resultadoDoUsuario(usuarioId, mes)
  ]);

  const calculo = resultado
    ? {
        total_descontos: resultado.total_descontos,
        total_bonus: resultado.total_bonus,
        pontuacao_final: resultado.pontuacao_final
      }
    : calcularPontuacao(
        resumo ? resumo.total_descontos : 0,
        resumo ? resumo.total_bonus : 0
      );

  return res.json({
    usuario: { id: alvo.id, nome: alvo.nome, setor: alvo.setor, cargo: alvo.cargo },
    mes,
    descricao_mes: descreverMes(mes),
    fechado: Boolean(fechamento && fechamento.status === 'FECHADO'),
    resumo: {
      ...calculo,
      total_faltas: resultado
        ? Number(resultado.total_faltas)
        : resumo
          ? Number(resumo.total_faltas)
          : 0,
      total_lancamentos: lancamentos.length
    },
    posicao: resultado
      ? {
          geral: resultado.posicao_geral,
          setor: resultado.posicao_setor,
          premio: resultado.premio
        }
      : null,
    lancamentos
  });
}

// ---------------------------------------------------------------------
// GET /api/pontos/painel  (dashboard pessoal)
// ---------------------------------------------------------------------
async function painel(req, res) {
  const mes = String(req.query.mes || '').trim() || mesAtual();
  validarMes(mes);

  const { fechado, ranking, setores } = await rankingController.montarRankingDoMes(mes);
  const meuSetor = await rankingController.montarMeuSetor(req.usuario, setores);
  const principal = meuSetor.principal;

  const [resumo, lancamentos, resultado] = await Promise.all([
    pontoModel.resumoUsuarioMes(req.usuario.id, mes),
    pontoModel.listarLancamentos({ avaliadoId: req.usuario.id, mes, limite: 100 }),
    fechamentoModel.resultadoDoUsuario(req.usuario.id, mes)
  ]);

  const calculo = resultado
    ? {
        total_descontos: resultado.total_descontos,
        total_bonus: resultado.total_bonus,
        pontuacao_final: resultado.pontuacao_final
      }
    : calcularPontuacao(
        resumo ? resumo.total_descontos : 0,
        resumo ? resumo.total_bonus : 0
      );

  const minhaPosicaoGeral =
    ranking.lista.find((item) => Number(item.usuario_id) === Number(req.usuario.id)) || null;
  const minhaPosicaoSetor =
    principal && principal.lista
      ? principal.lista.find(
          (item) => Number(item.usuario_id) === Number(req.usuario.id)
        ) || null
      : null;

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    fechado,
    usuario: {
      id: req.usuario.id,
      nome: req.usuario.nome,
      setor: req.usuario.setor,
      setor_id: req.usuario.setor_id,
      cargo: req.usuario.cargo,
      tipo_usuario: req.usuario.tipo_usuario
    },
    pontos: {
      ...calculo,
      total_faltas: resultado
        ? Number(resultado.total_faltas)
        : resumo
          ? Number(resumo.total_faltas)
          : 0,
      total_lancamentos: lancamentos.length
    },
    lancamentos,
    posicao: {
      geral: minhaPosicaoGeral ? minhaPosicaoGeral.posicao : null,
      setor: minhaPosicaoSetor ? minhaPosicaoSetor.posicao : null,
      setor_lider: principal && principal.lider ? principal.lider.nome : null,
      premio: resultado ? resultado.premio : null
    },
    podio: ranking.podio.map((item) => ({
      usuario_id: item.usuario_id,
      nome: item.nome,
      setor: item.setor,
      pontuacao_final: item.pontuacao_final,
      posicao: item.posicao,
      premio: item.premio || null
    })),
    meu_setor: principal
      ? {
          id: principal.setor_id,
          nome: principal.setor,
          lider: principal.lider,
          podio: principal.podio.map((item) => ({
            usuario_id: item.usuario_id,
            nome: item.nome,
            pontuacao_final: item.pontuacao_final,
            posicao: item.posicao
          })),
          total: principal.total
        }
      : null,
    // Compatibilidade com telas antigas.
    meu_time: principal
      ? {
          lider: principal.lider,
          podio: principal.podio.map((item) => ({
            usuario_id: item.usuario_id,
            nome: item.nome,
            pontuacao_final: item.pontuacao_final,
            posicao: item.posicao
          })),
          total: principal.total
        }
      : null
  });
}

module.exports = {
  listarMotivos,
  criarMotivo,
  atualizarMotivo,
  desativarMotivo,
  lancar,
  excluirLancamento,
  listarLancamentos,
  extrato,
  painel
};
