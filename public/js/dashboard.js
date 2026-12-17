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

  // -------------------------------------------------------------------
  // Gráficos (Chart.js local em ../js/vendor/chart.umd.js)
  // -------------------------------------------------------------------
  const graficos = {};
  const CORES = {
    verde: '#2c5a3f',
    laranja: '#f28c28',
    vermelho: '#b3261e',
    azul: '#245b8a',
    grade: '#dde3de'
  };

  function destruirGrafico(id) {
    if (graficos[id]) {
      graficos[id].destroy();
      delete graficos[id];
    }
  }

  function numero1(valor) {
    if (valor === null || valor === undefined) return null;
    return Number(valor).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  }

  function rotuloTipoSimples(tipo) {
    return { COLABORADOR: 'Colaborador', LIDER: 'Líder', GERENTE: 'Gerente' }[tipo] || tipo || '';
  }

  function opcoesLinha() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) =>
              ctx.parsed.y === null || ctx.parsed.y === undefined
                ? ' Sem resultados no mês'
                : ` ${numero1(ctx.parsed.y)} pts`
          }
        }
      },
      scales: {
        y: { min: 0, max: 130, grid: { color: CORES.grade } },
        x: { grid: { display: false } }
      }
    };
  }

  function renderizarGraficos(dados) {
    const subtitulo = document.getElementById('subtitulo-graficos');
    const perfil = dados.perfil || {};
    const cards = dados.cards || {};
    const graficosDados = dados.graficos || {};

    if (perfil.escopo === 'geral') {
      subtitulo.textContent = 'Visão geral da empresa (Admin) · mês atual.';
      document.getElementById('rotulo-media-setor').textContent = 'Média geral';
    } else if (perfil.setor_principal) {
      subtitulo.textContent = `Setor ${perfil.setor_principal.nome} · mês atual.`;
    } else {
      subtitulo.textContent = 'Sem setor vinculado · mês atual.';
    }

    // Cards do topo
    document.getElementById('kpi-media-setor').textContent =
      cards.media_setor === null || cards.media_setor === undefined ? '—' : numero1(cards.media_setor);
    document.getElementById('kpi-top1').textContent = cards.top1
      ? `${cards.top1.pontuacao_final} pts`
      : '—';
    document.getElementById('kpi-top1-nome').textContent = cards.top1
      ? cards.top1.nome || 'Colaborador do setor'
      : 'Sem resultados no mês';
    document.getElementById('kpi-alertas').textContent =
      cards.alertas_abaixo_70 === undefined ? '—' : cards.alertas_abaixo_70;
    document.getElementById('kpi-dias-fechar').textContent =
      cards.dias_para_fechar === undefined ? '—' : cards.dias_para_fechar;
    document.getElementById('kpi-dias-fechar-legenda').textContent = dados.fechado
      ? 'Mês fechado'
      : `Fecha em ${nomeMes(dados.mes)}`;

    document.getElementById('subtitulo-g2').textContent = perfil.pode_ver_nomes_top5
      ? 'Barras horizontais'
      : 'Barras horizontais · sem nomes de colegas';

    // Visibilidade dos gráficos 5 (Admin) e 6 (não-Admin)
    document.getElementById('card-grafico5').hidden = !perfil.pode_ver_medias_por_setor;
    document.getElementById('card-grafico6').hidden = !perfil.pode_ver_evolucao_individual;

    if (typeof Chart === 'undefined') return;
    Chart.defaults.font.family = "'Segoe UI', Roboto, Arial, sans-serif";
    Chart.defaults.color = '#5c6b62';

    // 1) Linha — média do setor, últimos 6 meses
    destruirGrafico('grafico1');
    const media6 = graficosDados.media_setor_6_meses || [];
    graficos.grafico1 = new Chart(document.getElementById('grafico1'), {
      type: 'line',
      data: {
        labels: media6.map((item) => item.rotulo),
        datasets: [{
          label: 'Média do setor',
          data: media6.map((item) => item.media),
          borderColor: CORES.verde,
          backgroundColor: 'rgba(44,90,63,.15)',
          fill: true,
          tension: 0.3,
          spanGaps: true,
          pointRadius: 5,
          pointHoverRadius: 8
        }]
      },
      options: opcoesLinha()
    });

    // 2) Barras horizontais — Top 5 do setor
    destruirGrafico('grafico2');
    const top5 = graficosDados.top5_setor || [];
    graficos.grafico2 = new Chart(document.getElementById('grafico2'), {
      type: 'bar',
      data: {
        labels: top5.map((item) => item.nome || `${item.posicao}º do setor`),
        datasets: [{
          label: 'Pontos',
          data: top5.map((item) => item.pontuacao_final),
          backgroundColor: CORES.laranja,
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.parsed.x} pts` } }
        },
        scales: {
          x: { min: 0, max: 130, grid: { color: CORES.grade } },
          y: { grid: { display: false } }
        }
      }
    });

    // 3) Donut — distribuição
    destruirGrafico('grafico3');
    const distribuicao = graficosDados.distribuicao || [];
    graficos.grafico3 = new Chart(document.getElementById('grafico3'), {
      type: 'doughnut',
      data: {
        labels: distribuicao.map((item) => item.rotulo),
        datasets: [{
          data: distribuicao.map((item) => item.total),
          backgroundColor: [CORES.verde, CORES.azul, CORES.laranja, CORES.vermelho],
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${ctx.parsed} pessoa(s)`
            }
          }
        }
      }
    });

    // 4) Barras — Top 5 motivos de desconto
    destruirGrafico('grafico4');
    const motivos = graficosDados.top_motivos_desconto || [];
    graficos.grafico4 = new Chart(document.getElementById('grafico4'), {
      type: 'bar',
      data: {
        labels: motivos.map((item) => item.descricao),
        datasets: [{
          label: 'Ocorrências',
          data: motivos.map((item) => item.quantidade),
          backgroundColor: CORES.vermelho,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.parsed.y} ocorrências` } }
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: CORES.grade } },
          x: { grid: { display: false }, ticks: { maxRotation: 35, minRotation: 0 } }
        }
      }
    });

    // 5) Barras — média por setor (somente Admin)
    destruirGrafico('grafico5');
    if (perfil.pode_ver_medias_por_setor) {
      const medias = graficosDados.medias_por_setor || [];
      graficos.grafico5 = new Chart(document.getElementById('grafico5'), {
        type: 'bar',
        data: {
          labels: medias.map((item) => item.setor),
          datasets: [{
            label: 'Média do setor',
            data: medias.map((item) => item.media),
            backgroundColor: CORES.azul,
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => ` Média ${numero1(ctx.parsed.y)} pts · ${medias[ctx.dataIndex].total} pessoa(s)`
              }
            }
          },
          scales: {
            y: { min: 0, max: 130, grid: { color: CORES.grade } },
            x: { grid: { display: false }, ticks: { maxRotation: 35, minRotation: 0 } }
          }
        }
      });
    }

    // 6) Linha — evolução individual + marcação de promoção
    destruirGrafico('grafico6');
    if (perfil.pode_ver_evolucao_individual) {
      const evolucao = graficosDados.evolucao_individual || [];
      const ehPromocao = evolucao.map((item) => Boolean(item.promocao));
      graficos.grafico6 = new Chart(document.getElementById('grafico6'), {
        type: 'line',
        data: {
          labels: evolucao.map((item) => item.rotulo),
          datasets: [{
            label: 'Meus pontos',
            data: evolucao.map((item) => item.pontuacao_final),
            borderColor: CORES.azul,
            backgroundColor: 'rgba(36,91,138,.15)',
            fill: true,
            tension: 0.3,
            spanGaps: true,
            pointRadius: (ctx) => (ehPromocao[ctx.dataIndex] ? 9 : 5),
            pointHoverRadius: 9,
            pointBackgroundColor: evolucao.map((item) =>
              item.promocao ? CORES.laranja : CORES.azul
            ),
            pointBorderColor: '#fff',
            pointBorderWidth: 2
          }]
        },
        options: {
          ...opcoesLinha(),
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const item = evolucao[ctx.dataIndex];
                  const base =
                    ctx.parsed.y === null || ctx.parsed.y === undefined
                      ? ' Sem resultados no mês'
                      : ` ${ctx.parsed.y} pts`;
                  return item.promocao
                    ? `${base} · ★ Promoção para ${rotuloTipoSimples(item.promocao.para)}`
                    : base;
                }
              }
            }
          }
        }
      });
    }
  }

  async function carregar() {
    mostrarCarregando(extratoContainer, 'Carregando extrato...');
    try {
      const mes = encodeURIComponent(campoMes.value);
      const [dados, resultadoGraficos] = await Promise.allSettled([
        API.get(`/pontos/painel?mes=${mes}`),
        API.get(`/pontos/dashboard?mes=${mes}`)
      ]);

      if (resultadoGraficos.status === 'fulfilled') {
        renderizarGraficos(resultadoGraficos.value);
      } else {
        document.getElementById('subtitulo-graficos').textContent =
          'Gráficos indisponíveis no momento.';
      }

      if (dados.status === 'rejected') throw dados.reason;
      renderizar(dados.value);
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
