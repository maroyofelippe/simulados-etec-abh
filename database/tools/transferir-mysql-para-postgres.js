// ==========================================================
//  Transferência de dados  MySQL  ->  PostgreSQL
//  ------------------------------------------------------
//  Copia TODAS as tabelas do sistema, preservando os IDs, numa única
//  transação no PostgreSQL (se algo falhar, o destino fica intacto).
//
//  Pré-requisitos:
//   1) MySQL de origem com todas as migrações aplicadas (npm run db:migrate
//      ainda com DB_DIALECT=mysql).
//   2) PostgreSQL de destino com a estrutura criada:
//        psql -d simulados_etec_abh -f database/postgres/ddl.sql
//      (ou npm run db:setup com DB_DIALECT=postgres e depois --limpar aqui)
//   3) .env com as duas conexões:
//        DB_DIALECT=postgres  DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASS  -> destino
//        MYSQL_HOST/MYSQL_PORT/MYSQL_NAME/MYSQL_USER/MYSQL_PASS        -> origem
//        (MYSQL_SSL=true / MYSQL_CA_PATH=... se a origem exigir TLS)
//
//  Uso:
//    npm run db:transferir                 (recusa se o destino tiver dados)
//    npm run db:transferir -- --limpar     (TRUNCATE no destino antes de copiar)
//    npm run db:transferir -- --simular    (só compara/mostra contagens)
//
//  Conversões feitas linha a linha (guiadas pelo tipo da coluna no PG):
//    TINYINT(1) 0/1 -> boolean | JSON -> jsonb | DATETIME (-03:00) -> timestamptz
//  Ao final: ajusta as sequências (setval) e confere as contagens.
// ==========================================================
const { conectar } = require('../_conexao');

// Ordem respeitando as FKs (pais antes dos filhos)
const TABELAS = [
  'unidades', 'disciplinas', 'turmas', 'usuarios', 'sessoes', 'professor_turmas',
  'textos_apoio', 'questoes', 'alternativas', 'simulados', 'provas_aplicadas',
  'prova_questoes', 'respostas', 'eventos_foco', 'resultados',
  'voc_areas', 'voc_afirmacoes', 'voc_perguntas_abertas', 'voc_aplicacoes',
  'voc_respostas', 'voc_respostas_abertas', 'voc_resultados'
];

const LIMITE_PARAMETROS = 60000; // o protocolo do PG aceita até 65535 por comando

const temFlag = (f) => process.argv.includes(`--${f}`);

function converter(valor, tipoPg) {
  if (valor === null || valor === undefined) return null;
  switch (tipoPg) {
    case 'boolean':
      return typeof valor === 'boolean' ? valor : Boolean(Number(valor));
    case 'json':
    case 'jsonb':
      // mysql2 já devolve JSON como objeto; se vier string, valida e repassa
      return typeof valor === 'string' ? JSON.stringify(JSON.parse(valor)) : JSON.stringify(valor);
    default:
      return valor;
  }
}

async function colunasDestino(pg, tabela) {
  return pg.query(
    `SELECT column_name AS nome, data_type AS tipo, is_identity AS identidade
       FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = ?
      ORDER BY ordinal_position`,
    [tabela]
  );
}

async function colunasOrigem(my, tabela) {
  const rows = await my.query(
    'SELECT COLUMN_NAME AS nome FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [tabela]
  );
  return new Set(rows.map((r) => r.nome));
}

async function contar(db, tabela) {
  const [r] = await db.query(`SELECT COUNT(*) AS n FROM ${tabela}`);
  return Number(r.n);
}

async function copiarTabela(my, pg, tabela) {
  const colsPg = await colunasDestino(pg, tabela);
  if (!colsPg.length) throw new Error(`Tabela "${tabela}" não existe no PostgreSQL — rode database/postgres/ddl.sql`);

  const colsMy = await colunasOrigem(my, tabela);
  if (!colsMy.size) {
    console.log(`  · ${tabela.padEnd(24)} (não existe no MySQL — ignorada)`);
    return { tabela, origem: 0, copiadas: 0 };
  }
  const faltando = colsPg.filter((c) => !colsMy.has(c.nome) && c.identidade !== 'YES');
  if (faltando.length) {
    throw new Error(`MySQL sem a(s) coluna(s) ${faltando.map((c) => `${tabela}.${c.nome}`).join(', ')} — `
      + 'aplique as migrações MySQL (npm run db:migrate com DB_DIALECT=mysql) antes de transferir.');
  }

  const nomes = colsPg.map((c) => c.nome);
  const pk = nomes.includes('id') ? 'id' : nomes.slice(0, 2).join(', ');
  const linhas = await my.query(`SELECT ${nomes.map((n) => `\`${n}\``).join(', ')} FROM \`${tabela}\` ORDER BY ${pk}`);

  const porLote = Math.max(1, Math.floor(LIMITE_PARAMETROS / nomes.length));
  for (let i = 0; i < linhas.length; i += porLote) {
    const lote = linhas.slice(i, i + porLote);
    const params = [];
    const tuplas = lote.map((row) => {
      const ph = colsPg.map((c) => { params.push(converter(row[c.nome], c.tipo)); return '?'; });
      return `(${ph.join(',')})`;
    });
    // OVERRIDING SYSTEM VALUE: garante o id original mesmo em colunas IDENTITY
    const overriding = colsPg.some((c) => c.identidade === 'YES') ? ' OVERRIDING SYSTEM VALUE' : '';
    await pg.query(
      `INSERT INTO ${tabela} (${nomes.join(', ')})${overriding} VALUES ${tuplas.join(', ')}`,
      params
    );
  }
  console.log(`  ✔ ${tabela.padEnd(24)} ${String(linhas.length).padStart(7)} linha(s)`);
  return { tabela, origem: linhas.length, copiadas: linhas.length };
}

