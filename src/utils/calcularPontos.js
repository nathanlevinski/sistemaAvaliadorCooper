// =====================================================================
// src/utils/calcularPontos.js
// Regras de pontuação, desempate e justiça do ranking (item 4.3 e 4.4).
// =====================================================================

const PONTOS_INICIAIS = 100;
const BONUS_MAXIMO_MENSAL = 30;
const PONTUACAO_MINIMA = 0;

/**
 * pontuacao_final = 100 - total_descontos + total_bonus
 * - descontos chegam em valor positivo (magnitude)
 * - bônus têm teto de +30 no mês
 * - piso 0 (nunca negativo), máximo teórico 130
 */
function calcularPontuacao(totalDescontos, totalBonus) {
  const descontos = Math.max(0, Number(totalDescontos) || 0);
  const bonusBruto = Math.max(0, Number(totalBonus) || 0);
  const bonus = Math.min(bonusBruto, BONUS_MAXIMO_MENSAL);
  const final = PONTOS_INICIAIS - descontos + bonus;
  return {
    total_descontos: descontos,
    total_bonus: bonus,
    pontuacao_final: Math.max(PONTUACAO_MINIMA, final)
  };
}

/**
 * Ordenação do ranking:
 *   1) maior pontuação
 *   2) menor número de faltas sem justificativa
 *   3) maior tempo de casa (data de admissão mais antiga)
 *   4) id (decisão administrativa determinística — Admin Master pode
 *      reordenar manualmente em caso de empate triplo)
 */
function compararRanking(a, b) {
  if (b.pontuacao_final !== a.pontuacao_final) {
    return b.pontuacao_final - a.pontuacao_final;
  }
  const faltasA = Number(a.total_faltas) || 0;
  const faltasB = Number(b.total_faltas) || 0;
  if (faltasA !== faltasB) return faltasA - faltasB;

  const admissaoA = a.data_admissao || '9999-12-31';
  const admissaoB = b.data_admissao || '9999-12-31';
  if (admissaoA !== admissaoB) return admissaoA < admissaoB ? -1 : 1;

  return Number(a.usuario_id) - Number(b.usuario_id);
}

/**
 * Monta ranking com as travas de justiça:
 *   - advertência escrita no mês: fora do Top 3
 *   - falta sem justificativa: não pode ser 1º lugar
 *
 * Se TODOS os avaliados tiverem falta, o melhor colocado assume o 1º
 * (exceção documentada: sem isso não haveria premiação no mês).
 */
function montarRanking(itens) {
  const ordenados = [...itens].sort(compararRanking);

  const elegiveis = ordenados.filter((item) => !Number(item.advertido));
  let primeiroColocado = elegiveis.find((item) => (Number(item.total_faltas) || 0) === 0);

  // Exceção operacional: ninguém sem falta no mês.
  if (!primeiroColocado) primeiroColocado = elegiveis[0] || null;

  const podio = [];
  if (primeiroColocado) podio.push(primeiroColocado);
  for (const item of elegiveis) {
    if (podio.length >= 3) break;
    if (!podio.some((escolhido) => Number(escolhido.usuario_id) === Number(item.usuario_id))) {
      podio.push(item);
    }
  }

  // Posições 1..3 para o pódio; demais seguem a ordem (justiça aplicada).
  const posicoes = new Map();
  podio.forEach((item, indice) => {
    posicoes.set(Number(item.usuario_id), indice + 1);
  });

  let proximaPosicao = podio.length + 1;
  for (const item of ordenados) {
    const id = Number(item.usuario_id);
    if (!posicoes.has(id)) {
      posicoes.set(id, proximaPosicao);
      proximaPosicao += 1;
    }
  }

  const lista = ordenados.map((item) => {
    const posicao = posicoes.get(Number(item.usuario_id));
    return {
      ...item,
      posicao,
      no_podio: posicao <= 3 && podio.some((p) => Number(p.usuario_id) === Number(item.usuario_id))
    };
  });

  return {
    lista,
    podio: podio.map((item, indice) => ({
      ...item,
      posicao: indice + 1
    }))
  };
}

module.exports = {
  PONTOS_INICIAIS,
  BONUS_MAXIMO_MENSAL,
  PONTUACAO_MINIMA,
  calcularPontuacao,
  compararRanking,
  montarRanking
};
