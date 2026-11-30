// ==========================================================
//  Gera um backup em DML do banco de questões e de suas tabelas
//  dependentes: disciplinas, textos_apoio, questoes e alternativas —
//  nessa ordem, para respeitar as FKs.
//
//  Uso:
//    npm run db:backup:questoes
//      -> lê do banco do .env (DB_DIALECT) e gera SQL no MESMO dialeto
//    node database/backup-questoes.js --formato postgres
//      -> gera SQL para PostgreSQL, mesmo lendo de um MySQL
//    node database/backup-questoes.js --formato postgres --saida database/postgres/conteudo.sql
//      -> gera o conteudo.sql usado pelo setup do PostgreSQL
//         (substitui banco_questoes.sql + migrações de conteúdo do MySQL)
//
//  Sem --saida, gera dois arquivos em database/backups/:
//    - questoes_backup_<dialeto>_<AAAAMMDD_HHMMSS>.sql
//    - questoes_backup_<dialeto>_latest.sql
//
//  O arquivo é idempotente e preserva os IDs originais:
//    MySQL      -> INSERT ... ON DUPLICATE KEY UPDATE
//    PostgreSQL -> INSERT ... ON CONFLICT (id) DO UPDATE  + setval()
//
//  Atenção: questoes.autor_id / textos_apoio.autor_id referenciam
//  usuarios(id) e questoes.turma_id referencia turmas(id). Na restauração
//  as FKs são relaxadas (MySQL: FOREIGN_KEY_CHECKS=0; PostgreSQL: autor_id /
//  turma_id inexistentes no destino viram NULL). Garanta que os usuários
//  referenciados existam no destino para manter a autoria.
// ==========================================================
const fs = require('fs');
const path = require('path');
const { conectar, escaparPg } = require('./_conexao');

const TABELAS = [
  { nome: 'disciplinas', colunas: ['id', 'nome', 'area', 'criado_em', 'atualizado_em'] },
  { nome: 'textos_apoio', colunas: ['id', 'titulo', 'conteudo', 'disciplina_id', 'autor_id', 'criado_em', 'atualizado_em'] },
  {
    nome: 'questoes',
    colunas: ['id', 'enunciado', 'dificuldade', 'tema', 'serie', 'origem', 'gabarito', 'disciplina_id', 'turma_id', 'autor_id', 'texto_apoio_id', 'ativa', 'criado_em', 'atualizado_em']
  },
  { nome: 'alternativas', colunas: ['id', 'questao_id', 'letra', 'texto', 'criado_em', 'atualizado_em'] }
];

// Colunas booleanas (o MySQL devolve 0/1; o PostgreSQL exige TRUE/FALSE)
const BOOLEANAS = new Set(['ativa']);

// No PostgreSQL não existe "SET FOREIGN_KEY_CHECKS=0". Equivalente: dentro de
// uma transação, remove as FKs de autor/turma, carrega os dados, zera as
// referências a usuários/turmas inexistentes no destino e recria as FKs.
const PG_INICIO = `BEGIN;
ALTER TABLE textos_apoio DROP CONSTRAINT IF EXISTS fk_texto_apoio_autor;
ALTER TABLE questoes     DROP CONSTRAINT IF EXISTS fk_questao_autor;
ALTER TABLE questoes     DROP CONSTRAINT IF EXISTS fk_questao_turma;`;

const PG_FIM = `-- Autor/turma inexistentes no banco de destino -> NULL
UPDATE textos_apoio SET autor_id = NULL WHERE autor_id IS NOT NULL AND autor_id NOT IN (SELECT id FROM usuarios);
UPDATE questoes     SET autor_id = NULL WHERE autor_id IS NOT NULL AND autor_id NOT IN (SELECT id FROM usuarios);
UPDATE questoes     SET turma_id = NULL WHERE turma_id IS NOT NULL AND turma_id NOT IN (SELECT id FROM turmas);
ALTER TABLE textos_apoio ADD CONSTRAINT fk_texto_apoio_autor FOREIGN KEY (autor_id) REFERENCES usuarios(id);
ALTER TABLE questoes     ADD CONSTRAINT fk_questao_autor     FOREIGN KEY (autor_id) REFERENCES usuarios(id);
ALTER TABLE questoes     ADD CONSTRAINT fk_questao_turma     FOREIGN KEY (turma_id) REFERENCES turmas(id);
COMMIT;`;

