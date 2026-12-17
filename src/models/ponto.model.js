// =====================================================================
// src/models/ponto.model.js
// Motivos configuráveis, lançamentos e totais de pontos.
// =====================================================================

const banco = require('../config/database');
const { agoraISO } = require('../utils/datas');

// ---------------------------------------------------------------------
// Motivos
// ---------------------------------------------------------------------
async function listarMotivos(incluirInativos = false) {
  const filtro = incluirInativos ? '' : 'WHERE ativo = 1';
  return banco.all(
    `SELECT id, codigo, descricao, tipo, pontos, ativo, grupo_limite, limite_mensal
     FROM motivos_pontos
     ${filtro}
     ORDER BY tipo ASC, pontos DESC, descricao ASC`
  );
}

async function buscarMotivoPorId(id) {
  return banco.get('SELECT * FROM motivos_pontos WHERE id = ?', [id]);
}

async function buscarMotivoPorCodigo(codigo) {
  return banco.get('SELECT * FROM motivos_pontos WHERE codigo = ?', [codigo]);
}

async function criarMotivo(dados) {
  const registro = await banco.get(
    `INSERT INTO motivos_pontos
       (codigo, descricao, tipo, pontos, ativo, grupo_limite, limite_mensal)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
    [
      dados.codigo,
      dados.descricao,
      dados.tipo,
      dados.pontos,
      dados.ativo === undefined ? 1 : dados.ativo,
      dados.grupo_limite || null,
      dados.limite_mensal || null
    ]
  );
  return registro.id;
}

async function atualizarMotivo(id, campos) {
  const permitidos = ['descricao', 'tipo', 'pontos', 'ativo', 'grupo_limite', 'limite_mensal'];
  const sets = [];
  const parametros = [];

  for (const campo of permitidos) {
    if (Object.prototype.hasOwnProperty.call(campos, campo)) {
      sets.push(`${campo} = ?`);
      parametros.push(campos[campo]);
    }
  }
  if (sets.length === 0) return 0;

  parametros.push(id);
  const resultado = await banco.run(
    `UPDATE motivos_pontos SET ${sets.join(', ')} WHERE id = ?`,
    parametros
  );
  return resultado.changes;
}

async function desativarMotivo(id) {
  await banco.run('UPDATE motivos_pontos SET ativo = 0 WHERE id = ?', [id]);
}

// ---------------------------------------------------------------------
// Lançamentos
// ---------------------------------------------------------------------
async function criarLancamento(dados) {
  const registro = await banco.get(
    `INSERT INTO lancamentos_pontos
       (avaliador_id, avaliado_id, setor_id, motivo_id, pontos, data_evento,
        mes_ano, observacao, created_at, criado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
    [
      dados.avaliador_id,
      dados.avaliado_id,
      dados.setor_id || null,
      dados.motivo_id,
      dados.pontos,
      dados.data_evento,
      dados.mes_ano,
      dados.observacao || null,
      agoraISO(),
      dados.criado_por
    ]
  );
  return registro.id;
}

async function buscarLancamento(id) {
  return banco.get(
    `SELECT l.*, m.codigo AS motivo_codigo, m.descricao AS motivo_descricao
     FROM lancamentos_pontos l
     JOIN motivos_pontos m ON m.id = l.motivo_id
     WHERE l.id = ?`,
    [id]
  );
}

async function listarLancamentos(filtros = {}) {
  const condicoes = [];
  const parametros = [];

  if (filtros.avaliadoId) {
    condicoes.push('l.avaliado_id = ?');
    parametros.push(filtros.avaliadoId);
  }
  if (filtros.avaliadorId) {
    condicoes.push('l.avaliador_id = ?');
    parametros.push(filtros.avaliadorId);
  }
  if (filtros.mes) {
    condicoes.push('l.mes_ano = ?');
    parametros.push(filtros.mes);
  }
  if (filtros.motivoId) {
    condicoes.push('l.motivo_id = ?');
    parametros.push(filtros.motivoId);
  }
  if (filtros.setorId) {
    condicoes.push('l.setor_id = ?');
    parametros.push(filtros.setorId);
  }

  const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
  const limite = Number.isInteger(filtros.limite) ? ` LIMIT ${filtros.limite}` : '';

  return banco.all(
    `SELECT l.id, l.avaliador_id, l.avaliado_id, l.setor_id, l.motivo_id, l.pontos,
            l.data_evento, l.mes_ano, l.observacao, l.created_at, l.criado_por,
            m.codigo AS motivo_codigo, m.descricao AS motivo_descricao, m.tipo AS motivo_tipo,
            av.nome AS avaliador_nome, ad.nome AS avaliado_nome, cr.nome AS criado_por_nome,
            st.nome AS setor_nome
     FROM lancamentos_pontos l
     JOIN motivos_pontos m ON m.id = l.motivo_id
     JOIN usuarios av ON av.id = l.avaliador_id
     JOIN usuarios ad ON ad.id = l.avaliado_id
     LEFT JOIN usuarios cr ON cr.id = l.criado_por
     LEFT JOIN setores st ON st.id = l.setor_id
     ${onde}
     ORDER BY l.data_evento DESC, l.id DESC${limite}`,
    parametros
  );
}

async function excluirLancamento(id) {
  const resultado = await banco.run('DELETE FROM lancamentos_pontos WHERE id = ?', [id]);
  return resultado.changes;
}

// ---------------------------------------------------------------------
// Totais
// ---------------------------------------------------------------------
/**
 * Totais por usuário no mês.
 * - descontos: soma das magnitudes (pontos negativos viram positivo)
 * - bônus: soma dos pontos positivos
 * - faltas: quantidade de "Falta sem justificativa"
 * - advertido: 1 se houve "Advertência escrita"
 */
async function somarPorUsuario(mesAno) {
  return banco.all(
    `SELECT l.avaliado_id AS usuario_id,
            SUM(CASE WHEN l.pontos < 0 THEN -l.pontos ELSE 0 END) AS total_descontos,
            SUM(CASE WHEN l.pontos > 0 THEN l.pontos ELSE 0 END) AS total_bonus,
            SUM(CASE WHEN m.codigo = 'FALTA_SEM_JUSTIFICATIVA' THEN 1 ELSE 0 END) AS total_faltas,
            MAX(CASE WHEN m.codigo = 'ADVERTENCIA_ESCRITA' THEN 1 ELSE 0 END) AS advertido,
            COUNT(*) AS total_lancamentos
     FROM lancamentos_pontos l
     JOIN motivos_pontos m ON m.id = l.motivo_id
     WHERE l.mes_ano = ?
     GROUP BY l.avaliado_id`,
    [mesAno]
  );
}

async function resumoUsuarioMes(usuarioId, mesAno) {
  return banco.get(
    `SELECT l.avaliado_id AS usuario_id,
            SUM(CASE WHEN l.pontos < 0 THEN -l.pontos ELSE 0 END) AS total_descontos,
            SUM(CASE WHEN l.pontos > 0 THEN l.pontos ELSE 0 END) AS total_bonus,
            SUM(CASE WHEN m.codigo = 'FALTA_SEM_JUSTIFICATIVA' THEN 1 ELSE 0 END) AS total_faltas,
            MAX(CASE WHEN m.codigo = 'ADVERTENCIA_ESCRITA' THEN 1 ELSE 0 END) AS advertido,
            COUNT(*) AS total_lancamentos
     FROM lancamentos_pontos l
     JOIN motivos_pontos m ON m.id = l.motivo_id
     WHERE l.avaliado_id = ? AND l.mes_ano = ?
     GROUP BY l.avaliado_id`,
    [usuarioId, mesAno]
  );
}

/** Soma de bônus já lançados para um usuário no mês (teto global de +30). */
async function somarBonusTotal(usuarioId, mesAno) {
  const registro = await banco.get(
    `SELECT SUM(pontos) AS total
     FROM lancamentos_pontos
     WHERE avaliado_id = ? AND mes_ano = ? AND pontos > 0`,
    [usuarioId, mesAno]
  );
  return registro && registro.total ? Number(registro.total) : 0;
}

/** Soma de bônus de um grupo específico (ex.: ELOGIO) no mês. */
async function somarBonusGrupo(usuarioId, mesAno, grupo) {
  const registro = await banco.get(
    `SELECT SUM(l.pontos) AS total
     FROM lancamentos_pontos l
     JOIN motivos_pontos m ON m.id = l.motivo_id
     WHERE l.avaliado_id = ? AND l.mes_ano = ?
       AND l.pontos > 0 AND m.grupo_limite = ?`,
    [usuarioId, mesAno, grupo]
  );
  return registro && registro.total ? Number(registro.total) : 0;
}

async function listarLancamentosDoMes(mesAno) {
  return listarLancamentos({ mes: mesAno });
}

/**
 * Top motivos de DESCONTO do mês (para o gráfico 4 do dashboard).
 * Apenas agregados (descrição + contagem) — sem detalhe de colegas.
 * Se setorId for informado, restringe aos lançamentos daquele setor.
 */
async function contarMotivosDesconto(mesAno, setorId = null, limite = 5) {
  const condicoes = ['l.mes_ano = ?', 'l.pontos < 0'];
  const parametros = [mesAno];
  if (setorId) {
    condicoes.push('l.setor_id = ?');
    parametros.push(setorId);
  }
  return banco.all(
    `SELECT m.descricao, COUNT(*) AS quantidade,
            SUM(-l.pontos) AS total_descontado
     FROM lancamentos_pontos l
     JOIN motivos_pontos m ON m.id = l.motivo_id
     WHERE ${condicoes.join(' AND ')}
     GROUP BY m.id, m.descricao
     ORDER BY quantidade DESC, total_descontado DESC, m.descricao ASC
     LIMIT ?`,
    [...parametros, Number(limite) || 5]
  );
}

module.exports = {
  listarMotivos,
  buscarMotivoPorId,
  buscarMotivoPorCodigo,
  criarMotivo,
  atualizarMotivo,
  desativarMotivo,
  criarLancamento,
  buscarLancamento,
  listarLancamentos,
  excluirLancamento,
  somarPorUsuario,
  resumoUsuarioMes,
  somarBonusTotal,
  somarBonusGrupo,
  listarLancamentosDoMes,
  contarMotivosDesconto
};
