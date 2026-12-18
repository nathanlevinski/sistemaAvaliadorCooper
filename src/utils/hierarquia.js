// =====================================================================
// src/utils/hierarquia.js
// REGRA DE OURO v2: avaliação por SETOR, nunca por hierarquia direta.
//   * Administradores avaliam qualquer usuário não administrativo.
//   * Gerente avalia Líder e Colaborador do MESMO setor.
//   * Líder avalia Colaborador do MESMO setor.
//   * Colaborador não avalia ninguém.
//   * Nunca há avaliação de baixo para cima.
//
// A fonte de verdade são os vínculos ATIVOS de setor_membros
// (setor, cargo e papel atual). Usuário não tem setor/cargo próprios.
// =====================================================================

const usuarioModel = require('../models/usuario.model');
const setorModel = require('../models/setor.model');
const { ErroHttp } = require('./http');
const { TIPOS_ADMIN } = require('./validacao');

const MENSAGEM_SETOR_PAUSADO =
  'Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.';
const MENSAGEM_SETOR_SEM_GERENTE =
  'Setor pausado - sem Gerente ativo. Peça ao Admin para atrelar novo Gerente.';

function ehAdmin(usuario) {
  return Boolean(usuario && TIPOS_ADMIN.includes(usuario.tipo_usuario));
}

function ehGestor(usuario) {
  return Boolean(usuario && ['GERENTE', 'LIDER'].includes(usuario.tipo_usuario));
}

/** Carrega a lista de usuários em memória (escala pequena, uso local). */
async function carregarMapa() {
  const usuarios = await usuarioModel.listarArvore();
  return new Map(usuarios.map((usuario) => [Number(usuario.id), usuario]));
}

async function membrosDoUsuario(usuarioId) {
  return setorModel.membrosDoUsuario(usuarioId);
}

async function papeisDoUsuario(usuarioId) {
  const vinculos = await setorModel.membrosDoUsuario(usuarioId);
  const mapa = new Map();
  for (const vinculo of vinculos) {
    mapa.set(Number(vinculo.setor_id), vinculo.papel_no_setor);
  }
  return mapa;
}

/** Retorna os setores em que os dois usuários possuem vínculo ativo. */
async function setoresEmComum(usuarioAId, usuarioBId) {
  const [vinculosA, vinculosB] = await Promise.all([
    setorModel.membrosDoUsuario(usuarioAId),
    setorModel.membrosDoUsuario(usuarioBId)
  ]);

  const papeisB = new Map(
    vinculosB.map((vinculo) => [Number(vinculo.setor_id), vinculo.papel_no_setor])
  );

  return vinculosA
    .filter((vinculo) => papeisB.has(Number(vinculo.setor_id)))
    .map((vinculo) => ({
      setor_id: Number(vinculo.setor_id),
      setor_nome: vinculo.setor_nome,
      setor_status: vinculo.setor_status,
      papel_avaliador: vinculo.papel_no_setor,
      papel_avaliado: papeisB.get(Number(vinculo.setor_id))
    }));
}

/**
 * REGRA CENTRAL: podeAvaliar(avaliadorId, avaliadoId).
 * Usa exclusivamente os vínculos ativos em setor_membros.
 */
async function podeAvaliar(avaliadorId, avaliadoId, mapaExistente) {
  const idAvaliador = Number(avaliadorId);
  const idAvaliado = Number(avaliadoId);
  if (!idAvaliador || !idAvaliado || idAvaliador === idAvaliado) return false;

  const mapa = mapaExistente || (await carregarMapa());
  let avaliador = mapa.get(idAvaliador);
  let avaliado = mapa.get(idAvaliado);

  if (!avaliador) avaliador = await usuarioModel.buscarPorId(idAvaliador);
  if (!avaliado) avaliado = await usuarioModel.buscarPorId(idAvaliado);
  if (!avaliador || !avaliado) return false;

  if (avaliador.status !== 'APROVADO') return false;
  if (avaliado.status !== 'APROVADO' || TIPOS_ADMIN.includes(avaliado.tipo_usuario)) {
    return false;
  }

  // Admin Master/RH têm poder operacional sobre qualquer usuário comum.
  if (ehAdmin(avaliador)) return true;

  // Vale o papel ATUAL em setor_membros: COLABORADOR no vínculo nunca
  // avalia (nenhuma regra abaixo casa), independentemente do tipo.
  const comuns = await setoresEmComum(idAvaliador, idAvaliado);
  for (const vinculo of comuns) {
    if (
      vinculo.papel_avaliador === 'GERENTE' &&
      ['LIDER', 'COLABORADOR'].includes(vinculo.papel_avaliado)
    ) {
      return true;
    }
    if (
      vinculo.papel_avaliador === 'LIDER' &&
      vinculo.papel_avaliado === 'COLABORADOR'
    ) {
      return true;
    }
  }

  return false;
}

