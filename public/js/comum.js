// =====================================================================
// public/js/comum.js
// Utilitários compartilhados: requisições, navegação, formatação,
// notificações e modal de confirmação.
// Nenhum estilo é definido aqui; apenas classes do CSS.
// =====================================================================

const API = {
  async requisicao(caminho, opcoes = {}) {
    const configuracao = {
      method: opcoes.metodo || 'GET',
      credentials: 'same-origin',
      headers: {}
    };

    if (opcoes.corpo !== undefined) {
      configuracao.headers['Content-Type'] = 'application/json';
      configuracao.body = JSON.stringify(opcoes.corpo);
    }

    const resposta = await fetch(`/api${caminho}`, configuracao);
    const tipoConteudo = resposta.headers.get('content-type') || '';
    let dados = null;

    if (tipoConteudo.includes('application/json')) {
      dados = await resposta.json();
    } else {
      dados = await resposta.text();
    }

    if (!resposta.ok) {
      const erro = new Error((dados && dados.erro) || 'Falha na comunicação com o servidor.');
      erro.status = resposta.status;
      erro.dados = dados;
      throw erro;
    }

    return dados;
  },

  get(caminho) {
    return this.requisicao(caminho);
  },
  post(caminho, corpo) {
    return this.requisicao(caminho, { metodo: 'POST', corpo });
  },
  put(caminho, corpo) {
    return this.requisicao(caminho, { metodo: 'PUT', corpo });
  },
  patch(caminho, corpo) {
    return this.requisicao(caminho, { metodo: 'PATCH', corpo });
  },
  del(caminho, corpo) {
    return this.requisicao(caminho, { metodo: 'DELETE', corpo });
  }
};

// ---------------------------------------------------------------------
// Formatadores
// ---------------------------------------------------------------------
function formatarCpf(cpf) {
  const digitos = String(cpf || '').replace(/\D/g, '');
  if (digitos.length !== 11) return cpf || '';
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

const NOMES_MES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
];

function formatarMes(mesAno) {
  if (!/^\d{4}-\d{2}$/.test(String(mesAno || ''))) return mesAno || '';
  const [ano, mes] = String(mesAno).split('-');
  return `${mes}/${ano}`;
}

function nomeMes(mesAno) {
  if (!/^\d{4}-\d{2}$/.test(String(mesAno || ''))) return mesAno || '';
  const [ano, mes] = String(mesAno).split('-');
  return `${NOMES_MES[Number(mes) - 1]}/${ano}`;
}

function formatarData(dataISO) {
  if (!dataISO) return '';
  const texto = String(dataISO);
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) {
    const [ano, mes, dia] = texto.slice(0, 10).split('-');
    return `${dia}/${mes}/${ano}`;
  }
  return texto;
}

