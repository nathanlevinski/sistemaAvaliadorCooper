// =====================================================================
// src/controllers/admin.controller.js
// Painel administrativo: estatísticas, auditoria e relatórios CSV.
// (Arquivo adicional ao esqueleto original, mantendo a separação por
// camadas: routes -> controllers -> models.)
// =====================================================================

const banco = require('../config/database');
const usuarioModel = require('../models/usuario.model');
const pontoModel = require('../models/ponto.model');
const fechamentoModel = require('../models/fechamento.model');
const rankingController = require('./ranking.controller');
const hierarquia = require('../utils/hierarquia');
const { ErroHttp, enviarCsv } = require('../utils/http');
const { mesAtual, mesValido, descreverMes } = require('../utils/datas');
const { inteiro, texto, TIPOS_ADMIN } = require('../utils/validacao');

// ---------------------------------------------------------------------
// GET /api/admin/estatisticas
// ---------------------------------------------------------------------
async function estatisticas(req, res) {
  const mes = mesAtual();

  const [porStatus, totalMotivos, fechamentoAtual, ultimoFechado, lancamentosMes, pendentes] =
    await Promise.all([
      usuarioModel.contarPorStatus(),
      banco.get('SELECT COUNT(*) AS total FROM motivos_pontos WHERE ativo = 1'),
      fechamentoModel.buscarPorMes(mes),
      fechamentoModel.ultimoMesFechado(),
      banco.get('SELECT COUNT(*) AS total FROM lancamentos_pontos WHERE mes_ano = ?', [mes]),
      banco.get("SELECT COUNT(*) AS total FROM usuarios WHERE status = 'PENDENTE'")
    ]);

  const status = { PENDENTE: 0, APROVADO: 0, REPROVADO: 0, INATIVO: 0 };
  for (const linha of porStatus) {
    status[linha.status] = Number(linha.total);
  }

  return res.json({
    mes_atual: mes,
    status_usuarios: status,
    total_motivos_ativos: Number(totalMotivos.total),
    total_lancamentos_mes: Number(lancamentosMes.total),
    cadastros_pendentes: Number(pendentes.total),
    mes_atual_fechado: Boolean(fechamentoAtual && fechamentoAtual.status === 'FECHADO'),
    ultimo_mes_fechado: ultimoFechado ? ultimoFechado.mes_ano : null
  });
}

// ---------------------------------------------------------------------
// GET /api/admin/auditoria
// ---------------------------------------------------------------------
async function auditoria(req, res) {
  const limite = Math.min(inteiro(req.query.limite) || 100, 500);
  const busca = texto(req.query.busca);
  const acao = texto(req.query.acao);

  const condicoes = [];
  const parametros = [];

  if (busca) {
    condicoes.push('(a.acao LIKE ? OR a.detalhes LIKE ? OR u.nome LIKE ?)');
    parametros.push(`%${busca}%`, `%${busca}%`, `%${busca}%`);
  }
  if (acao) {
    condicoes.push('a.acao = ?');
    parametros.push(acao);
  }

  const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
  parametros.push(limite);

  const registros = await banco.all(
    `SELECT a.id, a.acao, a.detalhes, a.data, a.usuario_id_acao,
            u.nome AS usuario_nome, u.tipo_usuario AS usuario_tipo
     FROM auditoria a
     LEFT JOIN usuarios u ON u.id = a.usuario_id_acao
     ${onde}
     ORDER BY a.data DESC, a.id DESC
     LIMIT ?`,
    parametros
  );

  return res.json({ registros });
}

// ---------------------------------------------------------------------
// Relatórios CSV
// ---------------------------------------------------------------------
async function relatorioMensalCsv(req, res) {
  const mes = String(req.query.mes || '').trim() || mesAtual();
  if (!mesValido(mes)) throw new ErroHttp(400, 'Mês inválido.');

  const { fechado, ranking } = await rankingController.montarRankingDoMes(mes);

  const linhas = ranking.lista.map((item) => [
    item.posicao,
    item.nome,
    item.setor,
    item.cargo,
    item.total_descontos,
    item.total_bonus,
    item.pontuacao_final,
    item.total_faltas,
    Number(item.advertido) ? 'SIM' : 'NAO',
    item.premio || '',
    fechado ? 'FECHADO' : 'EM ANDAMENTO'
  ]);

  return enviarCsv(
    res,
    `relatorio-mensal-${mes}.csv`,
    [
      'Posicao',
      'Nome',
      'Setor',
      'Cargo',
      'Descontos',
      'Bonus',
      'Pontuacao final',
      'Faltas sem justificativa',
      'Advertencia escrita',
      'Premio',
      'Status do mes'
    ],
    linhas
  );
}

