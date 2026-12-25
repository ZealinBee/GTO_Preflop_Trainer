/** Applies the migrations in ./drizzle to DATABASE_URL. Local `pglite:` databases do this by themselves. */
import { Pool } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import { migrate } from 'drizzle-orm/neon-serverless/migrator'

const url = process.env.DATABASE_URL
if (!url || url.startsWith('pglite:')) throw new Error('Set DATABASE_URL to the Neon connection string')
const pool = new Pool({ connectionString: url })
await migrate(drizzle({ client: pool }), { migrationsFolder: 'drizzle' })
await pool.end()
console.log('The database is up to date.')
