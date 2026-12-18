// =====================================================================
// public/js/admin.js
// Painel administrativo: cadastros, usuários, motivos, auditoria,
// relatórios e situação do fechamento.
// =====================================================================

(function () {
  const CLASSES_STATUS = {
    PENDENTE: 'badge--laranja',
    APROVADO: 'badge--verde',
    REPROVADO: 'badge--vermelho',
    INATIVO: 'badge--cinza'
  };
  const PAPEIS_SETOR = ['GERENTE', 'LIDER', 'COLABORADOR'];

  let usuarios = [];
  let motivos = [];
  let usuariosVisiveis = [];
  let setores = [];
  let opcoes = { setores: [], tipos_usuario: [], tipos_admin: [] };
  let ehMaster = false;
  let timerAuditoria = null;

  // -------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------
  function avisar(mensagem, tipo = 'erro') {
    const container = document.getElementById('aviso-admin');
    if (!container) return;
    mostrarAviso(container, mensagem, tipo);
    container.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function limparAviso() {
    const container = document.getElementById('aviso-admin');
    if (container) limpar(container);
  }

  function badgeStatus(status) {
    return badge(status, CLASSES_STATUS[status] || 'badge--cinza');
  }

  function botaoAcao(texto, classe, aoClicar) {
    return el('button', {
      classe: `btn btn--pequeno ${classe}`,
      texto,
      attrs: { type: 'button' },
      aoClicar
    });
  }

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
    if (digitos.length <= 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  }

  function gerarSenhaAleatoria(tamanho = 10) {
    const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const bytes = new Uint32Array(tamanho);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < tamanho; i += 1) {
        bytes[i] = Math.floor(Math.random() * 0xffffffff);
      }
    }
    let senha = '';
    for (const byte of bytes) senha += alfabeto[byte % alfabeto.length];
    return senha;
  }

  function tiposPermitidos() {
    if (ehMaster) return [...opcoes.tipos_usuario, ...opcoes.tipos_admin];
    return opcoes.tipos_usuario;
  }

  function papelDoTipo(tipo) {
    if (tipo === 'GERENTE') return 'GERENTE';
    if (tipo === 'LIDER') return 'LIDER';
    return 'COLABORADOR';
  }

  function opcoesSetor({ incluirPausados = true, valorVazio = 'Selecione...' } = {}) {
    const lista = setores.filter(
      (setor) => incluirPausados || String(setor.status).toUpperCase() === 'ATIVO'
    );
    return [
      { valor: '', texto: valorVazio },
      ...lista.map((setor) => ({
        valor: setor.id,
        texto: `${setor.nome}${setor.status === 'PAUSADO' ? ' (pausado)' : ''}`
      }))
    ];
  }

  function opcoesSubstituto(excetoId) {
    return [
      { valor: '', texto: 'Sem substituto (encerrar vínculo)' },
      ...usuarios
        .filter(
          (usuario) =>
            usuario.status === 'APROVADO' &&
            Number(usuario.id) !== Number(excetoId) &&
            !['ADMIN_RH', 'ADMIN_MASTER'].includes(usuario.tipo_usuario)
        )
        .map((usuario) => ({
          valor: usuario.id,
          texto: `${usuario.nome} — ${usuario.setor || 'sem setor'}`
        }))
    ];
  }

  // -------------------------------------------------------------------
  // Modal de formulário genérico
  // -------------------------------------------------------------------
  function abrirModalFormulario(titulo, campos, configuracao = {}) {
    return new Promise((resolver) => {
      const fundo = el('div', {
        classe: 'modal-fundo',
        attrs: { role: 'dialog', 'aria-modal': 'true' }
      });
      const caixa = el('div', { classe: 'modal modal--largo' });
      const form = el('form', { classe: 'modal__formulario', attrs: { novalidate: 'novalidate' } });
      const referencias = {};

      for (const campo of campos) {
        const grupo = el('div', { classe: 'campo-modal' });
        const idCampo = `modal-${campo.nome}`;
        grupo.appendChild(el('label', { texto: campo.rotulo, attrs: { for: idCampo } }));

        let input;
        if (campo.opcoes) {
          input = el('select', { attrs: { id: idCampo, name: campo.nome } });
          for (const opcao of campo.opcoes) {
            const valor = typeof opcao === 'string' ? opcao : opcao.valor;
            const texto = typeof opcao === 'string' ? opcao : opcao.texto;
            input.appendChild(el('option', { texto, attrs: { value: valor } }));
          }
        } else if (campo.tipo === 'textarea') {
          input = el('textarea', { attrs: { id: idCampo, name: campo.nome, rows: '3' } });
        } else {
          input = el('input', {
            attrs: { id: idCampo, name: campo.nome, type: campo.tipo || 'text' }
          });
        }

        if (campo.valor !== undefined && campo.valor !== null) input.value = campo.valor;
        if (campo.obrigatorio) input.required = true;
        if (campo.min !== undefined) input.min = campo.min;
        if (campo.max !== undefined) input.max = campo.max;
        if (campo.somenteLeitura) {
          input.readOnly = true;
          input.classList.add('campo-somente-leitura');
        }

        referencias[campo.nome] = input;

        if (campo.tipo === 'password') {
          const linhaSenha = el('div', { classe: 'campo-senha' });
          linhaSenha.appendChild(input);

          const botaoVer = el('button', {
            classe: 'btn btn--contorno btn--pequeno',
            texto: 'Mostrar',
            attrs: { type: 'button' }
          });
          botaoVer.addEventListener('click', () => {
            const oculta = input.type === 'password';
            input.type = oculta ? 'text' : 'password';
            botaoVer.textContent = oculta ? 'Ocultar' : 'Mostrar';
          });
          linhaSenha.appendChild(botaoVer);

          if (campo.gerarSenha) {
            const botaoGerar = el('button', {
              classe: 'btn btn--contorno btn--pequeno',
              texto: 'Gerar',
              attrs: { type: 'button' }
            });
            botaoGerar.addEventListener('click', () => {
              input.value = gerarSenhaAleatoria();
              input.type = 'text';
              botaoVer.textContent = 'Ocultar';
              input.focus();
            });
            linhaSenha.appendChild(botaoGerar);
          }

          grupo.appendChild(linhaSenha);
        } else {
          grupo.appendChild(input);
        }

        if (campo.ajuda) {
          grupo.appendChild(el('span', { classe: 'form-ajuda', texto: campo.ajuda }));
        }
        form.appendChild(grupo);
      }

      const acoes = el('div', { classe: 'modal__acoes' });
      const cancelar = el('button', {
        classe: 'btn btn--contorno',
        texto: 'Cancelar',
        attrs: { type: 'button' }
      });
      const salvar = el('button', {
        classe: 'btn btn--primario',
        texto: configuracao.textoBotao || 'Salvar',
        attrs: { type: 'submit' }
      });
      acoes.appendChild(cancelar);
      acoes.appendChild(salvar);
      form.appendChild(acoes);

      function fechar(valores) {
        fundo.remove();
        document.removeEventListener('keydown', aoTeclar);
        resolver(valores);
      }

      function aoTeclar(evento) {
        if (evento.key === 'Escape') fechar(null);
      }

      cancelar.addEventListener('click', () => fechar(null));
      // Só fecha se o ponteiro desceu no fundo. Sem isso, arrastar o mouse
      // para selecionar o texto de um campo pode gerar um clique no fundo
      // e fechar o modal inesperadamente.
      fundo.addEventListener('pointerdown', (evento) => {
        if (evento.target === fundo) fechar(null);
      });

      form.addEventListener('submit', (evento) => {
        evento.preventDefault();
        if (!form.checkValidity()) {
          form.reportValidity();
          return;
        }
        const valores = {};
        for (const [nome, input] of Object.entries(referencias)) {
          valores[nome] = input.value.trim();
        }
        fechar(valores);
      });

      document.addEventListener('keydown', aoTeclar);
      caixa.appendChild(el('h3', { texto: titulo }));
      caixa.appendChild(form);
      fundo.appendChild(caixa);
      document.body.appendChild(fundo);

      const primeiro = form.querySelector('input, select, textarea');
      if (primeiro) primeiro.focus();
    });
  }

  // -------------------------------------------------------------------
  // Abas
  // -------------------------------------------------------------------
  function ativarTab(nome) {
    for (const botao of document.querySelectorAll('.tab')) {
      botao.classList.toggle('ativo', botao.dataset.tab === nome);
      botao.setAttribute('aria-selected', botao.dataset.tab === nome ? 'true' : 'false');
    }
    for (const painel of document.querySelectorAll('.painel-tab')) {
      painel.hidden = painel.id !== `painel-${nome}`;
    }
  }

  // -------------------------------------------------------------------
  // Visão geral
  // -------------------------------------------------------------------
  async function carregarEstatisticas() {
    try {
      const dados = await API.get('/admin/estatisticas');
      document.getElementById('kpi-pendentes').textContent = dados.cadastros_pendentes;
      document.getElementById('kpi-aprovados').textContent = dados.status_usuarios.APROVADO;
      document.getElementById('kpi-lancamentos').textContent = dados.total_lancamentos_mes;
      document.getElementById('kpi-motivos').textContent = dados.total_motivos_ativos;
      const setoresAtivos = document.getElementById('kpi-setores-ativos');
      if (setoresAtivos) {
        setoresAtivos.textContent = dados.status_setores.ATIVO;
        document.getElementById('kpi-setores-pausados').textContent =
          `${dados.status_setores.PAUSADO} pausado(s)`;
      }
      document.getElementById('kpi-mes-atual').textContent = nomeMes(dados.mes_atual);
      document.getElementById('kpi-mes').textContent = dados.mes_atual_fechado ? 'Fechado' : 'Aberto';
      document.getElementById('kpi-ultimo-fechamento').textContent = dados.ultimo_mes_fechado
        ? nomeMes(dados.ultimo_mes_fechado)
        : 'Nenhum';
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  }

  // -------------------------------------------------------------------
  // Pendentes
  // -------------------------------------------------------------------
  async function carregarPendentes() {
    const container = document.getElementById('lista-pendentes');
    mostrarCarregando(container, 'Carregando pendentes...');
    try {
      const dados = await API.get('/usuarios/pendentes');
      renderizarPendentes(dados.usuarios);
    } catch (erro) {
      container.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  function renderizarPendentes(lista) {
    const container = document.getElementById('lista-pendentes');
    limpar(container);

    const contador = document.getElementById('contador-pendentes');
    if (contador) {
      contador.textContent = lista.length;
      contador.hidden = lista.length === 0;
    }

    if (lista.length === 0) {
      container.appendChild(el('div', { classe: 'vazio', texto: 'Nenhum cadastro pendente.' }));
      return;
    }

    for (const usuario of lista) {
      const item = el('div', { classe: 'pendente' });

      const topo = el('div', { classe: 'pendente__topo' });
      const blocoNome = el('div');
      blocoNome.appendChild(el('div', { classe: 'pendente__nome', texto: usuario.nome }));
      blocoNome.appendChild(
        el('div', {
          classe: 'texto-pequeno texto-suave',
          texto: `CPF ${formatarCpf(usuario.cpf)} · cadastrado em ${formatarData(usuario.created_at)}`
        })
      );
      topo.appendChild(blocoNome);

      const tags = el('div', { classe: 'acoes' });
      tags.appendChild(badge(rotuloTipo(usuario.tipo_usuario), classeTipo(usuario.tipo_usuario)));
      tags.appendChild(badgeStatus(usuario.status));
      topo.appendChild(tags);
      item.appendChild(topo);

      const dados = el('div', { classe: 'pendente__dados' });
      dados.appendChild(
        el('span', {
          texto: `Perfil: ${rotuloTipo(usuario.tipo_usuario)}`
        })
      );
      dados.appendChild(
        el('span', {
          texto: `Admissão: ${usuario.data_admissao ? formatarData(usuario.data_admissao) : '—'}`
        })
      );
      dados.appendChild(
        el('span', { texto: 'Setor/cargo: definidos após a aprovação (Setores > Membros)' })
      );
      item.appendChild(dados);

      const acoes = el('div', { classe: 'acoes' });
      acoes.appendChild(
        botaoAcao('Aprovar', 'btn--secundario', () => aprovarUsuario(usuario))
      );
      acoes.appendChild(
        botaoAcao('Reprovar', 'btn--perigo', () => reprovarUsuario(usuario))
      );
      item.appendChild(acoes);

      container.appendChild(item);
    }
  }

  async function aprovarUsuario(usuario) {
    limparAviso();
    try {
      await API.post(`/usuarios/${usuario.id}/aprovar`);
      toast(`${usuario.nome} aprovado com sucesso.`, 'sucesso');
      await recarregarUsuarios();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function reprovarUsuario(usuario) {
    const motivo = await solicitarTexto(
      `Reprovar cadastro de ${usuario.nome}`,
      'Motivo da reprovação'
    );
    if (motivo === null) return;
    if (!motivo) {
      toast('Informe o motivo da reprovação.', 'erro');
      return;
    }

    limparAviso();
    try {
      await API.post(`/usuarios/${usuario.id}/reprovar`, { motivo });
      toast('Cadastro reprovado.', 'sucesso');
      await recarregarUsuarios();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  // -------------------------------------------------------------------
  // Usuários
  // -------------------------------------------------------------------
  async function carregarUsuarios() {
    const container = document.getElementById('tabela-usuarios');
    mostrarCarregando(container, 'Carregando usuários...');
    try {
      const dados = await API.get('/usuarios');
      usuarios = dados.usuarios;
      renderizarUsuarios();
      preencherSelectsCriacao();
    } catch (erro) {
      container.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  function usuariosFiltrados() {
    const busca = document.getElementById('filtro-busca').value.trim().toLowerCase();
    const status = document.getElementById('filtro-status').value;
    const tipo = document.getElementById('filtro-tipo').value;
    const setorId = document.getElementById('filtro-setor').value;

    return usuarios.filter((usuario) => {
      if (status && usuario.status !== status) return false;
      if (tipo && usuario.tipo_usuario !== tipo) return false;
      if (setorId) {
        const nosSetores =
          (usuario.vinculos || []).some(
            (vinculo) => Number(vinculo.setor_id) === Number(setorId)
          ) || Number(usuario.setor_id) === Number(setorId);
        if (!nosSetores) return false;
      }
      if (busca) {
        const cpfDigitos = String(usuario.cpf).replace(/\D/g, '');
        const termoDigitos = busca.replace(/\D/g, '');
        const combinaNome = usuario.nome.toLowerCase().includes(busca);
        const combinaCpf = termoDigitos && cpfDigitos.includes(termoDigitos);
        if (!combinaNome && !combinaCpf) return false;
      }
      return true;
    });
  }

  function renderizarUsuarios() {
    const container = document.getElementById('tabela-usuarios');
    const lista = usuariosFiltrados();
    limpar(container);

    if (lista.length === 0) {
      container.appendChild(el('div', { classe: 'vazio', texto: 'Nenhum usuário encontrado.' }));
      return;
    }

    const tabela = el('table', { classe: 'tabela' });

    const thead = el('thead');
    const linhaCabecalho = el('tr');
    for (const titulo of ['Nome / CPF', 'Tipo', 'Setor', 'Papel no setor', 'Status', 'Ações']) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');

    for (const usuario of lista) {
      const linha = el('tr');

      const celulaNome = el('td');
      celulaNome.appendChild(el('div', { classe: 'destaque', texto: usuario.nome }));
      celulaNome.appendChild(
        el('div', { classe: 'texto-pequeno texto-suave', texto: formatarCpf(usuario.cpf) })
      );
      linha.appendChild(celulaNome);

      const celulaTipo = el('td');
      celulaTipo.appendChild(badge(rotuloTipo(usuario.tipo_usuario), classeTipo(usuario.tipo_usuario)));
      linha.appendChild(celulaTipo);

      // Só o vínculo ATIVO (principal derivado no backend):
      // sem setor, mostra "—" e nunca concatena setores antigos.
      const nomeSetor = usuario.setor || '—';
      linha.appendChild(
        el('td', {
          classe: 'coluna-setor',
          texto: nomeSetor,
          attrs: { title: nomeSetor }
        })
      );

      const celulaPapel = el('td');
      if (usuario.setor && usuario.papel_no_setor) {
        celulaPapel.appendChild(
          badge(
            rotuloPapelSetor(usuario.papel_no_setor),
            usuario.papel_no_setor === 'GERENTE'
              ? 'badge--verde'
              : usuario.papel_no_setor === 'LIDER'
                ? 'badge--azul'
                : 'badge--cinza'
          )
        );
      } else {
        celulaPapel.textContent = '—';
      }
      linha.appendChild(celulaPapel);

      const celulaStatus = el('td');
      celulaStatus.appendChild(badgeStatus(usuario.status));
      linha.appendChild(celulaStatus);

      const celulaAcoes = el('td');
      const acoes = el('div', { classe: 'acoes-tabela' });
      const ehProprio = Number(usuario.id) === Number(Comum.usuario.id);

      acoes.appendChild(botaoAcao('Editar', 'btn--contorno', () => abrirEdicaoUsuario(usuario)));

      if (usuario.status === 'PENDENTE') {
        acoes.appendChild(botaoAcao('Aprovar', 'btn--secundario', () => aprovarUsuario(usuario)));
        acoes.appendChild(botaoAcao('Reprovar', 'btn--perigo', () => reprovarUsuario(usuario)));
      }

      if (usuario.status === 'APROVADO' && !ehProprio) {
        acoes.appendChild(
          botaoAcao('Desativar', 'btn--perigo', () => alterarStatusUsuario(usuario, 'INATIVO'))
        );
      }

      if (usuario.status === 'INATIVO') {
        acoes.appendChild(
          botaoAcao('Reativar', 'btn--secundario', () => alterarStatusUsuario(usuario, 'APROVADO'))
        );
      }

      if (ehMaster && !ehProprio) {
        acoes.appendChild(botaoAcao('Excluir', 'btn--perigo', () => excluirUsuario(usuario)));
      }

      celulaAcoes.appendChild(acoes);
      linha.appendChild(celulaAcoes);
      tbody.appendChild(linha);
    }

    tabela.appendChild(tbody);
    container.appendChild(tabela);
  }

  async function pedirSubstituto(usuario, acao) {
    const valores = await abrirModalFormulario(
      `Substituto para ${usuario.nome}`,
      [
        {
          nome: 'substituto_id',
          rotulo: 'Quem assume os vínculos de Líder/Gerente?',
          tipo: 'select',
          opcoes: opcoesSubstituto(usuario.id),
          valor: '',
          ajuda:
            'Se não houver substituto, o vínculo é encerrado e o setor fica sem Líder (lançamentos bloqueados).'
        },
        {
          nome: 'motivo',
          rotulo: `Motivo da ${acao}`,
          valor: '',
          ajuda: 'Registrado na auditoria e no histórico.'
        }
      ],
      { textoBotao: 'Confirmar' }
    );
    return valores;
  }

  async function alterarStatusUsuario(usuario, status) {
    const rotulo = status === 'INATIVO' ? 'desativar' : 'reativar';
    const confirmado = await confirmar(`Deseja ${rotulo} o usuário ${usuario.nome}?`, {
      titulo: 'Confirmar',
      textoBotao: 'Confirmar'
    });
    if (!confirmado) return;

    let corpo = { status };
    if (status === 'INATIVO' && ['LIDER', 'GERENTE'].includes(usuario.papel_no_setor)) {
      const valores = await pedirSubstituto(usuario, 'desativação');
      if (!valores) return;
      corpo = {
        status,
        substituto_id: valores.substituto_id ? Number(valores.substituto_id) : null,
        motivo: valores.motivo || null
      };
    }

    try {
      await API.patch(`/usuarios/${usuario.id}/status`, corpo);
      toast('Status atualizado.', 'sucesso');
      await recarregarUsuarios();
      await carregarSetores();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function excluirUsuario(usuario) {
    const confirmado = await confirmar(
      `Excluir ${usuario.nome}? O histórico é preservado (exclusão lógica).`,
      { titulo: 'Excluir usuário', textoBotao: 'Excluir', perigo: true }
    );
    if (!confirmado) return;

    let corpo = {};
    if (['LIDER', 'GERENTE'].includes(usuario.papel_no_setor)) {
      const valores = await pedirSubstituto(usuario, 'exclusão');
      if (!valores) return;
      corpo = {
        substituto_id: valores.substituto_id ? Number(valores.substituto_id) : null,
        motivo: valores.motivo || 'Exclusão lógica'
      };
    }

    try {
      await API.del(`/usuarios/${usuario.id}`, corpo);
      toast('Usuário excluído (histórico preservado).', 'sucesso');
      await recarregarUsuarios();
      await carregarSetores();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function abrirEdicaoUsuario(usuario) {
    const ehAdminAlvo = ['ADMIN_RH', 'ADMIN_MASTER'].includes(usuario.tipo_usuario);
    const campos = [
      { nome: 'nome', rotulo: 'Nome completo', valor: usuario.nome, obrigatorio: true },
      {
        nome: 'cpf',
        rotulo: 'CPF (login)',
        valor: formatarCpf(usuario.cpf || ''),
        somenteLeitura: true,
        ajuda: 'O CPF é o login do usuário e não pode ser alterado nesta tela.'
      },
      { nome: 'telefone', rotulo: 'Telefone', valor: usuario.telefone || '' }
    ];

    campos.push(
      {
        nome: 'tipo_usuario',
        rotulo: 'Tipo de usuário',
        tipo: 'select',
        opcoes: tiposPermitidos(),
        valor: usuario.tipo_usuario
      },
      { nome: 'data_admissao', rotulo: 'Data de admissão', tipo: 'date', valor: usuario.data_admissao || '' },
      {
        nome: 'motivo',
        rotulo: 'Motivo da alteração',
        ajuda:
          'Registrado no histórico de carreira quando houver mudança de tipo. ' +
          'Setor/cargo/papel são editados no vínculo (Setores > Membros).'
      },
      {
        nome: 'nova_senha',
        rotulo: 'Senha',
        tipo: 'password',
        gerarSenha: true,
        ajuda:
          'A senha atual não pode ser exibida (é armazenada criptografada). ' +
          'Use Mostrar/Gerar para definir e visualizar uma nova; deixe em branco para manter a atual.'
      }
    );

    const valores = await abrirModalFormulario(`Editar ${usuario.nome}`, campos, {
      textoBotao: 'Salvar alterações'
    });

    if (!valores) return;

    if (valores.nova_senha && valores.nova_senha.length < 6) {
      toast('A nova senha deve ter no mínimo 6 caracteres.', 'erro');
      return;
    }

    limparAviso();
    try {
      const corpo = {
        nome: valores.nome,
        telefone: valores.telefone,
        data_admissao: valores.data_admissao || null,
        motivo: valores.motivo || undefined
      };

      await API.put(`/usuarios/${usuario.id}`, corpo);

      if (valores.tipo_usuario !== usuario.tipo_usuario) {
        await API.patch(`/usuarios/${usuario.id}/tipo`, {
          tipo_usuario: valores.tipo_usuario,
          motivo: valores.motivo || 'Alteração pelo painel administrativo'
        });
      }

      if (valores.nova_senha) {
        await API.put(`/usuarios/${usuario.id}/senha`, { nova_senha: valores.nova_senha });
      }

      toast('Usuário atualizado com sucesso.', 'sucesso');
      await recarregarUsuarios();
      await carregarSetores();

      if (valores.nova_senha) {
        await confirmar(
          `A nova senha de ${usuario.nome} é: ${valores.nova_senha}. ` +
            'Anote e entregue ao usuário; ela não será exibida novamente.',
          { titulo: 'Senha redefinida', textoBotao: 'Entendi' }
        );
      }
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  // -------------------------------------------------------------------
  // Criação de usuário
  // -------------------------------------------------------------------
  function preencherSelectsCriacao() {
    const selectTipo = document.getElementById('novo-tipo');
    if (!selectTipo) return;

    limpar(selectTipo);
    selectTipo.appendChild(el('option', { texto: 'Selecione...', attrs: { value: '' } }));
    for (const tipo of tiposPermitidos()) {
      selectTipo.appendChild(el('option', { texto: rotuloTipo(tipo), attrs: { value: tipo } }));
    }
  }

  function prepararFormularioCriacao() {
    const campoCpf = document.getElementById('novo-cpf');
    const campoTelefone = document.getElementById('novo-telefone');
    const form = document.getElementById('form-criar-usuario');
    const botao = document.getElementById('botao-criar-usuario');

    campoCpf.addEventListener('input', () => {
      campoCpf.value = mascararCpf(campoCpf.value);
    });
    campoTelefone.addEventListener('input', () => {
      campoTelefone.value = mascararTelefone(campoTelefone.value);
    });

    const campoNovaSenha = document.getElementById('novo-senha');
    const botaoMostrarSenha = document.getElementById('mostrar-novo-senha');
    const botaoGerarSenha = document.getElementById('gerar-novo-senha');

    if (campoNovaSenha && botaoMostrarSenha) {
      botaoMostrarSenha.addEventListener('click', () => {
        const oculta = campoNovaSenha.type === 'password';
        campoNovaSenha.type = oculta ? 'text' : 'password';
        botaoMostrarSenha.textContent = oculta ? 'Ocultar' : 'Mostrar';
      });
    }

    if (campoNovaSenha && botaoGerarSenha) {
      botaoGerarSenha.addEventListener('click', () => {
        campoNovaSenha.value = gerarSenhaAleatoria();
        campoNovaSenha.type = 'text';
        if (botaoMostrarSenha) botaoMostrarSenha.textContent = 'Ocultar';
        campoNovaSenha.focus();
      });
    }

    form.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      limparAviso();

      const nome = document.getElementById('novo-nome').value.trim();
      const cpf = campoCpf.value.replace(/\D/g, '');
      const telefone = campoTelefone.value.trim();
      const tipo = document.getElementById('novo-tipo').value;
      const admissao = document.getElementById('novo-admissao').value;
      const senha = document.getElementById('novo-senha').value;

      if (!nome) return avisar('Informe o nome completo.');
      if (cpf.length !== 11) return avisar('Informe um CPF válido com 11 dígitos.');
      if (!tipo) return avisar('Selecione o tipo de usuário.');
      if (senha.length < 6) return avisar('A senha deve ter no mínimo 6 caracteres.');

      Comum.definirCarregandoBotao(botao, true);
      try {
        await API.post('/usuarios', {
          nome_completo: nome,
          cpf,
          telefone,
          tipo_usuario: tipo,
          data_admissao: admissao || null,
          senha
        });

        toast('Usuário criado com sucesso.', 'sucesso');
        form.reset();
        if (campoNovaSenha) campoNovaSenha.type = 'password';
        if (botaoMostrarSenha) botaoMostrarSenha.textContent = 'Mostrar';
        document.getElementById('form-criar-wrap').hidden = true;
        await recarregarUsuarios();
        await carregarSetores();
      } catch (erro) {
        toast(erro.message, 'erro');
        avisar(erro.message);
      } finally {
        Comum.definirCarregandoBotao(botao, false, 'Criar usuário');
      }
    });
  }

  // -------------------------------------------------------------------
  // Motivos
  // -------------------------------------------------------------------
  async function carregarMotivos() {
    const container = document.getElementById('tabela-motivos');
    if (!container) return;
    mostrarCarregando(container, 'Carregando motivos...');
    try {
      const dados = await API.get('/pontos/motivos?todos=1');
      motivos = dados.motivos;
      renderizarMotivos();
    } catch (erro) {
      container.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  function renderizarMotivos() {
    const container = document.getElementById('tabela-motivos');
    limpar(container);

    const tabela = el('table', { classe: 'tabela' });

    const thead = el('thead');
    const linhaCabecalho = el('tr');
    for (const titulo of ['Código', 'Descrição', 'Tipo', 'Pontos', 'Limite/grupo', 'Status', 'Ações']) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');

    for (const motivo of motivos) {
      const linha = el('tr');
      linha.appendChild(celula(motivo.codigo));

      const celulaDescricao = el('td');
      celulaDescricao.appendChild(el('div', { classe: 'destaque', texto: motivo.descricao }));
      linha.appendChild(celulaDescricao);

      const celulaTipo = el('td');
      celulaTipo.appendChild(
        badge(
          motivo.tipo === 'DESCONTO' ? 'Desconto' : 'Bônus',
          motivo.tipo === 'DESCONTO' ? 'badge--vermelho' : 'badge--verde'
        )
      );
      linha.appendChild(celulaTipo);

      linha.appendChild(
        celula(formatarPontos(motivo.pontos), motivo.pontos > 0 ? 'positivo' : 'negativo')
      );

      linha.appendChild(
        celula(
          motivo.grupo_limite
            ? `${motivo.grupo_limite} (máx. ${motivo.limite_mensal || '—'})`
            : '—'
        )
      );

      const celulaStatus = el('td');
      celulaStatus.appendChild(
        badge(Number(motivo.ativo) ? 'Ativo' : 'Inativo', Number(motivo.ativo) ? 'badge--verde' : 'badge--cinza')
      );
      linha.appendChild(celulaStatus);

      const celulaAcoes = el('td');
      const acoes = el('div', { classe: 'acoes-tabela' });
      acoes.appendChild(botaoAcao('Editar', 'btn--contorno', () => abrirFormularioMotivo(motivo)));

      if (Number(motivo.ativo)) {
        acoes.appendChild(botaoAcao('Desativar', 'btn--perigo', () => desativarMotivo(motivo)));
      } else {
        acoes.appendChild(botaoAcao('Ativar', 'btn--secundario', () => ativarMotivo(motivo)));
      }

      celulaAcoes.appendChild(acoes);
      linha.appendChild(celulaAcoes);
      tbody.appendChild(linha);
    }

    tabela.appendChild(tbody);
    container.appendChild(tabela);
  }

  async function abrirFormularioMotivo(motivo) {
    const editando = Boolean(motivo);
    const valores = await abrirModalFormulario(
      editando ? `Editar motivo` : 'Novo motivo',
      [
        {
          nome: 'descricao',
          rotulo: 'Descrição',
          valor: editando ? motivo.descricao : '',
          obrigatorio: true
        },
        {
          nome: 'tipo',
          rotulo: 'Tipo',
          tipo: 'select',
          opcoes: [
            { valor: 'DESCONTO', texto: 'Desconto' },
            { valor: 'BONUS', texto: 'Bônus' }
          ],
          valor: editando ? motivo.tipo : 'DESCONTO'
        },
        {
          nome: 'pontos',
          rotulo: 'Pontos (valor absoluto)',
          tipo: 'number',
          min: '1',
          valor: editando ? Math.abs(Number(motivo.pontos)) : '',
          obrigatorio: true,
          ajuda: 'O sistema aplica o sinal: negativo para desconto, positivo para bônus.'
        },
        {
          nome: 'grupo_limite',
          rotulo: 'Grupo de limite (opcional)',
          valor: editando ? motivo.grupo_limite || '' : '',
          ajuda: 'Ex.: ELOGIO. Usado para limitar bônus do mesmo grupo.'
        },
        {
          nome: 'limite_mensal',
          rotulo: 'Limite mensal do grupo (opcional)',
          tipo: 'number',
          min: '1',
          valor: editando && motivo.limite_mensal ? motivo.limite_mensal : ''
        }
      ],
      { textoBotao: editando ? 'Salvar motivo' : 'Criar motivo' }
    );

    if (!valores) return;

    const pontosAbs = Math.abs(Number(valores.pontos));
    if (!pontosAbs) {
      toast('Informe uma pontuação válida.', 'erro');
      return;
    }

    const corpo = {
      descricao: valores.descricao,
      tipo: valores.tipo,
      pontos: valores.tipo === 'DESCONTO' ? -pontosAbs : pontosAbs,
      grupo_limite: valores.grupo_limite || null,
      limite_mensal: valores.limite_mensal ? Number(valores.limite_mensal) : null
    };

    try {
      if (editando) {
        await API.put(`/pontos/motivos/${motivo.id}`, { ...corpo, ativo: 1 });
        toast('Motivo atualizado.', 'sucesso');
      } else {
        await API.post('/pontos/motivos', corpo);
        toast('Motivo criado.', 'sucesso');
      }
      await carregarMotivos();
      await carregarEstatisticas();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function desativarMotivo(motivo) {
    const confirmado = await confirmar(`Desativar o motivo "${motivo.descricao}"?`, {
      titulo: 'Desativar motivo',
      textoBotao: 'Desativar'
    });
    if (!confirmado) return;

    try {
      await API.del(`/pontos/motivos/${motivo.id}`);
      toast('Motivo desativado.', 'sucesso');
      await carregarMotivos();
      await carregarEstatisticas();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function ativarMotivo(motivo) {
    try {
      await API.put(`/pontos/motivos/${motivo.id}`, {
        descricao: motivo.descricao,
        tipo: motivo.tipo,
        pontos: motivo.pontos,
        ativo: 1,
        grupo_limite: motivo.grupo_limite,
        limite_mensal: motivo.limite_mensal
      });
      toast('Motivo ativado.', 'sucesso');
      await carregarMotivos();
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  }

  // -------------------------------------------------------------------
  // Auditoria
  // -------------------------------------------------------------------
  async function carregarAuditoria() {
    const container = document.getElementById('tabela-auditoria');
    mostrarCarregando(container, 'Carregando auditoria...');

    try {
      const busca = document.getElementById('busca-auditoria').value.trim();
      const dados = await API.get(
        `/admin/auditoria?limite=150${busca ? `&busca=${encodeURIComponent(busca)}` : ''}`
      );
      renderizarAuditoria(dados.registros);
    } catch (erro) {
      container.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  function renderizarAuditoria(registros) {
    const container = document.getElementById('tabela-auditoria');
    limpar(container);

    if (!registros || registros.length === 0) {
      container.appendChild(el('div', { classe: 'vazio', texto: 'Nenhum registro encontrado.' }));
      return;
    }

    const tabela = el('table', { classe: 'tabela' });
    const thead = el('thead');
    const linhaCabecalho = el('tr');
    for (const titulo of ['Data', 'Usuário', 'Ação', 'Detalhes']) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');
    for (const registro of registros) {
      const linha = el('tr');
      linha.appendChild(celula(formatarData(registro.data)));
      linha.appendChild(celula(registro.usuario_nome || 'Sistema'));
      linha.appendChild(celula(registro.acao));
      const detalhes = el('td');
      detalhes.appendChild(
        el('div', {
          classe: 'detalhes-auditoria',
          texto: registro.detalhes || '—',
          attrs: { title: registro.detalhes || '' }
        })
      );
      linha.appendChild(detalhes);
      tbody.appendChild(linha);
    }
    tabela.appendChild(tbody);
    container.appendChild(tabela);
  }

  // -------------------------------------------------------------------
  // Relatórios
  // -------------------------------------------------------------------
  async function carregarRelatorios() {
    document.getElementById('rel-mensal-mes').value = mesAtual();
    document.getElementById('rel-setor-mes').value = mesAtual();
    document.getElementById('rel-setor-mes').max = mesAtual();
    document.getElementById('rel-mensal-mes').max = mesAtual();

    try {
      const dados = await API.get('/admin/usuarios-visiveis');
      usuariosVisiveis = dados.usuarios;

      const selectFuncionario = document.getElementById('rel-funcionario-select');
      limpar(selectFuncionario);
      for (const usuario of usuariosVisiveis) {
        selectFuncionario.appendChild(
          el('option', {
            texto: `${usuario.nome} — ${rotuloTipo(usuario.tipo_usuario)}`,
            attrs: { value: usuario.id }
          })
        );
      }

      const selectSetor = document.getElementById('rel-setor-select');
      limpar(selectSetor);
      selectSetor.appendChild(el('option', { texto: 'Selecione...', attrs: { value: '' } }));
      for (const setor of setores) {
        selectSetor.appendChild(
          el('option', { texto: setor.nome, attrs: { value: setor.id } })
        );
      }

      atualizarLinksRelatorios();
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  }

  function atualizarLinksRelatorios() {
    const mesMensal = document.getElementById('rel-mensal-mes').value || mesAtual();
    const mesSetor = document.getElementById('rel-setor-mes').value || mesAtual();
    const funcionarioId = document.getElementById('rel-funcionario-select').value;
    const setorId = document.getElementById('rel-setor-select').value;

    document.getElementById('link-mensal').href =
      `/api/admin/relatorios/mensal.csv?mes=${encodeURIComponent(mesMensal)}`;

    document.getElementById('link-funcionario').href = funcionarioId
      ? `/api/admin/relatorios/funcionario.csv?usuario_id=${encodeURIComponent(funcionarioId)}`
      : '#';

    document.getElementById('link-setor').href = setorId
      ? `/api/admin/relatorios/setor.csv?mes=${encodeURIComponent(mesSetor)}&setor_id=${encodeURIComponent(setorId)}`
      : '#';
  }

  // -------------------------------------------------------------------
  // Fechamento
  // -------------------------------------------------------------------
  async function carregarFechamentoInfo() {
    const container = document.getElementById('fechamento-info');
    try {
      const dados = await API.get('/fechamentos');
      limpar(container);

      const status = el('div', { classe: 'acoes' });
      status.appendChild(
        badge(
          `Mês atual: ${nomeMes(dados.mes_atual)} — ${dados.mes_atual_status}`,
          dados.mes_atual_status === 'FECHADO' ? 'badge--cinza' : 'badge--verde'
        )
      );
      container.appendChild(status);

      if (!dados.fechamentos || dados.fechamentos.length === 0) {
        container.appendChild(
          el('div', { classe: 'vazio', texto: 'Nenhum fechamento realizado até agora.' })
        );
        return;
      }

      const tabela = el('table', { classe: 'tabela mt-1' });
      const thead = el('thead');
      const linhaCabecalho = el('tr');
      for (const titulo of ['Mês', 'Status', 'Fechado por', 'Data', 'Reabertura']) {
        linhaCabecalho.appendChild(el('th', { texto: titulo }));
      }
      thead.appendChild(linhaCabecalho);
      tabela.appendChild(thead);

      const tbody = el('tbody');
      for (const fechamento of dados.fechamentos.slice(0, 8)) {
        const linha = el('tr');
        linha.appendChild(celula(nomeMes(fechamento.mes_ano)));

        const celulaStatus = el('td');
        celulaStatus.appendChild(badgeStatus(fechamento.status));
        linha.appendChild(celulaStatus);

        linha.appendChild(celula(fechamento.fechado_por_nome || '—'));
        linha.appendChild(celula(formatarData(fechamento.data_fechamento)));
        linha.appendChild(
          celula(
            fechamento.data_reabertura
              ? `${formatarData(fechamento.data_reabertura)} por ${fechamento.reaberto_por_nome || '—'}`
              : '—'
          )
        );
        tbody.appendChild(linha);
      }
      tabela.appendChild(tbody);
      container.appendChild(tabela);
    } catch (erro) {
      container.textContent = erro.message;
    }
  }

  // -------------------------------------------------------------------
  // Setores
  // -------------------------------------------------------------------
  async function carregarSetores() {
    const container = document.getElementById('tabela-setores');
    if (!container) return;
    mostrarCarregando(container, 'Carregando setores...');

    try {
      const dados = await API.get('/usuarios/meu-setor');
      setores = dados.setores || [];
      renderizarSetores();
      preencherFiltroSetor();
      preencherSelectsCriacao();
      if (document.getElementById('rel-setor-select')) {
        preencherSelectSetoresRelatorio();
        atualizarLinksRelatorios();
      }
    } catch (erro) {
      container.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  function preencherFiltroSetor() {
    const select = document.getElementById('filtro-setor');
    if (!select) return;
    const atual = select.value;
    limpar(select);
    select.appendChild(el('option', { texto: 'Todos os setores', attrs: { value: '' } }));
    for (const setor of setores) {
      select.appendChild(el('option', { texto: setor.nome, attrs: { value: setor.id } }));
    }
    select.value = atual;
  }

  function preencherSelectSetoresRelatorio() {
    const select = document.getElementById('rel-setor-select');
    if (!select) return;
    const atual = select.value;
    limpar(select);
    select.appendChild(el('option', { texto: 'Selecione...', attrs: { value: '' } }));
    for (const setor of setores) {
      select.appendChild(el('option', { texto: setor.nome, attrs: { value: setor.id } }));
    }
    select.value = atual;
  }

  function renderizarSetores() {
    const container = document.getElementById('tabela-setores');
    limpar(container);

    if (setores.length === 0) {
      container.appendChild(el('div', { classe: 'vazio', texto: 'Nenhum setor cadastrado.' }));
      return;
    }

    const tabela = el('table', { classe: 'tabela' });
    const thead = el('thead');
    const linhaCabecalho = el('tr');
    for (const titulo of ['Setor', 'Status', 'Gerente', 'Líder', 'Pessoas', 'Ações']) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');
    for (const setor of setores) {
      const linha = el('tr');

      const celulaNome = el('td');
      celulaNome.appendChild(el('div', { classe: 'destaque', texto: setor.nome }));
      if (setor.descricao) {
        celulaNome.appendChild(
          el('div', { classe: 'texto-pequeno texto-suave', texto: setor.descricao })
        );
      }
      linha.appendChild(celulaNome);

      const celulaStatus = el('td');
      const status = String(setor.status).toUpperCase();
      celulaStatus.appendChild(
        badge(status === 'ATIVO' ? 'Ativo' : 'Pausado', classeStatusSetor(status))
      );
      linha.appendChild(celulaStatus);

      linha.appendChild(celula(setor.gerente ? setor.gerente.nome : '—', setor.gerente ? '' : 'texto-suave'));

      const celulaLider = el('td');
      if (setor.lider) {
        celulaLider.appendChild(el('span', { texto: setor.lider.nome }));
      } else {
        celulaLider.appendChild(badge('Sem Líder ativo', 'badge--vermelho'));
      }
      linha.appendChild(celulaLider);

      linha.appendChild(celula(`${setor.membros ? setor.membros.length : 0}`));

      const celulaAcoes = el('td');
      const acoes = el('div', { classe: 'acoes-tabela' });
      acoes.appendChild(botaoAcao('Membros', 'btn--secundario', () => abrirGestaoMembros(setor)));
      acoes.appendChild(botaoAcao('Editar', 'btn--contorno', () => abrirFormularioSetor(setor)));
      acoes.appendChild(
        botaoAcao(
          status === 'ATIVO' ? 'Pausar' : 'Reativar',
          status === 'ATIVO' ? 'btn--perigo' : 'btn--secundario',
          () => alterarStatusSetor(setor, status === 'ATIVO' ? 'PAUSADO' : 'ATIVO')
        )
      );
      celulaAcoes.appendChild(acoes);
      linha.appendChild(celulaAcoes);

      tbody.appendChild(linha);
    }

    tabela.appendChild(tbody);
    container.appendChild(tabela);
  }

  async function abrirFormularioSetor(setor) {
    const editando = Boolean(setor);
    const campos = [
      {
        nome: 'nome',
        rotulo: 'Nome do setor',
        valor: editando ? setor.nome : '',
        obrigatorio: true
      },
      {
        nome: 'descricao',
        rotulo: 'Descrição',
        tipo: 'textarea',
        valor: editando ? setor.descricao || '' : ''
      }
    ];
    if (editando) {
      campos.push({
        nome: 'status',
        rotulo: 'Status',
        tipo: 'select',
        opcoes: [
          { valor: 'ATIVO', texto: 'Ativo' },
          { valor: 'PAUSADO', texto: 'Pausado (bloqueia lançamentos)' }
        ],
        valor: editando && setor.status ? setor.status : 'ATIVO'
      });
    }

    const valores = await abrirModalFormulario(
      editando ? `Editar setor ${setor.nome}` : 'Novo setor',
      campos,
      { textoBotao: editando ? 'Salvar setor' : 'Criar setor' }
    );
    if (!valores) return;

    try {
      if (editando) {
        await API.put(`/setores/${setor.id}`, {
          nome: valores.nome,
          descricao: valores.descricao,
          status: valores.status
        });
        toast('Setor atualizado.', 'sucesso');
      } else {
        await API.post('/setores', {
          nome: valores.nome,
          descricao: valores.descricao
        });
        toast('Setor criado.', 'sucesso');
      }
      await carregarSetores();
      await carregarEstatisticas();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function alterarStatusSetor(setor, status) {
    const pausando = status === 'PAUSADO';
    const confirmado = await confirmar(
      pausando
        ? `Pausar o setor ${setor.nome}? Todos os lançamentos do setor serão bloqueados.`
        : `Reativar o setor ${setor.nome}?`,
      { titulo: pausando ? 'Pausar setor' : 'Reativar setor', textoBotao: 'Confirmar' }
    );
    if (!confirmado) return;

    try {
      const resposta = await API.patch(`/setores/${setor.id}/status`, { status });
      toast(resposta.mensagem, 'sucesso');
      await carregarSetores();
      await carregarEstatisticas();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  function abrirGestaoMembros(setor) {
    return new Promise((resolver) => {
      const fundo = el('div', {
        classe: 'modal-fundo',
        attrs: { role: 'dialog', 'aria-modal': 'true' }
      });
      const caixa = el('div', { classe: 'modal modal--largo' });
      caixa.appendChild(el('h3', { texto: `Membros de ${setor.nome}` }));

      const resumo = el('p', { classe: 'card__subtitulo' });
      resumo.textContent = [
        setor.gerente ? `Gerente: ${setor.gerente.nome}` : 'Sem Gerente ativo',
        setor.lider ? `Líder: ${setor.lider.nome}` : 'Sem Líder ativo'
      ].join(' · ');
      caixa.appendChild(resumo);

      const lista = el('div', { classe: 'lista-time mt-1' });
      const membros = setor.membros || [];

      if (membros.length === 0) {
        lista.appendChild(el('div', { classe: 'vazio', texto: 'Nenhum membro ativo.' }));
      }

      for (const membro of membros) {
        const item = el('div', { classe: 'membro' });
        item.appendChild(el('span', { classe: 'membro__avatar', texto: iniciais(membro.nome) }));

        const info = el('div', { classe: 'membro__info' });
        info.appendChild(el('div', { classe: 'membro__nome', texto: membro.nome }));
        info.appendChild(
          el('div', {
            classe: 'membro__cargo',
            texto: [membro.cargo, rotuloPapelSetor(membro.papel_no_setor)]
              .filter(Boolean)
              .join(' · ')
          })
        );
        const tags = el('div', { classe: 'membro__tags' });
        tags.appendChild(
          badge(
            rotuloPapelSetor(membro.papel_no_setor),
            membro.papel_no_setor === 'GERENTE'
              ? 'badge--verde'
              : membro.papel_no_setor === 'LIDER'
                ? 'badge--azul'
                : 'badge--cinza'
          )
        );
        info.appendChild(tags);
        item.appendChild(info);

        const acoesMembro = el('div', { classe: 'acoes' });
        acoesMembro.appendChild(
          botaoAcao('Editar', 'btn--contorno', () =>
            editarMembro(setor, membro, fechar)
          )
        );
        acoesMembro.appendChild(
          botaoAcao('Remover', 'btn--perigo', () =>
            removerMembro(setor, membro, fechar)
          )
        );
        item.appendChild(acoesMembro);
        lista.appendChild(item);
      }

      caixa.appendChild(lista);

      const formAdd = el('form', { classe: 'modal__formulario' });
      formAdd.appendChild(el('h4', { texto: 'Adicionar membro' }));

      // Busca (autocomplete): nome ou CPF entre TODOS os ativos,
      // sem filtrar por tipo/papel/setor (só o servidor filtra).
      let usuarioSelecionadoId = null;
      let timerBuscaMembro = null;
      let sequenciaBuscaMembro = 0;
      const grupoUsuario = el('div', { classe: 'campo-modal' });
      grupoUsuario.appendChild(
        el('label', { texto: 'Buscar usuário (nome ou CPF)', attrs: { for: 'membro-busca' } })
      );
      const campoBusca = el('input', {
        classe: 'form-input',
        attrs: {
          id: 'membro-busca',
          type: 'search',
          placeholder: 'Digite nome ou CPF...',
          autocomplete: 'off'
        }
      });
      grupoUsuario.appendChild(campoBusca);

      const listaBusca = el('div', { classe: 'busca-resultados' });
      grupoUsuario.appendChild(listaBusca);

      const selecionadoInfo = el('span', {
        classe: 'form-ajuda',
        texto: 'Nenhum usuário selecionado.'
      });
      grupoUsuario.appendChild(selecionadoInfo);
      formAdd.appendChild(grupoUsuario);

      function selecionarUsuarioBusca(usuario) {
        usuarioSelecionadoId = usuario.id;
        sequenciaBuscaMembro += 1;
        clearTimeout(timerBuscaMembro);
        campoBusca.value = usuario.nome;
        limpar(listaBusca);
        const setoresAtuais = (usuario.vinculos || [])
          .map((vinculo) => vinculo.setor_nome)
          .join(', ');
        selecionadoInfo.textContent =
          `${usuario.nome} — CPF ${formatarCpf(usuario.cpf)}` +
          (setoresAtuais ? ` · já em: ${setoresAtuais}` : ' · sem setor');
        campoBusca.focus();
      }

      campoBusca.addEventListener('input', () => {
        // Trocar o texto limpa a seleção: só vale o usuário clicado.
        usuarioSelecionadoId = null;
        selecionadoInfo.textContent = 'Nenhum usuário selecionado.';
        const termo = campoBusca.value.trim();
        clearTimeout(timerBuscaMembro);
        sequenciaBuscaMembro += 1;
        if (termo.length < 2) {
          // Campo vazio/curto: não lista ninguém.
          limpar(listaBusca);
          return;
        }
        const minhaSequencia = sequenciaBuscaMembro;
        timerBuscaMembro = setTimeout(async () => {
          try {
            const dados = await API.get(`/usuarios/busca?q=${encodeURIComponent(termo)}`);
            // Ignora respostas antigas que chegam fora de ordem.
            if (minhaSequencia !== sequenciaBuscaMembro) return;
            limpar(listaBusca);
            if (!dados.usuarios || dados.usuarios.length === 0) {
              listaBusca.appendChild(
                el('span', { classe: 'busca-resultados__vazio', texto: 'Nenhum usuário encontrado' })
              );
              return;
            }
            for (const usuario of dados.usuarios) {
              const vinculoAtual = (usuario.vinculos || [])[0];
              const setorAtual = vinculoAtual ? vinculoAtual.setor_nome : 'sem setor';
              listaBusca.appendChild(
                el('button', {
                  classe: 'busca-resultado-item',
                  texto: `${usuario.nome} — ${formatarCpf(usuario.cpf)} — ${setorAtual}`,
                  attrs: { type: 'button' },
                  aoClicar: () => selecionarUsuarioBusca(usuario)
                })
              );
            }
          } catch (erro) {
            if (minhaSequencia === sequenciaBuscaMembro) toast(erro.message, 'erro');
          }
        }, 300);
      });

      const grupoCargo = el('div', { classe: 'campo-modal' });
      grupoCargo.appendChild(el('label', { texto: 'Cargo neste setor', attrs: { for: 'membro-cargo' } }));
      const campoCargo = el('input', {
        classe: 'form-input',
        attrs: { id: 'membro-cargo', type: 'text', placeholder: 'Ex.: Auxiliar de Fomento' }
      });
      grupoCargo.appendChild(campoCargo);
      formAdd.appendChild(grupoCargo);

      const grupoPapel = el('div', { classe: 'campo-modal' });
      grupoPapel.appendChild(el('label', { texto: 'Papel no setor', attrs: { for: 'membro-papel' } }));
      const selectPapel = el('select', { attrs: { id: 'membro-papel' } });
      for (const papel of PAPEIS_SETOR) {
        selectPapel.appendChild(
          el('option', { texto: rotuloPapelSetor(papel), attrs: { value: papel } })
        );
      }
      grupoPapel.appendChild(selectPapel);
      grupoPapel.appendChild(
        el('span', {
          classe: 'form-ajuda',
          texto: 'Só pode existir um Líder ativo por setor. O tipo do usuário é ajustado ao papel.'
        })
      );
      formAdd.appendChild(grupoPapel);

      const acoesAdd = el('div', { classe: 'acoes' });
      const botaoAdicionar = el('button', {
        classe: 'btn btn--secundario',
        texto: 'Adicionar ao setor',
        attrs: { type: 'submit' }
      });
      acoesAdd.appendChild(botaoAdicionar);
      formAdd.appendChild(acoesAdd);

      formAdd.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        const papel = selectPapel.value;
        const cargo = campoCargo.value.trim();
        if (!usuarioSelecionadoId) {
          toast('Busque e selecione o usuário.', 'erro');
          return;
        }
        if (!cargo) {
          toast('Informe o cargo neste setor.', 'erro');
          campoCargo.focus();
          return;
        }

        const corpo = {
          usuario_id: Number(usuarioSelecionadoId),
          cargo,
          papel_no_setor: papel
        };

        Comum.definirCarregandoBotao(botaoAdicionar, true, 'Adicionar ao setor');
        try {
          await API.post(`/setores/${setor.id}/membros`, corpo);
          toast('Membro vinculado ao setor.', 'sucesso');
          await recarregarSetorDepoisDeMembros(setor.id, fechar);
        } catch (erro) {
          const detalhes = erro.dados && erro.dados.detalhes;
          if (detalhes && detalhes.codigo === 'JA_EM_OUTRO_SETOR') {
            const nomeSetor =
              detalhes.setores && detalhes.setores[0] ? detalhes.setores[0].nome : '';
            const confirmado = await confirmar(
              `Já está no setor ${nomeSetor}. Adicionar mesmo assim?`,
              { titulo: 'Usuário já está em outro setor', textoBotao: 'Adicionar mesmo assim' }
            );
            if (!confirmado) {
              Comum.definirCarregandoBotao(botaoAdicionar, false, 'Adicionar ao setor');
              return;
            }
            try {
              await API.post(`/setores/${setor.id}/membros`, {
                ...corpo,
                confirmar_outro_setor: true
              });
              toast('Membro vinculado ao setor.', 'sucesso');
              await recarregarSetorDepoisDeMembros(setor.id, fechar);
              return;
            } catch (erro2) {
              toast(erro2.message, 'erro');
            }
          } else {
            toast(erro.message, 'erro');
          }
          Comum.definirCarregandoBotao(botaoAdicionar, false, 'Adicionar ao setor');
        }
      });

      caixa.appendChild(formAdd);

      const acoes = el('div', { classe: 'modal__acoes' });
      const fecharBtn = el('button', {
        classe: 'btn btn--contorno',
        texto: 'Fechar',
        attrs: { type: 'button' }
      });
      acoes.appendChild(fecharBtn);
      caixa.appendChild(acoes);

      function fechar() {
        fundo.remove();
        document.removeEventListener('keydown', aoTeclar);
        resolver();
      }

      function aoTeclar(evento) {
        if (evento.key === 'Escape') fechar();
      }

      fecharBtn.addEventListener('click', fechar);
      fundo.addEventListener('pointerdown', (evento) => {
        if (evento.target === fundo) fechar();
      });
      document.addEventListener('keydown', aoTeclar);

      fundo.appendChild(caixa);
      document.body.appendChild(fundo);
    });
  }

  async function recarregarSetorDepoisDeMembros(setorId, fecharModal) {
    fecharModal();
    await carregarSetores();
    await recarregarUsuarios();
    const atualizado = setores.find((setor) => Number(setor.id) === Number(setorId));
    if (atualizado) abrirGestaoMembros(atualizado);
  }

  async function editarMembro(setor, membro, fecharModal) {
    const valores = await abrirModalFormulario(
      `Editar vínculo de ${membro.nome}`,
      [
        {
          nome: 'cargo',
          rotulo: 'Cargo neste setor',
          valor: membro.cargo || '',
          obrigatorio: true
        },
        {
          nome: 'papel_no_setor',
          rotulo: 'Papel no setor',
          tipo: 'select',
          opcoes: PAPEIS_SETOR.map((papel) => ({
            valor: papel,
            texto: rotuloPapelSetor(papel)
          })),
          valor: membro.papel_no_setor,
          ajuda: 'Só pode existir um Líder ativo por setor. A avaliação usa o papel atual do vínculo.'
        }
      ],
      { textoBotao: 'Salvar vínculo' }
    );
    if (!valores) return;

    try {
      await API.put(`/setores/${setor.id}/membros/${membro.id}`, {
        cargo: valores.cargo,
        papel_no_setor: valores.papel_no_setor
      });
      toast('Vínculo atualizado.', 'sucesso');
      await recarregarSetorDepoisDeMembros(setor.id, fecharModal);
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  }

  async function removerMembro(setor, membro, fecharModal) {
    const ehGestao = ['LIDER', 'GERENTE'].includes(membro.papel_no_setor);

    if (ehGestao) {
      const valores = await abrirModalFormulario(
        `Remover ${membro.nome} de ${setor.nome}`,
        [
          {
            nome: 'substituto_id',
            rotulo: 'Quem assume este vínculo?',
            tipo: 'select',
            opcoes: opcoesSubstituto(membro.id),
            valor: '',
            ajuda:
              membroPapelAjuda(membro.papel_no_setor)
          }
        ],
        { textoBotao: 'Remover e transferir' }
      );
      if (!valores) return;

      try {
        await API.del(`/setores/${setor.id}/membros/${membro.id}`, {
          substituto_id: valores.substituto_id ? Number(valores.substituto_id) : null
        });
        toast('Vínculo encerrado.', 'sucesso');
        await recarregarSetorDepoisDeMembros(setor.id, fecharModal);
      } catch (erro) {
        toast(erro.message, 'erro');
      }
      return;
    }

    const confirmado = await confirmar(
      `Remover ${membro.nome} do setor ${setor.nome}? O histórico é preservado.`,
      { titulo: 'Remover membro', textoBotao: 'Remover', perigo: true }
    );
    if (!confirmado) return;

    try {
      await API.del(`/setores/${setor.id}/membros/${membro.id}`);
      toast('Vínculo encerrado.', 'sucesso');
      await recarregarSetorDepoisDeMembros(setor.id, fecharModal);
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  }

  function membroPapelAjuda(papel) {
    return papel === 'LIDER'
      ? 'Sem substituto, o setor fica sem Líder ativo e os lançamentos são bloqueados.'
      : 'Sem substituto, o setor fica sem Gerente ativo (apenas lançamentos de Gerente são bloqueados).';
  }
  async function recarregarUsuarios() {
    await Promise.all([carregarUsuarios(), carregarPendentes(), carregarEstatisticas()]);
  }

  // -------------------------------------------------------------------
  // Inicialização
  // -------------------------------------------------------------------
  (async () => {
    const usuario = await Comum.iniciarPagina();
    if (!usuario) return;

    if (!Comum.resumo.eh_admin) {
      window.location.href = 'dashboard.html';
      return;
    }

    ehMaster = Boolean(Comum.resumo.eh_master);

    for (const elemento of document.querySelectorAll('.somente-master')) {
      elemento.hidden = !ehMaster;
    }

    // Abas
    for (const botao of document.querySelectorAll('.tab')) {
      botao.addEventListener('click', () => ativarTab(botao.dataset.tab));
    }
    for (const gatilho of document.querySelectorAll('[data-ir-tab]')) {
      gatilho.addEventListener('click', () => ativarTab(gatilho.dataset.irTab));
    }
    ativarTab('visao');

    // Filtros de usuários
    document.getElementById('filtro-busca').addEventListener('input', renderizarUsuarios);
    document.getElementById('filtro-status').addEventListener('change', renderizarUsuarios);
    document.getElementById('filtro-tipo').addEventListener('change', renderizarUsuarios);
    document.getElementById('filtro-setor').addEventListener('change', renderizarUsuarios);

    // Setores
    const botaoNovoSetor = document.getElementById('botao-novo-setor');
    if (botaoNovoSetor) {
      botaoNovoSetor.addEventListener('click', () => abrirFormularioSetor(null));
    }

    // Criar usuário
    document.getElementById('botao-novo-usuario').addEventListener('click', () => {
      const painel = document.getElementById('form-criar-wrap');
      painel.hidden = false;
      painel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById('novo-nome').focus();
    });
    document.getElementById('fechar-criar').addEventListener('click', () => {
      document.getElementById('form-criar-wrap').hidden = true;
    });

    // Motivos
    const botaoMotivo = document.getElementById('botao-novo-motivo');
    if (botaoMotivo) {
      botaoMotivo.addEventListener('click', () => abrirFormularioMotivo(null));
    }

    // Auditoria
    document.getElementById('busca-auditoria').addEventListener('input', () => {
      clearTimeout(timerAuditoria);
      timerAuditoria = setTimeout(carregarAuditoria, 350);
    });

    // Relatórios
    for (const id of ['rel-mensal-mes', 'rel-setor-mes', 'rel-funcionario-select', 'rel-setor-select']) {
      document.getElementById(id).addEventListener('change', atualizarLinksRelatorios);
    }

    try {
      const dadosOpcoes = await API.get('/auth/opcoes-cadastro');
      opcoes = dadosOpcoes;

      for (const tipo of tiposPermitidos()) {
        document.getElementById('filtro-tipo').appendChild(
          el('option', { texto: rotuloTipo(tipo), attrs: { value: tipo } })
        );
      }

      await carregarSetores();
      prepararFormularioCriacao();
      await carregarUsuarios();
      await Promise.all([
        carregarEstatisticas(),
        carregarPendentes(),
        carregarAuditoria(),
        carregarRelatorios(),
        carregarFechamentoInfo(),
        ehMaster ? carregarMotivos() : Promise.resolve()
      ]);
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  })();
})();
