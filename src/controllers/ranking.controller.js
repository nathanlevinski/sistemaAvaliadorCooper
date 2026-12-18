// =====================================================================
// src/controllers/ranking.controller.js
// Ranking mensal, pódios por setor e pódio geral.
// Regras de justiça e desempate vivem em src/utils/calcularPontos.js.
// =====================================================================

const pontoModel = require('../models/ponto.model');
const fechamentoModel = require('../models/fechamento.model');
const setorModel = require('../models/setor.model');
const hierarquia = require('../utils/hierarquia');
const { calcularPontuacao, montarRanking } = require('../utils/calcularPontos');
const { ErroHttp } = require('../utils/http');
const { mesAtual, mesValido, descreverMes } = require('../utils/datas');
const { TIPOS_ADMIN } = require('../utils/validacao');

function mesDaRequisicao(req) {
  const mes = String(req.query.mes || '').trim() || mesAtual();
  if (!mesValido(mes)) throw new ErroHttp(400, 'Mês inválido. Use o formato AAAA-MM.');
  return mes;
}

function usuarioEhAdmin(usuario) {
  return TIPOS_ADMIN.includes(usuario.tipo_usuario);
}

function ehGestor(usuario) {
  return Boolean(usuario && ['GERENTE', 'LIDER'].includes(usuario.tipo_usuario));
}

/**
 * Itens de ranking de um mês.
 * - Mês FECHADO: lê a fotografia publicada em resultados_mes.
 * - Mês ABERTO: calcula ao vivo a partir dos lançamentos.
 */
async function obterItensMes(mes) {
  const fechamento = await fechamentoModel.buscarPorMes(mes);

  if (fechamento && fechamento.status === 'FECHADO') {
    const resultados = await fechamentoModel.listarResultados(mes);
    return {
      fechado: true,
      itens: resultados.map((resultado) => ({
        usuario_id: resultado.usuario_id,
        nome: resultado.nome,
        cpf: resultado.cpf,
        setor_id: resultado.setor_id,
        setor: resultado.setor,
        cargo: resultado.cargo,
        tipo_usuario: resultado.tipo_usuario,
        total_descontos: resultado.total_descontos,
        total_bonus: resultado.total_bonus,
        pontuacao_final: resultado.pontuacao_final,
        total_faltas: resultado.total_faltas,
        advertido: resultado.advertido,
        data_admissao: resultado.data_admissao,
        posicao_geral: resultado.posicao_geral,
        posicao_setor: resultado.posicao_setor,
        premio: resultado.premio,
        setor_lider_id: resultado.setor_lider_id,
        posicao: resultado.posicao_geral
      }))
    };
  }

  const mapa = await hierarquia.carregarMapa();
  const vinculosTodos = await setorModel.vinculosAtivosTodos();
  const vinculosPorUsuario = new Map();
  for (const vinculo of vinculosTodos) {
    const listaVinculos = vinculosPorUsuario.get(Number(vinculo.usuario_id)) || [];
    listaVinculos.push(vinculo);
    vinculosPorUsuario.set(Number(vinculo.usuario_id), listaVinculos);
  }

  // Só entram usuários aprovados não-admin COM vínculo ativo.
  const usuarios = [...mapa.values()].filter(
    (usuario) =>
      usuario.status === 'APROVADO' &&
      !TIPOS_ADMIN.includes(usuario.tipo_usuario) &&
      vinculosPorUsuario.has(Number(usuario.id))
  );

  const totais = await pontoModel.somarPorUsuario(mes);
  const totaisPorUsuario = new Map(
    totais.map((linha) => [Number(linha.usuario_id), linha])
  );

  // Item-base por usuário usa o vínculo principal (GERENTE > LIDER >
  // COLABORADOR, depois o mais antigo). Os rankings POR SETOR são
  // expandidos por todos os vínculos em montarRankingsPorSetor.
  const prioridadePapel = (papel) =>
    papel === 'GERENTE' ? 0 : papel === 'LIDER' ? 1 : 2;

  const itens = usuarios.map((usuario) => {
    const vinculos = [...vinculosPorUsuario.get(Number(usuario.id))].sort(
      (a, b) =>
        prioridadePapel(a.papel_no_setor) - prioridadePapel(b.papel_no_setor) ||
        Number(a.setor_id) - Number(b.setor_id)
    );
    const principal = vinculos[0];
    const soma = totaisPorUsuario.get(Number(usuario.id)) || {};
    const calculo = calcularPontuacao(soma.total_descontos, soma.total_bonus);
    return {
      usuario_id: usuario.id,
      nome: usuario.nome,
      setor_id: principal.setor_id,
      setor: principal.setor_nome,
      cargo: principal.cargo || null,
      papel_no_setor: principal.papel_no_setor,
      tipo_usuario: usuario.tipo_usuario,
      total_descontos: calculo.total_descontos,
      total_bonus: calculo.total_bonus,
      pontuacao_final: calculo.pontuacao_final,
      total_faltas: Number(soma.total_faltas || 0),
      advertido: Number(soma.advertido || 0),
      data_admissao: usuario.data_admissao,
      premio: null
    };
  });

  return { fechado: false, itens, vinculos: vinculosTodos };
}

