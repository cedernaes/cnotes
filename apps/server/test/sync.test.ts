// SPDX-License-Identifier: AGPL-3.0-or-later
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { CONTENT_FIELD, listPages, pageDocName, pagesMap, WORKSPACE_DOC } from '@cnotes/shared'
import { unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import * as Y from 'yjs'
import { makeApp, signUp, type TestApp } from './helpers'

let app: TestApp
let cleanup: () => Promise<void>
let url: string
const providers: HocuspocusProvider[] = []
const sockets: HocuspocusProviderWebsocket[] = []

beforeEach(async () => {
  ;({ app, cleanup } = await makeApp())
  await app.listen({ host: '127.0.0.1', port: 0 })
  const addr = app.server.address()
  if (!addr || typeof addr === 'string') throw new Error('no address')
  url = `ws://127.0.0.1:${addr.port}/sync`
})

afterEach(async () => {
  providers.splice(0).forEach((p) => p.destroy())
  sockets.splice(0).forEach((s) => s.destroy())
  await cleanup()
})

function connect(name: string, cookie: string, doc = new Y.Doc()) {
  class CookieWebSocket extends WebSocket {
    constructor(address: string, protocols?: string | string[]) {
      super(address, protocols, { headers: { cookie } })
    }
  }
  const websocketProvider = new HocuspocusProviderWebsocket({
    url,
    WebSocketPolyfill: CookieWebSocket,
  })
  const provider = new HocuspocusProvider({ name, document: doc, websocketProvider })
  // With a separately created socket, the provider must be attached explicitly.
  provider.attach()
  providers.push(provider)
  sockets.push(websocketProvider)
  return provider
}

function synced(p: HocuspocusProvider) {
  return new Promise<void>((resolve) => (p.isSynced ? resolve() : p.on('synced', () => resolve())))
}

async function waitFor(check: () => boolean, ms = 5000) {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 20))
  }
}

function addPage(doc: Y.Doc, id: string, title: string) {
  const entry = new Y.Map<unknown>()
  doc.transact(() => {
    pagesMap(doc).set(id, entry)
    entry.set('title', title)
    entry.set('parentId', null)
    entry.set('order', 'a0')
    entry.set('archived', false)
  })
}

function writeParagraphs(doc: Y.Doc, ...texts: string[]) {
  const fragment = doc.getXmlFragment(CONTENT_FIELD)
  fragment.insert(
    fragment.length,
    texts.map((t) => {
      const p = new Y.XmlElement('paragraph')
      p.insert(0, [new Y.XmlText(t)])
      return p
    }),
  )
}

describe('sync', () => {
  it('rejects connections without a session', async () => {
    const status = await new Promise<number>((resolve) => {
      const ws = new WebSocket(url)
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0))
      ws.on('open', () => resolve(101))
    })
    expect(status).toBe(401)
  })

  it('rejects cross-site connections', async () => {
    const { cookie } = await signUp(app)
    const status = await new Promise<number>((resolve) => {
      const ws = new WebSocket(url, { headers: { cookie, origin: 'https://evil.example' } })
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0))
      ws.on('open', () => resolve(101))
    })
    expect(status).toBe(403)
  })

  it('syncs edits live between two people and persists them', async () => {
    const sara = await signUp(app)
    const alex = await signUp(app, 'alex', 'another long password', sara.cookie)

    const a = connect(WORKSPACE_DOC, sara.cookie)
    const b = connect(WORKSPACE_DOC, alex.cookie)
    await Promise.all([synced(a), synced(b)])

    addPage(a.document, 'shopping01', 'Weekly shopping')
    await waitFor(() => listPages(b.document).some((p) => p.title === 'Weekly shopping'))

    const page = connect(pageDocName('shopping01'), alex.cookie)
    await synced(page)
    writeParagraphs(page.document, 'Diskmaskinstabletter', 'Mjölk')
    await waitFor(() => !page.hasUnsyncedChanges)

    // Stored and indexed after the debounce; flush instead of waiting.
    app.cnotes.sync.hocuspocus.flushPendingStores()
    await waitFor(
      () => !!app.cnotes.db.prepare("SELECT 1 FROM documents WHERE name = 'page:shopping01'").get(),
    )
    await waitFor(() => {
      const r = app.cnotes.db.prepare("SELECT body FROM pages WHERE id = 'shopping01'").get() as
        { body: string } | undefined
      return !!r?.body.includes('Mjölk')
    })

    const search = async (q: string) =>
      (
        await app.inject({
          method: 'GET',
          url: `/api/search?q=${encodeURIComponent(q)}`,
          headers: { cookie: sara.cookie },
        })
      ).json().hits as { pageId: string; title: string; snippet: string }[]

    expect((await search('maskin'))[0]).toMatchObject({
      pageId: 'shopping01',
      title: 'Weekly shopping',
    })
    expect((await search('mjolk')).length).toBe(1)
    expect((await search('weekly')).length).toBe(1)
    expect((await search('zz')).length).toBe(0)
    expect((await search('kaffe')).length).toBe(0)

    // A fresh client gets the stored content.
    providers.splice(0).forEach((p) => p.destroy())
    sockets.splice(0).forEach((s) => s.destroy())
    await new Promise((r) => setTimeout(r, 100))
    const again = connect(pageDocName('shopping01'), sara.cookie)
    await synced(again)
    expect(again.document.getXmlFragment(CONTENT_FIELD).toString()).toContain('Mjölk')
  })

  it('closes live connections when the session is revoked', async () => {
    const { cookie } = await signUp(app)
    const p = connect(WORKSPACE_DOC, cookie)
    await synced(p)
    let closed = false
    p.on('close', () => (closed = true))
    await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } })
    await waitFor(() => closed)
  })
})

