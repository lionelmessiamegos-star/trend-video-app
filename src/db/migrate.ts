import { getRawSqlite } from "./index";
import { MIGRATION_SQL } from "./migration-sql";

export { MIGRATION_SQL };


export function runMigrations(): void {
  const sqlite = getRawSqlite();
  sqlite.exec(MIGRATION_SQL);
}

if (require.main === module) {
  runMigrations();
  console.log("Database migrations applied successfully.");
}
