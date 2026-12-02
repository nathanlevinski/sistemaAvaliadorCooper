// =====================================================================
// public/js/cadastro.js
// Comportamento do formulário de cadastro (fluxo pendente -> aprovação).
// =====================================================================

(function () {
  const form = document.getElementById('form-cadastro');
  const aviso = document.getElementById('cadastro-aviso');
  const botao = document.getElementById('botao-cadastrar');
  const card = document.getElementById('cadastro-card');
  const sucesso = document.getElementById('cadastro-sucesso');

  const campoCpf = document.getElementById('cpf');
  const campoTelefone = document.getElementById('telefone');

  const selectSetor = document.getElementById('setor');
  const selectTipo = document.getElementById('tipo_usuario');
  const selectSuperior = document.getElementById('superior_imediato_id');

  function mascararCpf(valor) {
    const digitos = valor.replace(/\D/g, '').slice(0, 11);
    if (digitos.length <= 3) return digitos;
    if (digitos.length <= 6) return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
    if (digitos.length <= 9) {
      return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
    }
    return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
  }

  function mascararTelefone(valor) {
    const digitos = valor.replace(/\D/g, '').slice(0, 11);
    if (digitos.length <= 2) return digitos.length ? `(${digitos}` : '';
    if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
    if (digitos.length <= 10) {
      return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
    }
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  }

  function mostrarAviso(mensagem) {
    aviso.textContent = mensagem;
    aviso.hidden = !mensagem;
    if (mensagem) aviso.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  campoCpf.addEventListener('input', () => {
    campoCpf.value = mascararCpf(campoCpf.value);
  });
  campoTelefone.addEventListener('input', () => {
    campoTelefone.value = mascararTelefone(campoTelefone.value);
  });

  async function carregarOpcoes() {
    try {
      const [opcoes, dadosSuperiores] = await Promise.all([
        API.get('/auth/opcoes-cadastro'),
        API.get('/auth/superiores')
      ]);

      selectSetor.appendChild(document.createElement('option'));
      for (const setor of opcoes.setores) {
        selectSetor.appendChild(el('option', { texto: setor, attrs: { value: setor } }));
      }

      for (const tipo of opcoes.tipos_usuario) {
        selectTipo.appendChild(el('option', { texto: rotuloTipo(tipo), attrs: { value: tipo } }));
      }

      limpar(selectSuperior);
      selectSuperior.appendChild(el('option', { texto: 'Selecione...', attrs: { value: '' } }));
      for (const superior of dadosSuperiores.superiores) {
        const descricao = `${superior.nome} — ${rotuloTipo(superior.tipo_usuario)}${superior.setor ? ` (${superior.setor})` : ''}`;
        selectSuperior.appendChild(
          el('option', { texto: descricao, attrs: { value: superior.id } })
        );
      }
    } catch (erro) {
      mostrarAviso(`Não foi possível carregar as opções do cadastro: ${erro.message}`);
    }
  }

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    mostrarAviso('');

    const nome = document.getElementById('nome_completo').value.trim();
    const cpf = campoCpf.value.replace(/\D/g, '');
    const telefone = campoTelefone.value.trim();
    const setor = selectSetor.value;
    const cargo = document.getElementById('cargo').value.trim();
    const tipo = selectTipo.value;
    const superiorId = selectSuperior.value;
    const dataAdmissao = document.getElementById('data_admissao').value;
    const senha = document.getElementById('senha').value;
    const confirmarSenha = document.getElementById('confirmar_senha').value;

    if (nome.length < 3) return mostrarAviso('Informe o nome completo.');
    if (cpf.length !== 11) return mostrarAviso('Informe um CPF válido com 11 dígitos.');
    if (!tipo) return mostrarAviso('Selecione o tipo de usuário.');
    if (!superiorId) return mostrarAviso('Selecione o superior imediato.');
    if (senha.length < 6) return mostrarAviso('A senha deve ter no mínimo 6 caracteres.');
    if (senha !== confirmarSenha) return mostrarAviso('A senha e a confirmação não conferem.');

    Comum.definirCarregandoBotao(botao, true);
    try {
      await API.post('/auth/cadastro', {
        nome_completo: nome,
        cpf,
        telefone,
        setor,
        cargo,
        tipo_usuario: tipo,
        superior_imediato_id: Number(superiorId),
        data_admissao: dataAdmissao || null,
        senha,
        confirmar_senha: confirmarSenha
      });

      card.hidden = true;
      sucesso.hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (erro) {
      mostrarAviso(erro.message);
      Comum.definirCarregandoBotao(botao, false, 'Enviar cadastro');
    }
  });

  carregarOpcoes();
})();