describe('files and export', () => {
  it('uploads, serves and exports attachments with Markdown', async () => {
    const { cookie } = await signUp(app)
    const ws = connect(WORKSPACE_DOC, cookie)
    await synced(ws)
    addPage(ws.document, 'manuals001', 'Manuals')
    const page = connect(pageDocName('manuals001'), cookie)
    await synced(page)

    const boundary = '----cnotes'
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="Bosch manual.pdf"\r\nContent-Type: application/pdf\r\n\r\n`,
      ),
      Buffer.from('%PDF-1.4 fake'),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    const up = await app.inject({
      method: 'POST',
      url: '/api/files?pageId=manuals001',
      headers: { cookie, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    })
    expect(up.statusCode).toBe(201)
    const att = up.json()
    expect(att).toMatchObject({
      filename: 'Bosch manual.pdf',
      mime: 'application/pdf',
      isImage: false,
    })

    const file = await app.inject({
      method: 'GET',
      url: `/api/files/${att.id}`,
      headers: { cookie },
    })
    expect(file.statusCode).toBe(200)
    expect(file.headers['content-disposition']).toMatch(/^attachment;/)
    expect(file.headers['content-security-policy']).toContain('sandbox')
    expect(file.body).toBe('%PDF-1.4 fake')
    expect((await app.inject({ method: 'GET', url: `/api/files/${att.id}` })).statusCode).toBe(401)

    page.document.transact(() => {
      writeParagraphs(page.document, 'Dishwasher')
      const chip = new Y.XmlElement('fileAttachment')
      chip.setAttribute('id', att.id)
      chip.setAttribute('filename', att.filename)
      page.document.getXmlFragment(CONTENT_FIELD).push([chip])
    })
    await waitFor(() => !page.hasUnsyncedChanges && !ws.hasUnsyncedChanges)

    const res = await app.inject({ method: 'GET', url: '/api/export', headers: { cookie } })
    expect(res.statusCode).toBe(200)
    const zip = unzipSync(new Uint8Array(res.rawPayload))
    const md = new TextDecoder().decode(zip['Manuals.md'])
    expect(md).toContain('# Manuals')
    expect(md).toContain('Dishwasher')
    expect(md).toContain(`[Bosch manual.pdf](attachments/${att.id}-Bosch%20manual.pdf)`)
    expect(new TextDecoder().decode(zip[`attachments/${att.id}-Bosch manual.pdf`])).toBe(
      '%PDF-1.4 fake',
    )
  })

  it('strips location data from photos', async () => {
    const sharp = (await import('sharp')).default
    const { cookie } = await signUp(app)
    const jpeg = await sharp({
      create: { width: 4000, height: 3000, channels: 3, background: '#c33' },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-location' } } })
      .toBuffer()
    expect(jpeg.includes(Buffer.from('secret-location'))).toBe(true)

    const boundary = '----cnotes'
    const up = await app.inject({
      method: 'POST',
      url: '/api/files?pageId=photos0001',
      headers: { cookie, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="IMG_0001.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
        ),
        jpeg,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]),
    })
    expect(up.statusCode).toBe(201)
    expect(up.json()).toMatchObject({ isImage: true, width: 2560, height: 1920 })
    const file = await app.inject({
      method: 'GET',
      url: `/api/files/${up.json().id}`,
      headers: { cookie },
    })
    expect(file.headers['content-disposition']).toMatch(/^inline;/)
    expect(file.rawPayload.includes(Buffer.from('secret-location'))).toBe(false)
  })
})
