// =====================================================================
// src/controllers/usuarios.controller.js
// Cadastro administrativo, aprovação, promoção/rebaixamento, setor e
// histórico de cada funcionário.
// =====================================================================

const bcrypt = require('bcryptjs');
const usuarioModel = require('../models/usuario.model');
const setorModel = require('../models/setor.model');
const pontoModel = require('../models/ponto.model');
const fechamentoModel = require('../models/fechamento.model');
const hierarquia = require('../utils/hierarquia');
const auditoria = require('../utils/auditoria');
const { ErroHttp } = require('../utils/http');
const { mesAtual, descreverMes } = require('../utils/datas');
const {
  TIPOS_ADMIN,
  normalizarCpf,
  cpfValido,
  texto,
  textoObrigatorio,
  tipoValido,
  papelDoTipo,
  senhaValida,
  inteiro
} = require('../utils/validacao');
const { calcularPontuacao } = require('../utils/calcularPontos');
const { ehAdmin, ehMaster } = require('../middlewares/permissao.middleware');

const CUSTO_BCRYPT = 10;

/** Admin Master gerencia todos; Admin RH gerencia apenas usuários comuns. */
function podeGerenciarUsuario(ator, alvo) {
  if (ehMaster(ator)) return true;
  if (!ehAdmin(ator)) return false;
  return !TIPOS_ADMIN.includes(alvo.tipo_usuario);
}

async function resolverSetor(setorId, { exigirAtivo = true } = {}) {
  const id = inteiro(setorId);
  if (!id) throw new ErroHttp(400, 'Selecione o setor.');
  const setor = await setorModel.buscarPorId(id);
  if (!setor) throw new ErroHttp(400, 'Setor inválido.');
  if (exigirAtivo && String(setor.status).toUpperCase() !== 'ATIVO') {
    throw new ErroHttp(400, 'O setor selecionado está pausado. Escolha outro setor.');
  }
  return setor;
}

/** Cada setor pode ter apenas um Líder ativo por vez. */
async function garantirLiderUnico(setorId, usuarioId) {
  const atual = await setorModel.liderAtivo(setorId);
  if (atual && Number(atual.id) !== Number(usuarioId)) {
    throw new ErroHttp(
      409,
      'Este setor já possui um Líder ativo. Inative o atual informando um substituto.'
    );
  }
}

async function aplicarVinculoDoTipo(usuario, setorId, tipo) {
  const papel = papelDoTipo(tipo);
  if (papel === 'LIDER') await garantirLiderUnico(setorId, usuario.id);
  await setorModel.ativarMembro({
    setorId,
    usuarioId: usuario.id,
    papel
  });
}

/**
 * Inativa o usuário transferindo vínculos de Líder/Gerente para um
 * substituto (regra 4.6). Nunca apaga histórico.
 */
async function desativarUsuario(ator, alvo, substitutoId, motivo) {
  const vinculos = await setorModel.membrosDoUsuario(alvo.id);
  const gestao = vinculos.filter((vinculo) =>
    ['LIDER', 'GERENTE'].includes(vinculo.papel_no_setor)
  );

  let substituto = null;
  let transferidos = [];

  if (gestao.length > 0) {
    if (!substitutoId) {
      throw new ErroHttp(
        400,
        'Para inativar um Líder/Gerente, informe o substituto que assumirá o setor.'
      );
    }

    substituto = await usuarioModel.buscarPorId(substitutoId);
    if (!substituto) throw new ErroHttp(400, 'Substituto inválido.');
    if (Number(substituto.id) === Number(alvo.id)) {
      throw new ErroHttp(400, 'O substituto deve ser outra pessoa.');
    }
    if (substituto.status !== 'APROVADO') {
      throw new ErroHttp(400, 'O substituto precisa estar com cadastro aprovado.');
    }
    if (TIPOS_ADMIN.includes(substituto.tipo_usuario)) {
      throw new ErroHttp(400, 'Administradores não podem assumir vínculos de setor.');
    }

    transferidos = await setorModel.transferirVinculos(alvo.id, substituto.id, [
      'LIDER',
      'GERENTE'
    ]);

    const papeis = transferidos.map((item) => item.papel_no_setor);
    const novoTipo = papeis.includes('GERENTE') ? 'GERENTE' : 'LIDER';
    if (substituto.tipo_usuario !== novoTipo) {
      await usuarioModel.atualizarTipo(substituto.id, novoTipo);
      await usuarioModel.registrarHistoricoCargo({
        usuario_id: substituto.id,
        tipo_antigo: substituto.tipo_usuario,
        tipo_novo: novoTipo,
        setor_novo_id: transferidos[0] ? transferidos[0].setor_id : null,
        alterado_por: ator.id,
        motivo: motivo || 'Assumiu vínculos por substituição'
      });
    }

    await auditoria.registrar(ator.id, 'VINCULOS_TRANSFERIDOS', {
      de_usuario_id: alvo.id,
      de_usuario_nome: alvo.nome,
      para_usuario_id: substituto.id,
      para_usuario_nome: substituto.nome,
      setores: transferidos
    });
  }

  await setorModel.desativarTodos(alvo.id);
  await usuarioModel.atualizarStatus(alvo.id, 'INATIVO');

  await auditoria.registrar(ator.id, 'USUARIO_INATIVADO', {
    usuario_id: alvo.id,
    nome: alvo.nome,
    substituto_id: substituto ? substituto.id : null,
    motivo: motivo || null
  });

  return { substituto, transferidos };
}

