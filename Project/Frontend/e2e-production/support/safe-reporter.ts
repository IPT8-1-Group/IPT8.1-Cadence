import type { FullResult, Reporter, TestCase, TestError, TestResult } from '@playwright/test/reporter'

export function redact(value: string): string {
  let text = value
    .replace(/fill\([^\r\n]*\)/g, 'fill([REDACTED])')
    .replace(/([?&](?:token|key|password)=)[^\s&<>"']+/gi, '$1[REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[JWT]')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[LONG-SECRET]')
  for (const [key, secret] of Object.entries(process.env)) {
    if (/PASSWORD|SECRET|TOKEN/.test(key) && secret && secret.length >= 4) {
      text = text.split(secret).join('[REDACTED]')
    }
  }
  return text
}

export default class SafeReporter implements Reporter {
  counts = { passed: 0, failed: 0, skipped: 0 }
  onTestEnd(test: TestCase, result: TestResult) {
    const state = result.status === 'passed' ? 'passed' : result.status === 'skipped' ? 'skipped' : 'failed'
    this.counts[state]++
    console.log(`${state.toUpperCase()} ${redact(test.title)}`)
    for (const error of result.errors) console.error(redact(error.message || 'Unbekannter Testfehler'))
    if (state === 'skipped') {
      for (const annotation of test.annotations) {
        if (annotation.type === 'skip' && annotation.description) console.log(redact(annotation.description))
      }
    }
  }
  onError(error: TestError) { console.error(redact(error.message || 'Testinfrastrukturfehler')) }
  onStdOut(chunk: string | Buffer) { process.stdout.write(redact(String(chunk))) }
  onStdErr(chunk: string | Buffer) { process.stderr.write(redact(String(chunk))) }
  onEnd(result: FullResult) {
    console.log(`Ergebnis: ${result.status}; ${this.counts.passed} bestanden, ${this.counts.failed} fehlgeschlagen, ${this.counts.skipped} uebersprungen.`)
    if (this.counts.skipped) console.log('Uebersprungene Tests wurden NICHT geprueft; dies ist kein vollstaendiger Funktionsnachweis.')
  }
}
