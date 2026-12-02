// =====================================================================
// public/js/auth.js
// Comportamento da tela de login e proteção básica de sessão.
// =====================================================================

(function () {
  const campoCpf = document.getElementById('cpf');
  const form = document.getElementById('form-login');
  const aviso = document.getElementById('login-aviso');
  const botao = document.getElementById('botao-entrar');

  /** Formata o CPF enquanto o usuário digita (máscara visual). */
  function mascararCpf(valor) {
    const digitos = valor.replace(/\D/g, '').slice(0, 11);
    if (digitos.length <= 3) return digitos;
    if (digitos.length <= 6) return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
    if (digitos.length <= 9) {
      return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
    }
    return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
  }

  function mostrarAviso(mensagem) {
    aviso.textContent = mensagem;
    aviso.hidden = !mensagem;
  }

  campoCpf.addEventListener('input', () => {
    campoCpf.value = mascararCpf(campoCpf.value);
  });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    mostrarAviso('');

    const cpf = campoCpf.value.replace(/\D/g, '');
    const senha = document.getElementById('senha').value;

    if (cpf.length !== 11) {
      mostrarAviso('Informe um CPF válido com 11 dígitos.');
      campoCpf.focus();
      return;
    }
    if (!senha) {
      mostrarAviso('Informe sua senha.');
      document.getElementById('senha').focus();
      return;
    }

    Comum.definirCarregandoBotao(botao, true);
    try {
      await API.post('/auth/login', { cpf, senha });
      window.location.href = 'dashboard.html';
    } catch (erro) {
      mostrarAviso(erro.message);
      Comum.definirCarregandoBotao(botao, false, 'Entrar');
    }
  });

  // Se já existe sessão, vai direto para o dashboard.
  (async () => {
    try {
      const sessao = await API.get('/auth/sessao');
      if (sessao.autenticado) window.location.href = 'dashboard.html';
    } catch (erro) {
      // Sem sessão: permanece no login.
    }
  })();
})();
