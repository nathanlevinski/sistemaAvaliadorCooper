# Sistema de Avaliação Cooperaliança

Sistema interno de avaliação mensal de colaboradores da **Cooperaliança**.
Versão de teste local, com dados fictícios, construída em **Node.js + Express + SQLite** e preparada para migrar para **PostgreSQL** sem reescrever os models.

Identidade visual: verde escuro `#1A3C2A`, laranja `#F28C28` e branco. Layout mobile first, com botões grandes e foco no uso em celular no chão de fábrica.

---

## 1. O que o sistema faz

- Cadastro público com setor obrigatório e aprovação posterior do Admin (`PENDENTE → APROVADO`).
- Avaliação mensal por **setor**: Gerente avalia Líder e Colaborador do setor; Líder avalia Colaborador; Colaborador não avalia ninguém.
- Pontuação de **100 pontos** por mês, com descontos, bônus, piso em 0 e teto de bônus de +30.
- Ranking **geral** e **por setor**, com pódio Top 3, desempates e regras de justiça.
- Setor sem Líder ativo bloqueia todos os lançamentos com a mensagem oficial de pausa.
- Fechamento mensal com prévia, publicação, premiação editável e reabertura formal.
- Histórico permanente por colaborador, promoções, trocas de setor e substituições.
- Painel administrativo com aprovações, usuários, setores, motivos, auditoria e relatórios CSV.
- Dois níveis de administração: **Admin Master** e **Admin RH**.
- **Dashboard com gráficos** (Chart.js local, offline): 4 cards de indicadores e 6 gráficos com dados reais do mês/setor, respeitando a visibilidade por perfil (ver seção 1.1).

### 1.1 Dashboard com gráficos

A tela `public/pages/dashboard.html` exibe, abaixo do painel pessoal, uma seção de gráficos alimentada por `GET /api/pontos/dashboard?mes=AAAA-MM` e renderizada com **Chart.js 4.4.1 servido localmente** em `public/js/vendor/chart.umd.js` (sem CDN, funciona offline na rede interna). Os gráficos são responsivos e mostram o valor ao tocar/passar o mouse.

Cards do topo: **média do setor**, **Top 1 do mês**, **alertas (abaixo de 70)** e **dias para fechar o mês**.

| # | Gráfico | Tipo | Quem vê |
| --- | --- | --- | --- |
| 1 | Média do setor, últimos 6 meses | Linha | Admin (geral), Líder/Gerente e Colaborador (seu setor) |
| 2 | Top 5 do setor no mês atual | Barras horizontais | Admin/Gestor com nomes; **colaborador sem nomes de colegas** |
| 3 | Distribuição 110+ / 90–109 / 70–89 / <70 | Donut | Admin (geral), demais no seu setor |
| 4 | Top 5 motivos de desconto do mês | Barras | Somente agregados (sem detalhe de pessoas) |
| 5 | Média por setor no mês (comparativo) | Barras | **Somente Admin** |
| 6 | Evolução individual mês a mês, com promoção destacada | Linha | **Somente o próprio** usuário |

> O contexto completo da sessão de desenvolvimento (histórico, decisões e estado atual) está no arquivo `contexto.txt` na raiz do repositório.

---

## 2. Requisitos

- Node.js **18.18 ou superior** (testado no Node 24).
- npm.
- Nenhum banco externo é necessário na versão de teste (SQLite embutido).

> Observação: `better-sqlite3` está fixado em `^12.2.0` para funcionar nas versões atuais do Node (20/22/24). Em instalações antigas pode ser necessário compilar o módulo nativo; o `npm install` já resolve isso na maioria dos ambientes.

---

## 3. Como executar

```bash
npm install
npm start
```

O `npm start` executa o script de migração (cria o schema e popula os dados fictícios na primeira vez) e sobe o servidor em:

- Local: **http://localhost:3000**
- Rede local: o console mostra o IP, algo como `http://192.168.x.x:3000`

A raiz `/` redireciona para `/pages/login.html`.

### 3.1 Baixar o projeto e rodar em outra máquina (passo a passo)

O projeto está publicado em **https://github.com/nathanlevinski/sistemaAvaliadorCooper**.
Não é necessário ter Git instalado nesta opção.

#### Passo 1 — Baixar o projeto

