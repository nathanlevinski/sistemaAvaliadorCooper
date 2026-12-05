// =====================================================================
// src/controllers/setores.controller.js
// Gestão de setores e vínculos (setor_membros).
// Toda alteração é auditada e nunca apaga histórico.
// =====================================================================

const setorModel = require('../models/setor.model');
const usuarioModel = require('../models/usuario.model');
const auditoria = require('../utils/auditoria');
const { ErroHttp } = require('../utils/http');
const { hojeISO } = require('../utils/datas');
const {
  TIPOS_ADMIN,
  PAPEIS_SETOR,
  texto,
  textoObrigatorio,
  statusSetorValido,
  papelValido,
  inteiro
} = require('../utils/validacao');

function exigirId(valor, mensagem) {
  const id = inteiro(valor);
  if (!id) throw new ErroHttp(400, mensagem);
  return id;
}

async function buscarSetorOuFalhar(id) {
  const setor = await setorModel.buscarPorId(id);
  if (!setor) throw new ErroHttp(404, 'Setor não encontrado.');
  return setor;
}

async function garantirLiderUnico(setorId, usuarioId) {
  const atual = await setorModel.liderAtivo(setorId);
  if (atual && Number(atual.id) !== Number(usuarioId)) {
    throw new ErroHttp(
      409,
      'Este setor já possui um Líder ativo. Inative o atual informando um substituto.'
    );
  }
}

async function sincronizarTipoDoMembro(usuario, papel, atorId, motivo) {
  if (TIPOS_ADMIN.includes(usuario.tipo_usuario)) {
    throw new ErroHttp(400, 'Administradores não podem assumir vínculos de setor.');
  }
  if (usuario.tipo_usuario === papel) return;

  await usuarioModel.atualizarTipo(usuario.id, papel);
  await usuarioModel.registrarHistoricoCargo({
    usuario_id: usuario.id,
    tipo_antigo: usuario.tipo_usuario,
    tipo_novo: papel,
    alterado_por: atorId,
    motivo: motivo || 'Vínculo setorial atualizado'
  });
}

// ---------------------------------------------------------------------
// GET /api/setores
// ---------------------------------------------------------------------
async function listar(req, res) {
  const incluirPausados = String(req.query.incluir_pausados || '1') !== '0';
  const setores = await setorModel.listar({ incluirPausados });
  return res.json({ setores });
}

// ---------------------------------------------------------------------
// GET /api/setores/:id
// ---------------------------------------------------------------------
async function buscarPorId(req, res) {
  const id = exigirId(req.params.id, 'ID do setor inválido.');
  const setor = await buscarSetorOuFalhar(id);
  const membros = await setorModel.membrosAtivos(id);

  return res.json({
    setor,
    membros,
    lider: await setorModel.liderAtivo(id),
    gerente: await setorModel.gerenteAtivo(id)
  });
}

// ---------------------------------------------------------------------
// POST /api/setores
// ---------------------------------------------------------------------
async function criar(req, res) {
  const nome = textoObrigatorio(req.body.nome);
  if (!nome) throw new ErroHttp(400, 'Informe o nome do setor.');

  if (await setorModel.buscarPorNome(nome)) {
    throw new ErroHttp(409, 'Já existe um setor com este nome.');
  }

  const id = await setorModel.criar({
    nome,
    descricao: texto(req.body.descricao),
    status: 'ATIVO'
  });

  await auditoria.registrar(req.usuario.id, 'SETOR_CRIADO', {
    setor_id: id,
    nome
  });

  return res.status(201).json({ mensagem: 'Setor criado com sucesso.', setor_id: id });
}

// ---------------------------------------------------------------------
// PUT /api/setores/:id
// ---------------------------------------------------------------------
async function atualizar(req, res) {
  const id = exigirId(req.params.id, 'ID do setor inválido.');
  const setor = await buscarSetorOuFalhar(id);

  const campos = {};
  if (Object.prototype.hasOwnProperty.call(req.body, 'nome')) {
    const nome = textoObrigatorio(req.body.nome);
    if (!nome) throw new ErroHttp(400, 'Informe o nome do setor.');
    const existente = await setorModel.buscarPorNome(nome);
    if (existente && Number(existente.id) !== Number(id)) {
      throw new ErroHttp(409, 'Já existe um setor com este nome.');
    }
    campos.nome = nome;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'descricao')) {
    campos.descricao = texto(req.body.descricao);
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'status')) {
    const status = String(req.body.status || '').toUpperCase();
    if (!statusSetorValido(status)) throw new ErroHttp(400, 'Status do setor inválido.');
    campos.status = status;
  }

  await setorModel.atualizar(id, campos);
  await auditoria.registrar(req.usuario.id, 'SETOR_ATUALIZADO', {
    setor_id: id,
    antes: { nome: setor.nome, status: setor.status },
    depois: campos
  });

  return res.json({ mensagem: 'Setor atualizado.' });
}

