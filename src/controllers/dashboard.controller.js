// =====================================================================
// src/controllers/dashboard.controller.js
// Dados dos gráficos do dashboard (GET /api/pontos/dashboard?mes=).
//
// Visibilidade (DELTA gráficos):
//   * Admin: tudo (escopo geral + média por setor).
//   * GERENTE/LIDER: só o seu setor (principal), com nomes no Top 5.
//   * COLABORADOR: só agregados do seu setor (Top 5 SEM nomes/detalhe
//     de colegas) + a própria evolução individual.
// =====================================================================

const pontoModel = require('../models/ponto.model');
const usuarioModel = require('../models/usuario.model');
const fechamentoModel = require('../models/fechamento.model');
const rankingController = require('./ranking.controller');
const hierarquia = require('../utils/hierarquia');
const { ErroHttp } = require('../utils/http');
const { mesAtual, mesValido, descreverMes, mesesAnteriores, diasParaFecharMes } = require('../utils/datas');
const { TIPOS_ADMIN } = require('../utils/validacao');

const NIVEIS_CARGO = { COLABORADOR: 0, LIDER: 1, GERENTE: 2 };

function arredondar1(valor) {
  return Math.round((Number(valor) || 0) * 10) / 10;
}

function media(itens) {
  if (!itens || itens.length === 0) return null;
  const soma = itens.reduce((acc, item) => acc + Number(item.pontuacao_final || 0), 0);
  return arredondar1(soma / itens.length);
}

function filtrarPorSetor(itens, setorId) {
  if (!setorId) return itens;
  return itens.filter((item) => Number(item.setor_id) === Number(setorId));
}

/** Distribuição do donut: 110+ / 90–109 / 70–89 / <70. */
function montarDistribuicao(itens) {
  const faixas = { excelente: 0, bom: 0, atencao: 0, critico: 0 };
  for (const item of itens) {
    const pontos = Number(item.pontuacao_final || 0);
    if (pontos >= 110) faixas.excelente += 1;
    else if (pontos >= 90) faixas.bom += 1;
    else if (pontos >= 70) faixas.atencao += 1;
    else faixas.critico += 1;
  }
  return [
    { faixa: 'EXCELENTE', rotulo: '110+ Excelente', total: faixas.excelente },
    { faixa: 'BOM', rotulo: '90–109 Bom', total: faixas.bom },
    { faixa: 'ATENCAO', rotulo: '70–89 Atenção', total: faixas.atencao },
    { faixa: 'CRITICO', rotulo: '<70 Crítico', total: faixas.critico }
  ];
}

