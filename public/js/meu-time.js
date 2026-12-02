// =====================================================================
// public/js/meu-time.js
// Lista os vinculados (diretos e indiretos) do usuário logado.
// =====================================================================

(function () {
  const campoMes = document.getElementById('mes-time');
  const listaContainer = document.getElementById('lista-time');
  const busca = document.getElementById('busca-time');
  const subtitulo = document.getElementById('subtitulo-time');

  let membros = [];

  function filtrarMembros() {
    const termo = busca.value.trim().toLowerCase();
    if (!termo) return membros;
    return membros.filter((membro) => {
      return (
        membro.nome.toLowerCase().includes(termo) ||
        (membro.setor || '').toLowerCase().includes(termo) ||
        (membro.cargo || '').toLowerCase().includes(termo)
      );
    });
  }

  function renderizarLista() {
    limpar(listaContainer);
    const visiveis = filtrarMembros();

    if (visiveis.length === 0) {
      listaContainer.appendChild(
        el('div', {
          classe: 'vazio',
          texto: membros.length === 0
            ? 'Você ainda não possui pessoas vinculadas abaixo de você.'
            : 'Nenhuma pessoa encontrada para esta busca.'
        })
      );
      return;
    }

    const lista = el('div', { classe: 'lista-time' });

    for (const membro of visiveis) {
      const link = el('a', {
        classe: 'membro',
        attrs: { href: `historico.html?usuario_id=${membro.id}` }
      });

      link.appendChild(el('span', { classe: 'membro__avatar', texto: iniciais(membro.nome) }));

      const info = el('div', { classe: 'membro__info' });
      info.appendChild(el('div', { classe: 'membro__nome', texto: membro.nome }));
      info.appendChild(
        el('div', {
          classe: 'membro__cargo',
          texto: [membro.cargo, membro.setor].filter(Boolean).join(' · ')
        })
      );

      const tags = el('div', { classe: 'membro__tags' });
      tags.appendChild(
        badge(
          membro.direto ? 'Direto' : 'Indireto',
          membro.direto ? 'badge--laranja' : 'badge--azul'
        )
      );
      tags.appendChild(badge(rotuloTipo(membro.tipo_usuario), classeTipo(membro.tipo_usuario)));
      info.appendChild(tags);

      link.appendChild(info);

      const pontos = el('span', {
        classe: `membro__pontos${membro.pontuacao_final < 70 ? ' membro__pontos--baixo' : ''}`,
        texto: `${membro.pontuacao_final} pts`
      });
      link.appendChild(pontos);

      lista.appendChild(link);
    }

    listaContainer.appendChild(lista);
  }

  async function carregar() {
    mostrarCarregando(listaContainer, 'Carregando time...');
    try {
      const dados = await API.get(`/usuarios/meu-time?mes=${encodeURIComponent(campoMes.value)}`);
      membros = dados.membros;

      const diretos = membros.filter((membro) => membro.direto).length;
      const soma = membros.reduce((total, membro) => total + Number(membro.pontuacao_final), 0);

      document.getElementById('kpi-total').textContent = membros.length;
      document.getElementById('kpi-diretos').textContent = diretos;
      document.getElementById('kpi-media').textContent =
        membros.length > 0 ? (soma / membros.length).toFixed(1) : '—';

      subtitulo.textContent =
        membros.length > 0
          ? `${membros.length} pessoa(s) em ${nomeMes(dados.mes)}`
          : 'Nenhum vinculado';

      busca.disabled = membros.length === 0;
      renderizarLista();
    } catch (erro) {
      listaContainer.textContent = erro.message;
      toast(erro.message, 'erro');
    }
  }

  (async () => {
    const usuario = await Comum.iniciarPagina();
    if (!usuario) return;

    campoMes.value = mesAtual();
    campoMes.max = mesAtual();
    campoMes.addEventListener('change', carregar);
    busca.addEventListener('input', renderizarLista);

    await carregar();
  })();
})();
