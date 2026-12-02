// =====================================================================
// src/controllers/usuarios.controller.js
// Cadastro administrativo, aprovação, promoção/rebaixamento, time e
// histórico de cada funcionário.
// =====================================================================

const bcrypt = require('bcryptjs');
const usuarioModel = require('../models/usuario.model');
const pontoModel = require('../models/ponto.model');
const fechamentoModel = require('../models/fechamento.model');
const hierarquia = require('../utils/hierarquia');
const auditoria = require('../utils/auditoria');
const { ErroHttp } = require('../utils/http');
const { mesAtual, agoraISO, descreverMes } = require('../utils/datas');
const {
  TIPOS_USUARIO,
  TIPOS_ADMIN,
  SETORES,
  normalizarCpf,
  cpfValido,
  texto,
  textoObrigatorio,
  tipoValido,
  senhaValida,
  inteiro
} = require('../utils/validacao');
const { calcularPontuacao } = require('../utils/calcularPontos');
const { ehAdmin, ehMaster } = require('../middlewares/permissao.middleware');

const CUSTO_BCRYPT = 10;

function mapaDeUsuarios(lista) {
  return new Map(lista.map((usuario) => [Number(usuario.id), usuario]));
}

function comNomeDoSuperior(usuarios, mapa) {
  return usuarios.map((usuario) => {
    const superior = usuario.superior_imediato_id
      ? mapa.get(Number(usuario.superior_imediato_id))
      : null;
    return { ...usuario, superior_nome: superior ? superior.nome : null };
  });
}

/** Admin Master gerencia todos; Admin RH gerencia apenas usuários comuns. */
function podeGerenciarUsuario(ator, alvo) {
  if (ehMaster(ator)) return true;
  if (!ehAdmin(ator)) return false;
  return !TIPOS_ADMIN.includes(alvo.tipo_usuario);
}

