-- ==========================================================
--  SEEDS - Dados iniciais de exemplo
--  Rode APÓS o database/postgres/ddl.sql (PostgreSQL). As senhas estão com hash bcrypt.
--  Credenciais de teste (senha):
--    Coordenador  -> email: coordenador@etecabh.sp.gov.br  | senha: Coord@2025
--    Professor    -> email: professor@etecabh.sp.gov.br    | senha: Prof@2025
--    Aluno        -> RM: 12345                              | senha: Aluno@2025
--    Visitante da Feira -> email: diego.fernandes@exemplo.com | senha: Visitante@2026
-- ==========================================================

-- ---------- Unidade ----------
INSERT INTO unidades (id, nome, sigla, cidade, logo_path, codigo_aluno, codigo_professor) VALUES
  (1, 'ETEC Adhemar Batista Heméritas', 'ABH', 'São Paulo', NULL, 'ABH-ALUNO-2025', 'ABH-PROF-2025');

-- ---------- Disciplinas (IDs fixos usados pelo banco de questões) ----------
INSERT INTO disciplinas (id, nome, area) VALUES
  (1, 'Língua Portuguesa', 'Linguagens'),
  (2, 'Matemática', 'Matemática'),
  (3, 'Biologia', 'Ciências da Natureza'),
  (4, 'Física', 'Ciências da Natureza'),
  (5, 'Química', 'Ciências da Natureza'),
  (6, 'História', 'Ciências Humanas'),
  (7, 'Geografia', 'Ciências Humanas');

-- ---------- Turmas ----------
INSERT INTO turmas (id, nome, serie, periodo, ano_letivo, unidade_id) VALUES
  (1, '1º A', '1ª Série EM', 'Manhã', 2025, 1),
  (2, '1º B', '1ª Série EM', 'Tarde', 2025, 1),
  (3, '2º A', '2ª Série EM', 'Manhã', 2025, 1),
  (4, 'Feira de Profissões', 'Visitantes', 'Integral', 2025, 1);

-- ---------- Usuários (hashes bcrypt já calculados) ----------
INSERT INTO usuarios (id, nome, email, rm, senha_hash, perfil, periodo, turma_id, unidade_id) VALUES
  (1, 'Coordenação ABH', 'coordenador@etecabh.sp.gov.br', NULL,
      '$2a$10$clids6Ujjtq/4UV9DP42wOcf4KTPFhMODhv2.WwhCYZQ4PYODC4KS', 'coordenador', 'Integral', NULL, 1),
  (2, 'Professor Exemplo', 'professor@etecabh.sp.gov.br', NULL,
      '$2a$10$xUhg3adaaPht0NlKYddJzO5Snvb0AXrhlssd/jYmKsrh7Y.LxzxCu', 'professor', 'Manhã', NULL, 1),
  (3, 'Ana Souza (aluna)', 'ana.souza@aluno.etecabh.sp.gov.br', '12345',
      '$2a$10$.R9krRwtSokTBjhXZjEZFOfVXFES3aZQ4O2Jgys3vg8kzWe1QX8GG', 'aluno', 'Manhã', 1, 1),
  (4, 'Bruno Lima (aluno)', 'bruno.lima@aluno.etecabh.sp.gov.br', '12346',
      '$2a$10$.R9krRwtSokTBjhXZjEZFOfVXFES3aZQ4O2Jgys3vg8kzWe1QX8GG', 'aluno', 'Manhã', 1, 1),
  (5, 'Carla Dias (aluna)', 'carla.dias@aluno.etecabh.sp.gov.br', '12347',
      '$2a$10$.R9krRwtSokTBjhXZjEZFOfVXFES3aZQ4O2Jgys3vg8kzWe1QX8GG', 'aluno', 'Tarde', 2, 1);

-- ---------- Turmas lecionadas pelo professor de exemplo ----------
INSERT INTO professor_turmas (professor_id, turma_id) VALUES
  (2, 1), (2, 3);

-- PostgreSQL: ids explícitos não avançam a IDENTITY (no MySQL o AUTO_INCREMENT
-- avança sozinho). Ajusta antes dos INSERTs sem id logo abaixo.
SELECT setval(pg_get_serial_sequence('usuarios', 'id'), (SELECT MAX(id) FROM usuarios) + 1, false);

