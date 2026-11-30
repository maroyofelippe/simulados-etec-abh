// ==========================================================
//  Teste rápido de conexão com o banco (MySQL ou PostgreSQL).
//  Uso:  node database/test-connection.js   (ou: npm run db:test)
//  Verifica: alcance do servidor, TLS ativo, versão, existência do
//            DB_NAME (e nº de tabelas) e o Sequelize.authenticate().
// ==========================================================
const { conectar, lerConfig } = require('./_conexao');

async function main() {
  const cfg = lerConfig();
  console.log(`→ Dialeto: ${cfg.dialeto}`);
  console.log(`→ Host:    ${cfg.host}:${cfg.port}`);
  console.log(`→ Usuário: ${cfg.user}`);
  console.log(`→ TLS:     ${cfg.ssl ? 'habilitado' : 'desabilitado'}`);
  console.log('');

  // 1) Servidor
  let db;
  try {
    db = await conectar({ banco: cfg.dialeto === 'postgres' });
  } catch (err) {
    // 3D000 = invalid_catalog_name (banco inexistente); o texto varia com o idioma do servidor
    if (cfg.dialeto === 'postgres' && err.code === '3D000') {
      console.log(`⚠ Banco "${cfg.database}" ainda NÃO existe — rode: npm run db:setup`);
      return;
    }
    throw err;
  }
  try {
    if (cfg.dialeto === 'postgres') {
      const [ver] = await db.query('SELECT version() AS v');
      console.log(`✔ Servidor acessível — ${ver.v.split(',')[0]}`);
      const [tls] = await db.query('SELECT ssl, version AS v FROM pg_stat_ssl WHERE pid = pg_backend_pid()');
      console.log(tls && tls.ssl ? `✔ Conexão criptografada (TLS): ${tls.v}` : '⚠ Conexão SEM TLS');
      const [tab] = await db.query(
        "SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'"
      );
      console.log(tab.n
        ? `✔ Banco "${cfg.database}" existe (${tab.n} tabela(s))`
        : `⚠ Banco "${cfg.database}" está vazio — rode: npm run db:setup`);
    } else {
      const [ver] = await db.query('SELECT VERSION() AS v');
      console.log(`✔ Servidor acessível — MySQL ${ver.v}`);
      const [cipher] = await db.query("SHOW STATUS LIKE 'Ssl_cipher'");
      console.log(cipher && cipher.Value ? `✔ Conexão criptografada (TLS): ${cipher.Value}` : '⚠ Conexão SEM TLS');
      const rows = await db.query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [cfg.database]);
      if (rows.length) {
        const [tab] = await db.query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [cfg.database]);
        console.log(`✔ Database "${cfg.database}" existe (${tab.n} tabela(s))`);
      } else {
        console.log(`⚠ Database "${cfg.database}" ainda NÃO existe — rode: npm run db:setup`);
      }
    }
  } finally {
    await db.end();
  }

  // 2) Sequelize (mesma config da aplicação)
  const sequelize = require('../src/config/database');
  try {
    await sequelize.authenticate();
    console.log('✔ Sequelize.authenticate() OK');
  } finally {
    await sequelize.close();
  }

  console.log('\n✔ Teste concluído.');
}

main().catch((err) => {
  console.error('\n✖ Falha na conexão:', err.message);
  process.exit(1);
});
