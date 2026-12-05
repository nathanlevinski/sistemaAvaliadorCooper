// =====================================================================
// public/js/meu-setor.js
// Lista os setores visíveis ao usuário e as pessoas vinculadas a eles.
// A fonte de verdade é /api/usuarios/meu-setor (vínculos de setor).
// =====================================================================

(function () {
  const campoMes = document.getElementById('mes-setor');
  const listaContainer = document.getElementById('lista-setor');
  const busca = document.getElementById('busca-setor');
  const subtitulo = document.getElementById('subtitulo-setor');

  let setores = [];

  function filtrarSetores() {
    const termo = busca.value.trim().toLowerCase();
    if (!termo) return setores;

    return setores
      .map((setor) => ({
        ...setor,
        membros: setor.membros.filter((membro) => {
          return (
            membro.nome.toLowerCase().includes(termo) ||
            (membro.setor || '').toLowerCase().includes(termo) ||
            (membro.cargo || '').toLowerCase().includes(termo)
          );
        })
      }))
      .filter((setor) => setor.membros.length > 0 || setor.nome.toLowerCase().includes(termo));
  }

  function renderizarLista() {
    limpar(listaContainer);
    const visiveis = filtrarSetores();

    if (visiveis.length === 0) {
      listaContainer.appendChild(
        el('div', {
          classe: 'vazio',
          texto:
            setores.length === 0
              ? 'Você ainda não possui vínculo ativo com um setor. Procure o RH.'
              : 'Nenhuma pessoa encontrada para esta busca.'
        })
      );
      return;
    }

    for (const setor of visiveis) {
      const bloco = el('div', { classe: 'setor-bloco' });

      const topo = el('div', { classe: 'setor-bloco__topo' });
      const titulo = el('div');
      titulo.appendChild(el('h3', { classe: 'setor-bloco__nome', texto: setor.nome }));
      titulo.appendChild(
        el('p', {
          classe: 'setor-bloco__meta',
          texto: [
            setor.descricao,
            setor.gerente ? `Gerente: ${setor.gerente.nome}` : 'Sem Gerente ativo',
            setor.lider ? `Líder: ${setor.lider.nome}` : 'Sem Líder ativo'
          ]
            .filter(Boolean)
            .join(' · ')
        })
      );
      topo.appendChild(titulo);

      const tags = el('div', { classe: 'setor-bloco__tags' });
      tags.appendChild(
        badge(
          String(setor.status).toUpperCase() === 'ATIVO' ? 'Ativo' : 'Pausado',
          classeStatusSetor(String(setor.status).toUpperCase())
        )
      );
      if (!setor.lider) {
        tags.appendChild(badge('Lançamentos bloqueados', 'badge--vermelho'));
      }
      tags.appendChild(badge(`${setor.membros.length} pessoa(s)`, 'badge--azul'));
      topo.appendChild(tags);
      bloco.appendChild(topo);

      const lista = el('div', { classe: 'lista-setor' });
      for (const membro of setor.membros) {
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
            texto: [membro.cargo, rotuloTipo(membro.tipo_usuario)].filter(Boolean).join(' · ')
          })
        );

        const tagsMembro = el('div', { classe: 'membro__tags' });
        tagsMembro.appendChild(
          badge(
            rotuloPapelSetor(membro.papel_no_setor),
            membro.papel_no_setor === 'GERENTE'
              ? 'badge--verde'
              : membro.papel_no_setor === 'LIDER'
                ? 'badge--azul'
                : 'badge--cinza'
          )
        );
        if (Number(membro.advertido)) {
          tagsMembro.appendChild(badge('Advertido', 'badge--vermelho'));
        }
        info.appendChild(tagsMembro);

        link.appendChild(info);

        const pontos = el('span', {
          classe: `membro__pontos${membro.pontuacao_final < 70 ? ' membro__pontos--baixo' : ''}`,
          texto: `${membro.pontuacao_final} pts`
        });
        link.appendChild(pontos);

        lista.appendChild(link);
      }

      bloco.appendChild(lista);
      listaContainer.appendChild(bloco);
    }
  }

  async function carregar() {
    mostrarCarregando(listaContainer, 'Carregando setor...');
    try {
      const dados = await API.get(`/usuarios/meu-setor?mes=${encodeURIComponent(campoMes.value)}`);
      setores = dados.setores || [];

      const mapaLideres = new Map();
      for (const setor of setores) {
        for (const membro of setor.membros) {
          mapaLideres.set(Number(membro.id), membro);
        }
      }

      const totalPessoas = mapaLideres.size;
      const soma = [...mapaLideres.values()].reduce(
        (total, membro) => total + Number(membro.pontuacao_final),
        0
      );

      document.getElementById('kpi-total').textContent = totalPessoas;
      document.getElementById('kpi-setores').textContent = setores.length;
      document.getElementById('kpi-media').textContent =
        totalPessoas > 0 ? (soma / totalPessoas).toFixed(1) : '—';

      subtitulo.textContent =
        totalPessoas > 0
          ? `${totalPessoas} pessoa(s) em ${nomeMes(dados.mes)}`
          : 'Nenhum vínculo ativo';

      busca.disabled = totalPessoas === 0;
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