// ---------------------------------------------------------------------
// GET /api/usuarios  (admin)
// ---------------------------------------------------------------------
async function listar(req, res) {
  const filtros = {
    status: texto(req.query.status),
    tipo_usuario: texto(req.query.tipo_usuario),
    setor_id: inteiro(req.query.setor_id) || null,
    setor: texto(req.query.setor),
    busca: texto(req.query.busca)
  };

  const usuarios = await usuarioModel.listar(filtros);
  return res.json({ usuarios });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/pendentes  (admin)
// ---------------------------------------------------------------------
async function pendentes(req, res) {
  const usuarios = await usuarioModel.listarPendentes();
  return res.json({ usuarios });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/avaliaveis
// Quem o usuário logado PODE avaliar (regra de ouro por setor).
// ---------------------------------------------------------------------
async function avaliaveis(req, res) {
  const candidatos = await hierarquia.listarAvaliaveis(req.usuario);
  return res.json({ avaliaveis: candidatos });
}

// ---------------------------------------------------------------------
// GET /api/usuarios/meu-setor?mes=AAAA-MM
// Membros dos setores do usuário com a pontuação do mês.
// ---------------------------------------------------------------------
async function meuSetor(req, res) {
  const mes = texto(req.query.mes) || mesAtual();
  const setores = await hierarquia.montarMeuSetor(req.usuario);

  const totais = await pontoModel.somarPorUsuario(mes);
  const totaisPorUsuario = new Map(
    totais.map((linha) => [Number(linha.usuario_id), linha])
  );

  const detalhados = setores.map((setor) => ({
    ...setor,
    membros: setor.membros
      .filter((membro) => membro.status === 'APROVADO')
      .map((membro) => {
        const soma = totaisPorUsuario.get(Number(membro.id)) || {};
        const calculo = calcularPontuacao(soma.total_descontos, soma.total_bonus);
        return {
          ...membro,
          total_descontos: calculo.total_descontos,
          total_bonus: calculo.total_bonus,
          pontuacao_final: calculo.pontuacao_final,
          total_faltas: Number(soma.total_faltas || 0),
          advertido: Number(soma.advertido || 0)
        };
      })
  }));

  return res.json({
    mes,
    descricao_mes: descreverMes(mes),
    setores: detalhados,
    principal: detalhados[0] || null
  });
}

// Alias legado (navegador antigo em cache).
async function meuTime(req, res) {
  return meuSetor(req, res);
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

  const vinculos = await setorModel.membrosDoUsuario(id);
  return res.json({ usuario: { ...alvo, vinculos } });
}

// ---------------------------------------------------------------------
// POST /api/usuarios  (admin cria usuário já aprovado)
// ---------------------------------------------------------------------
async function criar(req, res) {
  const nome = textoObrigatorio(req.body.nome_completo || req.body.nome);
  const cpf = normalizarCpf(req.body.cpf);
  const telefone = texto(req.body.telefone);
  const cargo = texto(req.body.cargo);
  const tipoUsuario = String(req.body.tipo_usuario || '').toUpperCase();
  const setorId = inteiro(req.body.setor_id);
  const senha = req.body.senha;

  if (!nome) throw new ErroHttp(400, 'Informe o nome completo.');
  if (!cpfValido(cpf)) throw new ErroHttp(400, 'CPF inválido.');
  if (!tipoValido(tipoUsuario)) throw new ErroHttp(400, 'Tipo de usuário inválido.');
  if (!senhaValida(senha)) throw new ErroHttp(400, 'Senha deve ter ao menos 6 caracteres.');

  if (TIPOS_ADMIN.includes(tipoUsuario) && !ehMaster(req.usuario)) {
    throw new ErroHttp(403, 'Ação restrita ao Admin Master');
  }

  if (await usuarioModel.existeCpf(cpf)) {
    throw new ErroHttp(409, 'Já existe um usuário com este CPF.');
  }

  let setor = null;
  if (!TIPOS_ADMIN.includes(tipoUsuario)) {
    setor = await resolverSetor(setorId);
    if (papelDoTipo(tipoUsuario) === 'LIDER') {
      await garantirLiderUnico(setor.id, 0);
    }
  }

  const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT);
  const id = await usuarioModel.criar({
    nome,
    cpf,
    telefone,
    setor_id: setor ? setor.id : null,
    cargo,
    tipo_usuario: tipoUsuario,
    senha_hash: senhaHash,
    status: 'APROVADO',
    data_admissao: texto(req.body.data_admissao)
  });

  if (setor) {
    await setorModel.ativarMembro({
      setorId: setor.id,
      usuarioId: id,
      papel: papelDoTipo(tipoUsuario)
    });
  }

  await auditoria.registrar(req.usuario.id, 'USUARIO_CRIADO', {
    usuario_id: id,
    nome,
    cpf,
    tipo_usuario: tipoUsuario,
    setor_id: setor ? setor.id : null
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
  if (Object.prototype.hasOwnProperty.call(req.body, 'cargo')) {
    campos.cargo = texto(req.body.cargo);
  }
  if (Object.prototype.hasOwnProperty.call(req.body, 'data_admissao')) {
    campos.data_admissao = texto(req.body.data_admissao);
  }

  // Troca de setor (com histórico e regra de 1 setor ativo).
  if (Object.prototype.hasOwnProperty.call(req.body, 'setor_id')) {
    if (TIPOS_ADMIN.includes(alvo.tipo_usuario)) {
      throw new ErroHttp(400, 'Administradores não possuem setor operacional.');
    }

    const setor = await resolverSetor(req.body.setor_id);
    const papel = papelDoTipo(alvo.tipo_usuario);
    if (papel === 'LIDER') await garantirLiderUnico(setor.id, alvo.id);

    const vinculos = await setorModel.membrosDoUsuario(id);
    const anterior = vinculos.find((vinculo) => vinculo.papel_no_setor === papel);
    const setorAnteriorId = anterior ? anterior.setor_id : alvo.setor_id;

    campos.setor_id = setor.id;

    if (Number(setorAnteriorId || 0) !== Number(setor.id)) {
      await setorModel.desativarTodos(id);
      await setorModel.ativarMembro({
        setorId: setor.id,
        usuarioId: id,
        papel
      });

      await usuarioModel.registrarHistoricoCargo({
        usuario_id: id,
        tipo_antigo: alvo.tipo_usuario,
        tipo_novo: alvo.tipo_usuario,
        setor_antigo_id: setorAnteriorId || null,
        setor_novo_id: setor.id,
        papel_antigo: anterior ? anterior.papel_no_setor : null,
        papel_novo: papel,
        alterado_por: req.usuario.id,
        motivo: texto(req.body.motivo) || 'Troca de setor'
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
// A aprovação cria o vínculo setorial ativo.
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

  if (!TIPOS_ADMIN.includes(alvo.tipo_usuario)) {
    const setor = await resolverSetor(alvo.setor_id);
    await aplicarVinculoDoTipo(alvo, setor.id, alvo.tipo_usuario);
  }

  await usuarioModel.atualizarStatus(id, 'APROVADO');
  await auditoria.registrar(req.usuario.id, 'USUARIO_APROVADO', {
    usuario_id: id,
    nome: alvo.nome,
    tipo_usuario: alvo.tipo_usuario,
    setor_id: alvo.setor_id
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

  if (TIPOS_ADMIN.includes(novoTipo)) {
    // Virou administrador: não possui setor operacional.
    await setorModel.desativarTodos(id);
    await usuarioModel.atualizar(id, { setor_id: null });
  } else {
    const setor = await resolverSetor(alvo.setor_id);
    const papel = papelDoTipo(novoTipo);
    if (papel === 'LIDER') await garantirLiderUnico(setor.id, id);
    await setorModel.desativarTodos(id);
    await setorModel.ativarMembro({ setorId: setor.id, usuarioId: id, papel });
  }

  await usuarioModel.registrarHistoricoCargo({
    usuario_id: id,
    tipo_antigo: alvo.tipo_usuario,
    tipo_novo: novoTipo,
    setor_antigo_id: alvo.setor_id,
    setor_novo_id: TIPOS_ADMIN.includes(novoTipo) ? null : alvo.setor_id,
    papel_antigo: papelDoTipo(alvo.tipo_usuario),
    papel_novo: TIPOS_ADMIN.includes(novoTipo) ? null : papelDoTipo(novoTipo),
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

  if (status === 'INATIVO') {
    await desativarUsuario(
      req.usuario,
      alvo,
      inteiro(req.body.substituto_id),
      texto(req.body.motivo)
    );
    return res.json({ mensagem: 'Usuário inativado. Vínculos encerrados com histórico.' });
  }

  await usuarioModel.atualizarStatus(id, status);

  if (status === 'APROVADO' && !TIPOS_ADMIN.includes(alvo.tipo_usuario)) {
    const vinculos = await setorModel.membrosDoUsuario(id);
    if (vinculos.length === 0) {
      const setor = await resolverSetor(alvo.setor_id);
      await aplicarVinculoDoTipo(alvo, setor.id, alvo.tipo_usuario);
    }
  }

  await auditoria.registrar(req.usuario.id, 'STATUS_USUARIO_ALTERADO', {
    usuario_id: id,
    de: alvo.status,
    para: status
  });

  return res.json({ mensagem: 'Status atualizado.' });
}

// ---------------------------------------------------------------------
// DELETE /api/usuarios/:id  (somente Master - exclusão lógica)
// ---------------------------------------------------------------------
async function excluir(req, res) {
  const id = inteiro(req.params.id);
  const alvo = await usuarioModel.buscarPorId(id);
  if (!alvo) throw new ErroHttp(404, 'Usuário não encontrado.');
  if (Number(alvo.id) === Number(req.usuario.id)) {
    throw new ErroHttp(400, 'Você não pode excluir o próprio usuário.');
  }

  await desativarUsuario(
    req.usuario,
    alvo,
    inteiro(req.body ? req.body.substituto_id : null),
    texto(req.body ? req.body.motivo : null) || 'Exclusão lógica'
  );

  await auditoria.registrar(req.usuario.id, 'USUARIO_EXCLUIDO_LOGICAMENTE', {
    usuario_id: id,
    nome: alvo.nome,
    cpf: alvo.cpf
  });

  return res.json({ mensagem: 'Usuário excluído (histórico preservado).' });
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

  const [resultados, cargos, resumoAtual, lancamentos, vinculos] = await Promise.all([
    fechamentoModel.historicoDoUsuario(id),
    usuarioModel.listarHistoricoCargo(id),
    pontoModel.resumoUsuarioMes(id, mesAtual()),
    pontoModel.listarLancamentos({ avaliadoId: id, mes: mesAtual(), limite: 100 }),
    setorModel.membrosDoUsuario(id)
  ]);

  const calculoAtual = calcularPontuacao(
    resumoAtual ? resumoAtual.total_descontos : 0,
    resumoAtual ? resumoAtual.total_bonus : 0
  );

  return res.json({
    usuario: alvo,
    vinculos,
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
  meuSetor,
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
