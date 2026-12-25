import 'server-only'

function read(name: string, minLength: number): string {
  const value = process.env[name]
  if (!value || value.length < minLength) throw new Error(`${name} must be set to at least ${minLength} characters`)
  return value
}

export const env = {
  get databaseUrl() { return read('DATABASE_URL', 1) },
  get passcode() { return read('APP_PASSCODE', 6) },
  get sessionSecret() { return read('SESSION_SECRET', 32) },
  /** Only for trying the app over plain http on a local network. Ignored on Vercel, which is always https. */
  get allowInsecureCookie() { return process.env.INSECURE_COOKIE === '1' && !process.env.VERCEL },
}