async function ajustarSequencias(pg) {
  const identidades = await pg.query(
    `SELECT table_name AS tabela, column_name AS coluna FROM information_schema.columns
      WHERE table_schema = current_schema() AND is_identity = 'YES'`
  );
  for (const { tabela, coluna } of identidades) {
    await pg.query(
      `SELECT setval(pg_get_serial_sequence('${tabela}', '${coluna}'),
                     COALESCE((SELECT MAX(${coluna}) FROM ${tabela}), 0) + 1, false)`
    );
  }
  console.log(`  ✔ ${identidades.length} sequência(s) ajustada(s)`);
}

// Lógica separada das conexões (facilita testar com uma origem simulada)
async function transferir(my, pg, { simular = false, limpar = false } = {}) {
  // Situação atual
  const comDados = [];
  for (const t of TABELAS) {
    const existe = (await colunasDestino(pg, t)).length > 0;
    if (existe && (await contar(pg, t)) > 0) comDados.push(t);
  }

  if (simular) {
    console.log('Tabela                      MySQL   PostgreSQL');
    for (const t of TABELAS) {
      const nMy = (await colunasOrigem(my, t)).size ? await contar(my, t) : '-';
      const nPg = (await colunasDestino(pg, t)).length ? await contar(pg, t) : '-';
      console.log(`  ${t.padEnd(24)} ${String(nMy).padStart(7)} ${String(nPg).padStart(10)}`);
    }
    return;
  }

  if (comDados.length && !limpar) {
    throw new Error(`O destino já tem dados em: ${comDados.join(', ')}.\n`
      + '  Use --limpar para apagar (TRUNCATE) antes de copiar.');
  }

  await pg.exec('BEGIN');
  try {
    if (limpar) {
      process.stdout.write('→ Limpando destino (TRUNCATE ... RESTART IDENTITY CASCADE)... ');
      await pg.exec(`TRUNCATE ${TABELAS.join(', ')} RESTART IDENTITY CASCADE`);
      console.log('OK');
    }

    console.log('→ Copiando tabelas:');
    const resumo = [];
    for (const t of TABELAS) resumo.push(await copiarTabela(my, pg, t));

    console.log('→ Ajustando sequências:');
    await ajustarSequencias(pg);

    console.log('→ Conferindo contagens:');
    const divergentes = [];
    for (const r of resumo) {
      const nPg = await contar(pg, r.tabela);
      if (nPg !== r.origem) divergentes.push(`${r.tabela} (MySQL ${r.origem} × PG ${nPg})`);
    }
    if (divergentes.length) throw new Error(`Contagens divergentes: ${divergentes.join('; ')}`);
    console.log('  ✔ Todas as contagens conferem');

    await pg.exec('COMMIT');
  } catch (err) {
    await pg.exec('ROLLBACK');
    throw err;
  }

  console.log('\n✔ Transferência concluída. Próximos passos:');
  console.log('  1) npm run db:migrate   (aplica migrações PostgreSQL pendentes, se houver)');
  console.log('  2) npm run db:test      (confere a conexão da aplicação)');
  console.log('  3) npm run dev          (com DB_DIALECT=postgres no .env)');
}

async function main() {
  const my = await conectar({ prefixo: 'MYSQL', dialeto: 'mysql' });
  const pg = await conectar({ prefixo: 'DB', dialeto: 'postgres' });
  console.log(`Origem : MySQL      ${my.config.host}:${my.config.port}/${my.config.database}`);
  console.log(`Destino: PostgreSQL ${pg.config.host}:${pg.config.port}/${pg.config.database}\n`);
  try {
    await transferir(my, pg, { simular: temFlag('simular'), limpar: temFlag('limpar') });
  } finally {
    await my.end();
    await pg.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\n✖ Falha na transferência:', err.message);
    console.error('  Nada foi gravado no PostgreSQL (transação desfeita).');
    process.exit(1);
  });
}

module.exports = { transferir, converter, TABELAS };
