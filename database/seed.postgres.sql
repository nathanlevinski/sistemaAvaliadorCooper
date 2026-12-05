-- =====================================================================
-- Seed para PostgreSQL - Sistema de Avaliação Cooperaliança v2
-- Execute DEPOIS de database/schema.postgres.sql.
--
-- Senhas (hash bcrypt já aplicado):
--   Admin Master ...... CPF 000.000.000-00 | senha admin123
--   Admin RH .......... CPF 111.111.111-11 | senha rh123
--   Demais usuários ... senha teste123
-- =====================================================================

BEGIN;

INSERT INTO setores (id, nome, descricao, status, created_at)
OVERRIDING SYSTEM VALUE
VALUES
  (1, 'Fomento', 'Setor de fomento e relacionamento com cooperados.', 'ATIVO', '2026-01-05 08:00:00'),
  (2, 'Desossa', 'Setor de desossa (seed de teste, sem Líder ativo).', 'ATIVO', '2026-01-05 08:00:00');

INSERT INTO usuarios
  (id, nome, cpf, telefone, setor_id, cargo, tipo_usuario, senha_hash, status, data_admissao, created_at)
OVERRIDING SYSTEM VALUE
VALUES
  (1, 'Administrador Master', '00000000000', '(45) 90000-0000', NULL, 'Administrador do Sistema', 'ADMIN_MASTER', '$2a$10$J7m2hGDeQmMvpf9vbJlgFeSVyy0vsPLW5bGnsSDo4O51XvkqheX9K', 'APROVADO', '2015-01-05', '2026-01-05 08:00:00'),
  (2, 'Ana Ribeiro', '11111111111', '(45) 90000-0001', NULL, 'Analista de RH', 'ADMIN_RH', '$2a$10$uP6mO/mHyMFrReGcFPLk1OVr7cm3v.egNP7scZGmxmtrn7lnVoCU2', 'APROVADO', '2018-02-12', '2026-01-05 08:00:00'),
  (3, 'Ricardo Almeida', '22222222222', '(45) 90000-0003', 1, 'Gerente de Fomento', 'GERENTE', '$2a$10$jBhhyyti.E.Dof416xICGeNPlZ4kPnFpAMtzeYJTVmdSJ3LqXBNrS', 'APROVADO', '2016-03-14', '2026-01-05 08:00:00'),
  (4, 'Carlos Souza', '33333333333', '(45) 90000-0004', 1, 'Líder de Fomento', 'LIDER', '$2a$10$jBhhyyti.E.Dof416xICGeNPlZ4kPnFpAMtzeYJTVmdSJ3LqXBNrS', 'APROVADO', '2019-08-20', '2026-01-05 08:00:00'),
  (5, 'João Pereira', '44444444444', '(45) 90000-0005', 1, 'Auxiliar de Fomento', 'COLABORADOR', '$2a$10$jBhhyyti.E.Dof416xICGeNPlZ4kPnFpAMtzeYJTVmdSJ3LqXBNrS', 'APROVADO', '2022-04-04', '2026-01-05 08:00:00'),
  (6, 'Maria Lima', '55555555555', '(45) 90000-0006', 1, 'Auxiliar de Fomento', 'COLABORADOR', '$2a$10$jBhhyyti.E.Dof416xICGeNPlZ4kPnFpAMtzeYJTVmdSJ3LqXBNrS', 'APROVADO', '2023-09-11', '2026-01-05 08:00:00'),
  (7, 'Paula Mendes', '66666666666', '(45) 90000-0007', 2, 'Gerente de Desossa', 'GERENTE', '$2a$10$jBhhyyti.E.Dof416xICGeNPlZ4kPnFpAMtzeYJTVmdSJ3LqXBNrS', 'APROVADO', '2017-07-03', '2026-01-05 08:00:00'),
  (8, 'Pedro Santos', '88888888888', '(45) 90000-0009', 2, 'Operador de Desossa', 'COLABORADOR', '$2a$10$jBhhyyti.E.Dof416xICGeNPlZ4kPnFpAMtzeYJTVmdSJ3LqXBNrS', 'APROVADO', '2024-05-06', '2026-01-05 08:00:00'),
  (9, 'Fernanda Rocha', '77777777777', '(45) 90000-0008', 2, 'Auxiliar de Desossa', 'COLABORADOR', '$2a$10$jBhhyyti.E.Dof416xICGeNPlZ4kPnFpAMtzeYJTVmdSJ3LqXBNrS', 'APROVADO', '2020-01-15', '2026-01-05 08:00:00');

INSERT INTO setor_membros
  (id, setor_id, usuario_id, papel_no_setor, ativo, data_inicio, data_fim)
