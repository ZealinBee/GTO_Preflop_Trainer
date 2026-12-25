import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Used only for local `pglite:` databases, and it loads files from its own folder.
  serverExternalPackages: ['@electric-sql/pglite'],
}

export default nextConfig
