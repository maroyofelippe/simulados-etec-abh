// ==========================================================
//  Conexão Sequelize (ORM) — MySQL ou PostgreSQL
//  ------------------------------------------------------
//  ESCOLHA: usamos Sequelize (ORM) em vez de SQL "puro".
//  Justificativa didática:
//   - Mantém os MODELS desacoplados dos CONTROLLERS (regra MVC).
//   - Associations declarativas e legíveis; validações no model.
//   - O MESMO código de models/controllers roda nos dois bancos:
//     trocar de banco = trocar DB_DIALECT no .env.
//       DB_DIALECT=mysql     -> driver mysql2
//       DB_DIALECT=postgres  -> driver pg
// ==========================================================
const fs = require('fs');
const path = require('path');
const { Sequelize } = require('sequelize');
const env = require('./env');

const ehPostgres = env.db.dialect === 'postgres';

// TLS para bancos gerenciados (Aiven, Neon, Supabase, RDS...). Ativado por DB_SSL=true.
let dialectOptions = {};
if (env.db.ssl) {
  const ssl = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  if (env.db.caPath) {
    const abs = path.isAbsolute(env.db.caPath)
      ? env.db.caPath
      : path.join(process.cwd(), env.db.caPath);
    ssl.ca = fs.readFileSync(abs, 'utf8');
  }
  dialectOptions = { ssl };
}

const define = {
  timestamps: true,
  underscored: true,       // colunas em snake_case (criado_em, atualizado_em)
  createdAt: 'criado_em',
  updatedAt: 'atualizado_em'
};
// charset/collation são conceitos de tabela só no MySQL
// (no PostgreSQL o encoding é do banco inteiro: UTF8)
if (!ehPostgres) {
  define.charset = 'utf8mb4';
  define.collate = 'utf8mb4_unicode_ci';
}

const sequelize = new Sequelize(env.db.name, env.db.user, env.db.pass, {
  host: env.db.host,
  port: env.db.port,
  dialect: env.db.dialect,
  dialectOptions,
  logging: false,
  define,
  timezone: '-03:00'        // horário de Brasília (MySQL e PostgreSQL)
});

module.exports = sequelize;