OVERRIDING SYSTEM VALUE
VALUES
  (1, 1, 3, 'GERENTE', 1, '2026-01-05', NULL),
  (2, 1, 4, 'LIDER', 1, '2026-01-05', NULL),
  (3, 1, 5, 'COLABORADOR', 1, '2026-01-05', NULL),
  (4, 1, 6, 'COLABORADOR', 1, '2026-01-05', NULL),
  (5, 2, 7, 'GERENTE', 1, '2026-01-05', NULL),
  (6, 2, 8, 'COLABORADOR', 1, '2026-01-05', NULL),
  (7, 2, 9, 'COLABORADOR', 1, '2026-01-05', NULL);

INSERT INTO motivos_pontos (id, codigo, descricao, tipo, pontos, ativo, grupo_limite, limite_mensal)
OVERRIDING SYSTEM VALUE
VALUES
  (1,  'FALTA_SEM_JUSTIFICATIVA', 'Falta sem justificativa',                  'DESCONTO', -15, 1, NULL, NULL),
  (2,  'FALTA_SEM_ATESTADO',      'Falta com justificativa sem atestado',     'DESCONTO',  -7, 1, NULL, NULL),
  (3,  'ATRASO_15',               'Atraso até 15 minutos',                    'DESCONTO',  -2, 1, NULL, NULL),
  (4,  'ATRASO_16_60',            'Atraso de 16 a 60 minutos',                'DESCONTO',  -5, 1, NULL, NULL),
  (5,  'ATRASO_60',               'Atraso acima de 60 minutos',               'DESCONTO', -10, 1, NULL, NULL),
  (6,  'SAIDA_ANTECIPADA',        'Saída antecipada sem autorização',         'DESCONTO',  -5, 1, NULL, NULL),
  (7,  'ADVERTENCIA_VERBAL',      'Advertência verbal registrada',            'DESCONTO', -10, 1, NULL, NULL),
  (8,  'ADVERTENCIA_ESCRITA',     'Advertência escrita',                      'DESCONTO', -20, 1, NULL, NULL),
  (9,  'EPI',                     'Não uso de EPI',                           'DESCONTO', -15, 1, NULL, NULL),
  (10, 'EPI_REINCIDENCIA',        'Reincidência: não uso de EPI',             'DESCONTO', -25, 1, NULL, NULL),
  (11, 'BPF',                     'Não cumprimento de BPF / higiene',         'DESCONTO', -15, 1, NULL, NULL),
  (12, 'DESPERDICIO',             'Desperdício / quebra por negligência',     'DESCONTO', -10, 1, NULL, NULL),
  (13, 'DANO_EQUIPAMENTO',        'Dano a equipamento por mau uso',           'DESCONTO', -15, 1, NULL, NULL),
  (14, 'DESCUMPRIMENTO_ORDEM',    'Descumprimento de ordem',                  'DESCONTO', -10, 1, NULL, NULL),
  (15, 'CONFLITO',                'Conflito / desrespeito',                   'DESCONTO', -15, 1, NULL, NULL),
  (16, 'CELULAR',                 'Celular em área proibida',                 'DESCONTO',  -5, 1, NULL, NULL),
  (17, 'SEM_REGISTRO_PONTO',      'Não registro de ponto',                    'DESCONTO',  -3, 1, NULL, NULL),
  (18, 'ASSIDUIDADE',             'Assiduidade perfeita no mês',              'BONUS', 10, 1, NULL, NULL),
  (19, 'ZERO_NAO_CONFORMIDADE',   'Zero não-conformidade qualidade/higiene',  'BONUS', 10, 1, NULL, NULL),
  (20, 'ELOGIO_FORMAL',           'Elogio formal',                            'BONUS',  5, 1, 'ELOGIO', 15),
  (21, 'SUGESTAO_MELHORIA',       'Sugestão de melhoria aprovada',            'BONUS', 10, 1, NULL, NULL),
  (22, 'COBERTURA_COLEGA',        'Ajudar outro setor / cobrir colega',       'BONUS',  5, 1, 'COBERTURA', 15),
  (23, 'TREINAMENTO',             'Treinamento concluído',                    'BONUS',  5, 1, NULL, NULL),
  (24, 'DESTAQUE_SEGURANCA',      'Destaque de segurança',                    'BONUS', 15, 1, NULL, NULL),
  (25, 'PRODUTIVIDADE_META',      'Produtividade acima da meta',              'BONUS', 10, 1, NULL, NULL);

SELECT setval(pg_get_serial_sequence('setores', 'id'), (SELECT MAX(id) FROM setores));
SELECT setval(pg_get_serial_sequence('usuarios', 'id'), (SELECT MAX(id) FROM usuarios));
SELECT setval(pg_get_serial_sequence('setor_membros', 'id'), (SELECT MAX(id) FROM setor_membros));
SELECT setval(pg_get_serial_sequence('motivos_pontos', 'id'), (SELECT MAX(id) FROM motivos_pontos));

COMMIT;
