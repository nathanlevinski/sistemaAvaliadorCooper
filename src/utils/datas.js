// =====================================================================
// src/utils/datas.js
// Funções auxiliares de data/mês. Datas sempre em texto ISO.
// =====================================================================

function doisDigitos(valor) {
  return String(valor).padStart(2, '0');
}

/** Data e hora local no formato "YYYY-MM-DD HH:MM:SS". */
function agoraISO() {
  const agora = new Date();
  return (
    `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())} ` +
    `${doisDigitos(agora.getHours())}:${doisDigitos(agora.getMinutes())}:${doisDigitos(agora.getSeconds())}`
  );
}

/** Data local no formato "YYYY-MM-DD". */
function hojeISO() {
  return agoraISO().slice(0, 10);
}

/** Mês atual no formato "YYYY-MM". */
function mesAtual() {
  return agoraISO().slice(0, 7);
}

/** Extrai "YYYY-MM" de uma data "YYYY-MM-DD". */
function mesDeData(dataISO) {
  return String(dataISO || '').slice(0, 7);
}

/** Valida o formato YYYY-MM e se o mês é real (01 a 12). */
function mesValido(mesAno) {
  if (!/^\d{4}-\d{2}$/.test(String(mesAno || ''))) return false;
  const mes = Number(String(mesAno).slice(5, 7));
  return mes >= 1 && mes <= 12;
}

/** Valida o formato YYYY-MM-DD e se a data existe no calendário. */
function dataValida(dataISO) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dataISO || ''))) return false;
  const [ano, mes, dia] = String(dataISO).split('-').map(Number);
  const data = new Date(ano, mes - 1, dia);
  return (
    data.getFullYear() === ano &&
    data.getMonth() === mes - 1 &&
    data.getDate() === dia
  );
}

/** Nome do mês por extenso (usado em relatórios/CSV). */
const NOMES_MES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
];

function descreverMes(mesAno) {
  if (!mesValido(mesAno)) return mesAno;
  const [ano, mes] = String(mesAno).split('-');
  return `${NOMES_MES[Number(mes) - 1]}/${ano}`;
}

/** Últimos N meses terminando em mesAno (ordem cronológica, ex.: gráficos). */
function mesesAnteriores(mesAno, quantidade = 6) {
  if (!mesValido(mesAno)) return [];
  const [ano, mes] = String(mesAno).split('-').map(Number);
  const meses = [];
  for (let i = quantidade - 1; i >= 0; i -= 1) {
    const data = new Date(ano, mes - 1 - i, 1);
    meses.push(`${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}`);
  }
  return meses;
}

/** Dias restantes até o fim do mês (0 se o mês já terminou). */
function diasParaFecharMes(mesAno) {
  if (!mesValido(mesAno)) return 0;
  const [ano, mes] = String(mesAno).split('-').map(Number);
  const fim = new Date(ano, mes, 0); // último dia do mês
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const diff = Math.ceil((fim - hoje) / 86400000);
  return Math.max(0, diff);
}

module.exports = {
  agoraISO,
  hojeISO,
  mesAtual,
  mesDeData,
  mesValido,
  dataValida,
  descreverMes,
  mesesAnteriores,
  diasParaFecharMes
};