// ---------------------------------------------------------------------
// PATCH /api/setores/:id/status
// ---------------------------------------------------------------------
async function alterarStatus(req, res) {
  const id = exigirId(req.params.id, 'ID do setor inválido.');
  await buscarSetorOuFalhar(id);

  const status = String(req.body.status || '').toUpperCase();
  if (!statusSetorValido(status)) throw new ErroHttp(400, 'Status do setor inválido.');

  await setorModel.atualizar(id, { status });
  await auditoria.registrar(req.usuario.id, 'SETOR_STATUS_ALTERADO', {
    setor_id: id,
    status
  });

  return res.json({
    mensagem:
      status === 'PAUSADO'
        ? 'Setor pausado. Lançamentos bloqueados até novo Líder ser atrelado.'
        : 'Setor reativado.'
  });
}

// ---------------------------------------------------------------------
// POST /api/setores/:id/membros
// body: { usuario_id, papel_no_setor }
// ---------------------------------------------------------------------
async function adicionarMembro(req, res) {
  const setorId = exigirId(req.params.id, 'ID do setor inválido.');
  const usuarioId = exigirId(req.body.usuario_id, 'Informe o usuário.');

  const setor = await buscarSetorOuFalhar(setorId);
  const usuario = await usuarioModel.buscarPorId(usuarioId);
  if (!usuario) throw new ErroHttp(404, 'Usuário não encontrado.');
  if (usuario.status !== 'APROVADO') {
    throw new ErroHttp(400, 'O usuário precisa estar com cadastro aprovado.');
  }

  const papel = String(req.body.papel_no_setor || '').toUpperCase();
  if (!papelValido(papel)) {
    throw new ErroHttp(400, `Papel inválido. Use: ${PAPEIS_SETOR.join(', ')}.`);
  }

  if (papel === 'LIDER') await garantirLiderUnico(setorId, usuarioId);

  await setorModel.ativarMembro({ setorId, usuarioId, papel });
  await sincronizarTipoDoMembro(
    usuario,
    papel,
    req.usuario.id,
    `Vínculo com o setor ${setor.nome}`
  );

  await auditoria.registrar(req.usuario.id, 'VINCULO_SETOR_ATIVADO', {
    setor_id: setorId,
    setor_nome: setor.nome,
    usuario_id: usuarioId,
    usuario_nome: usuario.nome,
    papel_no_setor: papel
  });

  return res.status(201).json({
    mensagem: `${usuario.nome} vinculado ao setor ${setor.nome} como ${papel}.`
  });
}

// ---------------------------------------------------------------------
// DELETE /api/setores/:id/membros/:usuarioId
// body opcional: { substituto_id }
// ---------------------------------------------------------------------
async function removerMembro(req, res) {
  const setorId = exigirId(req.params.id, 'ID do setor inválido.');
  const usuarioId = exigirId(req.params.usuarioId, 'ID do usuário inválido.');

  const setor = await buscarSetorOuFalhar(setorId);
  const vinculo = await setorModel.vinculoAtivo(setorId, usuarioId);
  if (!vinculo) throw new ErroHttp(404, 'Vínculo ativo não encontrado.');

  const usuario = await usuarioModel.buscarPorId(usuarioId);
  const substitutoId = inteiro(req.body ? req.body.substituto_id : null);
  let substituto = null;

  if (substitutoId && substitutoId !== usuarioId) {
    substituto = await usuarioModel.buscarPorId(substitutoId);
    if (!substituto || substituto.status !== 'APROVADO') {
      throw new ErroHttp(400, 'Substituto inválido ou não aprovado.');
    }
    if (TIPOS_ADMIN.includes(substituto.tipo_usuario)) {
      throw new ErroHttp(400, 'Administradores não podem assumir vínculos de setor.');
    }
    // Ao remover o Líder atual, a vaga é liberada antes de ativar o
    // substituto; por isso não validamos "Líder único" neste momento.
  }

  await setorModel.desativarMembro(setorId, usuarioId);

  if (substituto) {
    await setorModel.ativarMembro({
      setorId,
      usuarioId: substituto.id,
      papel: vinculo.papel_no_setor
    });
    await sincronizarTipoDoMembro(
      substituto,
      vinculo.papel_no_setor,
      req.usuario.id,
      `Substituiu ${usuario ? usuario.nome : 'usuário'} no setor ${setor.nome}`
    );
  }

  await auditoria.registrar(req.usuario.id, 'VINCULO_SETOR_ENCERRADO', {
    setor_id: setorId,
    setor_nome: setor.nome,
    usuario_id: usuarioId,
    usuario_nome: usuario ? usuario.nome : null,
    papel_no_setor: vinculo.papel_no_setor,
    substituto_id: substituto ? substituto.id : null,
    substituto_nome: substituto ? substituto.nome : null
  });

  return res.json({
    mensagem: substituto
      ? `Vínculo encerrado e transferido para ${substituto.nome}.`
      : 'Vínculo encerrado. O setor sem Líder ativo fica com lançamentos bloqueados.'
  });
}

// ---------------------------------------------------------------------
// GET /api/setores/:id/historico
// ---------------------------------------------------------------------
async function historico(req, res) {
  const id = exigirId(req.params.id, 'ID do setor inválido.');
  await buscarSetorOuFalhar(id);
  const membros = await setorModel.todosMembros(id);
  return res.json({ membros });
}

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  alterarStatus,
  adicionarMembro,
  removerMembro,
  historico
};