1. Abra o link do repositório no navegador da outra máquina.
2. Clique no botão verde **Code** e depois em **Download ZIP**.
3. Salve o arquivo, clique com o botão direito e escolha **Extrair Tudo**.
4. Extraia para um caminho simples, sem espaços, por exemplo:
   `C:\Cooperalianca\sistemaAvaliadorCooper`

> Importante: rode o projeto na pasta **extraída**, não dentro do arquivo ZIP.

#### Passo 2 — Instalar o Node.js (só na primeira vez)

1. Acesse **https://nodejs.org** e baixe a versão **LTS** (20 ou superior).
2. Instale com as opções padrão (Next → Next → Install).
3. Abra um terminal novo e confirme:
   ```bash
   node -v
   npm -v
   ```
   Devem aparecer as versões (ex.: `v22.x.x` e `10.x.x`).

#### Passo 3 — Abrir o terminal na pasta do projeto

No Windows, abra a pasta extraída no Explorador de Arquivos, clique na barra de endereço, digite `cmd` e pressione **Enter**.

Confirme que está na pasta certa (deve listar o `package.json`):
```bash
dir package.json
```

#### Passo 4 — Instalar as dependências

```bash
npm install
```

Aguarde alguns minutos. Será criada a pasta `node_modules` (não vem no ZIP).

#### Passo 5 — Iniciar o sistema

```bash
npm start
```

O terminal mostrará algo como:

```
Local:   http://localhost:3000
Rede:    http://192.168.x.x:3000
```

**Mantenha essa janela aberta** enquanto estiver usando o sistema.

#### Passo 6 — Acessar no navegador

1. Abra o navegador na mesma máquina e acesse **http://localhost:3000**.
2. Entre com o Admin Master:
   - CPF: `000.000.000-00`
   - Senha: `admin123`

Na primeira execução o banco `database/cooperalianca.db` é criado automaticamente com schema e dados fictícios. O banco **não** vem no ZIP e **não** vai para o GitHub; cada máquina tem o seu banco local.

#### Passo 7 — Acessar de outro celular/computador da mesma rede (opcional)

1. Use o endereço de **Rede** mostrado no terminal (ex.: `http://192.168.3.253:3000`).
2. Na primeira vez o Windows pode perguntar sobre o firewall: permita o acesso em **Redes privadas**.

#### Passo 8 — Parar o sistema

Volte ao terminal e pressione **Ctrl + C**.

#### Passo 9 — Abrir novamente depois

Não precisa instalar de novo. Basta abrir o terminal na pasta e rodar:
```bash
npm start
```

#### Passo 10 — Atualizar com uma versão nova

1. Baixe o novo ZIP e extraia em outra pasta.
2. Copie o arquivo `database/cooperalianca.db` da pasta antiga para a nova (se quiser manter os dados lançados).
3. Rode `npm install` e `npm start` na pasta nova.

> Se o `npm install` falhar por bloqueio de rede/proxy da empresa, peça liberação para o registro `https://registry.npmjs.org` e para o download de binários do `better-sqlite3`.

#### Alternativa: clonar com Git

Se a máquina tiver Git instalado:

```bash
git clone https://github.com/nathanlevinski/sistemaAvaliadorCooper.git
cd sistemaAvaliadorCooper
npm install
npm start
```

Para atualizar depois: `git pull`. O restante do passo a passo (Node, `npm start`, acesso) é o mesmo.

### Scripts disponíveis

| Script | O que faz |
| --- | --- |
| `npm start` | Migra o banco (se necessário) e inicia o servidor na porta 3000. |
| `npm run dev` | Inicia com `--watch` (reinicia ao alterar arquivos do backend). |
| `npm run migrate` | Aplica schema + seed (somente se o banco estiver vazio). |
| `npm run reset` | **Apaga** o banco SQLite local e recria com schema + seed. |
| `npm test` | Roda o teste de fumaça da API v2 (com o servidor em execução). |

> `npm run reset` é destrutivo: use apenas para limpar dados de teste.

### Configuração opcional

Copie `.env.example` para `.env` e ajuste:

```ini
PORT=3000
HOST=0.0.0.0
JWT_SECRET=troque-este-segredo-antes-de-producao
COOKIE_SECURE=false
DB_CLIENT=sqlite
```

