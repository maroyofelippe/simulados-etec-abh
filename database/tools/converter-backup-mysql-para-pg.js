// ==========================================================
//  Converte um backup MySQL do banco de questões (gerado pelo antigo
//  backup-questoes.js: INSERT ... ON DUPLICATE KEY UPDATE) em um script
//  PostgreSQL equivalente e, opcionalmente, já o aplica no banco do .env.
//
//  Uso:
//    node database/tools/converter-backup-mysql-para-pg.js <backup_mysql.sql> [--saida arq.sql] [--aplicar]
//
//    Sem --saida: grava <backup>_pg.sql ao lado do original.
//    --aplicar  : executa o script gerado no PostgreSQL do .env (DB_*).
//
//  O que a conversão faz:
//   - decodifica os escapes do MySQL (\" \' \n \r \t \\ \0 \Z) valor a valor
//     e regrava como literais PostgreSQL ('' para aspas; sem barras);
//   - ON DUPLICATE KEY UPDATE -> ON CONFLICT (id) DO UPDATE (reaplicável);
//   - datas 'AAAA-MM-DD HH:MM:SS' (horário de Brasília) -> com offset -03:00;
//   - ativa 0/1 -> FALSE/TRUE;
//   - SET FOREIGN_KEY_CHECKS -> remove/recria as FKs de autor/turma na mesma
//     transação, zerando autor_id/turma_id inexistentes no destino;
//   - ALTER TABLE ... AUTO_INCREMENT -> setval() das sequências;
//   - remove do destino alternativas "sobrando" das questões do backup
//     (ex.: amostra com ids diferentes), para cada questão ficar com as
//     alternativas exatamente como no backup;
//   - aplica os ajustes de dados das migrações MySQL posteriores ao backup
//     (serie 'Vestibulinho' -> '9º Ano EF').
//  Tudo numa única transação: se algo falhar, nada é gravado.
// ==========================================================
const fs = require('fs');
const path = require('path');
const { escaparPg } = require('../_conexao');

const BOOLEANAS = new Set(['ativa']);
const DATAS = new Set(['criado_em', 'atualizado_em']);
const OFFSET_BRASILIA = '-03:00';

// ---------- Leitura do backup MySQL ----------

const ESCAPES_MYSQL = { 0: '', b: '\b', t: '\t', n: '\n', r: '\r', Z: '\x1a', '\\': '\\', "'": "'", '"': '"' };

// Lê uma lista de tuplas "(v1,v2,...),(...)" a partir de pos; para no ON DUPLICATE/";"
function lerTuplas(sql, pos) {
  const tuplas = [];
  let i = pos;
  const pular = () => { while (i < sql.length && /[\s,]/.test(sql[i])) i++; };

  for (;;) {
    pular();
    if (sql[i] !== '(') break;
    i++;
    const valores = [];
    for (;;) {
      while (/\s/.test(sql[i])) i++;
      if (sql[i] === "'") {                     // string com escapes MySQL
        i++;
        let s = '';
        for (;;) {
          const c = sql[i];
          if (c === undefined) throw new Error('String não terminada no backup');
          if (c === '\\') { const e = sql[i + 1]; s += e in ESCAPES_MYSQL ? ESCAPES_MYSQL[e] : e; i += 2; continue; }
          if (c === "'" && sql[i + 1] === "'") { s += "'"; i += 2; continue; }
          if (c === "'") { i++; break; }
          s += c; i++;
        }
        valores.push(s);
      } else {                                  // número ou NULL
        const m = /^(NULL|-?\d+(?:\.\d+)?)/i.exec(sql.slice(i, i + 40));
        if (!m) throw new Error(`Valor inesperado no backup: ${sql.slice(i, i + 30)}`);
        valores.push(/^null$/i.test(m[1]) ? null : Number(m[1]));
        i += m[1].length;
      }
      while (/\s/.test(sql[i])) i++;
      if (sql[i] === ',') { i++; continue; }
      if (sql[i] === ')') { i++; break; }
      throw new Error(`Esperado "," ou ")" no backup, encontrado: ${sql.slice(i, i + 30)}`);
    }
    tuplas.push(valores);
  }
  return { tuplas, fim: i };
}

function lerBackup(sql) {
  const dados = new Map(); // tabela -> { colunas, linhas[] }
  const re = /INSERT INTO (\w+) \(([^)]+)\) VALUES/g;
  let m;
  while ((m = re.exec(sql))) {
    const tabela = m[1];
    const colunas = m[2].split(',').map((c) => c.trim());
    const { tuplas, fim } = lerTuplas(sql, re.lastIndex);
    tuplas.forEach((t) => {
      if (t.length !== colunas.length) throw new Error(`${tabela}: linha com ${t.length} valores para ${colunas.length} colunas`);
    });
    if (!dados.has(tabela)) dados.set(tabela, { colunas, linhas: [] });
    dados.get(tabela).linhas.push(...tuplas);
    re.lastIndex = fim;
  }
  return dados;
}

// ---------- Geração do script PostgreSQL ----------

function literal(coluna, valor) {
  if (valor === null) return 'NULL';
  if (BOOLEANAS.has(coluna)) return Number(valor) ? 'TRUE' : 'FALSE';
  if (DATAS.has(coluna) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(valor)) {
    return escaparPg(`${valor}${OFFSET_BRASILIA}`);
  }
  return escaparPg(valor);
}

