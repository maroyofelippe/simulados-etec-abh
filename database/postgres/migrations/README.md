# Migrações PostgreSQL

Mudanças de estrutura ou de dados criadas **depois** do schema base (`../ddl.sql`).

- Nome: `AAAA-MM-DD_descricao.sql` (a ordem alfabética define a ordem de execução).
- `npm run db:migrate` aplica só as pendentes. Cada arquivo roda **uma vez**, dentro de uma transação, e fica registrado em `schema_migrations`.
- Se o arquivo falhar, nada dele é gravado (no PostgreSQL o DDL também é transacional).
- **Não** coloque `BEGIN`/`COMMIT` no arquivo: o `migrate.js` já abre a transação.
- Não precisa ser idempotente. Isso é diferente das migrações MySQL antigas (`../../mysql/migrations`), que rodavam todas a cada execução.
- `npm run db:setup` recria o banco com `ddl.sql` + `seeds.sql` + conteúdo e, em seguida, aplica todas as migrações desta pasta.
- **Não edite `ddl.sql` para refletir uma migração.** O schema base fica congelado e as mudanças entram só aqui.

Exemplo (`2026-12-01_turma_turno.sql`):

```sql
ALTER TABLE turmas ADD COLUMN turno VARCHAR(20);
UPDATE turmas SET turno = periodo;
```

Para acrescentar um valor a um "ENUM" (no PG são `VARCHAR` + `CHECK`):

```sql
ALTER TABLE usuarios DROP CONSTRAINT chk_usuario_perfil;
ALTER TABLE usuarios ADD CONSTRAINT chk_usuario_perfil
  CHECK (perfil IN ('aluno','professor','coordenador','visitante_feira','leitura','novo_perfil'));
```

Lembre-se de atualizar também o `DataTypes.ENUM(...)` do model correspondente.
