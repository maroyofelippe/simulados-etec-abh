// ==========================================================
//  Conexão "crua" (sem Sequelize) para os scripts de banco:
//  setup.js, migrate.js, test-connection.js, backup-questoes.js e
//  tools/transferir-mysql-para-postgres.js.
//  ------------------------------------------------------
//  Funciona com MySQL (mysql2) e PostgreSQL (pg), conforme DB_DIALECT.
//  Devolve sempre a mesma interface:
//     const db = await conectar({ dialeto, banco, prefixo });
//     const rows = await db.query('SELECT ... WHERE id = ?', [1]);
//     await db.exec(conteudoDeUmArquivoSql);   // vários comandos
//     await db.end();
//  Placeholders: use SEMPRE "?" — no PostgreSQL são convertidos p/ $1, $2...
//
//  TLS (Aiven, Neon, Supabase, RDS...): DB_SSL=true e, opcionalmente,
//  DB_CA_PATH=./database/ca.pem.
//
//  "prefixo" permite ler outro conjunto de variáveis — ex.: o script de
//  transferência usa MYSQL_* (origem) e DB_* (destino PostgreSQL).
// ==========================================================
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const PORTAS_PADRAO = { mysql: 3306, postgres: 5432 };

function normalizarDialeto(valor) {
  const d = String(valor || 'mysql').trim().toLowerCase();
  if (d === 'postgresql' || d === 'pg') return 'postgres';
  if (d !== 'mysql' && d !== 'postgres') {
    throw new Error(`DB_DIALECT inválido: "${valor}" (use mysql ou postgres)`);
  }
  return d;
}

// Lê a configuração das variáveis <prefixo>_HOST, <prefixo>_PORT...
function lerConfig(prefixo = 'DB', dialetoForcado) {
  const v = (nome) => process.env[`${prefixo}_${nome}`];
  const dialeto = normalizarDialeto(dialetoForcado || v('DIALECT'));
  return {
    dialeto,
    host: v('HOST') || 'localhost',
    port: parseInt(v('PORT') || String(PORTAS_PADRAO[dialeto]), 10),
    user: v('USER') || (dialeto === 'postgres' ? 'postgres' : 'root'),
    password: v('PASS') || '',
    database: v('NAME') || 'simulados_etec_abh',
    ssl: v('SSL') === 'true',
    caPath: v('CA_PATH') || null
  };
}

function opcoesTls(cfg) {
  if (!cfg.ssl) return undefined;
  const ssl = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  if (cfg.caPath) {
    const abs = path.isAbsolute(cfg.caPath) ? cfg.caPath : path.join(process.cwd(), cfg.caPath);
    ssl.ca = fs.readFileSync(abs, 'utf8');
  }
  return ssl;
}

// "?" -> "$1", "$2"... ignorando "?" dentro de strings entre aspas simples
function placeholdersPg(sql) {
  let n = 0;
  let dentroString = false;
  let saida = '';
  for (const ch of sql) {
    if (ch === "'") dentroString = !dentroString;
    saida += (ch === '?' && !dentroString) ? `$${++n}` : ch;
  }
  return saida;
}

/**
 * Abre uma conexão.
 * @param {object}  [opts]
 * @param {string}  [opts.prefixo='DB']  prefixo das variáveis de ambiente
 * @param {string}  [opts.dialeto]       força o dialeto (ignora <prefixo>_DIALECT)
 * @param {boolean} [opts.banco=true]    false = conecta só ao servidor (para CREATE DATABASE)
 * @param {string}  [opts.bancoAdmin='postgres']  (PG, banco=false) banco de manutenção;
 *                                       no Aiven é "defaultdb"
 */
async function conectar({ prefixo = 'DB', dialeto, banco = true, bancoAdmin = 'postgres' } = {}) {
  const cfg = lerConfig(prefixo, dialeto);
  const ssl = opcoesTls(cfg);

  if (cfg.dialeto === 'postgres') {
    const { Client } = require('pg');
    const client = new Client({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      // Sem banco: conecta a um banco de manutenção para poder criar o nosso
      database: banco ? cfg.database : bancoAdmin,
      ssl
    });
    await client.connect();
    return {
      dialeto: 'postgres',
      config: cfg,
      async query(sql, params = []) {
        const r = await client.query(params.length ? placeholdersPg(sql) : sql, params);
        return r.rows;
      },
      // Protocolo simples do pg: aceita vários comandos (e blocos DO $$...$$)
      async exec(sql) { await client.query(sql); },
      escape: (valor) => escaparPg(valor),
      async end() { await client.end(); }
    };
  }

  const mysql = require('mysql2/promise');
  const conn = await mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: banco ? cfg.database : undefined,
    multipleStatements: true,
    timezone: '-03:00',          // mesmo fuso usado pelo Sequelize da aplicação
    dateStrings: ['DATE'],       // DATE (ex.: data_nascimento) sem conversão de fuso
    ...(ssl ? { ssl } : {})
  });
  return {
    dialeto: 'mysql',
    config: cfg,
    async query(sql, params = []) {
      const [rows] = await conn.query(sql, params);
      return rows;
    },
    async exec(sql) { await conn.query(sql); },
    escape: (valor) => conn.escape(valor),
    async end() { await conn.end(); }
  };
}

// Literal SQL seguro para o PostgreSQL (usado ao GERAR arquivos .sql)
function escaparPg(valor) {
  if (valor === null || valor === undefined) return 'NULL';
  if (typeof valor === 'boolean') return valor ? 'TRUE' : 'FALSE';
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : 'NULL';
  if (valor instanceof Date) return `'${valor.toISOString()}'`;
  if (Buffer.isBuffer(valor)) return `'\\x${valor.toString('hex')}'::bytea`;
  if (typeof valor === 'object') valor = JSON.stringify(valor);
  return `'${String(valor).replace(/'/g, "''")}'`;
}

module.exports = { conectar, lerConfig, normalizarDialeto, escaparPg };
