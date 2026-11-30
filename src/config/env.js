// ==========================================================
//  Carrega e valida variáveis de ambiente (.env)
// ==========================================================
require('dotenv').config();

// Banco suportado: "mysql" (atual) ou "postgres" (destino da migração)
const dialeto = (() => {
  const d = String(process.env.DB_DIALECT || 'mysql').trim().toLowerCase();
  if (d === 'postgresql' || d === 'pg') return 'postgres';
  if (d !== 'mysql' && d !== 'postgres') {
    throw new Error(`DB_DIALECT inválido: "${process.env.DB_DIALECT}" (use mysql ou postgres)`);
  }
  return d;
})();
const PORTA_PADRAO = { mysql: '3306', postgres: '5432' };
const USUARIO_PADRAO = { mysql: 'root', postgres: 'postgres' };

const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    dialect: dialeto,
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || PORTA_PADRAO[dialeto], 10),
    name: process.env.DB_NAME || 'simulados_etec_abh',
    user: process.env.DB_USER || USUARIO_PADRAO[dialeto],
    pass: process.env.DB_PASS || '',
    // TLS obrigatório em provedores gerenciados (ex.: Aiven). Ativado via DB_SSL=true.
    ssl: process.env.DB_SSL === 'true',
    caPath: process.env.DB_CA_PATH || null
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'chave_insegura_apenas_dev',
    expiresIn: process.env.JWT_EXPIRES_IN || '8h'
  },
  sessionTimeoutMin: parseInt(process.env.SESSION_TIMEOUT || '30', 10),
  senhaPadraoImportacao: process.env.SENHA_PADRAO_IMPORTACAO || 'Etec@2025',
  senhaPadraoVisitante: process.env.SENHA_PADRAO_VISITANTE_FEIRA || 'Visitante@2026',
  senhaPadraoLeitura: process.env.SENHA_PADRAO_LEITURA || 'Leitura@2026',
  rootPassword: process.env.ROOT_PASSWORD || 'RootEtec@2025',
  maxPerdasFoco: parseInt(process.env.MAX_PERDAS_FOCO || '0', 10),
  palavraCoringa: process.env.PALAVRA_CORINGA || 'abacaxi-quantico-etec'
};

// Aviso de segurança em produção
if (env.nodeEnv === 'production' && env.jwt.secret === 'chave_insegura_apenas_dev') {
  // eslint-disable-next-line no-console
  console.warn('[SEGURANÇA] Defina um JWT_SECRET forte no .env antes de usar em produção!');
}

module.exports = env;
