// =====================================================================
// public/js/dashboard.js
// Painel pessoal: pontos, posição, extrato e pódios.
// =====================================================================

(function () {
  const campoMes = document.getElementById('mes-dashboard');
  const avisoMes = document.getElementById('aviso-mes');
  const botaoLancar = document.getElementById('acao-lancar');
  const cardTime = document.getElementById('card-time');
  const podioGeral = document.getElementById('podio-geral');
  const podioTime = document.getElementById('podio-time');
  const extratoContainer = document.getElementById('extrato-dashboard');

  let usuario = null;

  function renderizarExtrato(lancamentos) {
    limpar(extratoContainer);

    if (!lancamentos || lancamentos.length === 0) {
      extratoContainer.appendChild(
        el('div', {
          classe: 'vazio',
          texto: 'Nenhum evento lançado neste mês. Sua pontuação permanece em 100.'
        })
      );
      return;
    }

    const lista = el('div', { classe: 'extrato' });

    for (const lancamento of lancamentos) {
      const texto = el('div', {
        classe: 'extrato__texto',
        filhos: [
          el('div', { classe: 'extrato__motivo', texto: lancamento.motivo_descricao }),
          el('div', {
            classe: 'extrato__meta',
            texto: `${formatarData(lancamento.data_evento)} · por ${lancamento.avaliador_nome}`
          }),
          lancamento.observacao
            ? el('div', { classe: 'extrato__obs', texto: lancamento.observacao })
            : null
        ]
      });

      const pontos = el('span', {
        classe: `extrato__pontos ${Number(lancamento.pontos) > 0 ? 'positivo' : 'negativo'}`,
        texto: formatarPontos(lancamento.pontos)
      });

      lista.appendChild(el('div', { classe: 'extrato__item', filhos: [texto, pontos] }));
    }

    extratoContainer.appendChild(lista);
  }

  function renderizar(dados) {
    document.getElementById('mes-referencia').textContent = nomeMes(dados.mes);
    document.getElementById('nome-usuario').textContent = dados.usuario.nome;

    const valor = document.getElementById('pontos-valor');
    valor.textContent = dados.pontos.pontuacao_final;
    valor.classList.remove('pontuacao__valor--alerta', 'pontuacao__valor--critico');
    if (dados.pontos.pontuacao_final < 50) valor.classList.add('pontuacao__valor--critico');
    else if (dados.pontos.pontuacao_final < 100) valor.classList.add('pontuacao__valor--alerta');

    const barra = document.getElementById('pontos-barra');
    barra.value = dados.pontos.pontuacao_final;
    barra.classList.remove('barra-pontos--bom', 'barra-pontos--critico');
    if (dados.pontos.pontuacao_final >= 100) barra.classList.add('barra-pontos--bom');
    else if (dados.pontos.pontuacao_final < 50) barra.classList.add('barra-pontos--critico');

    const status = document.getElementById('pontos-status');
    status.textContent = dados.fechado ? 'Mês fechado' : 'Mês em andamento';
    status.className = `badge ${dados.fechado ? 'badge--cinza' : 'badge--verde'}`;

    document.getElementById('pontos-descontos').textContent = `-${dados.pontos.total_descontos}`;
    document.getElementById('pontos-bonus').textContent = `+${dados.pontos.total_bonus}`;
    document.getElementById('pontos-faltas').textContent = dados.pontos.total_faltas;

    document.getElementById('posicao-geral').textContent = dados.posicao.geral
      ? `${dados.posicao.geral}º lugar`
      : '—';
    document.getElementById('posicao-time').textContent = dados.posicao.setor
      ? `${dados.posicao.setor}º lugar`
      : '—';
    document.getElementById('premio-usuario').textContent = dados.posicao.premio || '—';

    if (dados.fechado) {
      mostrarAviso(
        avisoMes,
        'Este mês está fechado. Os resultados foram publicados e não podem ser alterados sem reabertura formal.',
        'info'
      );
    } else if (dados.posicao && dados.posicao.premio) {
      limpar(avisoMes);
    } else {
      limpar(avisoMes);
    }

    renderizarPodio(podioGeral, dados.podio, {
      mostrarPremio: true,
      mensagemVazia: 'Ainda não há pontuação lançada neste mês.'
    });

    if (dados.meu_setor) {
      cardTime.hidden = false;
      document.getElementById('lider-time').textContent = dados.meu_setor.lider
        ? `Setor ${dados.meu_setor.nome} · Líder: ${dados.meu_setor.lider.nome}`
        : `Setor ${dados.meu_setor.nome} · sem Líder ativo`;
      renderizarPodio(podioTime, dados.meu_setor.podio, {
        mensagemVazia: 'Sem resultados no setor.'
      });
    } else {
      cardTime.hidden = true;
    }

    renderizarExtrato(dados.lancamentos);
  }

  async function carregar() {
    mostrarCarregando(extratoContainer, 'Carregando extrato...');
    try {
      const dados = await API.get(`/pontos/painel?mes=${encodeURIComponent(campoMes.value)}`);
      renderizar(dados);
    } catch (erro) {
      extratoContainer.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  (async () => {
    usuario = await Comum.iniciarPagina();
    if (!usuario) return;

    campoMes.value = mesAtual();
    campoMes.max = mesAtual();

    if (!Comum.resumo.eh_colaborador) {
      botaoLancar.hidden = false;
    }

    campoMes.addEventListener('change', carregar);
    await carregar();
  })();
})();
