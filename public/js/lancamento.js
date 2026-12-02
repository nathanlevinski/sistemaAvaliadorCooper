// =====================================================================
// public/js/lancamento.js
// Wizard de lançamento em 3 toques:
//   1) funcionário  2) motivo  3) confirmar
// A permissão é SEMPRE revalidada no backend (regra de ouro).
// =====================================================================

(function () {
  const buscaFuncionario = document.getElementById('busca-funcionario');
  const listaFuncionarios = document.getElementById('lista-funcionarios');
  const listaMotivos = document.getElementById('lista-motivos');
  const subtituloAvaliaveis = document.getElementById('subtitulo-avaliaveis');
  const subtituloMotivos = document.getElementById('subtitulo-motivos');
  const aviso = document.getElementById('aviso-lancamento');
  const campoData = document.getElementById('data-evento');
  const campoObservacao = document.getElementById('observacao');
  const botaoConfirmar = document.getElementById('botao-confirmar');

  const botaoLancarOutro = document.getElementById('lancar-outro');
  const botaoVoltar1 = document.getElementById('voltar-1');
  const botaoVoltar2 = document.getElementById('voltar-2');

  let funcionarios = [];
  let motivos = [];
  let filtroMotivo = 'TODOS';
  let funcionarioSelecionado = null;
  let motivoSelecionado = null;
  let enviando = false;

  function hoje() {
    const agora = new Date();
    return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  }

  function irParaPasso(passo) {
    for (let numero = 1; numero <= 4; numero += 1) {
      document.getElementById(`passo-${numero}`).hidden = numero !== passo;
    }
    for (let numero = 1; numero <= 3; numero += 1) {
      const indicador = document.getElementById(`indicador-${numero}`);
      indicador.classList.toggle('ativo', numero === passo);
      indicador.classList.toggle('concluido', passo > numero);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function limparAviso() {
    limpar(aviso);
  }

  function avisar(mensagem, tipo = 'erro') {
    mostrarAviso(aviso, mensagem, tipo);
    aviso.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // -------------------------------------------------------------------
  // Etapa 1: funcionários
  // -------------------------------------------------------------------
  function funcionariosFiltrados() {
    const termo = buscaFuncionario.value.trim().toLowerCase();
    if (!termo) return funcionarios;
    return funcionarios.filter((pessoa) => {
      return (
        pessoa.nome.toLowerCase().includes(termo) ||
        (pessoa.setor || '').toLowerCase().includes(termo) ||
        (pessoa.cargo || '').toLowerCase().includes(termo)
      );
    });
  }

  function renderizarFuncionarios() {
    limpar(listaFuncionarios);
    const visiveis = funcionariosFiltrados();

    if (visiveis.length === 0) {
      listaFuncionarios.appendChild(
        el('div', {
          classe: 'vazio',
          texto:
            funcionarios.length === 0
              ? 'Você não possui pessoas abaixo de você na cadeia hierárquica. Se isso estiver errado, procure o RH.'
              : 'Nenhuma pessoa encontrada para esta busca.'
        })
      );
      return;
    }

    for (const pessoa of visiveis) {
      const botao = el('button', {
        classe: 'opcao-funcionario',
        attrs: { type: 'button' }
      });

      botao.appendChild(el('span', { classe: 'opcao-funcionario__avatar', texto: iniciais(pessoa.nome) }));

      const info = el('span', { classe: 'opcao-funcionario__info' });
      info.appendChild(el('span', { classe: 'opcao-funcionario__nome', texto: pessoa.nome }));
      info.appendChild(
        el('span', {
          classe: 'opcao-funcionario__cargo',
          texto: [pessoa.cargo, pessoa.setor].filter(Boolean).join(' · ')
        })
      );
      botao.appendChild(info);

      botao.appendChild(
        el('span', {
          classe: 'opcao-funcionario__nivel',
          texto:
            pessoa.nivel === 1
              ? 'Direto'
              : pessoa.nivel
                ? `Indireto (nível ${pessoa.nivel})`
                : rotuloTipo(pessoa.tipo_usuario)
        })
      );

      botao.addEventListener('click', () => {
        funcionarioSelecionado = pessoa;
        motivoSelecionado = null;
        limparAviso();
        renderizarMotivos();
        irParaPasso(2);
      });

      listaFuncionarios.appendChild(botao);
    }
  }

  // -------------------------------------------------------------------
  // Etapa 2: motivos
  // -------------------------------------------------------------------
  function renderizarMotivos() {
    limpar(listaMotivos);
    subtituloMotivos.textContent = funcionarioSelecionado
      ? `Para ${funcionarioSelecionado.nome}`
      : '';

    const grupos = [
      { tipo: 'DESCONTO', titulo: 'Descontos' },
      { tipo: 'BONUS', titulo: 'Bônus' }
    ];

    for (const grupo of grupos) {
      if (filtroMotivo !== 'TODOS' && filtroMotivo !== grupo.tipo) continue;

      const itens = motivos.filter((motivo) => motivo.tipo === grupo.tipo);
      if (itens.length === 0) continue;

      listaMotivos.appendChild(el('div', { classe: 'grupo-titulo', texto: grupo.titulo }));

      for (const motivo of itens) {
        const botao = el('button', {
          classe: 'opcao-motivo',
          attrs: { type: 'button' }
        });
        botao.dataset.motivoId = motivo.id;

        const texto = el('span', { classe: 'opcao-motivo__texto' });
        texto.appendChild(
          el('span', { classe: 'opcao-motivo__descricao', texto: motivo.descricao })
        );
        if (motivo.grupo_limite && motivo.limite_mensal) {
          texto.appendChild(
            el('span', {
              classe: 'opcao-motivo__grupo',
              texto: `Limite do grupo: ${motivo.limite_mensal} pts/mês`
            })
          );
        }
        botao.appendChild(texto);

        botao.appendChild(
          el('span', {
            classe: `opcao-motivo__pontos ${motivo.pontos > 0 ? 'positivo' : 'negativo'}`,
            texto: formatarPontos(motivo.pontos)
          })
        );

        botao.addEventListener('click', () => {
          motivoSelecionado = motivo;
          const anterior = listaMotivos.querySelector('.selecionado');
          if (anterior) anterior.classList.remove('selecionado');
          botao.classList.add('selecionado');
          preencherResumo();
          irParaPasso(3);
          verificarMesFechado();
        });

        listaMotivos.appendChild(botao);
      }
    }
  }

  // -------------------------------------------------------------------
  // Etapa 3: confirmação
  // -------------------------------------------------------------------
  function preencherResumo() {
    document.getElementById('resumo-funcionario').textContent = funcionarioSelecionado
      ? funcionarioSelecionado.nome
      : '—';
    document.getElementById('resumo-setor').textContent = funcionarioSelecionado
      ? [funcionarioSelecionado.cargo, funcionarioSelecionado.setor].filter(Boolean).join(' · ')
      : '—';
    document.getElementById('resumo-motivo').textContent = motivoSelecionado
      ? motivoSelecionado.descricao
      : '—';

    const pontos = document.getElementById('resumo-pontos');
    pontos.textContent = motivoSelecionado ? formatarPontos(motivoSelecionado.pontos) : '0';
    pontos.className = motivoSelecionado && motivoSelecionado.pontos > 0 ? 'positivo' : 'negativo';
  }

  async function verificarMesFechado() {
    if (!campoData.value) return;
    const mes = campoData.value.slice(0, 7);
    try {
      const dados = await API.get(`/fechamentos/${mes}/status`);
      if (dados.status === 'FECHADO') {
        avisar(
          `O mês ${nomeMes(mes)} está fechado. Escolha outra data ou peça a reabertura ao Admin Master.`,
          'alerta'
        );
        botaoConfirmar.disabled = true;
      } else {
        limparAviso();
        botaoConfirmar.disabled = false;
      }
    } catch (erro) {
      // Não bloqueia o lançamento por falha na consulta; o backend valida de novo.
    }
  }

  // -------------------------------------------------------------------
  // Ações
  // -------------------------------------------------------------------
  buscaFuncionario.addEventListener('input', renderizarFuncionarios);

  for (const botaoFiltro of document.querySelectorAll('.filtro-motivo')) {
    botaoFiltro.addEventListener('click', () => {
      filtroMotivo = botaoFiltro.dataset.filtro;
      for (const outro of document.querySelectorAll('.filtro-motivo')) {
        outro.classList.toggle('ativo', outro === botaoFiltro);
      }
      renderizarMotivos();
    });
  }

  botaoVoltar1.addEventListener('click', () => irParaPasso(1));
  botaoVoltar2.addEventListener('click', () => irParaPasso(2));

  campoData.max = hoje();
  campoData.addEventListener('change', verificarMesFechado);

  botaoConfirmar.addEventListener('click', async () => {
    if (enviando) return;
    limparAviso();

    if (!funcionarioSelecionado || !motivoSelecionado) {
      avisar('Selecione o funcionário e o motivo.');
      return;
    }
    if (!campoData.value) {
      avisar('Informe a data do evento.');
      return;
    }

    enviando = true;
    Comum.definirCarregandoBotao(botaoConfirmar, true);
    try {
      const resposta = await API.post('/pontos/lancamentos', {
        avaliado_id: funcionarioSelecionado.id,
        motivo_id: motivoSelecionado.id,
        data_evento: campoData.value,
        observacao: campoObservacao.value.trim() || null
      });

      document.getElementById('resultado-texto').textContent = resposta.mensagem;
      document.getElementById('resultado-pontos').textContent = resposta.resumo.pontuacao_final;
      irParaPasso(4);
      toast('Evento lançado com sucesso.', 'sucesso');
    } catch (erro) {
      avisar(erro.message);
      Comum.definirCarregandoBotao(botaoConfirmar, false, 'Confirmar lançamento');
    } finally {
      enviando = false;
    }
  });

  botaoLancarOutro.addEventListener('click', () => {
    funcionarioSelecionado = null;
    motivoSelecionado = null;
    filtroMotivo = 'TODOS';
    buscaFuncionario.value = '';
    campoObservacao.value = '';
    campoData.value = hoje();
    limparAviso();
    botaoConfirmar.disabled = false;
    for (const outro of document.querySelectorAll('.filtro-motivo')) {
      outro.classList.toggle('ativo', outro.dataset.filtro === 'TODOS');
    }
    renderizarFuncionarios();
    irParaPasso(1);
  });

  // -------------------------------------------------------------------
  // Inicialização
  // -------------------------------------------------------------------
  (async () => {
    const usuario = await Comum.iniciarPagina();
    if (!usuario) return;

    campoData.value = hoje();

    try {
      const [dadosAvaliaveis, dadosMotivos] = await Promise.all([
        API.get('/usuarios/avaliaveis'),
        API.get('/pontos/motivos')
      ]);

      funcionarios = dadosAvaliaveis.avaliaveis;
      motivos = dadosMotivos.motivos.filter((motivo) => Number(motivo.ativo) === 1);

      subtituloAvaliaveis.textContent =
        funcionarios.length > 0
          ? `${funcionarios.length} pessoa(s) disponível(is) para avaliação`
          : 'Nenhuma pessoa disponível';

      buscaFuncionario.disabled = funcionarios.length === 0;
      renderizarFuncionarios();
      renderizarMotivos();
    } catch (erro) {
      avisar(erro.message);
      listaFuncionarios.textContent = '';
      listaFuncionarios.appendChild(el('div', { classe: 'vazio', texto: erro.message }));
    }
  })();
})();
