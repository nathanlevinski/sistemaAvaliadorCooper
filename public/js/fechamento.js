// =====================================================================
// public/js/fechamento.js
// Fechamento mensal: prévia, publicação do resultado, premiação e
// reabertura formal (exclusiva do Admin Master).
// =====================================================================

(function () {
  const campoMes = document.getElementById('mes-fechamento');
  const aviso = document.getElementById('aviso-fechamento');
  const badgeSituacao = document.getElementById('badge-situacao');
  const subtituloSituacao = document.getElementById('subtitulo-situacao');

  const cardPreview = document.getElementById('card-preview');
  const cardPublicado = document.getElementById('card-publicado');
  const botaoFechar = document.getElementById('botao-fechar');
  const botaoReabrir = document.getElementById('botao-reabrir');

  let usuario = null;
  let ehMaster = false;
  let situacaoAtual = 'ABERTO';
  let historico = [];

  // -------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------
  function avisar(mensagem, tipo = 'erro') {
    mostrarAviso(aviso, mensagem, tipo);
    aviso.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function limparAviso() {
    limpar(aviso);
  }

  function mesSelecionado() {
    return campoMes.value || mesAtual();
  }

  function marcarFluxo(etapasConcluidas, etapaAtiva) {
    const mapa = ['etapa-calcular', 'etapa-revisar', 'etapa-publicar'];
    mapa.forEach((id, indice) => {
      const elemento = document.getElementById(id);
      elemento.classList.toggle('concluido', indice < etapasConcluidas);
      elemento.classList.toggle('ativo', indice === etapaAtiva);
    });
  }

  function mediaDe(itens) {
    if (!itens || itens.length === 0) return 0;
    const soma = itens.reduce((total, item) => total + Number(item.pontuacao_final), 0);
    return Number((soma / itens.length).toFixed(1));
  }

  // -------------------------------------------------------------------
  // Tabela de prévia
  // -------------------------------------------------------------------
  function montarTabelaPreview(itens) {
    const container = document.getElementById('preview-tabela');
    limpar(container);

    if (!itens || itens.length === 0) {
      container.appendChild(
        el('div', { classe: 'vazio', texto: 'Nenhum funcionário avaliável neste mês.' })
      );
      return;
    }

    const tabela = el('table', { classe: 'tabela' });
    const thead = el('thead');
    const linhaCabecalho = el('tr');
    for (const titulo of ['Pos.', 'Nome', 'Setor', 'Pontos', 'Descontos', 'Bônus', 'Faltas', 'Elegível']) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');
    for (const item of itens) {
      const linha = el('tr', {
        classe: item.posicao <= 3 ? 'linha-podio' : ''
      });

      linha.appendChild(celula(`${item.posicao}º`, 'posicao'));
      linha.appendChild(celula(item.nome, 'destaque'));
      linha.appendChild(celula(item.setor || '—'));
      linha.appendChild(celula(item.pontuacao_final));
      linha.appendChild(celula(`-${item.total_descontos}`, 'negativo'));
      linha.appendChild(celula(`+${item.total_bonus}`, 'positivo'));
      linha.appendChild(celula(item.total_faltas));

      const celulaElegivel = el('td');
      if (Number(item.advertido)) {
        celulaElegivel.appendChild(badge('Advertido', 'badge--vermelho'));
      } else if (item.posicao <= 3) {
        celulaElegivel.appendChild(badge('Top 3', 'badge--verde'));
      } else {
        celulaElegivel.appendChild(badge('Sim', 'badge--cinza'));
      }
      linha.appendChild(celulaElegivel);

      tbody.appendChild(linha);
    }
    tabela.appendChild(tbody);
    container.appendChild(tabela);
  }

  // -------------------------------------------------------------------
  // Tabela de resultado publicado + prêmios
  // -------------------------------------------------------------------
  function montarTabelaPublicado(resultados) {
    const container = document.getElementById('publicado-tabela');
    limpar(container);

    if (!resultados || resultados.length === 0) {
      container.appendChild(el('div', { classe: 'vazio', texto: 'Nenhum resultado publicado.' }));
      return;
    }

    const tabela = el('table', { classe: 'tabela' });
    const thead = el('thead');
    const linhaCabecalho = el('tr');
    for (const titulo of ['Pos.', 'Nome', 'Setor', 'Pontos', 'Descontos', 'Bônus', 'Faltas', 'Prêmio']) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');
    for (const item of resultados) {
      const posicao = Number(item.posicao_geral) || 0;
      const ehPodio = posicao >= 1 && posicao <= 3;
      const linha = el('tr', { classe: ehPodio ? 'linha-podio' : '' });

      linha.appendChild(celula(`${posicao}º`, 'posicao'));
      linha.appendChild(celula(item.nome, 'destaque'));
      linha.appendChild(celula(item.setor || '—'));
      linha.appendChild(celula(item.pontuacao_final));
      linha.appendChild(celula(`-${item.total_descontos}`, 'negativo'));
      linha.appendChild(celula(`+${item.total_bonus}`, 'positivo'));
      linha.appendChild(celula(item.total_faltas));

      const celulaPremio = el('td');
      if (ehPodio) {
        const campo = el('div', { classe: 'premio-campo' });
        const input = el('input', {
          classe: 'form-input',
          attrs: { type: 'text', maxlength: '120', placeholder: 'Ex.: Vale-compras R$ 100' }
        });
        input.value = item.premio || '';

        const salvar = el('button', {
          classe: 'btn btn--secundario btn--pequeno',
          texto: 'Salvar',
          attrs: { type: 'button' }
        });

        salvar.addEventListener('click', async () => {
          Comum.definirCarregandoBotao(salvar, true);
          try {
            await API.put(`/fechamentos/resultados/${item.id}/premio`, {
              premio: input.value.trim() || null
            });
            toast('Prêmio atualizado.', 'sucesso');
            await carregarPublicado(mesSelecionado());
          } catch (erro) {
            toast(erro.message, 'erro');
            avisar(erro.message);
            Comum.definirCarregandoBotao(salvar, false, 'Salvar');
          }
        });

        campo.appendChild(input);
        campo.appendChild(salvar);
        celulaPremio.appendChild(campo);
      } else {
        celulaPremio.textContent = '—';
      }

      linha.appendChild(celulaPremio);
      tbody.appendChild(linha);
    }
    tabela.appendChild(tbody);
    container.appendChild(tabela);
  }

  // -------------------------------------------------------------------
  // Carregar prévia (mês aberto)
  // -------------------------------------------------------------------
  async function carregarPreview(mes) {
    const containerPreview = document.getElementById('preview-tabela');
    mostrarCarregando(containerPreview, 'Calculando prévia...');

    try {
      const dados = await API.get(`/fechamentos/${encodeURIComponent(mes)}/preview`);

      document.getElementById('preview-total').textContent = dados.total_avaliados;
      document.getElementById('preview-elegiveis').textContent = dados.elegiveis_top3;
      document.getElementById('preview-media').textContent = mediaDe(dados.ranking);
      document.getElementById('subtitulo-preview').textContent =
        `Prévia de ${dados.descricao_mes}. Confira antes de publicar.`;

      renderizarPodio(document.getElementById('preview-podio'), dados.podio, {
        mensagemVazia: 'Nenhum funcionário avaliável neste mês.'
      });

      montarTabelaPreview(dados.ranking);
      botaoFechar.disabled = dados.total_avaliados === 0;
    } catch (erro) {
      containerPreview.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  // -------------------------------------------------------------------
  // Carregar resultado publicado (mês fechado)
  // -------------------------------------------------------------------
  async function carregarPublicado(mes) {
    const container = document.getElementById('publicado-tabela');
    mostrarCarregando(container, 'Carregando resultado publicado...');

    try {
      const dados = await API.get(`/fechamentos/${encodeURIComponent(mes)}/resultados`);
      const resultados = dados.resultados || [];

      const podio = resultados.filter(
        (item) => Number(item.posicao_geral) >= 1 && Number(item.posicao_geral) <= 3
      );

      document.getElementById('publicado-total').textContent = resultados.length;
      document.getElementById('publicado-media').textContent = mediaDe(resultados);
      document.getElementById('publicado-advertidos').textContent = resultados.filter(
        (item) => Number(item.advertido)
      ).length;
      document.getElementById('subtitulo-publicado').textContent = resultadoDescricao(mes);

      document.getElementById('titulo-publicado').textContent = 'Resultado publicado';
      renderizarPodio(document.getElementById('publicado-podio'), podio, {
        mostrarPremio: true,
        mensagemVazia: 'Nenhum resultado publicado.'
      });

      montarTabelaPublicado(resultados);
    } catch (erro) {
      container.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  function resultadoDescricao(mes) {
    const registro = historico.find((item) => item.mes_ano === mes);
    if (registro && registro.data_fechamento) {
      return `Fechado em ${formatarData(registro.data_fechamento)}${registro.fechado_por_nome ? ` por ${registro.fechado_por_nome}` : ''}.`;
    }
    return 'Ranking congelado do mês.';
  }

  // -------------------------------------------------------------------
  // Histórico de fechamentos
  // -------------------------------------------------------------------
  function montarHistorico() {
    const container = document.getElementById('tabela-historico');
    limpar(container);

    if (!historico || historico.length === 0) {
      container.appendChild(
        el('div', { classe: 'vazio', texto: 'Nenhum fechamento realizado até agora.' })
      );
      return;
    }

    const tabela = el('table', { classe: 'tabela' });
    const thead = el('thead');
    const linhaCabecalho = el('tr');
    for (const titulo of ['Mês', 'Status', 'Fechado por', 'Data', 'Reabertura']) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');
    for (const registro of historico) {
      const linha = el('tr');

      const celulaMes = el('td');
      celulaMes.appendChild(el('span', { classe: 'destaque', texto: nomeMes(registro.mes_ano) }));
      linha.appendChild(celulaMes);

      const celulaStatus = el('td');
      celulaStatus.appendChild(
        badge(
          registro.status,
          registro.status === 'FECHADO' ? 'badge--cinza' : 'badge--verde'
        )
      );
      linha.appendChild(celulaStatus);

      linha.appendChild(celula(registro.fechado_por_nome || '—'));
      linha.appendChild(celula(formatarData(registro.data_fechamento)));
      linha.appendChild(
        celula(
          registro.data_reabertura
            ? `${formatarData(registro.data_reabertura)} por ${registro.reaberto_por_nome || '—'}`
            : '—'
        )
      );

      tbody.appendChild(linha);
    }
    tabela.appendChild(tbody);
    container.appendChild(tabela);
  }

  // -------------------------------------------------------------------
  // Carregamento principal do mês selecionado
  // -------------------------------------------------------------------
  async function carregarSituacao(mes) {
    limparAviso();
    document.getElementById('subtitulo-situacao').textContent = `Mês de ${nomeMes(mes)}`;

    try {
      const dados = await API.get(`/fechamentos/${encodeURIComponent(mes)}/status`);
      situacaoAtual = dados.status;

      if (dados.status === 'FECHADO') {
        badgeSituacao.textContent = 'Mês fechado';
        badgeSituacao.className = 'badge badge--cinza';
        marcarFluxo(3, -1);
        cardPreview.hidden = true;
        cardPublicado.hidden = false;
        botaoReabrir.hidden = !ehMaster;
        await carregarPublicado(mes);
      } else {
        badgeSituacao.textContent = 'Mês em andamento';
        badgeSituacao.className = 'badge badge--verde';
        marcarFluxo(1, 1);
        cardPublicado.hidden = true;
        cardPreview.hidden = false;
        await carregarPreview(mes);
      }
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  async function carregarTudo() {
    try {
      const dados = await API.get('/fechamentos');
      historico = dados.fechamentos || [];
      montarHistorico();
      await carregarSituacao(mesSelecionado());
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  }

  // -------------------------------------------------------------------
  // Fechar mês
  // -------------------------------------------------------------------
  botaoFechar.addEventListener('click', async () => {
    const mes = mesSelecionado();
    const confirmado = await confirmar(
      `Fechar o mês de ${nomeMes(mes)}? Após o fechamento, novos lançamentos ficam bloqueados e o ranking é publicado.`,
      { titulo: 'Fechar mês', textoBotao: 'Fechar e publicar' }
    );
    if (!confirmado) return;

    limparAviso();
    Comum.definirCarregandoBotao(botaoFechar, true);
    try {
      const resposta = await API.post(`/fechamentos/${encodeURIComponent(mes)}/fechar`);
      toast(resposta.mensagem, 'sucesso');
      await carregarTudo();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
      Comum.definirCarregandoBotao(botaoFechar, false, 'Fechar mês');
    }
  });

  // -------------------------------------------------------------------
  // Reabrir mês (somente Admin Master)
  // -------------------------------------------------------------------
  botaoReabrir.addEventListener('click', async () => {
    const mes = mesSelecionado();
    const motivo = await solicitarTexto(
      `Reabrir ${nomeMes(mes)}`,
      'Motivo da reabertura (mínimo 5 caracteres)',
      { textoBotao: 'Reabrir mês' }
    );
    if (motivo === null) return;

    if (!motivo || motivo.length < 5) {
      toast('Informe um motivo com pelo menos 5 caracteres.', 'erro');
      return;
    }

    const confirmado = await confirmar(
      `Reabrir ${nomeMes(mes)}? O mês volta para "em andamento" e novos lançamentos serão liberados. A ação fica registrada na auditoria.`,
      { titulo: 'Confirmar reabertura', textoBotao: 'Reabrir', perigo: true }
    );
    if (!confirmado) return;

    limparAviso();
    try {
      const resposta = await API.post(`/fechamentos/${encodeURIComponent(mes)}/reabrir`, { motivo });
      toast(resposta.mensagem, 'sucesso');
      await carregarTudo();
    } catch (erro) {
      toast(erro.message, 'erro');
      avisar(erro.message);
    }
  });

  // -------------------------------------------------------------------
  // Inicialização
  // -------------------------------------------------------------------
  (async () => {
    usuario = await Comum.iniciarPagina();
    if (!usuario) return;

    if (!Comum.resumo.eh_admin) {
      window.location.href = 'dashboard.html';
      return;
    }

    ehMaster = Boolean(Comum.resumo.eh_master);

    campoMes.value = mesAtual();
    campoMes.max = mesAtual();
    campoMes.addEventListener('change', () => {
      if (campoMes.value) carregarSituacao(campoMes.value);
    });

    await carregarTudo();
  })();
})();
