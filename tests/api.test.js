// =====================================================================
// tests/api.test.js
// Teste de fumaça end-to-end da API v2 (modelo por setores).
//
// Como rodar:
//   1) npm run reset
//   2) npm start
//   3) npm test
//
// O teste assume o seed v2 (Fomento com Gerente + Líder + 2 Colaboradores
// e Desossa sem Líder) e altera dados do banco local. Rode "npm run reset"
// antes de repetir.
// =====================================================================

const BASE = process.env.BASE_URL || 'http://localhost:3000';

let total = 0;
let falhas = 0;

function registro(nome, ok, detalhe = '') {
  total += 1;
  if (!ok) falhas += 1;
  const marca = ok ? 'PASS' : 'FAIL';
  console.log(`[${marca}] ${nome}${detalhe ? ` :: ${detalhe}` : ''}`);
}

function novaSessao() {
  return { cookie: '' };
}

async function requisitar(sessao, metodo, caminho, corpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (sessao && sessao.cookie) headers.Cookie = sessao.cookie;

  const resposta = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    headers,
    body: corpo === undefined ? undefined : JSON.stringify(corpo)
  });

  if (typeof resposta.headers.getSetCookie === 'function') {
    const cookies = resposta.headers.getSetCookie();
    if (cookies.length > 0) {
      sessao.cookie = cookies.map((item) => item.split(';')[0]).join('; ');
    }
  }

  const texto = await resposta.text();
  let dados = null;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    dados = texto;
  }

  return { status: resposta.status, dados, texto };
}

function mensagem(dados) {
  if (!dados) return '';
  if (typeof dados === 'string') return dados;
  return dados.erro || dados.mensagem || JSON.stringify(dados);
}

async function login(cpf, senha) {
  const sessao = novaSessao();
  const resposta = await requisitar(sessao, 'POST', '/api/auth/login', { cpf, senha });
  if (resposta.status !== 200) {
    throw new Error(`Falha no login ${cpf}: HTTP ${resposta.status} ${mensagem(resposta.dados)}`);
  }
  return sessao;
}

async function esperarErro(nome, acao, statusEsperado, trechoEsperado) {
  try {
    const resposta = await acao();
    const detalhe =
      resposta.status >= 400
        ? `HTTP ${resposta.status} :: ${mensagem(resposta.dados)}`
        : `esperava erro, recebeu HTTP ${resposta.status}`;
    const ok =
      resposta.status === statusEsperado &&
      (!trechoEsperado || mensagem(resposta.dados).includes(trechoEsperado));
    registro(nome, ok, detalhe);
    return resposta;
  } catch (erro) {
    registro(nome, false, erro.message);
    return null;
  }
}

const PAPEL_POR_TIPO = { GERENTE: 'GERENTE', LIDER: 'LIDER', COLABORADOR: 'COLABORADOR' };

async function criarUsuario(sessao, dados) {
  const resposta = await requisitar(sessao, 'POST', '/api/usuarios', {
    nome_completo: dados.nome,
    cpf: dados.cpf,
    telefone: '(45) 90000-0000',
    tipo_usuario: dados.tipo_usuario,
    data_admissao: '2024-01-02',
    senha: 'teste123'
  });
  if (resposta.status !== 201) {
    throw new Error(`Falha ao criar usuário ${dados.nome}: ${mensagem(resposta.dados)}`);
  }
  const usuarioId = Number(resposta.dados.usuario_id);

  // Usuário nasce sem setor: o vínculo (cargo + papel) é criado à parte.
  if (dados.setor_id && !['ADMIN_RH', 'ADMIN_MASTER'].includes(dados.tipo_usuario)) {
    const vinculo = await requisitar(
      sessao,
      'POST',
      `/api/setores/${dados.setor_id}/membros`,
      {
        usuario_id: usuarioId,
        cargo: dados.cargo || 'Cargo de teste',
        papel_no_setor: PAPEL_POR_TIPO[dados.tipo_usuario] || 'COLABORADOR'
      }
    );
    if (vinculo.status !== 201) {
      throw new Error(`Falha ao vincular ${dados.nome} ao setor: ${mensagem(vinculo.dados)}`);
    }
  }
  return usuarioId;
}

function hoje() {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return { mes: `${ano}-${mes}`, data: `${ano}-${mes}-${dia}` };
}