// ---------------------------------------------------------------------
// GET /api/usuarios  (admin)
// ---------------------------------------------------------------------
async function listar(req, res) {
  const filtros = {
    status: texto(req.query.status),
    tipo_usuario: texto(req.query.tipo_usuario),
    setor: texto(req.query.setor),
    busca: texto(req.query.busca)
  };

  const usuarios = await usuarioModel.listar(filtros);
  const arvore = await usuarioModel.listarArvore();
  return res.json({ usuarios: comNomeDoSuperior(usuarios, mapaDeUsuarios(arvore)) });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/pendentes  (admin)
// ---------------------------------------------------------------------
async function pendentes(req, res) {
  const usuarios = await usuarioModel.listarPendentes();
  const arvore = await usuarioModel.listarArvore();
  return res.json({ usuarios: comNomeDoSuperior(usuarios, mapaDeUsuarios(arvore)) });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/avaliaveis
// Quem o usuário logado PODE avaliar (regra de ouro em cascata).
// ---------------------------------------------------------------------
async function avaliaveis(req, res) {
  const mapa = await hierarquia.carregarMapa();
  let candidatos;

  if (ehAdmin(req.usuario)) {
    candidatos = [...mapa.values()]
      .filter(
        (usuario) =>
          Number(usuario.id) !== Number(req.usuario.id) &&
          usuario.status === 'APROVADO' &&
          !TIPOS_ADMIN.includes(usuario.tipo_usuario)
      )
      .map((usuario) => ({ ...usuario, nivel: null }));
  } else {
    candidatos = (await hierarquia.listarDescendentes(req.usuario.id, mapa)).filter(
      (usuario) => usuario.status === 'APROVADO'
    );
  }

  return res.json({
    avaliaveis: candidatos.map((usuario) => ({
      id: usuario.id,
      nome: usuario.nome,
      setor: usuario.setor,
      cargo: usuario.cargo,
      tipo_usuario: usuario.tipo_usuario,
      nivel: usuario.nivel,
      direto: usuario.nivel === 1
    }))
  });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/meu-time
// ---------------------------------------------------------------------
async function meuTime(req, res) {
  const mapa = await hierarquia.carregarMapa();
  const descendentes = await hierarquia.listarDescendentes(req.usuario.id, mapa);
  const mes = texto(req.query.mes) || mesAtual();

  const totais = await pontoModel.somarPorUsuario(mes);
  const totaisPorUsuario = new Map(
    totais.map((linha) => [Number(linha.usuario_id), linha])
  );

  const membros = descendentes
    .filter((usuario) => usuario.status === 'APROVADO')
    .map((usuario) => {
      const soma = totaisPorUsuario.get(Number(usuario.id)) || {};
      const calculo = calcularPontuacao(soma.total_descontos, soma.total_bonus);
      return {
        id: usuario.id,
        nome: usuario.nome,
        setor: usuario.setor,
        cargo: usuario.cargo,
        tipo_usuario: usuario.tipo_usuario,
        nivel: usuario.nivel,
        direto: usuario.nivel === 1,
        total_descontos: calculo.total_descontos,
        total_bonus: calculo.total_bonus,
        pontuacao_final: calculo.pontuacao_final
      };
    });

  return res.json({ mes, membros });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/:id
// ---------------------------------------------------------------------
async function buscarPorId(req, res) {
  const id = inteiro(req.params.id);
  if (!id) throw new ErroHttp(400, 'ID inválido.');

  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');

  const autorizado =
    ehAdmin(req.usuario) || (await hierarquia.podeVisualizar(req.usuario, id));
  if (!autorizado) throw new ErroHttp(403, 'Você não tem acesso a este usuário.');

  const arvore = await usuarioModel.listarArvore();
  const mapa = mapaDeUsuarios(arvore);
  const superior = alvo.superior_imediato_id
    ? mapa.get(Number(alvo.superior_imediato_id))
    : null;

  return res.json({
    usuario: {
      ...alvo,
      superior_nome: superior ? superior.nome : null
    }
  });
}

// ---------------------------------------------------------------------
// POST /api/usuarios  (admin cria usuário já aprovado)
// ---------------------------------------------------------------------
async function criar(req, res) {
  const nome = textoObrigatorio(req.body.nome_completo || req.body.nome);
  const cpf = normalizarCpf(req.body.cpf);
  const telefone = texto(req.body.telefone);
  const setor = texto(req.body.setor);
  const cargo = texto(req.body.cargo);
  const tipoUsuario = String(req.body.tipo_usuario || '').toUpperCase();
  const superiorId = inteiro(req.body.superior_imediato_id);
  const senha = req.body.senha;

  if (!nome) throw new ErroHttp(400, 'Informe o nome completo.');
  if (!cpfValido(cpf)) throw new ErroHttp(400, 'CPF inválido.');
  if (!tipoValido(tipoUsuario)) throw new ErroHttp(400, 'Tipo de usuário inválido.');
  if (setor && !SETORES.includes(setor)) throw new ErroHttp(400, 'Setor inválido.');
  if (!senhaValida(senha)) throw new ErroHttp(400, 'Senha deve ter ao menos 6 caracteres.');

  if (TIPOS_ADMIN.includes(tipoUsuario) && !ehMaster(req.usuario)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }

  if (await usuarioModel.existeCpf(cpf)) {
    throw new ErroHttp(409, 'Já existe um usuário com este CPF.');
  }

  if (superiorId) {
    const superior = await usuarioModel.buscarPorId(superiorId);
    if (!superior || superior.status !== 'APROVADO') {
      throw new ErroHttp(400, 'Superior imediato inválido.');
    }
  }

  const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT);
  const id = await usuarioModel.criar({
    nome,
    cpf,
    telefone,
    setor,
    cargo,
    tipo_usuario: tipoUsuario,
    superior_imediato_id: superiorId || null,
    senha_hash: senhaHash,
    status: 'APROVADO',
    data_admissao: texto(req.body.data_admissao)
  });

  await auditoria.registrar(req.usuario.id, 'USUARIO_CRIADO', {
    usuario_id: id,
    nome,
    cpf,
    tipo_usuario: tipoUsuario,
    superior_imediato_id: superiorId || null
  });

  return res.status(201).json({ mensagem: 'Usuário criado com sucesso.', usuario_id: id });
}

// ---------------------------------------------------------------------
// PUT /api/usuarios/:id
// ---------------------------------------------------------------------
async function atualizar(req, res) {
  const id = inteiro(req.params.id);
  if (!id) throw new ErroHttp(400, 'ID inválido.');

  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');
  if (!podeGerenciarUsuario(req.usuario, alvo)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }

  const campos = {};
  if (Object.prototype.hasOwnProperty.call(req.body, 'nome')) {
    campos.nome = textoObrigatorio(req.body.nome) || alvo.nome;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'telefone')) {
    campos.telefone = texto(req.body.telefone);
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'setor')) {
    const setor = texto(req.body.setor);
    if (setor && !SETORES.includes(setor)) throw new ErroHttp(400, 'Setor inválido.');
    campos.setor = setor;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'cargo')) {
    campos.cargo = texto(req.body.cargo);
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'data_admissao')) {
    campos.data_admissao = texto(req.body.data_admissao);
  }

  // Troca de superior imediato (com validação de ciclo + histórico).
  if (Object.prototype.hasOwnProperty.call(req.body, 'superior_imediato_id')) {
    const novoSuperiorId = inteiro(req.body.superior_imediato_id) || null;
    const mapa = await hierarquia.carregarMapa();

    if (!(await hierarquia.superiorValido(id, novoSuperiorId, mapa))) {
      throw new ErroHttp(400, 'Superior inválido: a troca criaria um ciclo na hierarquia.');
    }
    if (novoSuperiorId) {
      const superior = mapa.get(Number(novoSuperiorId));
      if (!superior || superior.status !== 'APROVADO') {
        throw new ErroHttp(400, 'Superior imediato inválido ou não aprovado.');
      }
      if (superior.tipo_usuario === 'COLABORADOR') {
        throw new ErroHttp(400, 'Um colaborador não pode ser superior imediato.');
      }
    }

    campos.superior_imediato_id = novoSuperiorId;

    if (Number(alvo.superior_imediato_id || 0) !== Number(novoSuperiorId || 0)) {
      await usuarioModel.registrarHistoricoCargo({
        usuario_id: id,
        tipo_antigo: alvo.tipo_usuario,
        tipo_novo: alvo.tipo_usuario,
        superior_antigo_id: alvo.superior_imediato_id,
        superior_novo_id: novoSuperiorId,
        alterado_por: req.usuario.id,
        motivo: texto(req.body.motivo) || 'Troca de superior imediato'
      });
    }
  }

  await usuarioModel.atualizar(id, campos);
  await auditoria.registrar(req.usuario.id, 'USUARIO_ATUALIZADO', {
    usuario_id: id,
    campos
  });

  return res.json({ mensagem: 'Usuário atualizado com sucesso.' });
}

