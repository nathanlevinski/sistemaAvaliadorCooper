// =====================================================================
// src/controllers/auth.controller.js
// Cadastro (fluxo pendente -> aprovação), login e sessão.
// =====================================================================

const bcrypt = require('bcryptjs');
const usuarioModel = require('../models/usuario.model');
const hierarquia = require('../utils/hierarquia');
const auditoria = require('../utils/auditoria');
const { ErroHttp } = require('../utils/http');
const { gerarToken, definirCookieSessao, limparCookieSessao } = require('../middlewares/auth.middleware');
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

const CUSTO_BCRYPT = 10;

// ---------------------------------------------------------------------
// POST /api/auth/cadastro
// ---------------------------------------------------------------------
async function cadastrar(req, res) {
  const nome = textoObrigatorio(req.body.nome_completo);
  const cpf = normalizarCpf(req.body.cpf);
  const telefone = texto(req.body.telefone);
  const setor = texto(req.body.setor);
  const cargo = texto(req.body.cargo);
  const tipoUsuario = String(req.body.tipo_usuario || '').toUpperCase();
  const superiorId = inteiro(req.body.superior_imediato_id);
  const senha = req.body.senha;
  const confirmarSenha = req.body.confirmar_senha;
  const dataAdmissao = texto(req.body.data_admissao);

  if (!nome) throw new ErroHttp(400, 'Informe o nome completo.');
  if (!cpfValido(cpf)) throw new ErroHttp(400, 'Informe um CPF válido (11 dígitos).');
  if (!tipoValido(tipoUsuario)) throw new ErroHttp(400, 'Selecione um tipo de usuário válido.');

  // Segurança: cadastro público não cria administradores.
  if (TIPOS_ADMIN.includes(tipoUsuario)) {
    throw new ErroHttp(
      403,
      'Perfis administrativos só podem ser criados pelo Admin Master.'
    );
  }

  if (setor && !SETORES.includes(setor)) throw new ErroHttp(400, 'Setor inválido.');
  if (!senhaValida(senha)) throw new ErroHttp(400, 'A senha deve ter no mínimo 6 caracteres.');
  if (senha !== confirmarSenha) throw new ErroHttp(400, 'A senha e a confirmação não conferem.');

  if (await usuarioModel.existeCpf(cpf)) {
    throw new ErroHttp(409, 'Já existe um cadastro com este CPF.');
  }

  if (!superiorId) throw new ErroHttp(400, 'Selecione o superior imediato.');

  const superior = await usuarioModel.buscarPorId(superiorId);
  if (!superior || superior.status !== 'APROVADO') {
    throw new ErroHttp(400, 'Superior imediato inválido ou não aprovado.');
  }
  if (superior.tipo_usuario === 'COLABORADOR') {
    throw new ErroHttp(400, 'Um colaborador não pode ser superior imediato.');
  }

  const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT);

  const id = await usuarioModel.criar({
    nome,
    cpf,
    telefone,
    setor,
    cargo,
    tipo_usuario: tipoUsuario,
    superior_imediato_id: superiorId,
    senha_hash: senhaHash,
    status: 'PENDENTE',
    data_admissao: dataAdmissao || null
  });

  await auditoria.registrar(null, 'CADASTRO_PENDENTE', {
    usuario_id: id,
    nome,
    cpf,
    tipo_usuario: tipoUsuario,
    superior_imediato_id: superiorId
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

  return res.json({
    mensagem: 'Login realizado com sucesso.',
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      cpf: usuario.cpf,
      setor: usuario.setor,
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
  const descendentes = await hierarquia.listarDescendentes(req.usuario.id);
  const temTime = descendentes.length > 0;

  return res.json({
    usuario: req.usuario,
    resumo: {
      eh_admin: TIPOS_ADMIN.includes(req.usuario.tipo_usuario),
      eh_master: req.usuario.tipo_usuario === 'ADMIN_MASTER',
      eh_colaborador: req.usuario.tipo_usuario === 'COLABORADOR',
      possui_time: temTime,
      total_vinculados: descendentes.length
    }
  });
}

// ---------------------------------------------------------------------
// GET /api/auth/sessao
// Consulta leve: responde sempre 200 dizendo se há sessão ativa.
// Usada pela tela de login para redirecionar sem gerar erro no console.
// ---------------------------------------------------------------------
async function sessao(req, res) {
  if (!req.usuario) return res.json({ autenticado: false, usuario: null });
  return res.json({ autenticado: true, usuario: req.usuario });
}

// ---------------------------------------------------------------------
// GET /api/auth/superiores (público, usado no cadastro)
// ---------------------------------------------------------------------
async function listarSuperiores(req, res) {
  const superiores = await usuarioModel.listarSuperioresDisponiveis();
  return res.json({ superiores });
}

/** Lista de setores e tipos para preencher os selects do cadastro. */
async function opcoesCadastro(req, res) {
  return res.json({
    setores: SETORES,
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
  listarSuperiores,
  opcoesCadastro
};
