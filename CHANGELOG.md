# Changelog

Todas as mudanças relevantes deste projeto são registradas aqui.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Não lançado]

### Corrigido

- Busca "Adicionar membro": retorna **todos** os usuários ativos que casam por nome **ou** CPF parcial, sem limite e sem filtrar por tipo/papel/setor. Comparação normalizada (minúsculo, sem acento; CPF só números) — `ana`, `ribeiro`, `ANA RIBEIR` e CPF parcial encontram a Ana Ribeiro.
- Dropdown da busca: vertical, somente com resultados (nome — CPF — setor atual), debounce de 300ms a partir de 2 caracteres, `Nenhum usuário encontrado` sem resultados, campo vazio não lista ninguém e respostas fora de ordem são ignoradas.

## [1.1.0] - 2026-12-17

Refatoração **Usuário × Setor**: o cadastro do usuário foi separado do vínculo com o setor (v3) e o vínculo passou a ser único e móvel (v3.1).

### Adicionado

- Coluna `cargo` e índice `UNIQUE(setor_id, usuario_id)` em `setor_membros` (SQLite e PostgreSQL).
- Busca de usuários por nome/CPF para adicionar membro: `GET /api/usuarios/busca?q=` (autocomplete, somente Admin).
- Endpoint de edição de vínculo: `PUT /api/setores/:id/membros/:usuarioId` (alterar cargo/papel a qualquer momento).
- Regras no backend ao adicionar membro: mesmo setor bloqueado (`JA_NESTE_SETOR`); outro setor exige confirmação (`JA_EM_OUTRO_SETOR`, com `confirmar_outro_setor: true`).
- Migração automática e idempotente do SQLite (`src/config/database.js`): copia o cargo antigo para os vínculos, cria vínculos faltantes a partir do setor antigo, deduplica pares e mantém só o vínculo ativo mais recente por usuário.

### Alterado

- `usuarios` sem `setor_id`/`cargo` (banco, API e formulários): ficam nome, CPF, telefone, admissão, tipo e senha. Setor/cargo/papel vivem apenas em `setor_membros`.
- Cadastro público e formulários do Admin (novo/editar usuário) não pedem mais setor/cargo; a aprovação não cria vínculo — o Admin vincula depois em Setores > Membros (cargo + papel).
- `tipo_usuario` passou a ser recalculado pelos papéis atuais dos vínculos (GERENTE > LIDER > COLABORADOR); a avaliação usa o papel atual do vínculo, somente no mesmo setor.
- Confirmar o aviso de outro setor agora **move** o usuário: os vínculos anteriores são encerrados e só o novo setor fica ativo.
- Painel Admin > Usuários: colunas Setor/Papel mostram somente o vínculo ativo (sem setor: `—`), sem concatenar setores antigos.

### Corrigido

- Tabela de usuários do Admin: layout fixo com larguras por coluna e truncamento (ellipsis + `title`) na coluna Setor, que não invade mais a coluna Papel no setor.
- Vínculos duplicados/ativos em excesso limpos na migração: um só vínculo ativo por usuário (o mais recente), com histórico preservado.
- Regras de avaliação/Líder único preservadas após a refatoração; Admin Master/RH sem quebra.
- Suite de fumaça atualizada para o novo modelo: **73 verificações, 0 falhas** em banco novo.
