// =====================================================================
// src/utils/validacao.js
// Constantes de domínio e validações compartilhadas.
// =====================================================================

const TIPOS_USUARIO = [
  'COLABORADOR',
  'LIDER',
  'GERENTE',
  'ADMIN_RH',
  'ADMIN_MASTER'
];

const TIPOS_ADMIN = ['ADMIN_RH', 'ADMIN_MASTER'];

// Quem pode lançar pontos (além dos admins).
const TIPOS_AVALIADORES = ['LIDER', 'GERENTE', 'ADMIN_RH', 'ADMIN_MASTER'];

// Papéis dentro de um setor.
const PAPEIS_SETOR = ['GERENTE', 'LIDER', 'COLABORADOR'];

const SETORES = []; // v2: setores vêm do banco de dados (tabela setores)

const STATUS_USUARIO = ['PENDENTE', 'APROVADO', 'REPROVADO', 'INATIVO'];
const STATUS_SETOR = ['ATIVO', 'PAUSADO'];

function normalizarCpf(valor) {
  return String(valor || '').replace(/\D/g, '');
}

function cpfValido(cpf) {
  return /^\d{11}$/.test(normalizarCpf(cpf));
}

function texto(valor) {
  const limpo = String(valor === undefined || valor === null ? '' : valor).trim();
  return limpo.length > 0 ? limpo : null;
}

function textoObrigatorio(valor) {
  const limpo = texto(valor);
  return limpo && limpo.length > 0 ? limpo : null;
}

function tipoValido(tipo) {
  return TIPOS_USUARIO.includes(String(tipo || '').toUpperCase());
}

function papelValido(papel) {
  return PAPEIS_SETOR.includes(String(papel || '').toUpperCase());
}

function statusSetorValido(status) {
  return STATUS_SETOR.includes(String(status || '').toUpperCase());
}

function senhaValida(senha) {
  return typeof senha === 'string' && senha.length >= 6;
}

function inteiro(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) ? numero : null;
}

/** Papel no setor derivado do tipo de usuário. */
function papelDoTipo(tipo) {
  const normalizado = String(tipo || '').toUpperCase();
  if (normalizado === 'GERENTE') return 'GERENTE';
  if (normalizado === 'LIDER') return 'LIDER';
  return 'COLABORADOR';
}

module.exports = {
  TIPOS_USUARIO,
  TIPOS_ADMIN,
  TIPOS_AVALIADORES,
  PAPEIS_SETOR,
  SETORES,
  STATUS_USUARIO,
  STATUS_SETOR,
  normalizarCpf,
  cpfValido,
  texto,
  textoObrigatorio,
  tipoValido,
  papelValido,
  statusSetorValido,
  papelDoTipo,
  senhaValida,
  inteiro
};