O carregador de `.env` é simples e não depende de pacote externo. Variáveis já definidas no ambiente têm prioridade sobre o arquivo.

---

## 4. Logins de teste (dados fictícios)

Senhas já vêm com hash bcrypt no seed. **Troque todas antes de qualquer uso real.**

| Perfil | Nome | Setor | CPF (login) | Senha |
| --- | --- | --- | --- | --- |
| Admin Master | Administrador Master | — | `000.000.000-00` | `admin123` |
| Admin RH | Ana Ribeiro | — | `111.111.111-11` | `rh123` |
| Gerente | Ricardo Almeida | Fomento | `222.222.222-22` | `teste123` |
| Líder | Carlos Souza | Fomento | `333.333.333-33` | `teste123` |
| Colaborador | João Pereira | Fomento | `444.444.444-44` | `teste123` |
| Colaboradora | Maria Lima | Fomento | `555.555.555-55` | `teste123` |
| Gerente | Paula Mendes | Desossa | `666.666.666-66` | `teste123` |
| Colaboradora | Fernanda Rocha | Desossa | `777.777.777-77` | `teste123` |
| Colaborador | Pedro Santos | Desossa | `888.888.888-88` | `teste123` |

### Setores fictícios

```
Fomento
├── Ricardo Almeida (GERENTE)
├── Carlos Souza (LIDER)
├── João Pereira (COLABORADOR)
└── Maria Lima (COLABORADOR)

Desossa (sem Líder ativo — usada para testar a pausa)
├── Paula Mendes (GERENTE)
├── Fernanda Rocha (COLABORADOR)
└── Pedro Santos (COLABORADOR)
```

O login aceita CPF com ou sem máscara; internamente é armazenado apenas com os 11 dígitos.

---

## 5. Regras de negócio

### 5.1 Setores e permissão de avaliação

- A avaliação é definida pelos vínculos ativos em `setor_membros` (`GERENTE`, `LIDER`, `COLABORADOR`).
- **Regra de ouro:** a avaliação só acontece dentro do mesmo setor.
- **ADMIN_MASTER / ADMIN_RH** podem avaliar qualquer usuário não administrativo de qualquer setor.
- **GERENTE** avalia **LIDER** e **COLABORADOR** do seu setor.
- **LIDER** avalia **COLABORADOR** do seu setor.
- **COLABORADOR** não avalia ninguém. Nunca há avaliação de baixo para cima.
- **Modelo v3 (usuário × setor):** `usuarios` não tem mais `setor_id` nem `cargo` — só nome, CPF, telefone, admissão, tipo e senha. Setor, **cargo** e papel vivem no vínculo `setor_membros` (`id, setor_id, usuario_id, cargo, papel_no_setor, ativo`, com `UNIQUE(setor_id, usuario_id)`).
- **Um só vínculo ativo por usuário (mover, não duplicar):** ao adicionar alguém que já está em outro setor, o Admin é avisado (`Já está no setor {nome}. Adicionar mesmo assim?`); ao confirmar, os vínculos anteriores são encerrados e fica só o novo setor. Já estar **neste** setor é bloqueado. A busca de membros é por autocomplete de nome/CPF (`GET /api/usuarios/busca?q=`), com cargo + papel informados no vínculo. Na migração, duplicados antigos são limpos mantendo só o vínculo mais recente por usuário.
- Na lista de membros é possível **editar cargo/papel do vínculo a qualquer momento** e **remover só o vínculo** (a pessoa continua existindo). A regra de **1 Líder ativo por setor** continua valendo na inclusão e na edição.
- A avaliação usa o **papel atual** em `setor_membros`, somente no mesmo setor. O `tipo_usuario` é recalculado pelos papéis dos vínculos (GERENTE > LIDER > COLABORADOR) a cada mudança de vínculo.
- A validação é sempre refeita no backend por `podeAvaliar(avaliadorId, avaliadoId)` em `src/utils/hierarquia.js`. O frontend apenas esconde opções; ele não é a fonte de verdade.
- O "setor principal" exibido em listas/ranking é **derivado** do vínculo ativo prioritário (GERENTE > LIDER > COLABORADOR); rankings por setor expandem um item por vínculo ativo.

### 5.1.1 Setor pausado / sem Líder

- Sem **LÍDER ativo**, qualquer lançamento no setor é bloqueado com:
  `Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.`