/** Setor onde a avaliação é permitida (ou o setor do alvo, para admins). */
async function setorDeAvaliacao(avaliadorId, avaliadoId) {
  const avaliador = await usuarioModel.buscarPorId(avaliadorId);
  const avaliado = await usuarioModel.buscarPorId(avaliadoId);
  if (!avaliador || !avaliado) return null;

  if (ehAdmin(avaliador)) {
    return setorModel.setorPrincipal(avaliadoId);
  }

  const comuns = await setoresEmComum(avaliadorId, avaliadoId);
  const permitido = comuns.find((vinculo) => {
    if (vinculo.papel_avaliador === 'GERENTE') {
      return ['LIDER', 'COLABORADOR'].includes(vinculo.papel_avaliado);
    }
    return (
      vinculo.papel_avaliador === 'LIDER' && vinculo.papel_avaliado === 'COLABORADOR'
    );
  });

  if (!permitido) return null;
  return setorModel.buscarPorId(permitido.setor_id);
}

async function setorDeAvaliacaoSeguro(avaliador, avaliadoId) {
  if (ehAdmin(avaliador)) {
    return setorModel.setorPrincipal(avaliadoId);
  }
  return setorDeAvaliacao(avaliador.id, avaliadoId);
}

/**
 * Trava de setor pausado, validada no backend antes de qualquer lançamento.
 * - sem Líder ativo: bloqueia TODOS os lançamentos no setor;
 * - sem Gerente ativo: bloqueia apenas lançamentos feitos por Gerente.
 */
async function validarSetorLancamento(avaliador, avaliadoId) {
  const setor = await setorDeAvaliacaoSeguro(avaliador, avaliadoId);
  if (!setor) {
    throw new ErroHttp(403, 'Não foi possível identificar o setor desta avaliação.');
  }

  if (String(setor.status).toUpperCase() === 'PAUSADO') {
    throw new ErroHttp(403, MENSAGEM_SETOR_PAUSADO);
  }

  const lideres = await setorModel.contarPapelAtivo(setor.id, 'LIDER');
  if (lideres === 0) {
    throw new ErroHttp(403, MENSAGEM_SETOR_PAUSADO);
  }

  if (!ehAdmin(avaliador)) {
    const papeis = await papeisDoUsuario(avaliador.id);
    const papelNoSetor = papeis.get(Number(setor.id));
    if (papelNoSetor === 'GERENTE') {
      const gerentes = await setorModel.contarPapelAtivo(setor.id, 'GERENTE');
      if (gerentes === 0) {
        throw new ErroHttp(403, MENSAGEM_SETOR_SEM_GERENTE);
      }
    }
  }

  return setor;
}

/**
 * Lista quem o usuário logado pode avaliar.
 * Cada item traz o setor e o papel do avaliado naquele setor.
 */