-- ---------- Visitantes da Feira de Profissões (auto-cadastro de exemplo) ----------
-- Acessam a plataforma com a senha padrão institucional (Visitante@2026).
INSERT INTO usuarios
  (nome, email, senha_hash, perfil, ativo, status_cadastro, turma_id, unidade_id,
   telefone, data_nascimento, relacao_etec, curso_interesse) VALUES
  ('Diego Fernandes (visitante)', 'diego.fernandes@exemplo.com',
    '$2a$10$VzR9jJR4ArUfYWa/xFdO9utxhvrESn8ACdwdjB..Jep.F1hRpVTcO', 'visitante_feira', TRUE, 'aprovado', 4, 1,
    '(11) 91234-5678', '2009-03-14', 'candidato', 'Desenvolvimento de Sistemas'),
  ('Marina Alves (visitante)', 'marina.alves@exemplo.com',
    '$2a$10$VzR9jJR4ArUfYWa/xFdO9utxhvrESn8ACdwdjB..Jep.F1hRpVTcO', 'visitante_feira', TRUE, 'aprovado', 4, 1,
    '(11) 99876-5432', '2008-07-22', 'candidato', 'Jogos Digitais'),
  ('Roberto Nogueira (responsável)', 'roberto.nogueira@exemplo.com',
    '$2a$10$VzR9jJR4ArUfYWa/xFdO9utxhvrESn8ACdwdjB..Jep.F1hRpVTcO', 'visitante_feira', TRUE, 'aprovado', 4, 1,
    '(11) 98765-4321', '1979-11-02', 'responsavel', 'Administração');

-- OBS.: o banco de questões é carregado por banco_questoes.sql (ou conteudo.sql, se existir)

-- ---------- Simulados de exemplo (publicados após haver questões) ----------
-- Simulado aleatório por aluno (sorteio individual de até 20 questões)
INSERT INTO simulados (id, titulo, tipo, disciplina_id, qtd_questoes, duracao_minutos, max_perdas_foco, criado_por, turma_id, publicado)
VALUES (1, 'Simulado Diagnóstico - Língua Portuguesa', 'aleatorio_aluno', 1, 6, 30, 0, 2, 1, TRUE);

-- Simulado geral com distribuição por dificuldade
INSERT INTO simulados (id, titulo, tipo, disciplina_id, qtd_questoes, distribuicao_dificuldade, duracao_minutos, max_perdas_foco, criado_por, turma_id, publicado)
VALUES (2, 'Simulado Geral - Matemática (misto)', 'geral', 2, 6,
        '{"Fácil": 2, "Médio": 2, "Difícil": 2}'::jsonb, 45, 3, 2, 1, TRUE);

-- ---------- Usuário institucional de leitura (migração MySQL 2026-10_perfil_leitura) ----------
-- Senha padrão: Leitura@2026
INSERT INTO usuarios (nome, email, senha_hash, perfil, ativo, status_cadastro, unidade_id)
SELECT 'Leitura (Feira de Profissões)', 'read@cps.sp.gov.br',
       '$2a$10$IMKSnHg.oc52Az.pyPyDsOHe9ieISG4gFxZVsnQNy9JkplfACEEpu',
       'leitura', TRUE, 'aprovado', (SELECT id FROM unidades ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE email = 'read@cps.sp.gov.br');

