// =====================================================================
// src/utils/hierarquia.js
// REGRA DE OURO: avaliação por VÍNCULO (superior_imediato_id), em cascata.
// Quem está acima avalia todos abaixo; quem está abaixo nunca avalia acima.
// =====================================================================

const usuarioModel = require('../models/usuario.model');
const { TIPOS_ADMIN } = require('./validacao');

/** Carrega a árvore inteira em memória (escala pequena, uso local). */
async function carregarMapa() {
  const usuarios = await usuarioModel.listarArvore();
  return new Map(usuarios.map((usuario) => [Number(usuario.id), usuario]));
}

/**
 * Verifica se possivelAncestralId está acima de usuarioId na cadeia,
 * subindo por superior_imediato_id. Protege contra ciclos.
 */
function estaNaCadeiaAcima(mapa, possivelAncestralId, usuarioId) {
  const ancestralId = Number(possivelAncestralId);
  const visitados = new Set();
  let atual = mapa.get(Number(usuarioId));

  while (atual && atual.superior_imediato_id) {
    const superiorId = Number(atual.superior_imediato_id);
    if (visitados.has(superiorId)) return false; // ciclo de dados
    visitados.add(superiorId);

    if (superiorId === ancestralId) return true;
    atual = mapa.get(superiorId);
  }
  return false;
}

/**
 * REGRA CENTRAL: podeAvaliar(avaliadorId, avaliadoId).
 * Retorna true apenas quando o avaliado está ABAIXO do avaliador
 * (direta ou indiretamente) e ambos estão aptos.
 */
async function podeAvaliar(avaliadorId, avaliadoId, mapaExistente) {
  const idAvaliador = Number(avaliadorId);
  const idAvaliado = Number(avaliadoId);
  if (!idAvaliador || !idAvaliado || idAvaliador === idAvaliado) return false;

  const mapa = mapaExistente || (await carregarMapa());
  const avaliador = mapa.get(idAvaliador);
  const avaliado = mapa.get(idAvaliado);

  if (!avaliador || !avaliado) return false;
  if (avaliado.status === 'INATIVO' || avaliado.status === 'REPROVADO') return false;

  // Admin Master/RH têm poder operacional sobre qualquer usuário.
  if (TIPOS_ADMIN.includes(avaliador.tipo_usuario)) {
    return avaliador.status === 'APROVADO';
  }

  // Colaborador nunca avalia ninguém (regra explícita).
  if (avaliador.tipo_usuario === 'COLABORADOR') return false;

  return estaNaCadeiaAcima(mapa, idAvaliador, idAvaliado);
}

/**
 * Lista todos os subordinados (diretos e indiretos) de um usuário.
 * @returns {Promise<Array<{...usuario, nivel:number}>>}
 */
async function listarDescendentes(usuarioId, mapaExistente) {
  const mapa = mapaExistente || (await carregarMapa());
  const filhosPorSuperior = new Map();

  for (const usuario of mapa.values()) {
    const superiorId = usuario.superior_imediato_id ? Number(usuario.superior_imediato_id) : null;
    if (!superiorId) continue;
    if (!filhosPorSuperior.has(superiorId)) filhosPorSuperior.set(superiorId, []);
    filhosPorSuperior.get(superiorId).push(usuario);
  }

  const resultado = [];
  const visitados = new Set([Number(usuarioId)]);
  let fila = [{ id: Number(usuarioId), nivel: 0 }];

  while (fila.length > 0) {
    const proximaFila = [];
    for (const item of fila) {
      const filhos = filhosPorSuperior.get(item.id) || [];
      for (const filho of filhos) {
        if (visitados.has(Number(filho.id))) continue;
        visitados.add(Number(filho.id));
        resultado.push({ ...filho, nivel: item.nivel + 1 });
        proximaFila.push({ id: Number(filho.id), nivel: item.nivel + 1 });
      }
    }
    fila = proximaFila;
  }

  return resultado;
}

/** Cadeia de superiores até o topo (do mais próximo ao mais distante). */
async function listarAncestrais(usuarioId, mapaExistente) {
  const mapa = mapaExistente || (await carregarMapa());
  const ancestrais = [];
  const visitados = new Set();
  let atual = mapa.get(Number(usuarioId));

  while (atual && atual.superior_imediato_id) {
    const superiorId = Number(atual.superior_imediato_id);
    if (visitados.has(superiorId)) break;
    visitados.add(superiorId);
    const superior = mapa.get(superiorId);
    if (!superior) break;
    ancestrais.push(superior);
    atual = superior;
  }

  return ancestrais;
}

/**
 * Time do usuário para fins de ranking: o conjunto de subordinados do
 * seu superior imediato (ou seja, o usuário + os colegas de equipe).
 */
async function membrosTimeDoUsuario(usuarioId, mapaExistente) {
  const mapa = mapaExistente || (await carregarMapa());
  const usuario = mapa.get(Number(usuarioId));
  if (!usuario || !usuario.superior_imediato_id) return [];
  return listarDescendentes(usuario.superior_imediato_id, mapa);
}

/**
 * Regra de visualização de histórico (item 4.8).
 * Admin vê tudo; superiores veem a própria cadeia; colaborador vê a si.
 */
async function podeVisualizar(usuarioLogado, alvoId, mapaExistente) {
  if (!usuarioLogado) return false;
  if (Number(usuarioLogado.id) === Number(alvoId)) return true;
  if (TIPOS_ADMIN.includes(usuarioLogado.tipo_usuario)) return true;

  const tiposComCadeia = ['DIRETOR', 'GERENTE', 'SUPERVISOR', 'ENCARREGADO', 'LIDER'];
  if (!tiposComCadeia.includes(usuarioLogado.tipo_usuario)) return false;

  const mapa = mapaExistente || (await carregarMapa());
  return estaNaCadeiaAcima(mapa, usuarioLogado.id, alvoId);
}

/** Evita definir superior de forma circular (self ou descendente). */
async function superiorValido(usuarioId, superiorId, mapaExistente) {
  const idUsuario = Number(usuarioId);
  const idSuperior = Number(superiorId);
  if (!idSuperior) return true; // sem superior é permitido (topo)
  if (idUsuario === idSuperior) return false;

  const mapa = mapaExistente || (await carregarMapa());
  if (!mapa.has(idSuperior)) return false;

  // O novo superior não pode estar abaixo do usuário.
  return !estaNaCadeiaAcima(mapa, idUsuario, idSuperior);
}

module.exports = {
  carregarMapa,
  estaNaCadeiaAcima,
  podeAvaliar,
  listarDescendentes,
  listarAncestrais,
  membrosTimeDoUsuario,
  podeVisualizar,
  superiorValido
};
