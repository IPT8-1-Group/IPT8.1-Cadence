import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const envFile = path.join(root, '.env.production-tests')
if (fs.existsSync(envFile)) process.loadEnvFile(envFile)

export function required(name: string): string {
  const value = process.env[name]
  if (!value?.trim()) throw new Error(`${name} fehlt. Siehe README-production-tests.md.`)
  return /PASSWORD|SECRET|TOKEN$/.test(name) ? value : value.trim()
}

export function originFrom(value: string): string {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password ||
      url.search || url.hash || url.pathname !== '/') {
    throw new Error('CADENCE_PROD_URL muss ein HTTPS-Origin ohne Pfad/Zugangsdaten sein.')
  }
  return url.origin
}

export const origin = originFrom(process.env.CADENCE_PROD_URL || 'https://cadence.bbzwinf.ch')
export const writes = process.env.CADENCE_PROD_ALLOW_WRITES === 'true'
export const onboarding = process.env.CADENCE_PROD_ALLOW_ONBOARDING === 'true'

export function testAddress(template: string, id: string): string {
  if ((template.match(/\{id\}/g) || []).length !== 1) {
    throw new Error('CADENCE_PROD_REQUEST_EMAIL muss genau einen {id}-Platzhalter enthalten.')
  }
  const email = template.replace('{id}', id).toLowerCase()
  if (email.length > 50 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Generierte Testadresse ist ungueltig oder laenger als 50 Zeichen.')
  }
  return email
}

export function assertOnboardingSettings(env: NodeJS.ProcessEnv = process.env): void {
  const missing = [
    'CADENCE_PROD_REQUEST_EMAIL',
    'CADENCE_PROD_IMAP_HOST',
    'CADENCE_PROD_IMAP_USER',
    'CADENCE_PROD_IMAP_PASSWORD',
  ].filter((name) => !env[name]?.trim())
  const flags = ['CADENCE_PROD_ALLOW_WRITES', 'CADENCE_PROD_ALLOW_ONBOARDING']
    .filter((name) => env[name] !== 'true')
  if (missing.length || flags.length) {
    throw new Error(
      'PROD-11 ist verpflichtend. ' +
      (missing.length ? `Fehlende Konfiguration: ${missing.join(', ')}. ` : '') +
      (flags.length ? `Fuer diesen schreibenden E-Mail-Test auf true setzen: ${flags.join(', ')}. ` : '') +
      'Ein eigenes Testpostfach mit funktionierenden Empfaenger-Aliasen konfigurieren.',
    )
  }
  testAddress(env.CADENCE_PROD_REQUEST_EMAIL!, 'configcheck')
  const port = Number(env.CADENCE_PROD_IMAP_PORT || 993)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Ungueltiger IMAP-Port.')
}

export function passwordLink(content: string): string | undefined {
  const links = content.replaceAll('&amp;', '&').match(/https?:\/\/[^\s<>"']+/g) || []
  for (const value of links) {
    const url = new URL(value)
    if (url.pathname !== '/set-password' || !url.searchParams.get('token')) continue
    if (url.origin !== origin) throw new Error('Passwort-Link in der E-Mail verweist auf den falschen Origin. APP_URL pruefen.')
    return url.href
  }
}