-- ==========================================================
--  Teste Vocacional — conteúdo do questionário
--  (migração MySQL 2026-10_teste_vocacional, ids fixos)
-- ==========================================================
INSERT INTO voc_areas (codigo, nome, grupo, descricao, ordem) VALUES
  ('DS', 'Desenvolvimento de Sistemas', 'tec', 'Você gosta de lógica, de resolver problemas e de ver como as coisas funcionam por dentro. O curso trabalha programação, banco de dados e criação de aplicativos.', 1),
  ('IPI', 'Informática para Internet', 'tec', 'Você junta criatividade visual com tecnologia. O curso trabalha criação de sites, design de interfaces e presença digital.', 2),
  ('JD', 'Programação de Jogos Digitais', 'tec', 'Você se interessa por personagens, cenários e histórias interativas. O curso une programação, arte digital e design de jogos.', 3),
  ('ELE', 'Eletrônica e Eletroeletrônica', 'tec', 'Você gosta de mexer em aparelhos, circuitos e sensores e de entender como a eletrônica controla máquinas. O curso trabalha eletrônica analógica e digital, microcontroladores e automação.', 4),
  ('ETC', 'Eletrotécnica', 'tec', 'Você se interessa por energia elétrica, instalações e segurança no uso da eletricidade. O curso trabalha instalações elétricas, motores, geração e distribuição de energia.', 5),
  ('FAR', 'Farmácia', 'saude', 'Você presta atenção em detalhes e quer cuidar das pessoas. O curso trabalha medicamentos, atendimento e orientação sobre o uso correto.', 6),
  ('BIO', 'Biotecnologia', 'saude', 'Você tem curiosidade sobre seres vivos, DNA e microrganismos, e gosta de laboratório. O curso aplica a biologia em saúde, alimentos e meio ambiente.', 7),
  ('ADM', 'Administração', 'gestao', 'Você gosta de organizar, planejar e liderar. O curso trabalha gestão, finanças, processos e rotinas administrativas das empresas.', 8),
  ('RH', 'Recursos Humanos', 'gestao', 'Você se interessa por pessoas, por como elas trabalham em equipe e como se sentem na empresa. O curso trabalha recrutamento, treinamento, folha de pagamento e clima organizacional.', 9),
  ('GP', 'Gestão de Projetos (Especialização EAD)', 'gestao', 'Você gosta de planejar do início ao fim, cumprir prazos e coordenar equipes e recursos. A especialização trabalha escopo, cronograma, custos e riscos de projetos.', 10),
  ('SEC', 'Secretariado (EAD)', 'gestao', 'Você é organizado, comunicativo e gosta de apoiar a rotina de executivos e equipes. O curso trabalha agenda, documentos, eventos e atendimento profissional.', 11),
  ('MKT', 'Marketing', 'servicos', 'Você gosta de criar ideias, entender o que as pessoas desejam e divulgar produtos e marcas. O curso trabalha pesquisa de mercado, redes sociais, publicidade e comunicação.', 12),
  ('COM', 'Comércio (EAD)', 'servicos', 'Você gosta de vender, atender clientes e entender como funciona uma loja. O curso trabalha vendas, estoque, atendimento e negociação.', 13),
  ('TUR', 'Guia de Turismo (EAD)', 'servicos', 'Você gosta de viajar, conhecer lugares e culturas e contar histórias para as pessoas. O curso trabalha roteiros, patrimônio histórico, atendimento a turistas e eventos.', 14),
  ('TI', 'Transações Imobiliárias (EAD)', 'servicos', 'Você se interessa por casas, negócios e por ajudar pessoas a realizar o sonho da casa própria. O curso trabalha avaliação de imóveis, contratos, financiamento e negociação.', 15)
ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, grupo = EXCLUDED.grupo, descricao = EXCLUDED.descricao, ordem = EXCLUDED.ordem;

