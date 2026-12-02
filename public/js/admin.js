// =====================================================================
// public/js/admin.js
// Painel administrativo: cadastros, usuários, motivos, auditoria,
// relatórios e situação do fechamento.
// =====================================================================

(function () {
  const TIPOS_AVALIADOR = ['ENCARREGADO', 'LIDER', 'SUPERVISOR', 'GERENTE', 'DIRETOR'];
  const CLASSES_STATUS = {
    PENDENTE: 'badge--laranja',
    APROVADO: 'badge--verde',
    REPROVADO: 'badge--vermelho',
    INATIVO: 'badge--cinza'
  };

  let usuarios = [];
  let motivos = [];
  let usuariosVisiveis = [];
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

  function tiposPermitidos() {
    if (ehMaster) return [...opcoes.tipos_usuario, ...opcoes.tipos_admin];
    return opcoes.tipos_usuario;
  }

  function opcoesSuperiores(excetoId) {
    return usuarios
      .filter(
        (usuario) =>
          usuario.status === 'APROVADO' &&
          usuario.tipo_usuario !== 'COLABORADOR' &&
          Number(usuario.id) !== Number(excetoId)
      )
      .map((usuario) => ({
        valor: usuario.id,
        texto: `${usuario.nome} — ${rotuloTipo(usuario.tipo_usuario)}`
      }));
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

        referencias[campo.nome] = input;
        grupo.appendChild(input);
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
      fundo.addEventListener('click', (evento) => {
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
      dados.appendChild(el('span', { texto: `Setor: ${usuario.setor || '—'}` }));
      dados.appendChild(el('span', { texto: `Cargo: ${usuario.cargo || '—'}` }));
      dados.appendChild(
        el('span', { texto: `Superior: ${usuario.superior_nome || '—'}` })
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

    return usuarios.filter((usuario) => {
      if (status && usuario.status !== status) return false;
      if (tipo && usuario.tipo_usuario !== tipo) return false;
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
    for (const titulo of ['Nome / CPF', 'Tipo', 'Setor', 'Superior', 'Status', 'Ações']) {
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

      linha.appendChild(celula(usuario.setor || '—'));
      linha.appendChild(celula(usuario.superior_nome || '—'));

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

  async function alterarStatusUsuario(usuario, status) {
    const rotulo = status === 'INATIVO' ? 'desativar' : 'reativar';
    const confirmado = await confirmar(`Deseja ${rotulo} o usuário ${usuario.nome}?`, {
      titulo: 'Confirmar',
      textoBotao: 'Confirmar'
    });
    if (!confirmado) return;

    try {
      await API.patch(`/usuarios/${usuario.id}/status`, { status });
      toast('Status atualizado.', 'sucesso');
      await recarregarUsuarios();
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

    try {
      await API.del(`/usuarios/${usuario.id}`);
      toast('Usuário excluído (histórico preservado).', 'sucesso');
      await recarregarUsuarios();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function abrirEdicaoUsuario(usuario) {
    const valores = await abrirModalFormulario(
      `Editar ${usuario.nome}`,
      [
        { nome: 'nome', rotulo: 'Nome completo', valor: usuario.nome, obrigatorio: true },
        { nome: 'telefone', rotulo: 'Telefone', valor: usuario.telefone || '' },
        { nome: 'setor', rotulo: 'Setor', tipo: 'select', opcoes: ['', ...opcoes.setores], valor: usuario.setor || '' },
        { nome: 'cargo', rotulo: 'Cargo', valor: usuario.cargo || '' },
        {
          nome: 'tipo_usuario',
          rotulo: 'Tipo de usuário',
          tipo: 'select',
          opcoes: tiposPermitidos(),
          valor: usuario.tipo_usuario
        },
        {
          nome: 'superior_imediato_id',
          rotulo: 'Superior imediato',
          tipo: 'select',
          opcoes: [{ valor: '', texto: 'Sem superior' }, ...opcoesSuperiores(usuario.id)],
          valor: usuario.superior_imediato_id || ''
        },
        { nome: 'data_admissao', rotulo: 'Data de admissão', tipo: 'date', valor: usuario.data_admissao || '' },
        {
          nome: 'motivo',
          rotulo: 'Motivo da alteração',
          ajuda: 'Registrado no histórico de carreira quando houver mudança de tipo ou superior.'
        },
        {
          nome: 'nova_senha',
          rotulo: 'Nova senha (opcional)',
          tipo: 'password',
          ajuda: 'Deixe em branco para manter a senha atual.'
        }
      ],
      { textoBotao: 'Salvar alterações' }
    );

    if (!valores) return;

    if (valores.nova_senha && valores.nova_senha.length < 6) {
      toast('A nova senha deve ter no mínimo 6 caracteres.', 'erro');
      return;
    }

    limparAviso();
    try {
      await API.put(`/usuarios/${usuario.id}`, {
        nome: valores.nome,
        telefone: valores.telefone,
        setor: valores.setor || null,
        cargo: valores.cargo,
        superior_imediato_id: valores.superior_imediato_id
          ? Number(valores.superior_imediato_id)
          : null,
        data_admissao: valores.data_admissao || null,
        motivo: valores.motivo || undefined
      });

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
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  // -------------------------------------------------------------------
  // Criação de usuário
  // -------------------------------------------------------------------
  function preencherSelectsCriacao() {
    const selectSetor = document.getElementById('novo-setor');
    const selectTipo = document.getElementById('novo-tipo');
    const selectSuperior = document.getElementById('novo-superior');
    if (!selectSetor || !selectTipo || !selectSuperior) return;

    limpar(selectSetor);
    selectSetor.appendChild(el('option', { texto: 'Selecione...', attrs: { value: '' } }));
    for (const setor of opcoes.setores) {
      selectSetor.appendChild(el('option', { texto: setor, attrs: { value: setor } }));
    }

    limpar(selectTipo);
    selectTipo.appendChild(el('option', { texto: 'Selecione...', attrs: { value: '' } }));
    for (const tipo of tiposPermitidos()) {
      selectTipo.appendChild(el('option', { texto: rotuloTipo(tipo), attrs: { value: tipo } }));
    }

    limpar(selectSuperior);
    selectSuperior.appendChild(el('option', { texto: 'Sem superior', attrs: { value: '' } }));
    for (const opcao of opcoesSuperiores(null)) {
      selectSuperior.appendChild(
        el('option', { texto: opcao.texto, attrs: { value: opcao.valor } })
      );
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

    form.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      limparAviso();

      const nome = document.getElementById('novo-nome').value.trim();
      const cpf = campoCpf.value.replace(/\D/g, '');
      const telefone = campoTelefone.value.trim();
      const setor = document.getElementById('novo-setor').value;
      const cargo = document.getElementById('novo-cargo').value.trim();
      const tipo = document.getElementById('novo-tipo').value;
      const superiorId = document.getElementById('novo-superior').value;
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
          setor: setor || null,
          cargo: cargo || null,
          tipo_usuario: tipo,
          superior_imediato_id: superiorId ? Number(superiorId) : null,
          data_admissao: admissao || null,
          senha
        });

        toast('Usuário criado com sucesso.', 'sucesso');
        form.reset();
        document.getElementById('form-criar-wrap').hidden = true;
        await recarregarUsuarios();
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
    document.getElementById('rel-time-mes').value = mesAtual();
    document.getElementById('rel-time-mes').max = mesAtual();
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

      const selectLider = document.getElementById('rel-lider-select');
      limpar(selectLider);
      selectLider.appendChild(el('option', { texto: 'Selecione...', attrs: { value: '' } }));
      for (const usuario of usuariosVisiveis) {
        if (!TIPOS_AVALIADOR.includes(usuario.tipo_usuario)) continue;
        selectLider.appendChild(
          el('option', {
            texto: `${usuario.nome} — ${rotuloTipo(usuario.tipo_usuario)}`,
            attrs: { value: usuario.id }
          })
        );
      }

      atualizarLinksRelatorios();
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  }

  function atualizarLinksRelatorios() {
    const mesMensal = document.getElementById('rel-mensal-mes').value || mesAtual();
    const mesTime = document.getElementById('rel-time-mes').value || mesAtual();
    const funcionarioId = document.getElementById('rel-funcionario-select').value;
    const liderId = document.getElementById('rel-lider-select').value;

    document.getElementById('link-mensal').href =
      `/api/admin/relatorios/mensal.csv?mes=${encodeURIComponent(mesMensal)}`;

    document.getElementById('link-funcionario').href = funcionarioId
      ? `/api/admin/relatorios/funcionario.csv?usuario_id=${encodeURIComponent(funcionarioId)}`
      : '#';

    document.getElementById('link-time').href = liderId
      ? `/api/admin/relatorios/time.csv?mes=${encodeURIComponent(mesTime)}&lider_id=${encodeURIComponent(liderId)}`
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
  // Recarregar dados dependentes
  // -------------------------------------------------------------------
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
    for (const id of ['rel-mensal-mes', 'rel-time-mes', 'rel-funcionario-select', 'rel-lider-select']) {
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
