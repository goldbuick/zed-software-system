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

function attachpcmhandlers(socket: net.Socket): void {
  // Async write failures (EINVAL after ffmpeg exits) must not crash Electron main.
  socket.on('error', () => {
    try {
      socket.destroy()
    } catch {
      // ignore
    }
  })
  socket.on('close', () => {
    // no-op; destroyed flag gates further writes
  })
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
          attachpcmhandlers(socket)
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

/** Drop further PCM once the socket is this far behind ffmpeg. */
const PCM_WRITE_MAX_QUEUED = 256 * 1024

type PCM_WRITABLE = {
  destroyed?: boolean
  writableEnded?: boolean
  writable: boolean
  writableLength?: number
  write: (chunk: Buffer, cb?: (err?: Error | null) => void) => boolean
  destroy?: (error?: Error) => void
}

/** Best-effort pipe write; never throws (avoids main-process uncaught EINVAL). */
export function writepcmsocket(
  sock: PCM_WRITABLE | null | undefined,
  buf: Buffer,
): boolean {
  if (!sock || sock.destroyed || sock.writableEnded || !sock.writable) {
    return false
  }
  if ((sock.writableLength ?? 0) > PCM_WRITE_MAX_QUEUED) {
    return false
  }
  try {
    return sock.write(buf, (err) => {
      if (err) {
        try {
          sock.destroy?.()
        } catch {
          // ignore
        }
      }
    })
  } catch {
    try {
      sock.destroy?.()
    } catch {
      // ignore
    }
    return false
  }
}

export function endpcmsocket(sock: net.Socket | null | undefined): void {
  if (!sock) {
    return
  }
  try {
    sock.removeAllListeners('error')
    sock.on('error', () => undefined)
  } catch {
    // ignore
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