// ---------------------------------------------------------------------
// POST /api/usuarios/:id/aprovar
// ---------------------------------------------------------------------
async function aprovar(req, res) {
  const id = inteiro(req.params.id);
  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');

  if (TIPOS_ADMIN.includes(alvo.tipo_usuario) && !ehMaster(req.usuario)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }
  if (alvo.status !== 'PENDENTE') {
    throw new ErroHttp(400, 'Este cadastro não está pendente.');
  }

  await usuarioModel.atualizarStatus(id, 'APROVADO');
  await auditoria.registrar(req.usuario.id, 'USUARIO_APROVADO', {
    usuario_id: id,
    nome: alvo.nome,
    tipo_usuario: alvo.tipo_usuario
  });

  return res.json({ mensagem: 'Cadastro aprovado.' });
}

// ---------------------------------------------------------------------
// POST /api/usuarios/:id/reprovar
// ---------------------------------------------------------------------
async function reprovar(req, res) {
  const id = inteiro(req.params.id);
  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');

  if (TIPOS_ADMIN.includes(alvo.tipo_usuario) && !ehMaster(req.usuario)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }
  if (alvo.status !== 'PENDENTE') {
    throw new ErroHttp(400, 'Este cadastro não está pendente.');
  }

  await usuarioModel.atualizarStatus(id, 'REPROVADO');
  await auditoria.registrar(req.usuario.id, 'USUARIO_REPROVADO', {
    usuario_id: id,
    nome: alvo.nome,
    motivo: texto(req.body.motivo) || null
  });

  return res.json({ mensagem: 'Cadastro reprovado.' });
}

// ---------------------------------------------------------------------
// PATCH /api/usuarios/:id/tipo  (promover/rebaixar)
// ---------------------------------------------------------------------
async function alterarTipo(req, res) {
  const id = inteiro(req.params.id);
  const novoTipo = String(req.body.tipo_usuario || '').toUpperCase();
  const motivo = texto(req.body.motivo);

  if (!tipoValido(novoTipo)) throw new ErroHttp(400, 'Tipo de usuário inválido.');

  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');

  if (Number(alvo.id) === Number(req.usuario.id)) {
    throw new ErroHttp(400, 'Você não pode alterar o próprio tipo de usuário.');
  }
  if (!podeGerenciarUsuario(req.usuario, alvo)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }
  // Admin RH não pode promover ninguém a administrador.
  if (!ehMaster(req.usuario) && TIPOS_ADMIN.includes(novoTipo)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }
  if (alvo.tipo_usuario === novoTipo) {
    throw new ErroHttp(400, 'O usuário já possui este tipo.');
  }

  await usuarioModel.atualizarTipo(id, novoTipo);
  await usuarioModel.registrarHistoricoCargo({
    usuario_id: id,
    tipo_antigo: alvo.tipo_usuario,
    tipo_novo: novoTipo,
    superior_antigo_id: alvo.superior_imediato_id,
    superior_novo_id: alvo.superior_imediato_id,
    alterado_por: req.usuario.id,
    motivo: motivo || 'Alteração de tipo de usuário'
  });
  await auditoria.registrar(req.usuario.id, 'TIPO_USUARIO_ALTERADO', {
    usuario_id: id,
    de: alvo.tipo_usuario,
    para: novoTipo,
    motivo: motivo || null
  });

  return res.json({ mensagem: `Tipo alterado de ${alvo.tipo_usuario} para ${novoTipo}.` });
}