const LOTE = 200; // linhas por INSERT multi-valor

function argumento(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i > -1 ? process.argv[i + 1] : null;
}

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function gerarBackup() {
  const db = await conectar();
  const formato = (argumento('formato') || db.dialeto).replace(/^postgresql$|^pg$/, 'postgres');
  if (!['mysql', 'postgres'].includes(formato)) throw new Error(`--formato inválido: ${formato}`);
  const pg = formato === 'postgres';
  const esc = pg ? escaparPg : db.escape;

  const linhas = [];
  linhas.push('-- ==========================================================');
  linhas.push('--  Backup DML — banco de questões (disciplinas, textos_apoio,');
  linhas.push('--  questoes, alternativas)');
  linhas.push(`--  Gerado em: ${new Date().toISOString()}  (origem: ${db.dialeto}, formato: ${formato})`);
  linhas.push('--  Gerado por: database/backup-questoes.js');
  linhas.push('--  Reaplicável com segurança, preserva IDs.');
  linhas.push('-- ==========================================================');
  linhas.push(pg ? PG_INICIO : 'SET FOREIGN_KEY_CHECKS=0;');
  linhas.push('');

  const resumo = {};
  try {
    for (const tabela of TABELAS) {
      const rows = await db.query(`SELECT ${tabela.colunas.join(', ')} FROM ${tabela.nome} ORDER BY id`);
      resumo[tabela.nome] = rows.length;
      linhas.push(`-- ---------- ${tabela.nome} (${rows.length} linhas) ----------`);
      if (!rows.length) { linhas.push(''); continue; }

      const naoPk = tabela.colunas.filter((c) => c !== 'id');
      const conflito = pg
        ? `ON CONFLICT (id) DO UPDATE SET ${naoPk.map((c) => `${c} = EXCLUDED.${c}`).join(', ')};`
        : `ON DUPLICATE KEY UPDATE ${naoPk.map((c) => `${c}=VALUES(${c})`).join(', ')};`;

      for (let i = 0; i < rows.length; i += LOTE) {
        const valores = rows.slice(i, i + LOTE).map((row) => {
          const vals = tabela.colunas.map((c) => {
            let v = row[c];
            if (BOOLEANAS.has(c) && v !== null && v !== undefined) v = Boolean(Number(v));
            return esc(v);
          });
          return `(${vals.join(',')})`;
        });
        linhas.push(`INSERT INTO ${tabela.nome} (${tabela.colunas.join(',')}) VALUES`);
        linhas.push(valores.join(',\n'));
        linhas.push(conflito);
        linhas.push('');
      }

      const [{ maxId }] = await db.query(`SELECT MAX(id) AS "maxId" FROM ${tabela.nome}`);
      if (maxId) {
        linhas.push(pg
          ? `SELECT setval(pg_get_serial_sequence('${tabela.nome}', 'id'), (SELECT MAX(id) FROM ${tabela.nome}) + 1, false);`
          : `ALTER TABLE ${tabela.nome} AUTO_INCREMENT = ${Number(maxId) + 1};`);
        linhas.push('');
      }
    }
  } finally {
    await db.end();
  }

  linhas.push(pg ? PG_FIM : 'SET FOREIGN_KEY_CHECKS=1;');
  const conteudo = linhas.join('\n') + '\n';

  const saida = argumento('saida');
  const arquivos = [];
  if (saida) {
    arquivos.push(path.resolve(saida));
  } else {
    const dir = path.join(__dirname, 'backups');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    arquivos.push(path.join(dir, `questoes_backup_${formato}_${timestamp()}.sql`));
    arquivos.push(path.join(dir, `questoes_backup_${formato}_latest.sql`));
  }
  arquivos.forEach((a) => fs.writeFileSync(a, conteudo, 'utf8'));

  console.log('✔ Backup gerado com sucesso:');
  for (const [tabela, qtd] of Object.entries(resumo)) console.log(`  - ${tabela}: ${qtd} linhas`);
  console.log(`\nArquivo(s):\n  ${arquivos.join('\n  ')}`);
}

gerarBackup().catch((err) => {
  console.error('\n✖ Erro ao gerar backup:', err.message);
  process.exit(1);
});
