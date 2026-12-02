// =====================================================================
// src/utils/rede.js
// Descobre o IPv4 da máquina na rede local para exibir no console.
// =====================================================================

const os = require('os');

function resolverIp() {
  const interfaces = os.networkInterfaces();
  for (const nome of Object.keys(interfaces)) {
    for (const detalhe of interfaces[nome] || []) {
      if (detalhe.family === 'IPv4' && !detalhe.internal) {
        return detalhe.address;
      }
    }
  }
  return null;
}

module.exports = { resolverIp };