// ---------------------------------------------------------------------
// PATCH /api/usuarios/:id/status  (desativar/reativar)
// ---------------------------------------------------------------------
async function alterarStatus(req, res) {
  const id = inteiro(req.params.id);
  const status = String(req.body.status || '').toUpperCase();
  const permitidos = ['APROVADO', 'INATIVO', 'REPROVADO'];

  if (!permitidos.includes(status)) throw new ErroHttp(400, 'Status inválido.');

  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');
  if (Number(alvo.id) === Number(req.usuario.id)) {
    throw new ErroHttp(400, 'Você não pode alterar o próprio status.');
  }
  if (!podeGerenciarUsuario(req.usuario, alvo)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }

  await usuarioModel.atualizarStatus(id, status);
  await auditoria.registrar(req.usuario.id, 'STATUS_USUARIO_ALTERADO', {
    usuario_id: id,
    de: alvo.status,
    para: status
  });

  return res.json({ mensagem: 'Status atualizado.' });
}

// ---------------------------------------------------------------------
// DELETE /api/usuarios/:id  (somente Master - exclusão lógica)
// Histórico nunca é apagado: o usuário vira INATIVO.
// ---------------------------------------------------------------------
async function excluir(req, res) {
  const id = inteiro(req.params.id);
  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');
  if (Number(alvo.id) === Number(req.usuario.id)) {
    throw new ErroHttp(400, 'Você não pode excluir o próprio usuário.');
  }

  await usuarioModel.atualizarStatus(id, 'INATIVO');
  await auditoria.registrar(req.usuario.id, 'USUARIO_EXCLUIDO_LOGICAMENTE', {
    usuario_id: id,
    nome: alvo.nome,
    cpf: alvo.cpf
  });

  return res.json({
    mensagem: 'Usuário excluído (histórico preservado).'
  });
}

// ---------------------------------------------------------------------
// PUT /api/usuarios/:id/senha  (reset administrativo)
// ---------------------------------------------------------------------
async function redefinirSenha(req, res) {
  const id = inteiro(req.params.id);
  const novaSenha = req.body.nova_senha;

  if (!senhaValida(novaSenha)) {
    throw new ErroHttp(400, 'A nova senha deve ter ao menos 6 caracteres.');
  }

  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');
  if (!podeGerenciarUsuario(req.usuario, alvo)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }

  const senhaHash = await bcrypt.hash(novaSenha, CUSTO_BCRYPT);
  await usuarioModel.atualizarSenha(id, senhaHash);
  await auditoria.registrar(req.usuario.id, 'SENHA_REDEFINIDA', { usuario_id: id });

  return res.json({ mensagem: 'Senha redefinida com sucesso.' });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/:id/historico
// ---------------------------------------------------------------------
async function historico(req, res) {
  const id = inteiro(req.params.id);
  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');

  if (!ehAdmin(req.usuario) && !(await hierarquia.podeVisualizar(req.usuario, id))) {
    throw new ErroHttp(403, 'Você não tem acesso a este histórico.');
  }

  const [resultados, cargos, resumoAtual, lancamentos] = await Promise.all([
    fechamentoModel.historicoDoUsuario(id),
    usuarioModel.listarHistoricoCargo(id),
    pontoModel.resumoUsuarioMes(id, mesAtual()),
    pontoModel.listarLancamentos({ avaliadoId: id, mes: mesAtual(), limite: 100 })
  ]);

  const calculoAtual = calcularPontuacao(
    resumoAtual ? resumoAtual.total_descontos : 0,
    resumoAtual ? resumoAtual.total_bonus : 0
  );

  return res.json({
    usuario: alvo,
    resultados,
    historico_cargo: cargos,
    mes_atual: {
      mes: mesAtual(),
      descricao: descreverMes(mesAtual()),
      ...calculoAtual,
      total_faltas: resumoAtual ? Number(resumoAtual.total_faltas) : 0,
      lancamentos
    }
  });
}

module.exports = {
  listar,
  pendentes,
  avaliaveis,
  meuTime,
  buscarPorId,
  criar,
  atualizar,
  aprovar,
  reprovar,
  alterarTipo,
  alterarStatus,
  excluir,
  redefinirSenha,
  historico
};
