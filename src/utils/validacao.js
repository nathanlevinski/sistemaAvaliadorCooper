// =====================================================================
// src/utils/validacao.js
// Constantes de domínio e validações compartilhadas.
// =====================================================================

const TIPOS_USUARIO = [
  'COLABORADOR',
  'ENCARREGADO',
  'LIDER',
  'SUPERVISOR',
  'GERENTE',
  'DIRETOR',
  'ADMIN_RH',
  'ADMIN_MASTER'
];

const TIPOS_ADMIN = ['ADMIN_RH', 'ADMIN_MASTER'];

// Quem possui subordinados e pode lançar pontos (além dos admins).
const TIPOS_AVALIADORES = [
  'ENCARREGADO',
  'LIDER',
  'SUPERVISOR',
  'GERENTE',
  'DIRETOR',
  'ADMIN_RH',
  'ADMIN_MASTER'
];

const SETORES = [
  'Abate',
  'Desossa',
  'Embalagem',
  'Câmara Fria',
  'Logística',
  'Manutenção',
  'Administrativo',
  'RH',
  'Comercial',
  'Diretoria'
];

const STATUS_USUARIO = ['PENDENTE', 'APROVADO', 'REPROVADO', 'INATIVO'];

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

function senhaValida(senha) {
  return typeof senha === 'string' && senha.length >= 6;
}

function inteiro(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) ? numero : null;
}

module.exports = {
  TIPOS_USUARIO,
  TIPOS_ADMIN,
  TIPOS_AVALIADORES,
  SETORES,
  STATUS_USUARIO,
  normalizarCpf,
  cpfValido,
  texto,
  textoObrigatorio,
  tipoValido,
  senhaValida,
  inteiro
};
