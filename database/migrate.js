// ==========================================================
//  Aplica as migrações .sql em ordem alfabética.
//  Uso:  node database/migrate.js   (ou: npm run db:migrate)
//
//  MySQL      -> database/mysql/migrations/*.sql
//                Executa TODAS a cada vez; por isso cada arquivo precisa ser
//                IDEMPOTENTE (comportamento histórico do projeto).
//
//  PostgreSQL -> database/postgres/migrations/*.sql
//                Cada arquivo roda UMA única vez, dentro de uma transação, e
//                fica registrado na tabela schema_migrations. Se falhar, nada
//                daquele arquivo é aplicado (o DDL do PostgreSQL é transacional).
//                Não é preciso escrever migrações idempotentes.
//
//  Convenção de nome: AAAA-MM-DD_descricao.sql (ex.: 2026-12-01_turma_turno.sql)
// ==========================================================
const fs = require('fs');
const path = require('path');
const { conectar, lerConfig } = require('./_conexao');

function listarSql(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
}

async function aplicarMigracoesMysql() {
  const dir = path.join(__dirname, 'mysql', 'migrations');
  const arquivos = listarSql(dir);
  if (!arquivos.length) {
    console.log('Nenhuma migração .sql encontrada em database/mysql/migrations.');
    return;
  }
  const db = await conectar();
  try {
    for (const arq of arquivos) {
      process.stdout.write(`→ Aplicando ${arq}... `);
      await db.exec(fs.readFileSync(path.join(dir, arq), 'utf8'));
      console.log('OK');
    }
  } finally {
    await db.end();
  }
}

// Exportada para o setup.js reutilizar a mesma conexão
async function aplicarMigracoesPostgres(db) {
  const dir = path.join(__dirname, 'postgres', 'migrations');
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    arquivo VARCHAR(255) PRIMARY KEY,
    aplicada_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  const aplicadas = new Set((await db.query('SELECT arquivo FROM schema_migrations')).map((r) => r.arquivo));
  const pendentes = listarSql(dir).filter((f) => !aplicadas.has(f));

  if (!pendentes.length) {
    console.log('→ Nenhuma migração PostgreSQL pendente.');
    return 0;
  }

  for (const arq of pendentes) {
    const sql = fs.readFileSync(path.join(dir, arq), 'utf8');
    process.stdout.write(`→ Aplicando ${arq}... `);
    await db.exec('BEGIN');
    try {
      await db.exec(sql);
      await db.query('INSERT INTO schema_migrations (arquivo) VALUES (?)', [arq]);
      await db.exec('COMMIT');
      console.log('OK');
    } catch (err) {
      await db.exec('ROLLBACK');
      throw new Error(`${arq}: ${err.message}`);
    }
  }
  return pendentes.length;
}

async function run() {
  const { dialeto } = lerConfig();
  if (dialeto === 'postgres') {
    const db = await conectar();
    try {
      await aplicarMigracoesPostgres(db);
    } finally {
      await db.end();
    }
  } else {
    await aplicarMigracoesMysql();
  }
  console.log('\n✔ Migrações aplicadas com sucesso!');
}

if (require.main === module) {
  run().catch((err) => {
    console.error('\n✖ Erro na migração:', err.message);
    process.exit(1);
  });
}

module.exports = { aplicarMigracoesPostgres };
