import { strToU8, zipSync } from 'fflate'
import { saveAs } from 'file-saver'

export function itchiopublish(filename: string, exportedbooks: string) {
  const html = `<!doctype html>
      <html lang=en>
      <head>
      <meta charset=utf-8>
      <title>...adding bytes</title>
      </head>
      <body>
      <script>location = 'https://zed.cafe/#${exportedbooks}';</script>
      </body>
    </html>`
  const zip = zipSync({ 'index.html': strToU8(html) })
  const blob = new Blob([zip as BlobPart], { type: 'application/zip' })
  saveAs(blob, `${filename}.zip`)
}
