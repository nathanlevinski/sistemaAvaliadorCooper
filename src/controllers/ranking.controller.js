// =====================================================================
// src/controllers/ranking.controller.js
// Ranking mensal, pódios por time e pódio geral.
// Regras de justiça e desempate vivem em src/utils/calcularPontos.js.
// =====================================================================

const pontoModel = require('../models/ponto.model');
const fechamentoModel = require('../models/fechamento.model');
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
        posicao_time: resultado.posicao_time,
        premio: resultado.premio,
        posicao: resultado.posicao_geral
      }))
    };
  }

  const mapa = await hierarquia.carregarMapa();
  const usuarios = [...mapa.values()].filter(
    (usuario) =>
      usuario.status === 'APROVADO' && !TIPOS_ADMIN.includes(usuario.tipo_usuario)
  );

  const totais = await pontoModel.somarPorUsuario(mes);
  const totaisPorUsuario = new Map(
    totais.map((linha) => [Number(linha.usuario_id), linha])
  );

  const itens = usuarios.map((usuario) => {
    const soma = totaisPorUsuario.get(Number(usuario.id)) || {};
    const calculo = calcularPontuacao(soma.total_descontos, soma.total_bonus);
    return {
      usuario_id: usuario.id,
      nome: usuario.nome,
      setor: usuario.setor,
      cargo: usuario.cargo,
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

  return { fechado: false, itens };
}

/** Ranking geral pronto (usa posições congeladas se o mês estiver fechado). */
async function montarRankingDoMes(mes) {
  const { fechado, itens } = await obterItensMes(mes);

  if (fechado) {
    const lista = [...itens].sort((a, b) => {
      const posicaoA = Number(a.posicao_geral) || 9999;
      const posicaoB = Number(b.posicao_geral) || 9999;
      return posicaoA - posicaoB;
    });
    return {
      fechado,
      itens,
      ranking: {
        lista: lista.map((item) => ({ ...item, posicao: item.posicao_geral })),
        podio: lista
          .filter((item) => Number(item.posicao_geral) >= 1 && Number(item.posicao_geral) <= 3)
          .map((item) => ({ ...item, posicao: item.posicao_geral }))
      }
    };
  }

  return { fechado, itens, ranking: montarRanking(itens) };
}

/**
 * Monta o pódio de um "time".
 * Se o usuário tem subordinados, seu time são todos os vinculados a ele.
 * Se não tem, seu time é o time do superior imediato (ele + colegas).
 */
async function montarMeuTime(usuario, itens, mapa) {
  const descendentesProprios = await hierarquia.listarDescendentes(usuario.id, mapa);

  let liderTime = null;
  let idsMembros = new Set();

  if (descendentesProprios.length > 0) {
    liderTime = usuario;
    for (const membro of descendentesProprios) idsMembros.add(Number(membro.id));
  } else if (usuario.superior_imediato_id) {
    const superior = mapa.get(Number(usuario.superior_imediato_id));
    if (superior) {
      liderTime = superior;
      const membros = await hierarquia.listarDescendentes(superior.id, mapa);
      for (const membro of membros) idsMembros.add(Number(membro.id));
    }
  }

  if (!liderTime || idsMembros.size === 0) return null;

  const membrosDoTime = itens.filter((item) => idsMembros.has(Number(item.usuario_id)));
  if (membrosDoTime.length === 0) return null;

  const resultado = montarRanking(membrosDoTime);
  const minhaPosicao = resultado.lista.find(
    (item) => Number(item.usuario_id) === Number(usuario.id)
  );

  return {
    lider: {
      id: liderTime.id,
      nome: liderTime.nome,
      tipo_usuario: liderTime.tipo_usuario,
      setor: liderTime.setor
    },
    podio: resultado.podio,
    lista: resultado.lista,
    total: resultado.lista.length,
    minha_posicao: minhaPosicao ? minhaPosicao.posicao : null
  };
}

/** Todos os times (usado pelo Admin): um pódio por avaliador. */
async function montarTodosOsTimes(itens, mapa) {
  const times = [];

  for (const usuario of mapa.values()) {
    if (usuario.status !== 'APROVADO') continue;
    if (TIPOS_ADMIN.includes(usuario.tipo_usuario)) continue;

    const membros = await hierarquia.listarDescendentes(usuario.id, mapa);
    if (membros.length === 0) continue;

    const ids = new Set(membros.map((membro) => Number(membro.id)));
    const membrosComPontuacao = itens.filter((item) => ids.has(Number(item.usuario_id)));
    if (membrosComPontuacao.length === 0) continue;

    const resultado = montarRanking(membrosComPontuacao);
    times.push({
      lider: {
        id: usuario.id,
        nome: usuario.nome,
        tipo_usuario: usuario.tipo_usuario,
        setor: usuario.setor
      },
      podio: resultado.podio,
      total: resultado.lista.length
    });
  }

  return times.sort((a, b) => a.lider.nome.localeCompare(b.lider.nome, 'pt-BR'));
}

// ---------------------------------------------------------------------
// GET /api/ranking
// ---------------------------------------------------------------------
async function ranking(req, res) {
  const mes = mesDaRequisicao(req);
  const { fechado, itens, ranking: rankingGeral } = await montarRankingDoMes(mes);
  const mapa = await hierarquia.carregarMapa();
  const admin = usuarioEhAdmin(req.usuario);

  const meuTime = await montarMeuTime(req.usuario, itens, mapa);

  // Privacidade: lista completa só para administradores.
  // Líderes/gerentes veem a própria cadeia; colaboradores só o pódio.
  const listaGeral = admin ? rankingGeral.lista : [];

  // Líderes/gerentes podem ver a lista do próprio time; colaborador só o pódio.
  const podeVerListaTime = admin || req.usuario.tipo_usuario !== 'COLABORADOR';
  const listaMeuTime = meuTime && podeVerListaTime ? meuTime.lista : [];

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    fechado,
    geral: {
      podio: rankingGeral.podio,
      lista: listaGeral,
      total: rankingGeral.lista.length,
      minha_posicao:
        rankingGeral.lista.find((item) => Number(item.usuario_id) === Number(req.usuario.id)) || null
    },
    meu_time: meuTime
      ? {
          ...meuTime,
          lista: podeVerListaTime ? listaMeuTime : []
        }
      : null,
    times: admin ? await montarTodosOsTimes(itens, mapa) : []
  });
}

// ---------------------------------------------------------------------
// GET /api/ranking/podio  (público para usuários logados)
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
  montarMeuTime,
  montarTodosOsTimes,
  ranking,
  podio
};
