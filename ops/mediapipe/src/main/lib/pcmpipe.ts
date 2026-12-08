/** Local TCP PCM pipes for ffmpeg s16le inputs (cross-platform). */
import net from 'node:net'

export function getfreeport(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      if (!addr || typeof addr === 'string') {
        server.close()
        reject(new Error('failed to allocate pcm port'))
        return
      }
      const port = addr.port
      server.close((err) => {
        if (err) {
          reject(err)
          return
        }
        resolve(port)
      })
    })
  })
}

export function tcplistenurl(port: number): string {
  return `tcp://127.0.0.1:${port}?listen`
}

/** Connect to an ffmpeg TCP listen input with short retries. */
export async function connectpcmsocket(
  port: number,
  timeoutms = 8000,
): Promise<net.Socket> {
  const started = Date.now()
  let lasterr: unknown
  while (Date.now() - started < timeoutms) {
    try {
      const sock = await new Promise<net.Socket>((resolve, reject) => {
        const socket = net.connect({ host: '127.0.0.1', port }, () => {
          socket.setNoDelay(true)
          resolve(socket)
        })
        socket.once('error', reject)
      })
      return sock
    } catch (err) {
      lasterr = err
      await new Promise((r) => setTimeout(r, 40))
    }
  }
  throw new Error(
    `pcm connect timeout :${port}: ${lasterr instanceof Error ? lasterr.message : String(lasterr)}`,
  )
}

export function endpcmsocket(sock: net.Socket | null | undefined): void {
  if (!sock) {
    return
  }
  try {
    sock.end()
  } catch {
    // ignore
  }
  try {
    sock.destroy()
  } catch {
    // ignore
  }
}
