# Contexto do Projeto — Sistema de Avaliação Cooperaliança

> Resumo operacional para continuar o trabalho em outra sessão do OpenCode.
> Versão atual: **1.1.0** (tag `v1.1.0`, 2026-12-17). Histórico detalhado: `contexto.txt`. Mudanças por versão: `CHANGELOG.md`.

## Objetivo e stack

- Sistema interno de avaliação mensal de colaboradores da Cooperaliança (teste local, rede interna).
- Pontuação mensal por colaborador, ranking geral e por setor, fechamento de mês e painel admin.
- **Stack:** Node.js 18.18+ (testado no 24) + Express + SQLite (`better-sqlite3`); JWT em cookie `httpOnly` (`cooper_token`, 12h).
- **Frontend:** HTML/CSS/JS separados por página em `public/` (`pages/`, `css/`, `js/`); `public/css/style.css` é o design system global; `public/js/comum.js` concentra API/sessão/modal/pódio.
- **Gráficos:** Chart.js 4.4.1 **local** em `public/js/vendor/chart.umd.js` (offline, sem CDN).
- **Banco:** `src/config/database.js` é a camada única de acesso (`all/get/run/exec/transaction`); há schemas/seeds PostgreSQL equivalentes, ainda não usados em produção.
- Identidade visual: verde `#1A3C2A`, laranja `#F28C28`, branco; mobile first.

## Como rodar

```bash
npm install
npm start        # roda a migração e sobe em http://localhost:3000
```

- Raiz `/` → `/pages/login.html`. O console mostra o IP da rede local (porta 3000).
- Login seed (teste): Master CPF `000.000.000-00` / `admin123`; demais usuários do seed: `teste123` (lista no README).
- Scripts: `start`, `migrate`, `reset` (recria o banco!), `dev`, `test` (requer seed novo).

## Regras de negócio atuais

- **Pontos:** começa em 100/mês; `final = 100 − descontos + bônus` (bônus com teto de +30/mês, piso 0, máx. 130). Desempates e justiça do ranking em `src/utils/calcularPontos.js`.
- **Avaliação por setor (regra de ouro, validada no backend):** só dentro do mesmo setor, pelos vínculos ativos em `setor_membros`. GERENTE avalia LIDER e COLABORADOR; LIDER avalia COLABORADOR; COLABORADOR não avalia; **nunca de baixo para cima**. Admin Master/RH avaliam qualquer não-admin.
- **Usuário × setor (v3):** `usuarios` **não** tem `setor_id`/`cargo` (só nome, CPF, telefone, admissão, tipo, senha). Setor, cargo e papel vivem no vínculo `setor_membros` (`cargo`, `papel_no_setor`, `ativo`, `UNIQUE(setor_id, usuario_id)`).
- **Um só vínculo ativo por usuário:** adicionar em outro setor exige confirmação do Admin e **move** (encerra os anteriores); já estar no mesmo setor é bloqueado. Remover membro encerra só o vínculo (a pessoa continua existindo).
- **1 Líder ativo por setor** (vale na inclusão e na edição do vínculo). Sem Líder ativo, todos os lançamentos do setor são bloqueados: `Setor pausado - sem Líder ativo. Peça ao Admin para atrelar novo Líder.`
- **Papel atual manda:** a avaliação usa o papel vigente no vínculo; `tipo_usuario` é recalculado pelos vínculos (GERENTE > LIDER > COLABORADOR).
- **Fechamento:** mês fechado publica resultados (1 por usuário, setor principal) e bloqueia lançamentos; reabertura só Admin Master, com motivo. Nada é apagado: inativar é `status=INATIVO` e vínculos são encerrados; histórico permanece.
- **Perfis:** `ADMIN_MASTER` (tudo, inclusive excluir logicamente e reabrir mês), `ADMIN_RH` (operações sem promover a admin/excluir), `GERENTE`, `LIDER`, `COLABORADOR`.

## O que já foi implementado

