import 'server-only'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { env } from './env'

const COOKIE = 'preflop_session'
const YEAR_SECONDS = 365 * 24 * 60 * 60

const sameText = (a: string, b: string) => {
  // Hashing first gives both sides the same length, which the constant-time compare needs.
  const digest = (text: string) => createHash('sha256').update(text).digest()
  return timingSafeEqual(digest(a), digest(b))
}

/** The passcode is part of the signature, so changing it signs every device out. */
const sign = (expires: string) =>
  createHmac('sha256', env.sessionSecret).update(`${expires}.${env.passcode}`).digest('base64url')

export const passcodeMatches = (given: string): boolean => sameText(given, env.passcode)

export const hashSource = (address: string): string =>
  createHmac('sha256', env.sessionSecret).update(`source.${address}`).digest('base64url')

export async function startSession(): Promise<void> {
  const expires = String(Date.now() + YEAR_SECONDS * 1000)
  const jar = await cookies()
  jar.set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    secure: !env.allowInsecureCookie,
    sameSite: 'lax',
    path: '/',
    maxAge: YEAR_SECONDS,
  })
}

export async function isUnlocked(): Promise<boolean> {
  const [expires, signature] = ((await cookies()).get(COOKIE)?.value ?? '').split('.')
  if (!expires || !signature) return false
  return sameText(signature, sign(expires)) && Number(expires) > Date.now()
}

/** For pages. Call this first in every page except /unlock. */
export async function requireUnlocked(): Promise<void> {
  if (!(await isUnlocked())) redirect('/unlock')
}
