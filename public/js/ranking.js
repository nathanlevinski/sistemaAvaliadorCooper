// =====================================================================
// public/js/ranking.js
// Ranking mensal: pódio geral, pódio do meu setor e (admin) todos os setores.
// =====================================================================

(function () {
  const campoMes = document.getElementById('mes-ranking-input');
  const aviso = document.getElementById('aviso-ranking');
  const statusBadge = document.getElementById('status-ranking');
  const minhaPosicao = document.getElementById('minha-posicao');

  function criarTabelaRanking(itens, opcoes = {}) {
    const wrapper = el('div', { classe: 'tabela-wrapper' });

    if (!itens || itens.length === 0) {
      wrapper.appendChild(
        el('div', { classe: 'vazio', texto: opcoes.mensagemVazia || 'Sem classificação disponível.' })
      );
      return wrapper;
    }

    const tabela = el('table', { classe: 'tabela tabela-ranking' });

    const thead = el('thead');
    const linhaCabecalho = el('tr');
    const colunas = ['Pos.', 'Nome', 'Setor', 'Pontos', 'Descontos', 'Bônus', 'Faltas'];
    if (opcoes.mostrarPremio) colunas.push('Prêmio');

    for (const titulo of colunas) {
      linhaCabecalho.appendChild(el('th', { texto: titulo }));
    }
    thead.appendChild(linhaCabecalho);
    tabela.appendChild(thead);

    const tbody = el('tbody');

    for (const item of itens) {
      const ehUsuarioAtual =
        opcoes.usuarioAtualId && Number(item.usuario_id) === Number(opcoes.usuarioAtualId);
      const linha = el('tr', { classe: ehUsuarioAtual ? 'linha-usuario-atual' : '' });

      const celulaPosicao = el('td');
      celulaPosicao.appendChild(
        el('span', {
          classe: `posicao${item.posicao <= 3 ? ' posicao--podio' : ''}`,
          texto: `${item.posicao}º`
        })
      );
      linha.appendChild(celulaPosicao);

      linha.appendChild(celula(item.nome));
      linha.appendChild(celula(item.setor || '—'));

      const celulaPontos = el('td', { classe: 'pontos-fortes', texto: item.pontuacao_final });
      linha.appendChild(celulaPontos);

      linha.appendChild(celula(`-${item.total_descontos}`, 'negativo'));
      linha.appendChild(celula(`+${item.total_bonus}`, 'positivo'));
      linha.appendChild(celula(item.total_faltas));

      if (opcoes.mostrarPremio) {
        linha.appendChild(celula(item.premio || '—'));
      }

      tbody.appendChild(linha);
    }

    tabela.appendChild(tbody);
    wrapper.appendChild(tabela);
    return wrapper;
  }

  function renderizarSetorDoCard(containerSetores, setor) {
    const card = el('div', { classe: 'time-card' });
    card.appendChild(el('div', { classe: 'time-card__lider', texto: setor.setor }));
    card.appendChild(
      el('div', {
        classe: 'time-card__meta',
        texto: `${setor.total} pessoa(s) no setor`
      })
    );

    const podio = el('div');
    renderizarPodio(podio, setor.podio, { mensagemVazia: 'Sem resultados.' });
    card.appendChild(podio);

    if (setor.lista && setor.lista.length > 0) {
      card.appendChild(
        criarTabelaRanking(setor.lista, {
          mostrarPremio: false,
          usuarioAtualId: Comum.usuario.id
        })
      );
    }

    containerSetores.appendChild(card);
  }

  function renderizar(dados) {
    document.getElementById('mes-ranking').textContent = nomeMes(dados.mes);
    document.getElementById('subtitulo-podio-geral').textContent = dados.fechado
      ? 'Resultado final publicado'
      : 'Classificação parcial do mês';

    statusBadge.textContent = dados.fechado ? 'Mês fechado' : 'Em andamento';
    statusBadge.className = `badge ${dados.fechado ? 'badge--cinza' : 'badge--verde'}`;

    if (dados.fechado) {
      mostrarAviso(aviso, 'Este mês está fechado. Os resultados abaixo são definitivos.', 'info');
    } else {
      mostrarAviso(aviso, 'Classificação parcial: os pontos podem mudar até o fechamento do mês.', 'alerta');
    }

    const podioGeral = document.getElementById('podio-ranking-geral');
    renderizarPodio(podioGeral, dados.geral.podio, {
      mostrarPremio: true,
      mensagemVazia: 'Nenhum resultado lançado neste mês.'
    });

    // Minha posição (geral)
    limpar(minhaPosicao);
    if (dados.geral.minha_posicao) {
      minhaPosicao.hidden = false;
      minhaPosicao.appendChild(
        el('span', { classe: 'ranking-posicao-badge', texto: `${dados.geral.minha_posicao.posicao}º` })
      );
      minhaPosicao.appendChild(
        el('span', {
          texto: `Sua posição geral: ${dados.geral.minha_posicao.posicao}º de ${dados.geral.total} com ${dados.geral.minha_posicao.pontuacao_final} pontos.`
        })
      );
    } else {
      minhaPosicao.hidden = true;
    }

    // Classificação geral completa (somente admin)
    const cardTabelaGeral = document.getElementById('card-tabela-geral');
    const tabelaGeral = document.getElementById('tabela-ranking-geral');
    if (dados.geral.lista && dados.geral.lista.length > 0) {
      cardTabelaGeral.hidden = false;
      limpar(tabelaGeral);
      tabelaGeral.appendChild(
        criarTabelaRanking(dados.geral.lista, {
          mostrarPremio: true,
          usuarioAtualId: Comum.usuario.id
        })
      );
    } else {
      cardTabelaGeral.hidden = true;
    }

    // Meu setor
    const cardTime = document.getElementById('card-meu-time');
    if (dados.meu_setor) {
      cardTime.hidden = false;
      document.getElementById('subtitulo-podio-time').textContent = dados.meu_setor.lider
        ? `Setor ${dados.meu_setor.setor} · Líder: ${dados.meu_setor.lider.nome}`
        : `Setor ${dados.meu_setor.setor} · sem Líder ativo`;
      renderizarPodio(document.getElementById('podio-ranking-time'), dados.meu_setor.podio, {
        mensagemVazia: 'Sem resultados no setor.'
      });

      const tabelaTime = document.getElementById('tabela-ranking-time');
      limpar(tabelaTime);
      if (dados.meu_setor.lista && dados.meu_setor.lista.length > 0) {
        tabelaTime.appendChild(
          criarTabelaRanking(dados.meu_setor.lista, {
            mostrarPremio: false,
            usuarioAtualId: Comum.usuario.id
          })
        );
      } else {
        tabelaTime.appendChild(
          el('div', {
            classe: 'vazio',
            texto: 'A lista detalhada do setor é visível apenas para líderes, gerentes e administradores.'
          })
        );
      }
    } else {
      cardTime.hidden = true;
    }

    // Pódios por setor (admin vê todos; gestor vê os seus)
    const cardTimes = document.getElementById('card-times');
    const listaTimes = document.getElementById('lista-times');
    limpar(listaTimes);

    if (dados.setores && dados.setores.length > 0) {
      cardTimes.hidden = false;
      for (const setor of dados.setores) {
        renderizarSetorDoCard(listaTimes, setor);
      }
    } else {
      cardTimes.hidden = true;
    }
  }

  async function carregar() {
    try {
      const dados = await API.get(`/ranking?mes=${encodeURIComponent(campoMes.value)}`);
      renderizar(dados);
    } catch (erro) {
      toast(erro.message, 'erro');
      mostrarAviso(aviso, erro.message, 'erro');
    }
  }

  (async () => {
    const usuario = await Comum.iniciarPagina();
    if (!usuario) return;

    campoMes.value = mesAtual();
    campoMes.max = mesAtual();
    campoMes.addEventListener('change', carregar);

    await carregar();
  })();
})();