// ---------------------------------------------------------------------
// GET /api/pontos/dashboard?mes=AAAA-MM
// ---------------------------------------------------------------------
async function dashboard(req, res) {
  const mes = String(req.query.mes || '').trim() || mesAtual();
  if (!mesValido(mes)) throw new ErroHttp(400, 'Mês inválido. Use o formato AAAA-MM.');

  const usuario = req.usuario;
  const admin = TIPOS_ADMIN.includes(usuario.tipo_usuario);
  const gestor =
    !admin &&
    (usuario.tipo_usuario === 'GERENTE' ||
      usuario.tipo_usuario === 'LIDER' ||
      (await hierarquia.papeisDoUsuario(usuario.id).then((mapa) =>
        [...mapa.values()].some((papel) => papel === 'GERENTE' || papel === 'LIDER')
      )));

  const meses6 = mesesAnteriores(mes, 6);

  // Mês selecionado + histórico dos últimos 6 meses (reusa ranking v2,
  // que já respeita mês fechado x aberto).
  const rankingMes = await rankingController.montarRankingDoMes(mes);
  const historicoRankings = [];
  for (const m of meses6) {
    historicoRankings.push(await rankingController.montarRankingDoMes(m));
  }

  // Setor principal: Admin = geral (null); demais = 1º vínculo ativo.
  let setorPrincipal = null;
  if (!admin) {
    const meuSetor = await rankingController.montarMeuSetor(usuario, rankingMes.setores);
    if (meuSetor.principal) {
      setorPrincipal = {
        id: Number(meuSetor.principal.setor_id),
        nome: meuSetor.principal.setor
      };
    } else {
      const vinculos = await hierarquia.membrosDoUsuario(usuario.id);
      if (vinculos.length > 0) {
        setorPrincipal = { id: Number(vinculos[0].setor_id), nome: vinculos[0].setor_nome };
      }
    }
  }

  // Escopo do setor usa a lista POR SETOR (expandida por vínculo);
  // Admin usa os itens-base (1 por pessoa) para a visão geral.
  const setorRanking = setorPrincipal
    ? rankingMes.setores.find((setor) => Number(setor.setor_id) === Number(setorPrincipal.id))
    : null;
  const itensEscopo = setorPrincipal
    ? setorRanking
      ? setorRanking.ranking.lista
      : filtrarPorSetor(rankingMes.itens, setorPrincipal.id)
    : rankingMes.itens;

  // --- Cards do topo -------------------------------------------------
  const ordenados = [...itensEscopo].sort(
    (a, b) => Number(b.pontuacao_final) - Number(a.pontuacao_final)
  );
  const top1 = ordenados[0] || null;
  const fechamento = await fechamentoModel.buscarPorMes(mes);

  const cards = {
    media_setor: media(itensEscopo),
    // Colaborador: recebe só o valor, nunca o nome do colega.
    top1: top1
      ? {
          pontuacao_final: Number(top1.pontuacao_final),
          nome: admin || gestor ? top1.nome : null
        }
      : null,
    alertas_abaixo_70: itensEscopo.filter((item) => Number(item.pontuacao_final) < 70).length,
    dias_para_fechar: fechamento && fechamento.status === 'FECHADO' ? 0 : diasParaFecharMes(mes)
  };

  // --- Gráfico 1: média do setor (ou geral p/ Admin), 6 meses -------
  const mediaUltimos6Meses = meses6.map((m, indice) => {
    let itens = historicoRankings[indice].itens;
    if (setorPrincipal) {
      const setorHistorico = historicoRankings[indice].setores.find(
        (setor) => Number(setor.setor_id) === Number(setorPrincipal.id)
      );
      itens = setorHistorico
        ? setorHistorico.ranking.lista
        : filtrarPorSetor(itens, setorPrincipal.id);
    }
    return { mes: m, rotulo: descreverMes(m), media: media(itens) };
  });

  // --- Gráfico 2: Top 5 (colaborador: sem nomes) ----------------------
  const top5 = ordenados.slice(0, 5);
  const top5Publico =
    admin || gestor
      ? top5.map((item, indice) => ({
          posicao: indice + 1,
          nome: item.nome,
          pontuacao_final: Number(item.pontuacao_final)
        }))
      : top5.map((item, indice) => ({
          posicao: indice + 1,
          nome: null,
          pontuacao_final: Number(item.pontuacao_final)
        }));

  // --- Gráficos 3, 4 e 5 ----------------------------------------------
  const distribuicao = montarDistribuicao(itensEscopo);
  const motivosDesconto = await pontoModel.contarMotivosDesconto(
    mes,
    admin ? null : setorPrincipal ? setorPrincipal.id : -1,
    5
  );
  const mediasPorSetor = admin
    ? rankingMes.setores.map((setor) => ({
        setor_id: Number(setor.setor_id),
        setor: setor.setor,
        media: media(setor.ranking.lista),
        total: setor.ranking.lista.length
      }))
    : null;

  // --- Gráfico 6: evolução individual + promoções ----------------------
  let evolucao = null;
  if (!admin) {
    const promocoesPorMes = new Map();
    const historicoCargo = await usuarioModel.listarHistoricoCargo(usuario.id);
    for (const registro of historicoCargo) {
      const de = NIVEIS_CARGO[registro.tipo_antigo];
      const para = NIVEIS_CARGO[registro.tipo_novo];
      if (de === undefined || para === undefined || para <= de) continue; // só promoção
      const mesPromocao = String(registro.data || '').slice(0, 7);
      promocoesPorMes.set(mesPromocao, {
        de: registro.tipo_antigo,
        para: registro.tipo_novo,
        data: registro.data
      });
    }

    evolucao = meses6.map((m, indice) => {
      const meuItem = historicoRankings[indice].itens.find(
        (item) => Number(item.usuario_id) === Number(usuario.id)
      );
      return {
        mes: m,
        rotulo: descreverMes(m),
        pontuacao_final: meuItem ? Number(meuItem.pontuacao_final) : null,
        promocao: promocoesPorMes.get(m) || null
      };
    });
  }

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    fechado: rankingMes.fechado,
    perfil: {
      eh_admin: admin,
      eh_gestor: gestor,
      eh_colaborador: !admin && !gestor,
      escopo: admin ? 'geral' : 'setor',
      setor_principal: setorPrincipal,
      pode_ver_nomes_top5: admin || gestor,
      pode_ver_medias_por_setor: admin,
      pode_ver_evolucao_individual: !admin
    },
    cards,
    graficos: {
      media_setor_6_meses: mediaUltimos6Meses,
      top5_setor: top5Publico,
      distribuicao,
      top_motivos_desconto: motivosDesconto.map((linha) => ({
        descricao: linha.descricao,
        quantidade: Number(linha.quantidade),
        total_descontado: Number(linha.total_descontado)
      })),
      medias_por_setor: mediasPorSetor,
      evolucao_individual: evolucao
    }
  });
}

module.exports = { dashboard };
