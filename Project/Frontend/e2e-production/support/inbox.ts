import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { passwordLink, required } from './settings'

/** Read-only access to a DEDICATED test inbox. Does not delete or mark mail read. */
export class TestInbox {
  private client?: ImapFlow
  private firstUid = 1

  async begin() {
    const port = Number(process.env.CADENCE_PROD_IMAP_PORT || 993)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Ungueltiger IMAP-Port.')
    const client = new ImapFlow({
      host: required('CADENCE_PROD_IMAP_HOST'), port, secure: true,
      auth: { user: required('CADENCE_PROD_IMAP_USER'), pass: required('CADENCE_PROD_IMAP_PASSWORD') },
      logger: false, tls: { rejectUnauthorized: true },
      connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
    })
    this.client = client
    await client.connect()
    await client.mailboxOpen(process.env.CADENCE_PROD_IMAP_FOLDER || 'INBOX', { readOnly: true })
    if (!client.mailbox) throw new Error('Testpostfach konnte nicht geoeffnet werden.')
    this.firstUid = client.mailbox.uidNext
  }

  async waitForLink(recipient: string, timeout = 60_000) {
    const client = this.client
    if (!client) throw new Error('Testpostfach wurde nicht initialisiert.')
    const until = Date.now() + timeout
    const inspected = new Set<number>()
    while (Date.now() < until) {
      await client.noop()
      const uids = await client.search({ uid: `${this.firstUid}:*`, to: recipient }, { uid: true })
      const pending = (uids || []).filter((uid) => uid >= this.firstUid && !inspected.has(uid))
      if (pending.length) {
        const messages = await client.fetchAll(pending, { uid: true, source: true }, { uid: true })
        for (const message of messages) {
          inspected.add(message.uid)
          if (!message.source) continue
          const parsed = await simpleParser(message.source)
          const to = (Array.isArray(parsed.to) ? parsed.to : parsed.to ? [parsed.to] : [])
            .flatMap((address) => address.value).map((address) => address.address?.toLowerCase())
          if (!to.includes(recipient.toLowerCase())) continue
          const link = passwordLink(`${parsed.text || ''}\n${typeof parsed.html === 'string' ? parsed.html : ''}`)
          if (link) return link
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
    throw new Error('Keine neue, an die eindeutige Testadresse gerichtete Freigabe-Mail mit Passwort-Link eingetroffen.')
  }

  async close() {
    if (this.client) {
      try { await this.client.logout() } finally { this.client.close() }
    }
  }
}