async function relatorioFuncionarioCsv(req, res) {
  const usuarioId = inteiro(req.query.usuario_id);
  if (!usuarioId) throw new ErroHttp(400, 'Informe o usuário.');

  const usuario = await usuarioModel.buscarPorId(usuarioId);
  if (!usuario) throw new ErroHttp(404, 'Usuário não encontrado.');

  const historico = await fechamentoModel.historicoDoUsuario(usuarioId);
  const linhas = historico.map((item) => [
    item.mes_ano,
    descreverMes(item.mes_ano),
    item.total_descontos,
    item.total_bonus,
    item.pontuacao_final,
    item.posicao_time || '',
    item.posicao_geral || '',
    item.premio || ''
  ]);

  return enviarCsv(
    res,
    `historico-${usuario.nome.replace(/[^\w]+/g, '-').toLowerCase()}.csv`,
    ['Mes', 'Descricao', 'Descontos', 'Bonus', 'Pontuacao final', 'Posicao time', 'Posicao geral', 'Premio'],
    linhas
  );
}

async function relatorioPremiacoesCsv(req, res) {
  const premiacoes = await fechamentoModel.listarPremiacoes();
  const linhas = premiacoes.map((item) => [
    item.mes_ano,
    item.posicao_geral,
    item.nome,
    item.setor,
    item.cargo,
    item.pontuacao_final,
    item.premio || ''
  ]);

  return enviarCsv(
    res,
    'premiacoes.csv',
    ['Mes', 'Posicao geral', 'Nome', 'Setor', 'Cargo', 'Pontuacao', 'Premio'],
    linhas
  );
}

async function relatorioAuditoriaCsv(req, res) {
  const registros = await banco.all(
    `SELECT a.data, a.acao, a.detalhes, u.nome AS usuario_nome, u.cpf AS usuario_cpf
     FROM auditoria a
     LEFT JOIN usuarios u ON u.id = a.usuario_id_acao
     ORDER BY a.data DESC, a.id DESC
     LIMIT 5000`
  );

  const linhas = registros.map((item) => [
    item.data,
    item.acao,
    item.usuario_nome || '',
    item.usuario_cpf || '',
    item.detalhes || ''
  ]);

  return enviarCsv(
    res,
    'auditoria.csv',
    ['Data', 'Acao', 'Usuario', 'CPF', 'Detalhes'],
    linhas
  );
}

async function relatorioTimeCsv(req, res) {
  const mes = String(req.query.mes || '').trim() || mesAtual();
  const liderId = inteiro(req.query.lider_id);
  if (!mesValido(mes)) throw new ErroHttp(400, 'Mês inválido.');
  if (!liderId) throw new ErroHttp(400, 'Informe o líder do time.');

  const mapa = await hierarquia.carregarMapa();
  const lider = mapa.get(Number(liderId));
  if (!lider) throw new ErroHttp(404, 'Líder não encontrado.');

  const membros = await hierarquia.listarDescendentes(liderId, mapa);
  const ids = new Set(membros.map((membro) => Number(membro.id)));
  const { itens } = await rankingController.obterItensMes(mes);
  const doTime = itens.filter((item) => ids.has(Number(item.usuario_id)));
  const { montarRanking } = require('../utils/calcularPontos');
  const resultado = montarRanking(doTime);

  const linhas = resultado.lista.map((item) => [
    item.posicao,
    item.nome,
    item.setor,
    item.cargo,
    item.total_descontos,
    item.total_bonus,
    item.pontuacao_final,
    item.total_faltas
  ]);

  return enviarCsv(
    res,
    `time-${lider.nome.replace(/[^\w]+/g, '-').toLowerCase()}-${mes}.csv`,
    ['Posicao no time', 'Nome', 'Setor', 'Cargo', 'Descontos', 'Bonus', 'Pontuacao', 'Faltas'],
    linhas
  );
}

// ---------------------------------------------------------------------
// GET /api/admin/usuarios-visiveis  (auxiliar para relatórios)
// ---------------------------------------------------------------------
async function usuariosParaRelatorio(req, res) {
  const usuarios = await usuarioModel.listar({ status: 'APROVADO' });
  return res.json({
    usuarios: usuarios
      .filter((usuario) => !TIPOS_ADMIN.includes(usuario.tipo_usuario))
      .map((usuario) => ({
        id: usuario.id,
        nome: usuario.nome,
        setor: usuario.setor,
        tipo_usuario: usuario.tipo_usuario
      }))
  });
}

module.exports = {
  estatisticas,
  auditoria,
  relatorioMensalCsv,
  relatorioFuncionarioCsv,
  relatorioPremiacoesCsv,
  relatorioAuditoriaCsv,
  relatorioTimeCsv,
  usuariosParaRelatorio
};