- Sem **GERENTE ativo**, somente os lançamentos feitos por **GERENTE** são bloqueados; o Líder continua avaliando.
- Ao inativar um Líder ou Gerente, o Admin escolhe um substituto. O sistema transfere os vínculos do setor para o substituto e registra a ação na auditoria.
- Desligamento é sempre `status = INATIVO`; nenhum histórico é apagado.

### 5.2 Pontuação

```
pontuacao_final = 100 - total_descontos + total_bonus
```

- Piso: **0**. A pontuação nunca fica negativa.
- Bônus máximo por mês: **+30** (pontuação máxima 130).
- Alguns motivos de bônus têm teto por grupo (`grupo_limite`), por exemplo:
  - `ELOGIO`: até +15/mês.
  - `COBERTURA`: até +15/mês.
- Os motivos e seus valores ficam na tabela `motivos_pontos` e podem ser configurados pelo Admin Master.
- Descontos são gravados com valor negativo; bônus, positivo.

### 5.3 Ranking e pódio

- Há **Top 3 por setor** e **Top 3 geral da empresa**.
- Critérios de desempate, nesta ordem:
  1. menos faltas sem justificativa;
  2. maior tempo de casa (data de admissão mais antiga);
  3. decisão administrativa.
- **Advertência escrita** exclui a pessoa do Top 3.
- **Falta sem justificativa** impede a 1ª colocação.
- O campo `premio` é editável pelo administrador após o fechamento.
- Administradores não entram no ranking.

### 5.4 Fechamento do mês

1. O administrador confere a **prévia** (mês aberto).
2. Confirma o fechamento: os lançamentos são bloqueados e o ranking é publicado.
3. O mês seguinte começa automaticamente com 100 pontos (não existe "virada" manual).
4. Reabertura somente pelo **Admin Master**, com motivo obrigatório, registrada em `fechamentos_mes` e na auditoria.
5. O histórico nunca é apagado: resultados fechados ficam em `resultados_mes`.

### 5.5 Permissões de visualização

| Perfil | O que enxerga |
| --- | --- |
| Admin Master / Admin RH | Todos os setores, usuários, resultados, relatórios e auditoria. |
| Gerente | Todos os setores em que atua + pódios públicos. |
| Líder | Próprio setor + pódios públicos. |
| Colaborador | Próprios dados, próprio extrato e pódio público Top 3. |

### 5.6 Admin Master x Admin RH

**Admin Master** — poder total:
- cria e gerencia administradores;
- altera valores e motivos de pontos;
- reabre meses fechados;
- exclui logicamente usuários;
- acessa toda a auditoria e relatórios.

**Admin RH** — operação do dia a dia:
- aprova/reprova cadastros;
- cria e edita usuários não administradores;
- lança e corrige pontos;
- fecha meses e edita prêmios;
- exporta relatórios.

Toda ação restrita ao Master responde com a mensagem:
`Ação restrita ao Admin Master`

---

## 6. Telas

| Arquivo | Finalidade |
| --- | --- |
| `public/pages/login.html` | Login por CPF e senha; redireciona se já houver sessão. |
| `public/pages/cadastro.html` | Cadastro público com setor obrigatório (select vindo do banco). |
| `public/pages/dashboard.html` | Painel pessoal (pontos, posições, prêmio, extrato e pódios) + dashboard com gráficos Chart.js. |
| `public/pages/meu-setor.html` | Setores visíveis, pessoas vinculadas, líder/gerente e pontos. |
| `public/pages/lancamento.html` | Wizard de lançamento em 3 toques: pessoa → motivo → confirmar. |
| `public/pages/ranking.html` | Pódio geral, pódio do meu setor, classificação e pódios por setor. |
| `public/pages/historico.html` | Extrato por mês, linha do tempo mensal e carreira/trocas de setor. |
| `public/pages/admin.html` | Painel com abas: visão geral, pendentes, usuários, setores, motivos, auditoria, relatórios e fechamento. |
| `public/pages/fechamento.html` | Prévia, fechamento, resultado publicado, prêmios e reabertura. |

Cada página possui seu próprio CSS em `public/css/` e seu próprio JS em `public/js/`. O arquivo `public/css/style.css` concentra o design system e `public/js/comum.js` concentra utilitários compartilhados (requisições, navegação, formatação, toast, modal e pódio).

