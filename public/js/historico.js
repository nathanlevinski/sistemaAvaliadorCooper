// =====================================================================
// public/js/historico.js
// Histórico mês a mês, extrato detalhado e linha do tempo de carreira.
// =====================================================================

(function () {
  const campoMes = document.getElementById('mes-historico');
  const seletor = document.getElementById('seletor-colaborador');
  const busca = document.getElementById('busca-colaborador');
  const cardSelecao = document.getElementById('card-selecao');
  const resumoContainer = document.getElementById('historico-pontos');
  const extratoContainer = document.getElementById('extrato-historico');
  const timelineMeses = document.getElementById('timeline-meses');
  const timelineCargos = document.getElementById('timeline-cargos');

  let alvoId = Number(Comum.obterParametro('usuario_id')) || null;
  let usuariosDisponiveis = [];
  let historico = null;

  // -------------------------------------------------------------------
  // Seleção de funcionário
  // -------------------------------------------------------------------
  function renderizarOpcoes(filtro = '') {
    const termo = filtro.trim().toLowerCase();
    const filtrados = usuariosDisponiveis.filter((usuario) => {
      if (!termo) return true;
      const cpfDigitos = String(usuario.cpf || '').replace(/\D/g, '');
      return (
        usuario.nome.toLowerCase().includes(termo) ||
        cpfDigitos.includes(termo.replace(/\D/g, ''))
      );
    });

    limpar(seletor);
    for (const usuario of filtrados) {
      seletor.appendChild(
        el('option', {
          texto: `${usuario.nome} — ${rotuloTipo(usuario.tipo_usuario)}`,
          attrs: { value: usuario.id }
        })
      );
    }

    if (filtrados.some((usuario) => Number(usuario.id) === Number(alvoId))) {
      seletor.value = String(alvoId);
    }
  }

  async function carregarUsuariosPermitidos() {
    if (Comum.resumo.eh_admin) {
      const dados = await API.get('/usuarios?status=APROVADO');
      usuariosDisponiveis = dados.usuarios;
    } else if (Comum.resumo.possui_setor) {
      const dados = await API.get('/usuarios/meu-setor');
      const mapa = new Map();
      for (const setor of dados.setores || []) {
        for (const membro of setor.membros || []) {
          if (!mapa.has(Number(membro.id))) {
            mapa.set(Number(membro.id), {
              id: membro.id,
              nome: membro.nome,
              tipo_usuario: membro.tipo_usuario,
              setor: membro.setor,
              cargo: membro.cargo
            });
          }
        }
      }
      usuariosDisponiveis = [
        { id: Comum.usuario.id, nome: Comum.usuario.nome, tipo_usuario: Comum.usuario.tipo_usuario },
        ...[...mapa.values()].filter((usuario) => Number(usuario.id) !== Number(Comum.usuario.id))
      ];
    } else {
      usuariosDisponiveis = [
        { id: Comum.usuario.id, nome: Comum.usuario.nome, tipo_usuario: Comum.usuario.tipo_usuario }
      ];
    }

    if (!alvoId || !usuariosDisponiveis.some((usuario) => Number(usuario.id) === Number(alvoId))) {
      alvoId = Comum.usuario.id;
    }

    if (usuariosDisponiveis.length > 1) {
      cardSelecao.hidden = false;
      renderizarOpcoes();
    } else {
      cardSelecao.hidden = true;
    }
  }

  // -------------------------------------------------------------------
  // Extrato de um mês
  // -------------------------------------------------------------------
  function renderizarExtrato(dados) {
    limpar(resumoContainer);

    const topo = el('div', { classe: 'historico-pontos__topo' });
    const blocoValor = el('div');
    blocoValor.appendChild(
      el('div', { classe: 'pontuacao__rotulo', texto: `Pontuação em ${nomeMes(dados.mes)}` })
    );
    blocoValor.appendChild(
      el('div', { classe: 'historico-pontos__valor', texto: dados.resumo.pontuacao_final })
    );
    topo.appendChild(blocoValor);

    const status = el('span', {
      classe: `badge ${dados.fechado ? 'badge--cinza' : 'badge--verde'}`,
      texto: dados.fechado ? 'Mês fechado' : 'Mês em andamento'
    });
    topo.appendChild(status);
    resumoContainer.appendChild(topo);

    const detalhes = el('div', { classe: 'historico-pontos__detalhes' });
    detalhes.appendChild(
      el('span', {
        filhos: [el('span', { texto: 'Descontos: ' }), el('strong', { texto: `-${dados.resumo.total_descontos}` })]
      })
    );
    detalhes.appendChild(
      el('span', {
        filhos: [el('span', { texto: 'Bônus: ' }), el('strong', { texto: `+${dados.resumo.total_bonus}` })]
      })
    );
    detalhes.appendChild(
      el('span', {
        filhos: [el('span', { texto: 'Faltas: ' }), el('strong', { texto: dados.resumo.total_faltas })]
      })
    );
    resumoContainer.appendChild(detalhes);

    if (dados.posicao) {
      const posicoes = el('div', { classe: 'historico-pontos__posicoes' });
      if (dados.posicao.geral) {
        posicoes.appendChild(badge(`${dados.posicao.geral}º geral`, 'badge--laranja'));
      }
      if (dados.posicao.setor) {
        posicoes.appendChild(badge(`${dados.posicao.setor}º no setor`, 'badge--azul'));
      }
      if (dados.posicao.premio) {
        posicoes.appendChild(badge(`Prêmio: ${dados.posicao.premio}`, 'badge--verde'));
      }
      resumoContainer.appendChild(posicoes);
    }

    limpar(extratoContainer);

    if (!dados.lancamentos || dados.lancamentos.length === 0) {
      extratoContainer.appendChild(
        el('div', { classe: 'vazio', texto: 'Nenhum lançamento neste mês.' })
      );
      return;
    }

    const lista = el('div', { classe: 'extrato' });
    for (const lancamento of dados.lancamentos) {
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

  async function carregarExtrato(mes) {
    mostrarCarregando(extratoContainer, 'Carregando extrato...');
    try {
      const dados = await API.get(
        `/pontos/extrato?usuario_id=${alvoId}&mes=${encodeURIComponent(mes)}`
      );
      renderizarExtrato(dados);
    } catch (erro) {
      extratoContainer.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  // -------------------------------------------------------------------
  // Linha do tempo mensal
  // -------------------------------------------------------------------
  function renderizarMeses(resultados) {
    limpar(timelineMeses);

    if (!resultados || resultados.length === 0) {
      timelineMeses.appendChild(
        el('div', {
          classe: 'vazio',
          texto: 'Nenhum mês fechado ainda. Os resultados aparecem aqui após o fechamento.'
        })
      );
      return;
    }

    const linha = el('div', { classe: 'timeline' });

    for (const resultado of resultados) {
      const item = el('button', {
        classe: 'timeline__item',
        attrs: { type: 'button' }
      });

      item.appendChild(
        el('span', { classe: 'timeline__marcador', texto: `${resultado.mes_ano.slice(5)}` })
      );

      const conteudo = el('span', { classe: 'timeline__conteudo' });
      conteudo.appendChild(
        el('span', { classe: 'timeline__titulo', texto: nomeMes(resultado.mes_ano) })
      );
      conteudo.appendChild(
        el('span', {
          classe: 'timeline__meta',
          texto: `Geral: ${resultado.posicao_geral || '—'}º · Setor: ${resultado.posicao_setor || '—'}º`
        })
      );
      if (resultado.premio) {
        conteudo.appendChild(
          el('span', { classe: 'timeline__extra', texto: `Prêmio: ${resultado.premio}` })
        );
      }
      item.appendChild(conteudo);

      item.appendChild(
        el('span', { classe: 'timeline__pontos', texto: `${resultado.pontuacao_final} pts` })
      );

      item.addEventListener('click', () => {
        campoMes.value = resultado.mes_ano;
        carregarExtrato(resultado.mes_ano);
        resumoContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });

      linha.appendChild(item);
    }

    timelineMeses.appendChild(linha);
  }

  // -------------------------------------------------------------------
  // Linha do tempo de carreira
  // -------------------------------------------------------------------
  function renderizarCargos(eventos) {
    limpar(timelineCargos);

    if (!eventos || eventos.length === 0) {
      timelineCargos.appendChild(
        el('div', { classe: 'vazio', texto: 'Nenhuma promoção, troca de setor ou vínculo registrada.' })
      );
      return;
    }

    const linha = el('div', { classe: 'timeline' });

    for (const evento of eventos) {
      const item = el('div', { classe: 'timeline__item timeline__item--estatico' });
      item.appendChild(el('span', { classe: 'timeline__marcador', texto: '•' }));

      const conteudo = el('span', { classe: 'timeline__conteudo' });

      const mudouTipo = evento.tipo_antigo !== evento.tipo_novo;
      const mudouSetor =
        Number(evento.setor_antigo_id || 0) !== Number(evento.setor_novo_id || 0);
      const titulo = mudouTipo
        ? `${rotuloTipo(evento.tipo_antigo)} → ${rotuloTipo(evento.tipo_novo)}`
        : mudouSetor
          ? 'Troca de setor'
          : 'Atualização de vínculo';
      conteudo.appendChild(el('span', { classe: 'timeline__titulo', texto: titulo }));
      conteudo.appendChild(
        el('span', {
          classe: 'timeline__meta',
          texto: `${formatarData(evento.data)} · por ${evento.alterado_por_nome || 'sistema'}`
        })
      );
      if (evento.motivo) {
        conteudo.appendChild(el('span', { classe: 'timeline__extra', texto: evento.motivo }));
      }
      if (evento.setor_antigo_nome || evento.setor_novo_nome) {
        conteudo.appendChild(
          el('span', {
            classe: 'timeline__extra',
            texto: `Setor: ${evento.setor_antigo_nome || '—'} → ${evento.setor_novo_nome || '—'}`
          })
        );
      }
      if (evento.papel_antigo && evento.papel_antigo !== evento.papel_novo) {
        conteudo.appendChild(
          el('span', {
            classe: 'timeline__extra',
            texto: `Papel no setor: ${rotuloPapelSetor(evento.papel_antigo)} → ${rotuloPapelSetor(evento.papel_novo)}`
          })
        );
      }

      item.appendChild(conteudo);
      linha.appendChild(item);
    }

    timelineCargos.appendChild(linha);
  }

  // -------------------------------------------------------------------
  // Carregar histórico do alvo selecionado
  // -------------------------------------------------------------------
  async function carregarHistorico() {
    mostrarCarregando(timelineMeses, 'Carregando histórico...');
    try {
      historico = await API.get(`/usuarios/${alvoId}/historico`);

      document.getElementById('titulo-historico').textContent = `Histórico de ${historico.usuario.nome}`;
      document.getElementById('subtitulo-historico').textContent = [
        historico.usuario.cargo,
        historico.usuario.setor,
        rotuloTipo(historico.usuario.tipo_usuario)
      ]
        .filter(Boolean)
        .join(' · ');

      renderizarMeses(historico.resultados);
      renderizarCargos(historico.historico_cargo);

      campoMes.value = mesAtual();
      await carregarExtrato(campoMes.value);

      const url = new URL(window.location.href);
      url.searchParams.set('usuario_id', alvoId);
      window.history.replaceState({}, '', url);
    } catch (erro) {
      toast(erro.message, 'erro');
      mostrarAviso(avisoHistorico(), erro.message, 'erro');
    }
  }

  function avisoHistorico() {
    return document.getElementById('aviso-historico');
  }

  // -------------------------------------------------------------------
  // Eventos
  // -------------------------------------------------------------------
  seletor.addEventListener('change', () => {
    alvoId = Number(seletor.value);
    carregarHistorico();
  });

  busca.addEventListener('input', () => renderizarOpcoes(busca.value));

  campoMes.addEventListener('change', () => {
    if (campoMes.value) carregarExtrato(campoMes.value);
  });

  (async () => {
    const usuario = await Comum.iniciarPagina();
    if (!usuario) return;

    campoMes.max = mesAtual();
    campoMes.value = mesAtual();

    try {
      await carregarUsuariosPermitidos();
      await carregarHistorico();
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  })();
})();
