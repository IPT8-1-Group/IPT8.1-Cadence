import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const frontend = fileURLToPath(new URL('../', import.meta.url))
const project = fileURLToPath(new URL('../../', import.meta.url))
// Name und Ports gehören ausschliesslich diesem Teststack.
const compose = ['compose', '-p', 'cadence-integration', '-f', 'compose.integration.yml']
const secret = () => randomBytes(24).toString('hex')
const env = {
  ...process.env,
  CADENCE_E2E_FULL_STACK: '1',
  CADENCE_E2E_API_URL: 'http://127.0.0.1:3001',
  CADENCE_E2E_FRONTEND_URL: 'http://localhost:5174',
  CADENCE_E2E_MAILPIT_URL: 'http://127.0.0.1:8026',
  CADENCE_E2E_ADMIN_EMAIL: 'admin@example.test',
  CADENCE_E2E_ADMIN_PASSWORD: `Admin${secret()}!`,
  CADENCE_E2E_USER_EMAIL: 'user@example.test',
  CADENCE_E2E_USER_PASSWORD: `User${secret()}!`,
  CADENCE_TEST_DB_PASSWORD: secret(),
  CADENCE_TEST_DB_ROOT_PASSWORD: secret(),
  CADENCE_TEST_JWT_SECRET: secret(),
}

function run(command, args, cwd = project, required = true) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' })
  if (required && (result.error || result.status !== 0)) {
    throw new Error(`${command} ${args.slice(0, 3).join(' ')} fehlgeschlagen`, { cause: result.error })
  }
  return !result.error && result.status === 0
}

let success = false
try {
  // Nur den dedizierten Teststack zurücksetzen, niemals den Entwicklungsstack.
  run('docker', [...compose, 'down', '--volumes', '--remove-orphans'])
  run('docker', [...compose, 'up', '-d', '--build', '--wait', '--wait-timeout', '180'])
  run('docker', [...compose, 'exec', '-T', 'backend', 'npm', 'run', 'setup-admin'])
  // Node statt npx.cmd: funktioniert auch in PowerShell ohne shell:true.
  run(process.execPath, ['node_modules/@playwright/test/cli.js', 'test',
    '--config=playwright.integration.config.ts'], frontend)
  success = true
} catch (error) {
  console.error(error.message)
  run('docker', [...compose, 'logs', '--no-color', 'db'], project, false)
} finally {
  const cleaned = run('docker', [...compose, 'down', '--volumes', '--remove-orphans'], project, false)
  if (!cleaned) { console.error('Teststack konnte nicht vollständig entfernt werden.'); success = false }
}
process.exitCode = success ? 0 : 1