HTML não contém CSS nem JavaScript embutido; os arquivos têm apenas estrutura, estilo ou comportamento, respectivamente.

---

## 7. Estrutura do projeto

```
sistemaAvaliadorCooper/
├── server.js                     # Entrada do Express (estáticos + API + erros)
├── package.json
├── contexto.txt                  # Resumo da sessão p/ continuar em outro OpenCode
├── .env.example
├── .gitignore
├── database/
│   ├── schema.sql                # Schema SQLite
│   ├── seed.sql                  # Dados fictícios (SQLite)
│   ├── schema.postgres.sql       # Schema PostgreSQL (migração)
│   ├── seed.postgres.sql         # Seed PostgreSQL
│   └── cooperalianca.db           # Gerado em tempo de execução
├── public/
│   ├── css/
│   │   ├── style.css             # Design system compartilhado
│   │   ├── login.css
│   │   ├── cadastro.css
│   │   ├── dashboard.css
│   │   ├── meu-setor.css
│   │   ├── lancamento.css
│   │   ├── ranking.css
│   │   ├── historico.css
│   │   ├── admin.css
│   │   └── fechamento.css
│   ├── js/
│   │   ├── comum.js              # API, sessão, navegação, helpers
│   │   ├── auth.js
│   │   ├── cadastro.js
│   │   ├── dashboard.js
│   │   ├── meu-setor.js
│   │   ├── lancamento.js
│   │   ├── ranking.js
│   │   ├── historico.js
│   │   ├── admin.js
│   │   ├── fechamento.js
│   │   └── vendor/
│   │       └── chart.umd.js      # Chart.js 4.4.1 local (offline)
│   └── pages/
│       ├── login.html
│       ├── cadastro.html
│       ├── dashboard.html
│       ├── meu-setor.html
│       ├── lancamento.html
│       ├── ranking.html
│       ├── historico.html
│       ├── admin.html
│       └── fechamento.html
├── tests/
│   └── api.test.js                # Teste de fumaça end-to-end (npm test)
└── src/
    ├── config/
    │   └── database.js           # CAMADA ÚNICA DE ACESSO AO BANCO
    ├── controllers/
    │   ├── auth.controller.js
    │   ├── usuarios.controller.js
    │   ├── setores.controller.js
    │   ├── pontos.controller.js
    │   ├── ranking.controller.js
    │   ├── dashboard.controller.js
    │   ├── fechamento.controller.js
    │   └── admin.controller.js
    ├── db/
    │   ├── migrate.js            # Cria schema + seed
    │   └── reset.js              # Recria o banco de teste
    ├── middlewares/
    │   ├── auth.middleware.js    # JWT no cookie httpOnly
    │   └── permissao.middleware.js
    ├── models/
    │   ├── usuario.model.js
    │   ├── setor.model.js
    │   ├── ponto.model.js
    │   └── fechamento.model.js
    ├── routes/
    │   ├── auth.routes.js
    │   ├── usuarios.routes.js
    │   ├── setores.routes.js
    │   ├── pontos.routes.js
    │   ├── ranking.routes.js
    │   ├── fechamento.routes.js
    │   └── admin.routes.js
    └── utils/
        ├── auditoria.js
        ├── calcularPontos.js
        ├── datas.js
        ├── hierarquia.js
        ├── http.js
        ├── rede.js
        └── validacao.js
```

### Arquivos adicionados além da árvore original

Foram incluídos arquivos pequenos e justificados:

- `src/db/migrate.js` e `src/db/reset.js`: inicialização e limpeza do banco de teste.
- `src/controllers/admin.controller.js`: concentra estatísticas, auditoria e geração de CSV.
- `src/utils/*`: datas, validação, auditoria, hierarquia, respostas HTTP e descoberta de IP da rede.
- `public/js/comum.js`: utilitários compartilhados entre páginas.
- CSS e JS por página: a árvore original não listava todos, mas o requisito "cada página com seu próprio CSS e JS" exigiu criá-los.
- `database/schema.postgres.sql` e `database/seed.postgres.sql`: caminho de migração para PostgreSQL.
- Coluna `lancamentos_pontos.mes_ano`: derivada de `data_evento`, usada para indexação, consultas mensais e trava de mês fechado.