function montarRankingFechado(itens, campoPosicao) {
  const lista = [...itens]
    .sort((a, b) => {
      const posicaoA = Number(a[campoPosicao]) || 9999;
      const posicaoB = Number(b[campoPosicao]) || 9999;
      return posicaoA - posicaoB;
    })
    .map((item) => ({ ...item, posicao: Number(item[campoPosicao]) }));

  return {
    lista,
    podio: lista
      .filter((item) => Number(item[campoPosicao]) >= 1 && Number(item[campoPosicao]) <= 3)
      .map((item) => ({ ...item, posicao: Number(item[campoPosicao]) }))
  };
}

function montarRankingGeral(fechado, itens) {
  if (fechado) return montarRankingFechado(itens, 'posicao_geral');
  return montarRanking(itens);
}

/**
 * Agrupa os itens por setor e aplica as mesmas regras de justiça.
 * Mês aberto com lista de vínculos: expande o item-base por cada
 * vínculo ativo (usuário em vários setores aparece em cada um);
 * o ranking geral continua com 1 item por pessoa.
 */
function montarRankingsPorSetor(fechado, itens, vinculos = null) {
  let itensPorSetor = itens;
  if (!fechado && Array.isArray(vinculos)) {
    const basePorUsuario = new Map(
      itens.map((item) => [Number(item.usuario_id), item])
    );
    itensPorSetor = [];
    for (const vinculo of vinculos) {
      const base = basePorUsuario.get(Number(vinculo.usuario_id));
      if (!base) continue;
      itensPorSetor.push({
        ...base,
        setor_id: vinculo.setor_id,
        setor: vinculo.setor_nome,
        cargo: vinculo.cargo || null,
        papel_no_setor: vinculo.papel_no_setor
      });
    }
  }

  const grupos = new Map();
  for (const item of itensPorSetor) {
    const setorId = Number(item.setor_id);
    if (!setorId) continue;
    if (!grupos.has(setorId)) {
      grupos.set(setorId, {
        setor_id: setorId,
        setor: item.setor || `Setor ${setorId}`,
        itens: []
      });
    }
    grupos.get(setorId).itens.push(item);
  }

  const setores = [];
  for (const grupo of grupos.values()) {
    const ranking = fechado
      ? montarRankingFechado(grupo.itens, 'posicao_setor')
      : montarRanking(grupo.itens);
    setores.push({
      setor_id: grupo.setor_id,
      setor: grupo.setor,
      ranking,
      podio: ranking.podio,
      total: ranking.lista.length
    });
  }

  return setores.sort((a, b) => a.setor.localeCompare(b.setor, 'pt-BR'));
}

/** Ranking geral + rankings por setor do mês. */
async function montarRankingDoMes(mes) {
  const { fechado, itens, vinculos } = await obterItensMes(mes);
  return {
    fechado,
    itens,
    vinculos: vinculos || null,
    ranking: montarRankingGeral(fechado, itens),
    setores: montarRankingsPorSetor(fechado, itens, vinculos)
  };
}

