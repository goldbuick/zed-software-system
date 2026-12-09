import {
  buildznscodeemailhtml,
  buildznscodemeta,
} from '../../../infra/zns-email-card.js'
import {
  ZNS_EMAIL_QR_CID,
  buildznscodeemailqrpng,
} from '../../../infra/zns-email-qr.js'

describe('zns email card meta + html', () => {
  const meta = buildznscodemeta({
    code: '363412',
    email: 'user@example.com',
    namespace: 'docs',
    joinorigin: 'https://zed.cafe',
  })

  it('builds magic deeplink with code email namespace', () => {
    expect(meta.deeplink).toContain('zns-code=363412')
    expect(meta.deeplink).toContain('zns-email=user%40example.com')
    expect(meta.deeplink).toContain('zns-namespace=docs')
    expect(meta.text).toContain(meta.deeplink)
    expect(meta.preheader.toLowerCase()).toContain('open')
  })

  it('html includes open button and qr cid', () => {
    const html = buildznscodeemailhtml({
      subject: meta.subject,
      preheader: meta.preheader,
      deeplink: meta.deeplink,
      command: meta.command,
    })
    expect(html).toContain('cid:zns-card')
    expect(html).toContain(`cid:${ZNS_EMAIL_QR_CID}`)
    expect(html).toContain('zns-code=363412')
    expect(html).toContain('zns-namespace=docs')
    expect(html.toLowerCase()).toContain('scan to open')
    expect(html).toContain('Open in zed.cafe')
  })

  it('qr png encodes deeplink as png bytes', () => {
    const png = buildznscodeemailqrpng(meta.deeplink)
    expect(png.byteLength).toBeGreaterThan(100)
    expect(png[0]).toBe(0x89)
    expect(png[1]).toBe(0x50)
    expect(png[2]).toBe(0x4e)
    expect(png[3]).toBe(0x47)
  })
})