function gerarScript(dados, origem) {
  const ordem = ['disciplinas', 'textos_apoio', 'questoes', 'alternativas'];
  const out = [];
  out.push('-- ==========================================================');
  out.push('--  Banco de questões — script PostgreSQL');
  out.push(`--  Convertido de: ${origem}`);
  out.push(`--  Gerado em: ${new Date().toISOString()} por database/tools/converter-backup-mysql-para-pg.js`);
  out.push('--  Reaplicável (ON CONFLICT (id) DO UPDATE), preserva os IDs do MySQL.');
  out.push('--  Uma única transação: se algo falhar, nada é gravado.');
  out.push('--  Executar:  psql -v ON_ERROR_STOP=1 -d simulados_etec_abh -f <este_arquivo>');
  out.push('-- ==========================================================');
  out.push('BEGIN;');
  out.push('');
  out.push('-- Sem "FOREIGN_KEY_CHECKS=0" no PG: remove as FKs de autor/turma e recria no fim');
  out.push('ALTER TABLE textos_apoio DROP CONSTRAINT IF EXISTS fk_texto_apoio_autor;');
  out.push('ALTER TABLE questoes     DROP CONSTRAINT IF EXISTS fk_questao_autor;');
  out.push('ALTER TABLE questoes     DROP CONSTRAINT IF EXISTS fk_questao_turma;');
  out.push('');

  for (const tabela of ordem) {
    const t = dados.get(tabela);
    if (!t) { out.push(`-- (${tabela}: ausente no backup)`, ''); continue; }
    out.push(`-- ---------- ${tabela} (${t.linhas.length} linhas) ----------`);
    const naoPk = t.colunas.filter((c) => c !== 'id');
    for (let i = 0; i < t.linhas.length; i += 200) {
      out.push(`INSERT INTO ${tabela} (${t.colunas.join(', ')}) VALUES`);
      out.push(t.linhas.slice(i, i + 200)
        .map((l) => `(${l.map((v, k) => literal(t.colunas[k], v)).join(', ')})`).join(',\n'));
      out.push(`ON CONFLICT (id) DO UPDATE SET ${naoPk.map((c) => `${c} = EXCLUDED.${c}`).join(', ')};`);
      out.push('');
    }
  }

  // Alternativas do destino que não existem no backup, de questões do backup
  const q = dados.get('questoes');
  const a = dados.get('alternativas');
  if (q && a) {
    const idQ = q.colunas.indexOf('id');
    const idA = a.colunas.indexOf('id');
    out.push('-- Questões do backup ficam exatamente com as alternativas do backup');
    out.push(`DELETE FROM alternativas
 WHERE questao_id = ANY (ARRAY[${q.linhas.map((l) => l[idQ]).join(',')}])
   AND NOT (id = ANY (ARRAY[${a.linhas.map((l) => l[idA]).join(',')}]));`);
    out.push('');
  }

  out.push('-- Ajustes de dados das migrações MySQL posteriores ao backup');
  out.push("UPDATE questoes SET serie = '9º Ano EF' WHERE serie = 'Vestibulinho';  -- 2026-10_serie_questoes_simulados");
  out.push('');
  out.push('-- Autor/turma inexistentes no destino -> NULL; recria as FKs');
  out.push('UPDATE textos_apoio SET autor_id = NULL WHERE autor_id IS NOT NULL AND autor_id NOT IN (SELECT id FROM usuarios);');
  out.push('UPDATE questoes     SET autor_id = NULL WHERE autor_id IS NOT NULL AND autor_id NOT IN (SELECT id FROM usuarios);');
  out.push('UPDATE questoes     SET turma_id = NULL WHERE turma_id IS NOT NULL AND turma_id NOT IN (SELECT id FROM turmas);');
  out.push('ALTER TABLE textos_apoio ADD CONSTRAINT fk_texto_apoio_autor FOREIGN KEY (autor_id) REFERENCES usuarios(id);');
  out.push('ALTER TABLE questoes     ADD CONSTRAINT fk_questao_autor     FOREIGN KEY (autor_id) REFERENCES usuarios(id);');
  out.push('ALTER TABLE questoes     ADD CONSTRAINT fk_questao_turma     FOREIGN KEY (turma_id) REFERENCES turmas(id);');
  out.push('');
  out.push('-- Sequências (equivalente ao ALTER TABLE ... AUTO_INCREMENT)');
  for (const tabela of ordem) {
    out.push(`SELECT setval(pg_get_serial_sequence('${tabela}', 'id'), COALESCE((SELECT MAX(id) FROM ${tabela}), 0) + 1, false);`);
  }
  out.push('');
  out.push('COMMIT;');
  return out.join('\n') + '\n';
}

// ---------- CLI ----------

async function main() {
  const args = process.argv.slice(2);
  const entrada = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--saida');
  if (!entrada) {
    console.error('Uso: node database/tools/converter-backup-mysql-para-pg.js <backup_mysql.sql> [--saida arq.sql] [--aplicar]');
    process.exit(1);
  }
  const iSaida = args.indexOf('--saida');
  const saida = iSaida > -1 ? args[iSaida + 1] : entrada.replace(/\.sql$/i, '') + '_pg.sql';

  const dados = lerBackup(fs.readFileSync(entrada, 'utf8'));
  const script = gerarScript(dados, path.basename(entrada));
  fs.writeFileSync(saida, script, 'utf8');

  console.log('✔ Script PostgreSQL gerado:');
  for (const [t, d] of dados) console.log(`  - ${t}: ${d.linhas.length} linhas`);
  console.log(`  ${path.resolve(saida)}`);

  if (args.includes('--aplicar')) {
    const { conectar } = require('../_conexao');
    const db = await conectar({ dialeto: 'postgres' });
    console.log(`\n→ Aplicando em ${db.config.host}:${db.config.port}/${db.config.database}...`);
    try {
      await db.exec(script);
    } catch (err) {
      await db.exec('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      await db.end();
    }
    console.log('✔ Banco de questões carregado.');
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\n✖ Erro:', err.message);
    process.exit(1);
  });
}

module.exports = { lerBackup, gerarScript };