INSERT INTO voc_afirmacoes (id, area_codigo, texto, ativa) VALUES
  (1, 'DS', 'Gosto de entender como aplicativos e sistemas funcionam por dentro.', TRUE),
  (2, 'DS', 'Tenho prazer em resolver desafios de lógica e raciocínio.', TRUE),
  (3, 'DS', 'Me interessa criar programas que automatizem tarefas.', TRUE),
  (4, 'IPI', 'Gosto de personalizar páginas, perfis ou layouts para ficarem bonitos.', TRUE),
  (5, 'IPI', 'Tenho curiosidade sobre como sites e redes sociais são construídos.', TRUE),
  (6, 'IPI', 'Gosto de unir criatividade visual com tecnologia.', TRUE),
  (7, 'JD', 'Já imaginei como seria criar meu próprio jogo.', TRUE),
  (8, 'JD', 'Me chamam atenção os personagens, cenários e histórias dos jogos.', TRUE),
  (9, 'JD', 'Gostaria de trabalhar com animação, arte digital ou programação de jogos.', TRUE),
  (10, 'ELE', 'Gosto de desmontar aparelhos para descobrir como funcionam por dentro.', TRUE),
  (11, 'ELE', 'Me interessa montar circuitos, robôs ou projetos com sensores e placas como Arduino.', TRUE),
  (12, 'ELE', 'Tenho curiosidade sobre como a eletrônica controla máquinas e equipamentos automaticamente.', TRUE),
  (13, 'ETC', 'Tenho curiosidade sobre como a energia elétrica chega até as casas e fábricas.', TRUE),
  (14, 'ETC', 'Me interessa aprender a fazer instalações elétricas, como tomadas, quadros e iluminação.', TRUE),
  (15, 'ETC', 'Gosto de trabalhos práticos que exigem atenção às normas de segurança.', TRUE),
  (16, 'FAR', 'Tenho curiosidade sobre como os medicamentos agem no corpo.', TRUE),
  (17, 'FAR', 'Sou atento a detalhes, como doses e instruções.', TRUE),
  (18, 'FAR', 'Gostaria de orientar pessoas sobre o uso correto de medicamentos.', TRUE),
  (19, 'BIO', 'Tenho curiosidade sobre DNA, microrganismos e seres vivos.', TRUE),
  (20, 'BIO', 'Gosto de experimentos e aulas de laboratório.', TRUE),
  (21, 'BIO', 'Me interessam soluções biológicas para saúde, alimentos ou meio ambiente.', TRUE),
  (22, 'ADM', 'Gosto de organizar, planejar e liderar grupos.', TRUE),
  (23, 'ADM', 'Me interesso por como empresas funcionam: finanças, processos e gestão.', TRUE),
  (24, 'ADM', 'Gosto de manter documentos, planilhas e rotinas em ordem.', TRUE),
  (25, 'RH', 'Gosto de ouvir as pessoas e ajudar a resolver conflitos entre elas.', TRUE),
  (26, 'RH', 'Me interessa saber como as empresas escolhem, contratam e treinam seus funcionários.', TRUE),
  (27, 'RH', 'Acredito que um bom ambiente de trabalho faz a equipe render mais.', TRUE),
  (28, 'GP', 'Gosto de planejar uma tarefa grande em etapas, com prazos definidos.', TRUE),
  (29, 'GP', 'Me sinto bem coordenando pessoas e recursos para entregar um resultado combinado.', TRUE),
  (30, 'GP', 'Gosto de prever problemas e buscar soluções antes que eles aconteçam.', TRUE),
  (31, 'SEC', 'Gosto de organizar agendas, compromissos e documentos para outras pessoas.', TRUE),
  (32, 'SEC', 'Tenho facilidade para me comunicar com educação e profissionalismo, por escrito e pessoalmente.', TRUE),
  (33, 'SEC', 'Gostaria de organizar reuniões e eventos e apoiar a rotina de uma empresa.', TRUE),
  (34, 'MKT', 'Gosto de criar ideias para divulgar um produto, uma marca ou um evento.', TRUE),
  (35, 'MKT', 'Tenho curiosidade sobre o que faz as pessoas desejarem comprar determinadas coisas.', TRUE),
  (36, 'MKT', 'Me interesso por redes sociais, propaganda e campanhas de comunicação.', TRUE),
  (37, 'COM', 'Gosto de atender bem as pessoas e entender o que elas precisam.', TRUE),
  (38, 'COM', 'Tenho facilidade para negociar, vender e convencer.', TRUE),
  (39, 'COM', 'Me interessa saber como funciona uma loja: estoque, preços e atendimento.', TRUE),
  (40, 'TUR', 'Gosto de conhecer lugares, culturas e histórias diferentes.', TRUE),
  (41, 'TUR', 'Me sinto à vontade para falar em público e contar histórias.', TRUE),
  (42, 'TUR', 'Gostaria de acompanhar turistas e apresentar a eles pontos turísticos e a história da região.', TRUE),
  (43, 'TI', 'Me interesso por casas, apartamentos e pelo mercado imobiliário.', TRUE),
  (44, 'TI', 'Gostaria de ajudar pessoas a comprar, vender ou alugar um imóvel.', TRUE),
  (45, 'TI', 'Tenho curiosidade sobre como funcionam contratos, financiamentos e negociações.', TRUE)
ON CONFLICT (id) DO UPDATE SET area_codigo = EXCLUDED.area_codigo, texto = EXCLUDED.texto, ativa = TRUE;

INSERT INTO voc_perguntas_abertas (id, texto, ordem) VALUES
  (1, 'Quais matérias você mais gosta na escola e por quê?', 1),
  (2, 'O que você faz no tempo livre que perde a noção das horas?', 2),
  (3, 'Onde você se imagina trabalhando daqui a 10 anos?', 3)
ON CONFLICT (id) DO UPDATE SET texto = EXCLUDED.texto, ordem = EXCLUDED.ordem;

-- Atribui o teste a todos os visitantes da feira cadastrados
INSERT INTO voc_aplicacoes (usuario_id, status)
SELECT id, 'pendente' FROM usuarios WHERE perfil = 'visitante_feira'
ON CONFLICT (usuario_id) DO NOTHING;

-- ==========================================================
--  Ajusta as sequências (IDENTITY) após inserir ids explícitos
-- ==========================================================
SELECT setval(pg_get_serial_sequence('unidades', 'id'),       COALESCE((SELECT MAX(id) FROM unidades), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('disciplinas', 'id'),    COALESCE((SELECT MAX(id) FROM disciplinas), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('turmas', 'id'),         COALESCE((SELECT MAX(id) FROM turmas), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('usuarios', 'id'),       COALESCE((SELECT MAX(id) FROM usuarios), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('simulados', 'id'),      COALESCE((SELECT MAX(id) FROM simulados), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('voc_afirmacoes', 'id'), COALESCE((SELECT MAX(id) FROM voc_afirmacoes), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('voc_perguntas_abertas', 'id'), COALESCE((SELECT MAX(id) FROM voc_perguntas_abertas), 0) + 1, false);
