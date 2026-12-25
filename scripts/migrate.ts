/**
 * Applies the migrations in ./drizzle to DATABASE_URL. Runs before every production build on Vercel.
 * Local `pglite:` databases do this by themselves.
 */
import { Pool } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import { migrate } from 'drizzle-orm/neon-serverless/migrator'

// Preview builds must not change the real database, and may not have one.
if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') {
  console.log('Not a production build, so the database is left alone.')
  process.exit(0)
}

const url = process.env.DATABASE_URL
if (!url || url.startsWith('pglite:')) throw new Error('Set DATABASE_URL to the Neon connection string')
const pool = new Pool({ connectionString: url })
await migrate(drizzle({ client: pool }), { migrationsFolder: 'drizzle' })
await pool.end()
console.log('The database is up to date.')
