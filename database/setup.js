// ==========================================================
//  Setup do banco: cria a estrutura e carrega os dados iniciais.
//  Uso:  node database/setup.js         (ou: npm run db:setup)
//  ATENÇÃO: recria as tabelas (DROP) — dados existentes são perdidos.
//
//  O dialeto vem de DB_DIALECT (mysql | postgres) no .env:
//
//   MySQL     -> database/mysql/ddl.sql, seeds.sql, banco_questoes.sql
//                (depois rode npm run db:migrate p/ as migrações MySQL)
//
//   PostgreSQL-> cria o banco DB_NAME se não existir e executa
//                database/postgres/ddl.sql, seeds.sql e
//                conteudo.sql (exportação completa do banco de questões)
//                ou, se ele não existir, banco_questoes.sql (amostra);
//                em seguida aplica database/postgres/migrations/*.sql.
// ==========================================================
const fs = require('fs');
const path = require('path');
const { conectar, lerConfig } = require('./_conexao');
const { aplicarMigracoesPostgres } = require('./migrate');

async function executarArquivos(db, pasta, arquivos) {
  for (const arq of arquivos) {
    const sql = fs.readFileSync(path.join(pasta, arq), 'utf8');
    process.stdout.write(`→ Executando ${path.relative(__dirname, path.join(pasta, arq))}... `);
    await db.exec(sql);
    console.log('OK');
  }
}

async function setupMysql() {
  // O ddl.sql do MySQL já faz CREATE DATABASE + USE
  const db = await conectar({ banco: false });
  try {
    await executarArquivos(db, path.join(__dirname, 'mysql'), ['ddl.sql', 'seeds.sql', 'banco_questoes.sql']);
  } finally {
    await db.end();
  }
  console.log('\n  Lembrete (MySQL): rode também  npm run db:migrate');
}

async function setupPostgres() {
  const cfg = lerConfig();

  // 1) Cria o banco, se necessário (CREATE DATABASE não aceita IF NOT EXISTS no PG)
  //    Banco de manutenção: "postgres" (local/RDS) ou "defaultdb" (Aiven); DB_ADMIN_NAME força outro.
  const candidatos = [...new Set([process.env.DB_ADMIN_NAME, 'postgres', 'defaultdb'].filter(Boolean))];
  let admin = null;
  for (const bancoAdmin of candidatos) {
    try {
      admin = await conectar({ banco: false, bancoAdmin });
      break;
    } catch (err) {
      if (err.code !== '3D000') throw err; // 3D000 = banco inexistente: tenta o próximo
    }
  }
  if (!admin) {
    console.log(`(nenhum banco de manutenção encontrado [${candidatos.join(', ')}] — assumindo que "${cfg.database}" já existe)`);
  } else {
    try {
      const existe = await admin.query('SELECT 1 FROM pg_database WHERE datname = ?', [cfg.database]);
      if (!existe.length) {
        process.stdout.write(`→ Criando banco "${cfg.database}"... `);
        await admin.exec(`CREATE DATABASE "${cfg.database.replace(/"/g, '""')}" ENCODING 'UTF8' TEMPLATE template0`);
        console.log('OK');
      }
    } catch (err) {
      // Sem permissão de CREATE DATABASE: o banco precisa ter sido criado pelo painel do provedor.
      console.log(`(não foi possível verificar/criar o banco: ${err.message} — seguindo)`);
    } finally {
      await admin.end();
    }
  }

  // 2) Estrutura + seeds + conteúdo
  const pasta = path.join(__dirname, 'postgres');
  const conteudo = fs.existsSync(path.join(pasta, 'conteudo.sql')) ? 'conteudo.sql' : 'banco_questoes.sql';
  const db = await conectar();
  try {
    await executarArquivos(db, pasta, ['ddl.sql', 'seeds.sql', conteudo]);
    // 3) Migrações posteriores ao schema base
    await aplicarMigracoesPostgres(db);
  } finally {
    await db.end();
  }
}

async function run() {
  const { dialeto } = lerConfig();
  console.log(`Dialeto: ${dialeto}\n`);
  if (dialeto === 'postgres') await setupPostgres();
  else await setupMysql();

  console.log('\n✔ Banco criado e populado com sucesso!');
  console.log('  Credenciais de teste:');
  console.log('   Coordenador: coordenador@etecabh.sp.gov.br / Coord@2025');
  console.log('   Professor:   professor@etecabh.sp.gov.br / Prof@2025');
  console.log('   Aluno:       RM 12345 / Aluno@2025');
}

if (require.main === module) {
  run().catch((err) => {
    console.error('\n✖ Erro no setup:', err.message);
    console.error('  Verifique o .env (DB_DIALECT, DB_HOST, DB_USER...) e se o servidor de banco está ativo.');
    process.exit(1);
  });
}