async function listarAvaliaveis(usuario) {
  const mapa = await carregarMapa();

  if (ehAdmin(usuario)) {
    return [...mapa.values()]
      .filter(
        (alvo) =>
          Number(alvo.id) !== Number(usuario.id) &&
          alvo.status === 'APROVADO' &&
          !TIPOS_ADMIN.includes(alvo.tipo_usuario)
      )
      .map((alvo) => ({
        id: alvo.id,
        nome: alvo.nome,
        setor: alvo.setor,
        setor_id: alvo.setor_id,
        cargo: alvo.cargo,
        tipo_usuario: alvo.tipo_usuario,
        papel_no_setor: alvo.papel_no_setor,
        nivel: null,
        direto: false
      }));
  }

  const vinculos = await setorModel.membrosDoUsuario(usuario.id);
  const encontrados = new Map();

  for (const vinculo of vinculos) {
    const membros = await setorModel.membrosAtivos(vinculo.setor_id);

    for (const membro of membros) {
      if (Number(membro.id) === Number(usuario.id)) continue;
      if (membro.status !== 'APROVADO') continue;
      if (TIPOS_ADMIN.includes(membro.tipo_usuario)) continue;

      let nivel = null;
      if (vinculo.papel_no_setor === 'GERENTE') {
        if (membro.papel_no_setor === 'LIDER') nivel = 1;
        else if (membro.papel_no_setor === 'COLABORADOR') nivel = 2;
      } else if (vinculo.papel_no_setor === 'LIDER') {
        if (membro.papel_no_setor === 'COLABORADOR') nivel = 1;
      }

      if (nivel === null) continue;

      const anterior = encontrados.get(Number(membro.id));
      if (!anterior || nivel < anterior.nivel) {
        encontrados.set(Number(membro.id), {
          id: membro.id,
          nome: membro.nome,
          setor: vinculo.setor_nome,
          setor_id: vinculo.setor_id,
          cargo: membro.cargo,
          tipo_usuario: membro.tipo_usuario,
          papel_no_setor: membro.papel_no_setor,
          nivel,
          direto: nivel === 1
        });
      }
    }
  }

  return [...encontrados.values()].sort((a, b) => {
    if (a.nivel !== b.nivel) return Number(a.nivel) - Number(b.nivel);
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

/**
 * Regra de visualização de histórico (item 4.8 v2).
 * Admin vê tudo; GERENTE/LIDER veem o próprio setor; COLABORADOR vê a si.
 */
async function podeVisualizar(usuarioLogado, alvoId) {
  if (!usuarioLogado) return false;
  if (Number(usuarioLogado.id) === Number(alvoId)) return true;
  if (ehAdmin(usuarioLogado)) return true;

  const alvo = await usuarioModel.buscarPorId(alvoId);
  if (!alvo || TIPOS_ADMIN.includes(alvo.tipo_usuario)) return false;

  const papeis = await papeisDoUsuario(usuarioLogado.id);
  const gerenciaAlgumSetor = [...papeis.values()].some(
    (papel) => papel === 'GERENTE' || papel === 'LIDER'
  );
  if (!gerenciaAlgumSetor) return false;

  const comuns = await setoresEmComum(usuarioLogado.id, alvoId);
  return comuns.some((vinculo) => {
    const papel = papeis.get(Number(vinculo.setor_id));
    return papel === 'GERENTE' || papel === 'LIDER';
  });
}

/** Setores que o usuário pode visualizar (admin: todos). */
async function setoresVisiveis(usuario) {
  if (ehAdmin(usuario)) return setorModel.listar();

  const vinculos = await setorModel.membrosDoUsuario(usuario.id);
  const ids = [...new Set(vinculos.map((vinculo) => Number(vinculo.setor_id)))];
  const setores = [];
  for (const id of ids) {
    const setor = await setorModel.buscarPorId(id);
    if (setor) setores.push(setor);
  }
  return setores;
}

/**
 * Monta a visão "Meu Setor": para admins, todos os setores; para
 * gerentes, todos os setores em que atuam; para os demais, o seu setor.
 */
async function montarMeuSetor(usuario) {
  const setores = await setoresVisiveis(usuario);
  const resultado = [];

  for (const setor of setores) {
    const membros = await setorModel.membrosAtivos(setor.id);
    resultado.push({
      id: setor.id,
      nome: setor.nome,
      descricao: setor.descricao,
      status: setor.status,
      lider: await setorModel.liderAtivo(setor.id),
      gerente: await setorModel.gerenteAtivo(setor.id),
      membros: membros.map((membro) => ({
        id: membro.id,
        nome: membro.nome,
        cargo: membro.cargo,
        setor: setor.nome,
        setor_id: setor.id,
        tipo_usuario: membro.tipo_usuario,
        papel_no_setor: membro.papel_no_setor,
        data_inicio: membro.data_inicio,
        status: membro.status
      }))
    });
  }

  return resultado;
}

/** Resumo enviado em /api/auth/me para montar a navegação. */
async function resumoPermissoes(usuario) {
  const admin = ehAdmin(usuario);
  const vinculos = admin ? [] : await setorModel.membrosDoUsuario(usuario.id);
  const setores = await setoresVisiveis(usuario);

  // Gestão vale pelo papel atual nos vínculos (tipo é só classificação
  // quando o usuário ainda não tem vínculo).
  const papeisVinculos = new Set(vinculos.map((vinculo) => vinculo.papel_no_setor));
  const ehGerente =
    papeisVinculos.has('GERENTE') || usuario.tipo_usuario === 'GERENTE';
  const ehLider = papeisVinculos.has('LIDER') || usuario.tipo_usuario === 'LIDER';
  const ehGestor = admin || ehGerente || ehLider;

  return {
    eh_admin: admin,
    eh_master: usuario.tipo_usuario === 'ADMIN_MASTER',
    eh_colaborador: !ehGestor,
    eh_lider: ehLider && !ehGerente,
    eh_gerente: ehGerente,
    eh_gestor: ehGestor,
    possui_setor: setores.length > 0,
    total_setores: setores.length,
    setores: setores.map((setor) => ({
      id: setor.id,
      nome: setor.nome,
      status: setor.status
    })),
    vinculos: vinculos.map((vinculo) => ({
      setor_id: vinculo.setor_id,
      setor_nome: vinculo.setor_nome,
      papel_no_setor: vinculo.papel_no_setor
    }))
  };
}

module.exports = {
  MENSAGEM_SETOR_PAUSADO,
  MENSAGEM_SETOR_SEM_GERENTE,
  ehAdmin,
  ehGestor,
  carregarMapa,
  membrosDoUsuario,
  papeisDoUsuario,
  setoresEmComum,
  podeAvaliar,
  setorDeAvaliacao,
  setorDeAvaliacaoSeguro,
  validarSetorLancamento,
  listarAvaliaveis,
  podeVisualizar,
  setoresVisiveis,
  montarMeuSetor,
  resumoPermissoes
};
