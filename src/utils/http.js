// =====================================================================
// src/utils/http.js
// Helpers de HTTP: erro de aplicação, wrapper assíncrono e CSV.
// =====================================================================

class ErroHttp extends Error {
  constructor(status, mensagem, detalhes = null) {
    super(mensagem);
    this.status = status;
    this.detalhes = detalhes;
  }
}

/** Encapsula handlers async para que erros caiam no middleware de erro. */
function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function escaparCsv(valor) {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor);
  if (/[";\n\r]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

/**
 * Envia CSV compatível com Excel pt-BR (BOM + separador ";").
 * @param {string[]} cabecalho
 * @param {Array<Array<any>>} linhas
 */
function enviarCsv(res, nomeArquivo, cabecalho, linhas) {
  const conteudo = [cabecalho, ...linhas]
    .map((linha) => linha.map(escaparCsv).join(';'))
    .join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
  res.send('\uFEFF' + conteudo);
}

module.exports = { ErroHttp, asyncHandler, enviarCsv };
