// =====================================================================
// src/controllers/auth.controller.js
// Cadastro (fluxo pendente -> aprovação), login e sessão.
// =====================================================================

const bcrypt = require('bcryptjs');
const usuarioModel = require('../models/usuario.model');
const setorModel = require('../models/setor.model');
const hierarquia = require('../utils/hierarquia');
const auditoria = require('../utils/auditoria');
const { ErroHttp } = require('../utils/http');
const { gerarToken, definirCookieSessao, limparCookieSessao } = require('../middlewares/auth.middleware');
const {
  TIPOS_USUARIO,
  TIPOS_ADMIN,
  normalizarCpf,
  cpfValido,
  texto,
  textoObrigatorio,
  tipoValido,
  senhaValida,
  inteiro
} = require('../utils/validacao');

const CUSTO_BCRYPT = 10;

// ---------------------------------------------------------------------
// POST /api/auth/cadastro
// ---------------------------------------------------------------------
async function cadastrar(req, res) {
  const nome = textoObrigatorio(req.body.nome_completo);
  const cpf = normalizarCpf(req.body.cpf);
  const telefone = texto(req.body.telefone);
  const setorId = inteiro(req.body.setor_id);
  const cargo = texto(req.body.cargo);
  const tipoUsuario = String(req.body.tipo_usuario || '').toUpperCase();
  const senha = req.body.senha;
  const confirmarSenha = req.body.confirmar_senha;
  const dataAdmissao = texto(req.body.data_admissao);

  if (!nome) throw new ErroHttp(400, 'Informe o nome completo.');
  if (!cpfValido(cpf)) throw new ErroHttp(400, 'Informe um CPF válido (11 dígitos).');
  if (!tipoValido(tipoUsuario)) throw new ErroHttp(400, 'Selecione um tipo de usuário válido.');
  if (!cargo) throw new ErroHttp(400, 'Informe o cargo.');

  // Segurança: cadastro público não cria administradores.
  if (TIPOS_ADMIN.includes(tipoUsuario)) {
    throw new ErroHttp(
      403,
      'Perfis administrativos só podem ser criados pelo Admin Master.'
    );
  }

  if (!setorId) throw new ErroHttp(400, 'Selecione o setor.');
  const setor = await setorModel.buscarPorId(setorId);
  if (!setor) throw new ErroHttp(400, 'Setor inválido.');
  if (String(setor.status).toUpperCase() !== 'ATIVO') {
    throw new ErroHttp(400, 'O setor selecionado está pausado. Escolha outro setor.');
  }

  if (!senhaValida(senha)) throw new ErroHttp(400, 'A senha deve ter no mínimo 6 caracteres.');
  if (senha !== confirmarSenha) throw new ErroHttp(400, 'A senha e a confirmação não conferem.');

  if (await usuarioModel.existeCpf(cpf)) {
    throw new ErroHttp(409, 'Já existe um cadastro com este CPF.');
  }

  const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT);

  const id = await usuarioModel.criar({
    nome,
    cpf,
    telefone,
    setor_id: setorId,
    cargo,
    tipo_usuario: tipoUsuario,
    senha_hash: senhaHash,
    status: 'PENDENTE',
    data_admissao: dataAdmissao || null
  });

  await auditoria.registrar(null, 'CADASTRO_PENDENTE', {
    usuario_id: id,
    nome,
    cpf,
    setor_id: setorId,
    setor: setor.nome,
    tipo_usuario: tipoUsuario
  });

  return res.status(201).json({
    mensagem: 'Cadastro enviado! Aguarde a aprovação do RH para acessar o sistema.',
    usuario_id: id,
    status: 'PENDENTE'
  });
}

// ---------------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------------
async function login(req, res) {
  const cpf = normalizarCpf(req.body.cpf);
  const senha = req.body.senha;

  if (!cpfValido(cpf) || typeof senha !== 'string' || senha.length === 0) {
    throw new ErroHttp(400, 'Informe CPF e senha.');
  }

  // TODO: integrar LDAP/AD futuramente.
  // Aqui seria o ponto de chamada ao Active Directory. Nesta versão teste
  // validamos o hash bcrypt gravado no SQLite.
  const usuario = await usuarioModel.buscarPorCpf(cpf);
  const senhaCorreta = usuario ? await bcrypt.compare(senha, usuario.senha_hash) : false;

  if (!usuario || !senhaCorreta) {
    throw new ErroHttp(401, 'CPF ou senha incorretos.');
  }

  if (usuario.status === 'PENDENTE') {
    throw new ErroHttp(403, 'Seu cadastro está pendente de aprovação do RH.');
  }
  if (usuario.status === 'REPROVADO') {
    throw new ErroHttp(403, 'Seu cadastro foi reprovado. Procure o RH.');
  }
  if (usuario.status === 'INATIVO') {
    throw new ErroHttp(403, 'Seu usuário está inativo. Procure o RH.');
  }
  if (usuario.status !== 'APROVADO') {
    throw new ErroHttp(403, 'Usuário sem acesso ao sistema.');
  }

  const token = gerarToken(usuario);
  definirCookieSessao(res, token);

  await auditoria.registrar(usuario.id, 'LOGIN', { cpf: usuario.cpf });

  const setor = usuario.setor_id ? await setorModel.buscarPorId(usuario.setor_id) : null;

  return res.json({
    mensagem: 'Login realizado com sucesso.',
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      cpf: usuario.cpf,
      setor_id: usuario.setor_id,
      setor: setor ? setor.nome : null,
      cargo: usuario.cargo,
      tipo_usuario: usuario.tipo_usuario
    }
  });
}

// ---------------------------------------------------------------------
// POST /api/auth/logout
// ---------------------------------------------------------------------
async function logout(req, res) {
  limparCookieSessao(res);
  return res.json({ mensagem: 'Sessão encerrada.' });
}

// ---------------------------------------------------------------------
// GET /api/auth/me
// ---------------------------------------------------------------------
async function me(req, res) {
  const resumo = await hierarquia.resumoPermissoes(req.usuario);
  return res.json({ usuario: req.usuario, resumo });
}

// ---------------------------------------------------------------------
// GET /api/auth/sessao
// Consulta leve: responde sempre 200 dizendo se há sessão ativa.
// ---------------------------------------------------------------------
async function sessao(req, res) {
  if (!req.usuario) return res.json({ autenticado: false, usuario: null });
  return res.json({ autenticado: true, usuario: req.usuario });
}

/** Lista de setores e tipos para preencher os selects do cadastro. */
async function opcoesCadastro(req, res) {
  const setores = await setorModel.listar({ incluirPausados: false });
  return res.json({
    setores: setores.map((setor) => ({
      id: setor.id,
      nome: setor.nome,
      descricao: setor.descricao,
      status: setor.status
    })),
    tipos_usuario: TIPOS_USUARIO.filter((tipo) => !TIPOS_ADMIN.includes(tipo)),
    tipos_admin: TIPOS_ADMIN
  });
}

module.exports = {
  cadastrar,
  login,
  logout,
  me,
  sessao,
  opcoesCadastro
};