function iniciais(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

const ROTULOS_TIPO = {
  COLABORADOR: 'Colaborador',
  LIDER: 'Líder',
  GERENTE: 'Gerente',
  ADMIN_RH: 'Admin RH',
  ADMIN_MASTER: 'Admin Master'
};

const CLASSES_TIPO = {
  COLABORADOR: 'badge--cinza',
  LIDER: 'badge--azul',
  GERENTE: 'badge--verde',
  ADMIN_RH: 'badge--laranja',
  ADMIN_MASTER: 'badge--laranja'
};

const ROTULOS_PAPEL_SETOR = {
  GERENTE: 'Gerente',
  LIDER: 'Líder',
  COLABORADOR: 'Colaborador'
};

const CLASSES_STATUS_SETOR = {
  ATIVO: 'badge--verde',
  PAUSADO: 'badge--laranja'
};

function rotuloPapelSetor(papel) {
  return ROTULOS_PAPEL_SETOR[papel] || papel || '—';
}

function classeStatusSetor(status) {
  return CLASSES_STATUS_SETOR[status] || 'badge--cinza';
}

function rotuloTipo(tipo) {
  return ROTULOS_TIPO[tipo] || tipo || '';
}

function classeTipo(tipo) {
  return CLASSES_TIPO[tipo] || 'badge--cinza';
}

function formatarPontos(valor) {
  const numero = Number(valor) || 0;
  return numero > 0 ? `+${numero}` : String(numero);
}

function mesAtual() {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------
// Criação de elementos (evita innerHTML com dados de usuário)
// ---------------------------------------------------------------------
function el(tag, opcoes = {}) {
  const elemento = document.createElement(tag);

  if (opcoes.classe) elemento.className = opcoes.classe;
  if (opcoes.texto !== undefined && opcoes.texto !== null) {
    elemento.textContent = opcoes.texto;
  }
  if (opcoes.attrs) {
    for (const [chave, valor] of Object.entries(opcoes.attrs)) {
      if (valor !== undefined && valor !== null && valor !== false) {
        elemento.setAttribute(chave, valor);
      }
    }
  }
  if (opcoes.dataset) {
    for (const [chave, valor] of Object.entries(opcoes.dataset)) {
      elemento.dataset[chave] = valor;
    }
  }
  if (opcoes.filhos) {
    for (const filho of opcoes.filhos) {
      if (filho) elemento.appendChild(filho);
    }
  }
  if (opcoes.aoClicar) {
    elemento.addEventListener('click', opcoes.aoClicar);
  }

  return elemento;
}

function badge(texto, classe) {
  return el('span', { classe: `badge ${classe}`, texto });
}

function celula(texto, classe) {
  return el('td', { classe: classe || '', texto: texto === null || texto === undefined ? '' : texto });
}

function limpar(elemento) {
  while (elemento.firstChild) elemento.removeChild(elemento.firstChild);
}

function mostrarCarregando(container, mensagem = 'Carregando...') {
  limpar(container);
  container.appendChild(
    el('div', {
      classe: 'carregando',
      filhos: [el('span', { classe: 'spinner' }), el('span', { texto: mensagem })]
    })
  );
}

function mostrarVazio(container, mensagem) {
  limpar(container);
  container.appendChild(el('div', { classe: 'vazio', texto: mensagem }));
}

function mostrarAviso(container, mensagem, tipo = 'info') {
  limpar(container);
  container.appendChild(el('div', { classe: `aviso aviso--${tipo}`, texto: mensagem }));
}

// ---------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------
function garantirToastContainer() {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = el('div', { classe: 'toast-container', attrs: { 'aria-live': 'polite' } });
    document.body.appendChild(container);
  }
  return container;
}

function toast(mensagem, tipo = '') {
  const container = garantirToastContainer();
  const item = el('div', {
    classe: tipo ? `toast toast--${tipo}` : 'toast',
    texto: mensagem
  });
  container.appendChild(item);
  setTimeout(() => item.remove(), 4200);
}

// ---------------------------------------------------------------------
// Modal de confirmação
// ---------------------------------------------------------------------
function confirmar(mensagem, opcoes = {}) {
  return new Promise((resolver) => {
    const fundo = el('div', { classe: 'modal-fundo', attrs: { role: 'dialog', 'aria-modal': 'true' } });
    const caixa = el('div', { classe: 'modal' });

    const titulo = el('h3', { texto: opcoes.titulo || 'Confirmar ação' });
    const texto = el('p', { texto: mensagem });
    const acoes = el('div', { classe: 'modal__acoes' });

    const cancelar = el('button', {
      classe: 'btn btn--contorno',
      texto: 'Cancelar',
      attrs: { type: 'button' }
    });
    const confirmarBtn = el('button', {
      classe: opcoes.perigo ? 'btn btn--perigo' : 'btn btn--primario',
      texto: opcoes.textoBotao || 'Confirmar',
      attrs: { type: 'button' }
    });

    function fechar(resultado) {
      fundo.remove();
      document.removeEventListener('keydown', aoTeclar);
      resolver(resultado);
    }

    function aoTeclar(evento) {
      if (evento.key === 'Escape') fechar(false);
    }

    cancelar.addEventListener('click', () => fechar(false));
    confirmarBtn.addEventListener('click', () => fechar(true));
    // Fecha apenas quando o clique realmente COMECA no fundo. Assim,
    // selecionar texto em um campo e soltar o mouse fora do modal não
    // fecha a janela por engano.
    fundo.addEventListener('pointerdown', (evento) => {
      if (evento.target === fundo) fechar(false);
    });
    document.addEventListener('keydown', aoTeclar);

    acoes.appendChild(cancelar);
    acoes.appendChild(confirmarBtn);
    caixa.appendChild(titulo);
    caixa.appendChild(texto);
    caixa.appendChild(acoes);
    fundo.appendChild(caixa);
    document.body.appendChild(fundo);
    confirmarBtn.focus();
  });
}

/**
 * Modal simples para pedir um texto (ex.: motivo de reprovação).
 * Resolve com o texto informado ou null se cancelar.
 */
function solicitarTexto(titulo, rotulo, opcoes = {}) {
  return new Promise((resolver) => {
    const fundo = el('div', { classe: 'modal-fundo', attrs: { role: 'dialog', 'aria-modal': 'true' } });
    const caixa = el('div', { classe: 'modal' });
    const form = el('form');
    const grupo = el('div', { classe: 'form-grupo' });
    const idCampo = 'texto-modal';
    const label = el('label', { classe: 'form-label', texto: rotulo, attrs: { for: idCampo } });
    const input = el('input', {
      classe: 'form-input',
      attrs: { id: idCampo, type: 'text', maxlength: '300' }
    });
    if (opcoes.valorInicial) input.value = opcoes.valorInicial;

    grupo.appendChild(label);
    grupo.appendChild(input);
    form.appendChild(grupo);
    form.appendChild(
      el('div', {
        classe: 'modal__acoes',
        filhos: [
          el('button', { classe: 'btn btn--contorno', texto: 'Cancelar', attrs: { type: 'button' } }),
          el('button', { classe: 'btn btn--primario', texto: opcoes.textoBotao || 'Confirmar', attrs: { type: 'submit' } })
        ]
      })
    );

    const [cancelar, confirmarBtn] = form.querySelectorAll('button');

    function fechar(valor) {
      fundo.remove();
      document.removeEventListener('keydown', aoTeclar);
      resolver(valor);
    }

    function aoTeclar(evento) {
      if (evento.key === 'Escape') fechar(null);
    }

    cancelar.addEventListener('click', () => fechar(null));
    // Fecha apenas se o ponteiro desceu sobre o fundo (mesmo motivo do
    // modal de confirmação: evita fechar ao selecionar texto).
    fundo.addEventListener('pointerdown', (evento) => {
      if (evento.target === fundo) fechar(null);
    });
    form.addEventListener('submit', (evento) => {
      evento.preventDefault();
      fechar(input.value.trim());
    });
    document.addEventListener('keydown', aoTeclar);

    caixa.appendChild(el('h3', { texto: titulo }));
    caixa.appendChild(form);
    fundo.appendChild(caixa);
    document.body.appendChild(fundo);
    input.focus();
  });
}

// ---------------------------------------------------------------------
// Pódio reutilizável
// ---------------------------------------------------------------------
function renderizarPodio(container, podio, opcoes = {}) {
  limpar(container);

  if (!podio || podio.length === 0) {
    container.appendChild(
      el('div', {
        classe: 'podio-vazio',
        texto: opcoes.mensagemVazia || 'Ainda não há resultados para este mês.'
      })
    );
    return;
  }

  const wrapper = el('div', { classe: 'podio' });

  for (const item of podio) {
    const posicao = Number(item.posicao) || 0;
    const bloco = el('div', { classe: `podio__item podio__item--${posicao}` });

    bloco.appendChild(
      el('span', { classe: 'podio__lugar', texto: `${posicao}º lugar` })
    );
    bloco.appendChild(el('span', { classe: 'podio__avatar', texto: iniciais(item.nome) }));
    bloco.appendChild(el('span', { classe: 'podio__nome', texto: item.nome }));
    bloco.appendChild(
      el('span', { classe: 'podio__pontos', texto: `${item.pontuacao_final} pts` })
    );

    if (opcoes.mostrarPremio && item.premio) {
      bloco.appendChild(el('span', { classe: 'podio__premio', texto: item.premio }));
    }

    wrapper.appendChild(bloco);
  }

  container.appendChild(wrapper);
}

// ---------------------------------------------------------------------
// Sessão e navegação
// ---------------------------------------------------------------------
const Comum = {
  usuario: null,
  resumo: null,

  async carregarSessao() {
    const dados = await API.get('/auth/me');
    this.usuario = dados.usuario;
    this.resumo = dados.resumo;
    return dados;
  },

  /**
   * Inicializa uma página protegida: carrega a sessão e monta o cabeçalho.
   * Em caso de sessão inválida, volta para o login.
   */
  async iniciarPagina() {
    try {
      await this.carregarSessao();
    } catch (erro) {
      if (erro.status === 401 || erro.status === 403) {
        window.location.href = 'login.html';
        return null;
      }
      toast(erro.message, 'erro');
      return null;
    }

    this.montarCabecalho();
    return this.usuario;
  },

  montarCabecalho() {
    const cabecalho = document.getElementById('app-header');
    if (!cabecalho || !this.usuario) return;

    const paginaAtual = window.location.pathname.split('/').pop() || 'dashboard.html';

    const marca = el('a', {
      classe: 'marca',
      attrs: { href: 'dashboard.html' },
      filhos: [
        el('span', { classe: 'marca__logo', texto: 'C' }),
        el('span', {
          classe: 'marca__texto',
          filhos: [
            el('span', { classe: 'marca__nome', texto: 'Cooperaliança' }),
            el('span', { classe: 'marca__sistema', texto: 'Avaliação de Colaboradores' })
          ]
        })
      ]
    });

    const botaoMenu = el('button', {
      classe: 'menu-toggle',
      texto: 'Menu',
      attrs: {
        type: 'button',
        id: 'menu-toggle',
        'aria-controls': 'nav-principal',
        'aria-expanded': 'false'
      }
    });

    const itens = [
      { href: 'dashboard.html', rotulo: 'Dashboard' },
      { href: 'meu-setor.html', rotulo: 'Meu Setor', visivel: this.resumo.possui_setor || this.resumo.eh_admin },
      { href: 'lancamento.html', rotulo: 'Lançar Evento', visivel: this.resumo.eh_gestor },
      { href: 'ranking.html', rotulo: 'Ranking' },
      { href: 'historico.html', rotulo: 'Histórico' },
      { href: 'admin.html', rotulo: 'Painel Admin', visivel: this.resumo.eh_admin },
      { href: 'fechamento.html', rotulo: 'Fechamento', visivel: this.resumo.eh_admin }
    ];

    const nav = el('nav', {
      classe: 'nav-principal',
      attrs: { id: 'nav-principal', 'aria-label': 'Menu principal' }
    });

    for (const item of itens) {
      if (item.visivel === false) continue;
      const link = el('a', {
        classe: `nav-link${paginaAtual === item.href ? ' ativo' : ''}`,
        texto: item.rotulo,
        attrs: { href: item.href }
      });
      nav.appendChild(link);
    }

    const rodapeNav = el('div', { classe: 'nav-rodape' });
    rodapeNav.appendChild(
      el('span', {
        classe: 'usuario-chip',
        texto: `${this.usuario.nome} · ${rotuloTipo(this.usuario.tipo_usuario)}`
      })
    );

    const sair = el('button', {
      classe: 'btn-sair',
      texto: 'Sair',
      attrs: { type: 'button' }
    });
    sair.addEventListener('click', async () => {
      try {
        await API.post('/auth/logout');
      } catch (erro) {
        // Sessão já inválida: segue para o login.
      }
      window.location.href = 'login.html';
    });
    rodapeNav.appendChild(sair);
    nav.appendChild(rodapeNav);

    botaoMenu.addEventListener('click', () => {
      const aberto = nav.classList.toggle('aberto');
      botaoMenu.setAttribute('aria-expanded', aberto ? 'true' : 'false');
    });

    const interno = el('div', {
      classe: 'app-header__inner',
      filhos: [marca, botaoMenu]
    });

    limpar(cabecalho);
    cabecalho.appendChild(interno);
    cabecalho.appendChild(nav);
  },

  sairDoAdmin() {
    if (!this.resumo || !this.resumo.eh_admin) {
      window.location.href = 'dashboard.html';
      return false;
    }
    return true;
  },

  preencherSelect(select, itens, opcoes = {}) {
    limpar(select);
    const placeholder = el('option', {
      texto: opcoes.placeholder || 'Selecione...',
      attrs: { value: '' }
    });
    select.appendChild(placeholder);

    for (const item of itens) {
      const valor = opcoes.valor ? opcoes.valor(item) : item.id;
      const texto = opcoes.texto ? opcoes.texto(item) : item.nome;
      select.appendChild(el('option', { texto, attrs: { value: valor } }));
    }
  },

  definirCarregandoBotao(botao, carregando, textoOriginal) {
    if (carregando) {
      botao.dataset.textoOriginal = botao.textContent;
      botao.textContent = 'Aguarde...';
      botao.disabled = true;
    } else {
      botao.textContent = textoOriginal || botao.dataset.textoOriginal || botao.textContent;
      botao.disabled = false;
    }
  },

  obterParametro(nome) {
    return new URLSearchParams(window.location.search).get(nome);
  }
};

window.API = API;
window.Comum = Comum;
window.formatarCpf = formatarCpf;
window.formatarMes = formatarMes;
window.nomeMes = nomeMes;
window.formatarData = formatarData;
window.formatarPontos = formatarPontos;
window.iniciais = iniciais;
window.rotuloTipo = rotuloTipo;
window.classeTipo = classeTipo;
window.rotuloPapelSetor = rotuloPapelSetor;
window.classeStatusSetor = classeStatusSetor;
window.mesAtual = mesAtual;
window.el = el;
window.badge = badge;
window.celula = celula;
window.limpar = limpar;
window.confirmar = confirmar;
window.toast = toast;
window.renderizarPodio = renderizarPodio;
window.solicitarTexto = solicitarTexto;
window.mostrarCarregando = mostrarCarregando;
window.mostrarVazio = mostrarVazio;
window.mostrarAviso = mostrarAviso;
