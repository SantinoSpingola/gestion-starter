import 'dotenv/config'
import { closeDb } from '@/core/db/client'
import { runMigrations } from '@/core/db/migrate'

/** Aplica migraciones + políticas de RLS contra el driver configurado. */
async function main(): Promise<void> {
  await runMigrations()
  await closeDb()
  console.log('Base de datos al día.')
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