---

## 8. API (resumo)

Todas as rotas de API ficam sob `/api`. A sessão é um JWT em cookie `httpOnly` chamado `cooper_token` (validade de 12 horas).

### Autenticação

| Método | Rota | Acesso |
| --- | --- | --- |
| POST | `/api/auth/cadastro` | Público |
| POST | `/api/auth/login` | Público |
| POST | `/api/auth/logout` | Sessão |
| GET | `/api/auth/sessao` | Público (responde 200 com `autenticado: true/false`) |
| GET | `/api/auth/me` | Sessão |
| GET | `/api/auth/opcoes-cadastro` | Público (setores ativos + tipos) |

### Usuários

| Método | Rota | Acesso |
| --- | --- | --- |
| GET | `/api/usuarios` | Admin |
| GET | `/api/usuarios/busca?q=` | Admin (autocomplete nome/CPF p/ adicionar membro) |
| GET | `/api/usuarios/pendentes` | Admin |
| GET | `/api/usuarios/avaliaveis` | Sessão (retorna apenas quem o usuário pode avaliar no setor) |
| GET | `/api/usuarios/meu-setor` | Sessão (setores e vínculos visíveis) |
| POST | `/api/usuarios` | Admin |
| GET | `/api/usuarios/:id` | Sessão (respeita visibilidade por setor) |
| GET | `/api/usuarios/:id/historico` | Sessão (respeita visibilidade por setor) |
| PUT | `/api/usuarios/:id` | Admin |
| PUT | `/api/usuarios/:id/senha` | Admin |
| PATCH | `/api/usuarios/:id/tipo` | Admin |
| PATCH | `/api/usuarios/:id/status` | Admin |
| POST | `/api/usuarios/:id/aprovar` | Admin |
| POST | `/api/usuarios/:id/reprovar` | Admin |
| DELETE | `/api/usuarios/:id` | **Somente Master** (exclusão lógica) |

### Setores

| Método | Rota | Acesso |
| --- | --- | --- |
| GET | `/api/setores` | Admin |
| POST | `/api/setores` | Admin |
| GET | `/api/setores/:id` | Admin |
| PUT | `/api/setores/:id` | Admin |
| PATCH | `/api/setores/:id/status` | Admin |
| GET | `/api/setores/:id/historico` | Admin |
| POST | `/api/setores/:id/membros` | Admin (exige `cargo`; outro setor só com `confirmar_outro_setor: true`) |
| PUT | `/api/setores/:id/membros/:usuarioId` | Admin (editar cargo/papel do vínculo) |
| DELETE | `/api/setores/:id/membros/:usuarioId` | Admin (remove só o vínculo; aceita `substituto_id` no corpo) |

### Pontos

| Método | Rota | Acesso |
| --- | --- | --- |
| GET | `/api/pontos/motivos` | Sessão |
| POST/PUT/DELETE | `/api/pontos/motivos[/:id]` | **Somente Master** |
| POST | `/api/pontos/lancamentos` | Sessão (valida setor, vínculo e travas) |
| GET | `/api/pontos/lancamentos` | Sessão |
| DELETE | `/api/pontos/lancamentos/:id` | Admin |
| GET | `/api/pontos/extrato` | Sessão (respeita visibilidade por setor) |
| GET | `/api/pontos/painel` | Sessão |
| GET | `/api/pontos/dashboard?mes=AAAA-MM` | Sessão (respeita visibilidade por perfil/setor) |

### Ranking e fechamento

| Método | Rota | Acesso |
| --- | --- | --- |
| GET | `/api/ranking` | Sessão |
| GET | `/api/ranking/podio` | Sessão |
| GET | `/api/fechamentos` | Admin |
| GET | `/api/fechamentos/:mes/status` | Sessão |
| GET | `/api/fechamentos/:mes/preview` | Admin |
| GET | `/api/fechamentos/:mes/resultados` | Sessão (filtra por permissão) |
| GET | `/api/fechamentos/:mes/resumo` | Admin |
| POST | `/api/fechamentos/:mes/fechar` | Admin |
| POST | `/api/fechamentos/:mes/reabrir` | **Somente Master** |
| PUT | `/api/fechamentos/resultados/:id/premio` | Admin |

### Administração e relatórios