- **v2 por setores:** schema/seed SQLite + PostgreSQL, backend e telas completas (cadastro com aprovação, lançamento, ranking/pódios, meu setor, histórico, fechamento com prêmios, admin com setores/membros/substitutos, auditoria e CSVs).
- **Correções no Admin:** modal não fecha mais ao selecionar campo (só `pointerdown` no fundo); CPF visível somente-leitura na edição; senha com Mostrar/Gerar e exibição única da nova senha (a atual é hash bcrypt, inexibível).
- **Dashboard com gráficos** (commit `355a12d`): 4 cards (média do setor, Top 1, alertas <70, dias p/ fechar) + 6 gráficos via `GET /api/pontos/dashboard?mes=`. Visibilidade no backend: Admin vê geral + média por setor; Líder/Gerente só o seu setor com nomes; Colaborador só agregados do setor (Top 5 sem nomes) + própria evolução (promoções marcadas).
- **v3 usuário × setor** (commit `5d376fc`): usuário sem setor/cargo, cargo/papel no vínculo, busca autocomplete nome/CPF ao adicionar membro, editar cargo/papel do vínculo, migração automática do SQLite existente.
- **Suíte de fumaça:** `tests/api.test.js` com **73 verificações** (requer seed novo: `npm run reset && npm start && npm test`).

## Última alteração — release 1.1.0 (2026-12-17)

- Publicada a **v1.1.0** (`feat: separar cadastro usuário do setor v1.1.0`, tag `v1.1.0`): consolida a refatoração Usuário × Setor (v3 + correção v3.1) numa versão marcada no Git. Detalhes em `CHANGELOG.md`.
- Correção pós-release (não lançada): busca de membros normalizada (sem acento/caixa, CPF por dígitos), sem limite e sem filtro de tipo/papel/setor — só ativos; dropdown vertical com guarda de respostas fora de ordem.

### Correção v3.1 (commit `6005a6f`)

- Confirmar "já está em outro setor" agora **move** o usuário: encerra os vínculos anteriores (`ativarMembro` em `src/models/setor.model.js`); um só vínculo ativo por usuário.
- Admin > Usuários: colunas Setor/Papel vêm **só do vínculo ativo** principal; sem setor mostram `—` (sem concatenar setores antigos).
- Tabela de usuários: `table-layout: fixed` + `.coluna-setor` truncando (ellipsis + `title`), Setor não invade Papel.
- Limpeza de duplicados na migração (`src/config/database.js`): mantém só o vínculo ativo mais recente por usuário; aplicada no banco real local (backup prévio em temp, fora do Git).

## Pendências / próximos passos

- Reiniciar o servidor (`npm start`) para carregar a v3.1 — pode haver um `node` antigo rodando na porta 3000.
- Rodar `npm test` completo só em banco de teste/seed novo; nunca sobre o banco real sem aprovação.
- Futuro (não implementado): migração de produção para PostgreSQL (`DB_CLIENT=pg` + `DATABASE_URL`), troca de segredos/senhas do seed, LDAP/AD no login (TODO no código).

## Decisões importantes — o que NÃO mudar

- **Backend é a fonte da verdade** (permissões, `podeAvaliar`, travas de setor/mês). Frontend apenas esconde opções.
- **`setor_membros` é a fonte de verdade** de setor/cargo/papel; não voltar a guardar setor/cargo no usuário.
- **Nunca** avaliação de baixo para cima, Líder duplicado por setor, nem apagar histórico (lançamentos, auditoria, resultados).
- Senhas são hashes bcrypt: nunca tentar exibir a atual; só redefinir.
- Manter Chart.js **local** (não CDN) e a separação HTML/CSS/JS por página.
- **Não commitar** `database/*.db`, `.env` nem `node_modules/` (já estão no `.gitignore`).
- **Não rodar `npm run reset`** sobre o banco local real sem aprovação explícita: ele apaga os dados e volta ao seed fictício. Fazer backup do `.db` antes de qualquer reset.