/**
 * Visão "meu setor": pódio/lista dos setores do usuário.
 * Administrador recebe todos os setores.
 */
async function montarMeuSetor(usuario, setoresRanking) {
  let ids;
  if (usuarioEhAdmin(usuario)) {
    ids = setoresRanking.map((setor) => Number(setor.setor_id));
  } else {
    const vinculos = await hierarquia.membrosDoUsuario(usuario.id);
    ids = [...new Set(vinculos.map((vinculo) => Number(vinculo.setor_id)))];
  }

  const meus = setoresRanking.filter((setor) => ids.includes(Number(setor.setor_id)));
  if (meus.length === 0) return { setores: [], principal: null };

  const detalhados = [];
  for (const item of meus) {
    const lider = await setorModel.liderAtivo(item.setor_id);
    detalhados.push({
      setor_id: item.setor_id,
      setor: item.setor,
      lider: lider
        ? { id: lider.id, nome: lider.nome, cargo: lider.cargo }
        : null,
      podio: item.podio,
      lista: item.ranking.lista,
      total: item.total,
      minha_posicao:
        item.ranking.lista.find(
          (linha) => Number(linha.usuario_id) === Number(usuario.id)
        ) || null
    });
  }

  return { setores: detalhados, principal: detalhados[0] };
}

// ---------------------------------------------------------------------
// GET /api/ranking
// ---------------------------------------------------------------------
async function ranking(req, res) {
  const mes = mesDaRequisicao(req);
  const { fechado, itens, ranking: rankingGeral, setores } = await montarRankingDoMes(mes);
  const admin = usuarioEhAdmin(req.usuario);
  const gestor = ehGestor(req.usuario);

  const meuSetor = await montarMeuSetor(req.usuario, setores);
  const meusIds = new Set(
    meuSetor.setores.map((setor) => Number(setor.setor_id))
  );

  // Privacidade: lista completa geral só para administradores.
  const listaGeral = admin ? rankingGeral.lista : [];

  // Setores visíveis: admin vê todos; gestor vê os seus; colaborador vê
  // apenas o pódio do seu setor.
  const setoresVisiveis = setores
    .filter((setor) => admin || meusIds.has(Number(setor.setor_id)))
    .map((setor) => ({
      setor_id: setor.setor_id,
      setor: setor.setor,
      podio: setor.podio,
      lista: admin || gestor ? setor.ranking.lista : [],
      total: setor.total,
      minha_posicao:
        setor.ranking.lista.find(
          (item) => Number(item.usuario_id) === Number(req.usuario.id)
        ) || null
    }));

  const meuSetorPublico = {
    setores: meuSetor.setores.map((setor) => ({
      ...setor,
      lista: admin || gestor ? setor.lista : []
    })),
    principal: meuSetor.principal
      ? {
          ...meuSetor.principal,
          lista: admin || gestor ? meuSetor.principal.lista : []
        }
      : null
  };

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    fechado,
    geral: {
      podio: rankingGeral.podio,
      lista: listaGeral,
      total: rankingGeral.lista.length,
      minha_posicao:
        rankingGeral.lista.find(
          (item) => Number(item.usuario_id) === Number(req.usuario.id)
        ) || null
    },
    setores: setoresVisiveis,
    meu_setor: meuSetorPublico.principal,
    meus_setores: meuSetorPublico.setores,
    total_itens: itens.length
  });
}

// ---------------------------------------------------------------------
// GET /api/ranking/podio  (pódio geral para usuários logados)
// ---------------------------------------------------------------------
async function podio(req, res) {
  const mes = mesDaRequisicao(req);
  const { fechado, ranking: rankingGeral } = await montarRankingDoMes(mes);

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    fechado,
    podio: rankingGeral.podio.map((item) => ({
      usuario_id: item.usuario_id,
      nome: item.nome,
      setor: item.setor,
      cargo: item.cargo,
      pontuacao_final: item.pontuacao_final,
      posicao: item.posicao,
      premio: item.premio || null
    }))
  });
}

module.exports = {
  mesDaRequisicao,
  obterItensMes,
  montarRankingDoMes,
  montarMeuSetor,
  ranking,
  podio
};