| Método | Rota | Acesso |
| --- | --- | --- |
| GET | `/api/admin/estatisticas` | Admin |
| GET | `/api/admin/auditoria` | Admin |
| GET | `/api/admin/usuarios-visiveis` | Admin |
| GET | `/api/admin/relatorios/mensal.csv` | Admin |
| GET | `/api/admin/relatorios/funcionario.csv` | Admin |
| GET | `/api/admin/relatorios/premiacoes.csv` | Admin |
| GET | `/api/admin/relatorios/auditoria.csv` | Admin |
| GET | `/api/admin/relatorios/setor.csv` | Admin |

Os CSVs são separados por `;`, com BOM UTF-8, para abrir corretamente no Excel em português.

---

## 9. Migração para PostgreSQL

A aplicação foi escrita para que **somente a camada de acesso ao banco** precise mudar. Nenhum model importa `better-sqlite3` ou `pg` diretamente; todos usam `src/config/database.js`.

### Passos

1. Instale o driver:

```bash
npm install pg
```

2. Crie o banco e aplique o schema:

```bash
createdb cooperalianca
psql -d cooperalianca -f database/schema.postgres.sql
psql -d cooperalianca -f database/seed.postgres.sql   # opcional (dados fictícios)
```

3. Configure o `.env`:

```ini
DB_CLIENT=pg
DATABASE_URL=postgres://usuario:senha@localhost:5432/cooperalianca
DB_SSL=false
```

4. Suba a aplicação normalmente:

```bash
npm start
```

### O que já está preparado

- `src/config/database.js` converte os placeholders `?` para `$1, $2...` no PostgreSQL.
- As transações usam `AsyncLocalStorage` para que todas as queries de um bloco usem a mesma conexão no pool.
- Datas são gravadas como texto ISO, aceito nativamente pelo PostgreSQL.
- Os models usam apenas SQL padrão: `INSERT ... RETURNING`, `ON CONFLICT`, `COUNT`, `SUM`, `CASE`, `LIKE`.
- O schema PostgreSQL está em `database/schema.postgres.sql` e o seed em `database/seed.postgres.sql`.

### Cuidados na migração

- Se você criar as tabelas manualmente, mantenha os mesmos nomes de colunas usados nos models.
- As flags `ativo` e `advertido` são `SMALLINT` (0/1), e não `BOOLEAN`, para preservar o comportamento numérico do SQLite.
- Faça backup antes de migrar dados reais.
- A versão de teste não possui integração com Active Directory; o ponto de integração está marcado com `TODO: integrar LDAP/AD futuramente` em `src/controllers/auth.controller.js`.

---

## 10. Testes

### 10.1 Teste automatizado (API)

Com o banco recém-criado e o servidor em execução:

```bash
npm run reset
npm start
# em outro terminal:
npm test
```

O script `tests/api.test.js` cobre 80 verificações: login, cadastro pendente/aprovação, regras de avaliação por setor, setor sem Líder (mensagem exata), gestão de setores, Líder único, transferência de vínculo na remoção/inativação, bônus máximo, advertência fora do Top 3, privacidade do ranking, restrições do Admin RH, fechamento/reabertura, dashboard com gráficos (visibilidade por perfil), vínculos v3 (busca, duplicado, outro setor com confirmação, editar papel/cargo, papel atual na avaliação, remover só o vínculo) e páginas estáticas.

> O teste altera os dados locais. Rode `npm run reset` antes de repetir.

### 10.2 Cenário 1 — Líder tentando avaliar fora do setor: **bloqueado**

1. Entre como **Carlos Souza** (`333.333.333-33` / `teste123`, Líder do Fomento).
2. Abra **Lançar Evento**.
3. Verifique que apenas João e Maria aparecem na lista (não aparece o Gerente nem ninguém da Desossa).
4. (API) Tente lançar para Pedro (`88888888888`, da Desossa, `avaliado_id: 8`):
   ```bash
   curl -X POST http://localhost:3000/api/pontos/lancamentos ^
     -H "Content-Type: application/json" ^
     -b cookies.txt -d "{\"avaliado_id\":8,\"motivo_id\":1,\"data_evento\":\"2026-12-01\"}"
   ```
   Resultado esperado: **HTTP 403** com a mensagem de avaliação permitida apenas no mesmo setor.