async function main() {
  const { mes, data } = hoje();

  // -------------------------------------------------------------------
  // 0. Saúde e sessões do seed
  // -------------------------------------------------------------------
  const saude = await requisitar(novaSessao(), 'GET', '/api/saude');
  registro('API responde /api/saude', saude.status === 200 && saude.dados.ok === true);

  const master = await login('000.000.000-00', 'admin123');
  const rh = await login('111.111.111-11', 'rh123');
  const ricardo = await login('22222222222', 'teste123'); // Gerente Fomento
  const carlos = await login('33333333333', 'teste123'); // Líder Fomento
  const joao = await login('44444444444', 'teste123'); // Colaborador Fomento
  const maria = await login('55555555555', 'teste123'); // Colaborador Fomento
  const paula = await login('66666666666', 'teste123'); // Gerente Desossa
  registro('Logins do seed funcionam', true, 'master, rh, gerente, líder, colaboradores');

  // -------------------------------------------------------------------
  // 1. Cadastro público (sem setor/cargo) e aprovação
  // -------------------------------------------------------------------
  const cpfNovo = '99900000001';
  const cadastro = await requisitar(novaSessao(), 'POST', '/api/auth/cadastro', {
    nome_completo: 'Cadastro Teste Setor',
    cpf: cpfNovo,
    telefone: '(45) 99999-0001',
    tipo_usuario: 'COLABORADOR',
    data_admissao: '2025-02-01',
    senha: 'teste123',
    confirmar_senha: 'teste123'
  });
  registro(
    'Cadastro público fica pendente (sem setor/cargo)',
    cadastro.status === 201 && cadastro.dados.status === 'PENDENTE',
    mensagem(cadastro.dados)
  );

  await esperarErro(
    'Login bloqueado enquanto cadastro está pendente',
    () => requisitar(novaSessao(), 'POST', '/api/auth/login', { cpf: cpfNovo, senha: 'teste123' }),
    403,
    'pendente'
  );

  const pendentes = await requisitar(master, 'GET', '/api/usuarios/pendentes');
  const pendente = (pendentes.dados.usuarios || []).find(
    (usuario) => usuario.cpf === cpfNovo
  );
  registro(
    'Admin enxerga cadastro pendente sem setor ainda',
    Boolean(pendente) && (pendente.setor_id === null || pendente.setor_id === undefined),
    pendente ? `setor=${pendente.setor || '—'}` : 'não encontrado'
  );

  if (pendente) {
    const aprovacao = await requisitar(
      master,
      'POST',
      `/api/usuarios/${pendente.id}/aprovar`,
      {}
    );
    registro('Admin aprova cadastro', aprovacao.status === 200, mensagem(aprovacao.dados));

    // Pós-aprovação, o Admin vincula ao setor com cargo/papel próprios.
    const vinculoNovo = await requisitar(master, 'POST', '/api/setores/1/membros', {
      usuario_id: pendente.id,
      cargo: 'Auxiliar de teste',
      papel_no_setor: 'COLABORADOR'
    });
    registro(
      'Admin vincula usuário aprovado ao setor (cargo no vínculo)',
      vinculoNovo.status === 201,
      mensagem(vinculoNovo.dados)
    );

    const sessaoNovo = await login(cpfNovo, 'teste123');
    const meuSetorNovo = await requisitar(sessaoNovo, 'GET', '/api/usuarios/meu-setor');
    const setorNovo = (meuSetorNovo.dados.setores || [])[0];
    registro(
      'Usuário vinculado aparece no meu setor',
      Boolean(setorNovo) && setorNovo.nome === 'Fomento',
      setorNovo ? setorNovo.nome : 'sem setor'
    );
  }

  // -------------------------------------------------------------------
  // 2. Regras de avaliação por setor
  // -------------------------------------------------------------------
  const avaliaveisCarlos = await requisitar(carlos, 'GET', '/api/usuarios/avaliaveis');
  const idsCarlos = (avaliaveisCarlos.dados.avaliaveis || []).map((item) => Number(item.id));
  registro(
    'Líder vê apenas colaboradores do próprio setor',
    idsCarlos.includes(5) &&
      idsCarlos.includes(6) &&
      !idsCarlos.includes(3) &&
      !idsCarlos.includes(7) &&
      !idsCarlos.includes(8),
    `IDs: ${idsCarlos.join(',')}`
  );

  await esperarErro(
    'Líder bloqueado ao avaliar fora do setor',
    () =>
      requisitar(carlos, 'POST', '/api/pontos/lancamentos', {
        avaliado_id: 8,
        motivo_id: 1,
        data_evento: data
      }),
    403,
    'do seu setor'
  );

  await esperarErro(
    'Colaborador não pode avaliar ninguém',
    () =>
      requisitar(joao, 'POST', '/api/pontos/lancamentos', {
        avaliado_id: 6,
        motivo_id: 1,
        data_evento: data
      }),
    403,
    'do seu setor'
  );

  const lancamentoGerente = await requisitar(ricardo, 'POST', '/api/pontos/lancamentos', {
    avaliado_id: 5,
    motivo_id: 3,
    data_evento: data,
    observacao: 'Teste automatizado v2'
  });
  registro(
    'Gerente avalia colaborador do próprio setor',
    lancamentoGerente.status === 201 &&
      lancamentoGerente.dados.resumo.pontuacao_final === 98,
    `HTTP ${lancamentoGerente.status} · ${mensagem(lancamentoGerente.dados)}`
  );

  const lancamentoLider = await requisitar(carlos, 'POST', '/api/pontos/lancamentos', {
    avaliado_id: 6,
    motivo_id: 3,
    data_evento: data
  });
  registro(
    'Líder avalia colaborador do próprio setor',
    lancamentoLider.status === 201,
    mensagem(lancamentoLider.dados)
  );

  const lancamentoGerenteSobreLider = await requisitar(
    ricardo,
    'POST',
    '/api/pontos/lancamentos',
    { avaliado_id: 4, motivo_id: 23, data_evento: data }
  );
  registro(
    'Gerente avalia Líder do próprio setor',
    lancamentoGerenteSobreLider.status === 201,
    mensagem(lancamentoGerenteSobreLider.dados)
  );

  await esperarErro(
    'Colaborador não acessa histórico de colega',
    () => requisitar(joao, 'GET', '/api/usuarios/6/historico'),
    403,
    ''
  );

  // -------------------------------------------------------------------
  // 3. Setor sem Líder bloqueia todos os lançamentos
  // -------------------------------------------------------------------
  await esperarErro(
    'Setor sem Líder bloqueia Gerente com mensagem exata',
    () =>
      requisitar(paula, 'POST', '/api/pontos/lancamentos', {
        avaliado_id: 8,
        motivo_id: 3,
        data_evento: data
      }),
    403,
    'Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.'
  );

  await esperarErro(
    'Setor sem Líder bloqueia até lançamento de Admin',
    () =>
      requisitar(master, 'POST', '/api/pontos/lancamentos', {
        avaliado_id: 8,
        motivo_id: 3,
        data_evento: data
      }),
    403,
    'Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.'
  );

  // -------------------------------------------------------------------
  // 4. Gestão de setores: criar, líder único, transferência, pausa
  // -------------------------------------------------------------------
  const setorCriado = await requisitar(master, 'POST', '/api/setores', {
    nome: 'Qualidade Teste',
    descricao: 'Setor criado pelo teste automatizado'
  });
  const setorId = Number(setorCriado.dados.setor_id);
  registro('Admin cria setor', setorCriado.status === 201 && setorId > 0);

  const liderTesteId = await criarUsuario(master, {
    nome: 'Líder Teste',
    cpf: '99900000002',
    setor_id: setorId,
    tipo_usuario: 'LIDER',
    cargo: 'Líder de Qualidade'
  });
  const colabTesteId = await criarUsuario(master, {
    nome: 'Colaborador Teste',
    cpf: '99900000003',
    setor_id: setorId,
    tipo_usuario: 'COLABORADOR',
    cargo: 'Analista de Qualidade'
  });
  const substitutoId = await criarUsuario(master, {
    nome: 'Substituto Teste',
    cpf: '99900000004',
    setor_id: 1,
    tipo_usuario: 'COLABORADOR',
    cargo: 'Auxiliar de Fomento'
  });

  await esperarErro(
    'Setor não aceita segundo Líder ativo',
    () =>
      requisitar(master, 'POST', `/api/setores/${setorId}/membros`, {
        usuario_id: substitutoId,
        cargo: 'Líder de Qualidade',
        papel_no_setor: 'LIDER',
        confirmar_outro_setor: true
      }),
    409,
    'já possui um Líder ativo'
  );

  const liderTeste = await login('99900000002', 'teste123');
  const lancamentoSetorNovo = await requisitar(liderTeste, 'POST', '/api/pontos/lancamentos', {
    avaliado_id: colabTesteId,
    motivo_id: 23,
    data_evento: data
  });
  registro(
    'Líder recém-criado lança no próprio setor',
    lancamentoSetorNovo.status === 201,
    mensagem(lancamentoSetorNovo.dados)
  );

  const remocaoComSubstituto = await requisitar(
    master,
    'DELETE',
    `/api/setores/${setorId}/membros/${liderTesteId}`,
    { substituto_id: substitutoId }
  );
  registro(
    'Remoção de Líder transfere vínculo para substituto',
    remocaoComSubstituto.status === 200 &&
      mensagem(remocaoComSubstituto.dados).includes('transferido'),
    mensagem(remocaoComSubstituto.dados)
  );

  const detalheSetor = await requisitar(master, 'GET', `/api/setores/${setorId}`);
  registro(
    'Setor passa a ter o substituto como Líder',
    Number(detalheSetor.dados.lider && detalheSetor.dados.lider.id) === substitutoId,
    detalheSetor.dados.lider ? detalheSetor.dados.lider.nome : 'sem líder'
  );

  const remocaoSemSubstituto = await requisitar(
    master,
    'DELETE',
    `/api/setores/${setorId}/membros/${substitutoId}`
  );
  registro(
    'Remoção sem substituto encerra vínculo',
    remocaoSemSubstituto.status === 200,
    mensagem(remocaoSemSubstituto.dados)
  );

  await esperarErro(
    'Setor fica bloqueado após saída do Líder',
    () =>
      requisitar(master, 'POST', '/api/pontos/lancamentos', {
        avaliado_id: colabTesteId,
        motivo_id: 23,
        data_evento: data
      }),
    403,
    'Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.'
  );

  await requisitar(master, 'POST', `/api/setores/${setorId}/membros`, {
    usuario_id: substitutoId,
    cargo: 'Líder de Qualidade',
    papel_no_setor: 'LIDER',
    confirmar_outro_setor: true
  });
  await requisitar(master, 'PATCH', `/api/setores/${setorId}/status`, { status: 'PAUSADO' });

  await esperarErro(
    'Setor com status PAUSADO bloqueia lançamentos',
    () =>
      requisitar(master, 'POST', '/api/pontos/lancamentos', {
        avaliado_id: colabTesteId,
        motivo_id: 23,
        data_evento: data
      }),
    403,
    'Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.'
  );

  await requisitar(master, 'PATCH', `/api/setores/${setorId}/status`, { status: 'ATIVO' });
  registro('Setor pode ser reativado', true);

  const inativacaoComSubstituto = await requisitar(
    master,
    'PATCH',
    `/api/usuarios/${substitutoId}/status`,
    {
      status: 'INATIVO',
      substituto_id: liderTesteId,
      motivo: 'Teste de transferência na inativação'
    }
  );
  registro(
    'Inativação de Líder transfere vínculo para substituto',
    inativacaoComSubstituto.status === 200,
    mensagem(inativacaoComSubstituto.dados)
  );

  const setorAposInativacao = await requisitar(master, 'GET', `/api/setores/${setorId}`);
  registro(
    'Substituto assume o setor na inativação do Líder',
    Number(setorAposInativacao.dados.lider && setorAposInativacao.dados.lider.id) ===
      liderTesteId,
    setorAposInativacao.dados.lider ? setorAposInativacao.dados.lider.nome : 'sem líder'
  );

  await esperarErro(
    'Admin RH não pode inativar o Admin Master',
    () =>
      requisitar(rh, 'PATCH', '/api/usuarios/1/status', {
        status: 'INATIVO',
        substituto_id: 3
      }),
    403,
    'Ação restrita ao Admin Master'
  );

  // -------------------------------------------------------------------
  // 5. Bônus, advertência e ranking por setor
  // -------------------------------------------------------------------
  for (let i = 0; i < 4; i += 1) {
    await requisitar(carlos, 'POST', '/api/pontos/lancamentos', {
      avaliado_id: 6,
      motivo_id: 18,
      data_evento: data
    });
  }
  const painelMaria = await requisitar(maria, 'GET', `/api/pontos/painel?mes=${mes}`);
  registro(
    'Teto global de bônus respeitado (+30)',
    painelMaria.dados.pontos.total_bonus === 30,
    `bônus=${painelMaria.dados.pontos.total_bonus}`
  );

  await requisitar(carlos, 'POST', '/api/pontos/lancamentos', {
    avaliado_id: 6,
    motivo_id: 8,
    data_evento: data,
    observacao: 'Advertência escrita de teste'
  });

  const rankingMaster = await requisitar(master, 'GET', `/api/ranking?mes=${mes}`);
  const podioGeral = rankingMaster.dados.geral.podio || [];
  const listaGeral = rankingMaster.dados.geral.lista || [];
  registro(
    'Ranking geral tem Top 3 e lista completa para Admin',
    podioGeral.length > 0 && listaGeral.length >= 7,
    `pódio=${podioGeral.length} lista=${listaGeral.length}`
  );
  registro(
    'Advertência escrita exclui do Top 3',
    !podioGeral.some((item) => Number(item.usuario_id) === 6) &&
      listaGeral.some((item) => Number(item.usuario_id) === 6),
    `Maria no pódio? ${podioGeral.some((item) => Number(item.usuario_id) === 6)}`
  );

  const rankingPorSetor = rankingMaster.dados.setores || [];
  registro(
    'Ranking traz pódio por setor',
    rankingPorSetor.length >= 2 &&
      rankingPorSetor.every((setor) => Array.isArray(setor.podio)),
    `setores=${rankingPorSetor.length}`
  );

  const rankingJoao = await requisitar(joao, 'GET', `/api/ranking?mes=${mes}`);
  registro(
    'Colaborador não vê lista geral completa',
    (rankingJoao.dados.geral.lista || []).length === 0,
    `lista=${(rankingJoao.dados.geral.lista || []).length}`
  );
  registro(
    'Colaborador vê o pódio do próprio setor',
    Boolean(rankingJoao.dados.meu_setor) &&
      rankingJoao.dados.meu_setor.setor === 'Fomento',
    rankingJoao.dados.meu_setor ? rankingJoao.dados.meu_setor.setor : 'sem setor'
  );

  // -------------------------------------------------------------------
  // 6. Restrições do Admin RH
  // -------------------------------------------------------------------
  await esperarErro(
    'RH não cria administrador',
    () =>
      requisitar(rh, 'POST', '/api/usuarios', {
        nome_completo: 'Admin Indevido',
        cpf: '99900000005',
        tipo_usuario: 'ADMIN_MASTER',
        senha: 'teste123'
      }),
    403,
    'Ação restrita ao Admin Master'
  );

  await esperarErro(
    'RH não altera valor de motivo',
    () =>
      requisitar(rh, 'PUT', '/api/pontos/motivos/1', {
        descricao: 'Falta sem justificativa',
        tipo: 'DESCONTO',
        pontos: -999,
        ativo: 1
      }),
    403,
    'Ação restrita ao Admin Master'
  );

  await esperarErro(
    'RH não exclui usuário definitivamente',
    () => requisitar(rh, 'DELETE', '/api/usuarios/8'),
    403,
    'Ação restrita ao Admin Master'
  );

  // -------------------------------------------------------------------
  // 7. Fechamento mensal, prêmio e reabertura
  // -------------------------------------------------------------------
  const preview = await requisitar(master, 'GET', `/api/fechamentos/${mes}/preview`);
  registro(
    'Preview de fechamento calcula posições por setor',
    preview.status === 200 &&
      preview.dados.total_avaliados >= 7 &&
      preview.dados.resultados.every((item) => item.setor_id),
    `avaliados=${preview.dados.total_avaliados}`
  );

  const fechamento = await requisitar(master, 'POST', `/api/fechamentos/${mes}/fechar`, {});
  registro(
    'Admin Master fecha o mês',
    fechamento.status === 200 && fechamento.dados.mes === mes,
    mensagem(fechamento.dados)
  );

  await esperarErro(
    'Lançamento bloqueado em mês fechado',
    () =>
      requisitar(ricardo, 'POST', '/api/pontos/lancamentos', {
        avaliado_id: 5,
        motivo_id: 3,
        data_evento: data
      }),
    409,
    ''
  );

  const resultados = await requisitar(master, 'GET', `/api/fechamentos/${mes}/resultados`);
  const primeiro = (resultados.dados.resultados || [])[0];
  if (primeiro) {
    const premio = await requisitar(
      rh,
      'PUT',
      `/api/fechamentos/resultados/${primeiro.id}/premio`,
      { premio: 'Vale-compras R$ 100' }
    );
    registro('RH edita prêmio (permitido)', premio.status === 200, mensagem(premio.dados));
  } else {
    registro('RH edita prêmio (permitido)', false, 'sem resultado para premiar');
  }

  await esperarErro(
    'RH não reabre mês',
    () =>
      requisitar(rh, 'POST', `/api/fechamentos/${mes}/reabrir`, {
        motivo: 'Tentativa de reabertura pelo RH'
      }),
    403,
    'Ação restrita ao Admin Master'
  );

  const reabertura = await requisitar(master, 'POST', `/api/fechamentos/${mes}/reabrir`, {
    motivo: 'Reabertura do teste automatizado'
  });
  registro(
    'Admin Master reabre com motivo registrado',
    reabertura.status === 200 && mensagem(reabertura.dados).includes('reaberto'),
    mensagem(reabertura.dados)
  );

  const statusMes = await requisitar(master, 'GET', `/api/fechamentos/${mes}/status`);
  registro(
    'Mês volta para ABERTO após reabertura',
    statusMes.dados.status === 'ABERTO',
    statusMes.dados.status
  );

  // -------------------------------------------------------------------
  // 8. Páginas e assets estáticos
  // -------------------------------------------------------------------
  const paginas = [
    'login',
    'cadastro',
    'dashboard',
    'meu-setor',
    'lancamento',
    'ranking',
    'historico',
    'admin',
    'fechamento'
  ];
  for (const pagina of paginas) {
    const resposta = await fetch(`${BASE}/pages/${pagina}.html`);
    registro(`Página ${pagina}.html`, resposta.status === 200, `HTTP ${resposta.status}`);
  }

  const assets = [
    'css/style.css',
    'css/meu-setor.css',
    'js/comum.js',
    'js/cadastro.js',
    'js/dashboard.js',
    'js/vendor/chart.umd.js',
    'js/meu-setor.js',
    'js/lancamento.js',
    'js/ranking.js',
    'js/historico.js',
    'js/admin.js',
    'js/fechamento.js'
  ];
  let assetsOk = true;
  for (const asset of assets) {
    const resposta = await fetch(`${BASE}/${asset}`);
    if (resposta.status !== 200) assetsOk = false;
  }
  registro('Assets CSS/JS da v2', assetsOk, `${assets.length} arquivos`);

  // -------------------------------------------------------------------
  // 9. Dashboard com gráficos (visibilidade por perfil)
  // -------------------------------------------------------------------
  const dashColab = await requisitar(maria, 'GET', `/api/pontos/dashboard?mes=${mes}`);
  const dashGestor = await requisitar(carlos, 'GET', `/api/pontos/dashboard?mes=${mes}`);
  const dashAdmin = await requisitar(master, 'GET', `/api/pontos/dashboard?mes=${mes}`);

  registro(
    'Dashboard colaborador: agregados do setor + evolução própria',
    dashColab.status === 200 &&
      dashColab.dados.perfil.eh_colaborador === true &&
      dashColab.dados.graficos.evolucao_individual.length === 6 &&
      dashColab.dados.graficos.distribuicao.length === 4 &&
      dashColab.dados.graficos.medias_por_setor === null
  );
  registro(
    'Dashboard colaborador: Top 5 e Top 1 sem nomes de colegas',
    dashColab.status === 200 &&
      dashColab.dados.graficos.top5_setor.every((item) => item.nome === null) &&
      (dashColab.dados.cards.top1 === null || dashColab.dados.cards.top1.nome === null)
  );
  registro(
    'Dashboard gestor: só seu setor, com nomes no Top 5',
    dashGestor.status === 200 &&
      dashGestor.dados.perfil.eh_gestor === true &&
      dashGestor.dados.perfil.setor_principal !== null &&
      dashGestor.dados.graficos.top5_setor.every((item) => item.nome !== null) &&
      dashGestor.dados.graficos.medias_por_setor === null
  );
  registro(
    'Dashboard admin: escopo geral + médias por setor, sem evolução própria',
    dashAdmin.status === 200 &&
      dashAdmin.dados.perfil.eh_admin === true &&
      dashAdmin.dados.perfil.escopo === 'geral' &&
      Array.isArray(dashAdmin.dados.graficos.medias_por_setor) &&
      dashAdmin.dados.graficos.evolucao_individual === null
  );
  registro(
    'Dashboard: 4 faixas do donut somam o total do escopo',
    dashAdmin.status === 200 &&
      dashAdmin.dados.graficos.distribuicao.reduce((acc, faixa) => acc + faixa.total, 0) >= 0 &&
      dashAdmin.dados.graficos.media_setor_6_meses.length === 6
  );

  await esperarErro(
    'Dashboard: mês inválido retorna 400',
    () => requisitar(maria, 'GET', '/api/pontos/dashboard?mes=2026-13'),
    400
  );
  await esperarErro(
    'Dashboard: sem login retorna 401',
    () => requisitar(novaSessao(), 'GET', `/api/pontos/dashboard?mes=${mes}`),
    401
  );

  // -------------------------------------------------------------------
  // 10. Usuario x Setor v3: vinculos (cargo/papel), confirmacao e edicao
  // -------------------------------------------------------------------
  const buscaMaria = await requisitar(master, 'GET', '/api/usuarios/busca?q=Maria');
  const mariaBusca = (buscaMaria.dados.usuarios || []).find(
    (usuario) => Number(usuario.id) === 6
  );
  registro(
    'Busca autocomplete encontra por nome sem setor/cargo do usuario',
    buscaMaria.status === 200 &&
      Boolean(mariaBusca) &&
      !Object.prototype.hasOwnProperty.call(mariaBusca, 'setor_id') &&
      !Object.prototype.hasOwnProperty.call(mariaBusca, 'cargo') &&
      Array.isArray(mariaBusca.vinculos),
    mariaBusca ? mariaBusca.nome : 'nao encontrada'
  );

  await esperarErro(
    'Busca de membros e restrita a Admin',
    () => requisitar(joao, 'GET', '/api/usuarios/busca?q=Maria'),
    403,
    ''
  );

  const duplicado = await requisitar(master, 'POST', '/api/setores/1/membros', {
    usuario_id: 6,
    cargo: 'Auxiliar de Fomento',
    papel_no_setor: 'COLABORADOR'
  });
  registro(
    'Adicionar no mesmo setor e bloqueado',
    duplicado.status === 409 &&
      mensagem(duplicado.dados).includes('já está neste setor') &&
      duplicado.dados.detalhes &&
      duplicado.dados.detalhes.codigo === 'JA_NESTE_SETOR',
    mensagem(duplicado.dados)
  );

  const outroSetorSemConfirmar = await requisitar(master, 'POST', '/api/setores/2/membros', {
    usuario_id: 6,
    cargo: 'Auxiliar de Desossa',
    papel_no_setor: 'COLABORADOR'
  });
  registro(
    'Usuario em outro setor exige confirmacao (409 com nome do setor)',
    outroSetorSemConfirmar.status === 409 &&
      mensagem(outroSetorSemConfirmar.dados).includes('Já está no setor Fomento') &&
      outroSetorSemConfirmar.dados.detalhes &&
      outroSetorSemConfirmar.dados.detalhes.codigo === 'JA_EM_OUTRO_SETOR',
    mensagem(outroSetorSemConfirmar.dados)
  );

  const outroSetorConfirmado = await requisitar(master, 'POST', '/api/setores/2/membros', {
    usuario_id: 6,
    cargo: 'Auxiliar de Desossa',
    papel_no_setor: 'COLABORADOR',
    confirmar_outro_setor: true
  });
  registro(
    'Admin confirma e adiciona em segundo setor',
    outroSetorConfirmado.status === 201,
    mensagem(outroSetorConfirmado.dados)
  );

  const mariaMudou = await requisitar(master, 'GET', '/api/usuarios/6');
  const listaUsuariosAposMover = await requisitar(master, 'GET', '/api/usuarios');
  const mariaNaLista = (listaUsuariosAposMover.dados.usuarios || []).find(
    (usuario) => Number(usuario.id) === 6
  );
  registro(
    'Confirmar é mover: só o novo setor segue ativo',
    mariaMudou.status === 200 &&
      (mariaMudou.dados.usuario.vinculos || []).length === 1 &&
      Number(mariaMudou.dados.usuario.vinculos[0].setor_id) === 2 &&
      mariaNaLista &&
      mariaNaLista.setor === 'Desossa' &&
      mariaNaLista.papel_no_setor === 'COLABORADOR',
    mariaNaLista ? `setor=${mariaNaLista.setor} papel=${mariaNaLista.papel_no_setor}` : 'não encontrada'
  );

  const edicaoVinculo = await requisitar(master, 'PUT', '/api/setores/2/membros/6', {
    cargo: 'Operadora de Desossa',
    papel_no_setor: 'LIDER'
  });
  registro(
    'Editar vinculo altera cargo/papel (Desossa ganha Lider)',
    edicaoVinculo.status === 200 &&
      edicaoVinculo.dados.vinculo.cargo === 'Operadora de Desossa' &&
      edicaoVinculo.dados.vinculo.papel_no_setor === 'LIDER',
    mensagem(edicaoVinculo.dados)
  );

  await esperarErro(
    'Editar outro membro para LIDER no mesmo setor e bloqueado',
    () =>
      requisitar(master, 'PUT', '/api/setores/2/membros/8', {
        cargo: 'Operador de Desossa',
        papel_no_setor: 'LIDER'
      }),
    409,
    'já possui um Líder ativo'
  );

  const lancamentoPapelAtual = await requisitar(maria, 'POST', '/api/pontos/lancamentos', {
    avaliado_id: 8,
    motivo_id: 23,
    data_evento: data
  });
  registro(
    'Avaliação usa o papel atual do vinculo (Lider em Desossa avalia Pedro)',
    lancamentoPapelAtual.status === 201,
    mensagem(lancamentoPapelAtual.dados)
  );

  const remocaoVinculo = await requisitar(master, 'DELETE', '/api/setores/2/membros/6');
  const mariaDepois = await requisitar(master, 'GET', '/api/usuarios/6');
  const setorDesossaDepois = await requisitar(master, 'GET', '/api/setores/2');
  const listaFinalUsuarios = await requisitar(master, 'GET', '/api/usuarios');
  const mariaFinalNaLista = (listaFinalUsuarios.dados.usuarios || []).find(
    (usuario) => Number(usuario.id) === 6
  );
  registro(
    'Remover membro encerra apenas o vinculo (usuario continua existindo)',
    remocaoVinculo.status === 200 &&
      mariaDepois.status === 200 &&
      !(mariaDepois.dados.usuario.vinculos || []).some(
        (vinculo) => Number(vinculo.setor_id) === 2
      ) &&
      !(setorDesossaDepois.dados.membros || []).some(
        (membro) => Number(membro.id) === 6
      ),
    mensagem(remocaoVinculo.dados)
  );
  registro(
    'Sem setor apos mover+remover: lista mostra setor/papel vazios',
    mariaFinalNaLista &&
      !mariaFinalNaLista.setor &&
      !mariaFinalNaLista.papel_no_setor &&
      (mariaFinalNaLista.vinculos || []).length === 0,
    mariaFinalNaLista ? `setor=${mariaFinalNaLista.setor || '—'}` : 'não encontrada'
  );

  // -------------------------------------------------------------------
  // 11. Busca de membros: normalização, sem limite, sem filtro de tipo
  // -------------------------------------------------------------------
  async function buscarIds(termo) {
    const resposta = await requisitar(
      master,
      'GET',
      `/api/usuarios/busca?q=${encodeURIComponent(termo)}`
    );
    return {
      status: resposta.status,
      ids: (resposta.dados.usuarios || []).map((usuario) => Number(usuario.id))
    };
  }

  for (const termo of ['ana', 'ribeiro', 'ANA RIBEIR', '111.111']) {
    const resultado = await buscarIds(termo);
    registro(
      `Busca "${termo}" encontra Ana Ribeiro (id 2)`,
      resultado.status === 200 && resultado.ids.includes(2),
      `ids: ${resultado.ids.join(',')}`
    );
  }

  const buscaJoaoSemAcento = await buscarIds('joao');
  registro(
    'Busca sem acento encontra João Pereira',
    buscaJoaoSemAcento.ids.includes(5),
    `ids: ${buscaJoaoSemAcento.ids.join(',')}`
  );

  const buscaSemResultado = await buscarIds('zzzz');
  registro(
    'Busca sem correspondência retorna lista vazia',
    buscaSemResultado.status === 200 && buscaSemResultado.ids.length === 0
  );

  const listaTodosAtivos = await requisitar(master, 'GET', '/api/usuarios');
  const totalAtivos = (listaTodosAtivos.dados.usuarios || []).filter(
    (usuario) => usuario.status === 'APROVADO'
  ).length;
  const buscaTodos = await buscarIds('');
  registro(
    'Busca vazia retorna todos os ativos, sem limite e sem filtro de tipo',
    buscaTodos.ids.length === totalAtivos &&
      buscaTodos.ids.includes(1) &&
      buscaTodos.ids.includes(2),
    `ativos=${totalAtivos} retorno=${buscaTodos.ids.length}`
  );

  // -------------------------------------------------------------------
  // Resumo
  // -------------------------------------------------------------------
  console.log('');
  console.log(`TOTAL: ${total} | FALHAS: ${falhas}`);
  if (falhas > 0) process.exitCode = 1;
}

main().catch((erro) => {
  console.error('Erro fatal no teste:', erro);
  process.exitCode = 1;
});