### 10.3 Cenário 2 — Colaborador tentando avaliar: **bloqueado**

1. Entre como **João Pereira** (`444.444.444-44` / `teste123`).
2. O menu não deve exibir **Lançar Evento**.
3. Acesse `/pages/lancamento.html` diretamente: a lista de avaliáveis deve vir vazia.
4. (API) `POST /api/pontos/lancamentos` para qualquer pessoa retorna **403**.

### 10.4 Cenário 3 — Gerente avaliando colaborador do setor: **permitido**

1. Entre como **Ricardo Almeida** (`222.222.222-22` / `teste123`, Gerente do Fomento).
2. Abra **Lançar Evento** e confirme que aparecem Carlos, João e Maria.
3. Lance, por exemplo, "Atraso até 15 minutos" para o João.
4. Abra o **Histórico** de João e confirme o lançamento e o desconto.
5. Confirme que o painel de João reflete a nova pontuação.

### 10.5 Cenário 4 — Setor sem Líder: **lançamento bloqueado**

1. Entre como **Paula Mendes** (`666.666.666-66` / `teste123`, Gerente da Desossa).
2. Abra **Lançar Evento** ou tente lançar pela API para Pedro/Fernanda.
3. Resultado esperado: **HTTP 403** com exatamente:
   `Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.`
4. Como Admin Master, abra **Admin → Setores → Membros** da Desossa e atrele um Líder; os lançamentos são liberados.

### Verificações complementares

- **Admin RH x Master**: entre como Ana (RH) e tente criar administrador, alterar valor de motivo, excluir usuário ou reabrir mês; deve receber `Ação restrita ao Admin Master`.
- **Gestão de setores**: crie um setor, atrele membros, tente um segundo Líder (deve bloquear) e pause/reative o setor.
- **Substituição**: inative um Líder informando um substituto e confirme que o vínculo foi transferido e auditado.
- **Bônus**: lance bônus até o teto e verifique o limite de +30/mês e os grupos `ELOGIO`/`COBERTURA`.
- **Fechamento**: com o Master, feche um mês na tela `fechamento.html`, confira pódio por setor e bloqueio de novos lançamentos; reabra com motivo e confira a auditoria.
- **Privacidade**: como colaborador, `/api/ranking` deve retornar apenas o pódio público e o próprio setor; a lista completa é exclusiva de administradores e gestores.
- **Relatórios**: baixe os CSVs no painel admin e confira a abertura no Excel.

---

## 11. Segurança e limitações desta versão

- Versão de **teste local**, com dados fictícios. Não use em produção sem revisar as configurações.
- Autenticação própria (bcrypt + JWT em cookie `httpOnly`). **Ainda não há integração com LDAP/AD.**
- Troque `JWT_SECRET` e todas as senhas do seed antes de qualquer uso real.
- Use `COOKIE_SECURE=true` somente quando a aplicação estiver atrás de HTTPS.
- A exclusão de usuários é **lógica** (`status = INATIVO`) para preservar histórico.
- O banco SQLite usa WAL e `foreign_keys = ON`.
- Não há upload de arquivos, envio de e-mail nem integração com folha de pagamento nesta versão.

---

## 12. Solução de problemas

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| `EADDRINUSE` na porta 3000 | Outra instância rodando | Encerre o processo ou defina `PORT` no `.env`. |
| Erro ao instalar `better-sqlite3` | Node muito antigo ou sem build tools | Atualize o Node (recomendado 20+) e rode `npm install` novamente. |
| Login diz "cadastro pendente" | Usuário não aprovado | Entre como Admin RH/Master e aprove em **Pendentes**. |
| Lista de avaliáveis vazia | Sem vínculo ativo no setor ou papel sem permissão | Confira os vínculos em **Admin → Setores → Membros**. |
| Mês não fecha | Sem funcionários avaliáveis ou mês futuro | Verifique os cadastros aprovados e a data do mês. |
| Pontos não mudam | Mês fechado | Peça ao Admin Master para reabrir com motivo. |
| Banco corrompido após testes | Dados de teste inconsistentes | `npm run reset` para recriar. |

---

## 13. Licença e uso

Projeto interno da Cooperaliança, desenvolvido para avaliação de colaboradores.
Todos os nomes, CPFs e dados do seed são **fictícios**.
