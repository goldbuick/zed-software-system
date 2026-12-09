/**
 * JSON-lines client for the native `mediapipe --rpc` core (phase 1 of the C++
 * port). One request object per stdin line; stdout carries responses (any
 * order, matched by id) and unsolicited `{event, payload}` download pushes.
 */
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import readline from 'node:readline'

import type { MQ_EMIT, MQ_EVENT_NAME } from '../../shared/ipc'

type MP_RPC_RESPONSE = {
  id: number | null
  ok: boolean
  result?: unknown
  error?: string
  event?: MQ_EVENT_NAME
  payload?: unknown
}

type MP_RPC_PENDING = {
  method: string
  resolve: (value: unknown) => void
  reject: (err: Error) => void
}

export type MP_NATIVE_RPC = {
  request: <T>(method: string, args?: unknown) => Promise<T>
  stop: () => void
}

export function startnativerpc(
  binary: string,
  userdata: string,
  resources: string,
  cache: string,
  onevent: MQ_EMIT,
): MP_NATIVE_RPC {
  const child: ChildProcessWithoutNullStreams = spawn(
    binary,
    [
      '--rpc',
      '--userdata',
      userdata,
      '--resources',
      resources,
      '--cache',
      cache,
    ],
    { stdio: ['pipe', 'pipe', 'pipe'], env: process.env },
  )
  const pending = new Map<number, MP_RPC_PENDING>()
  let nextid = 1
  let exited: Error | undefined

  const failall = (err: Error) => {
    exited = err
    for (const entry of pending.values()) {
      entry.reject(new Error(`${entry.method}: ${err.message}`))
    }
    pending.clear()
  }

  child.on('error', (err) => {
    failall(new Error(`native rpc spawn failed (${binary}): ${err.message}`))
  })
  child.on('exit', (code, signal) => {
    failall(new Error(`native rpc exited code=${code} signal=${signal}`))
  })
  child.stderr.on('data', (chunk: Buffer) => {
    process.stderr.write(`[mediapipe native] ${chunk.toString('utf8')}`)
  })

  const lines = readline.createInterface({ input: child.stdout })
  const protocolerror = (message: string) => {
    failall(new Error(`native rpc protocol error: ${message}`))
    child.kill('SIGTERM')
  }
  lines.on('line', (line) => {
    let response: MP_RPC_RESPONSE
    try {
      response = JSON.parse(line) as MP_RPC_RESPONSE
    } catch {
      protocolerror(`non-JSON line ${line.slice(0, 120)}`)
      return
    }
    if (typeof response.event === 'string') {
      onevent(response.event, response.payload)
      return
    }
    if (typeof response.id !== 'number') {
      protocolerror(`response without id ${line.slice(0, 120)}`)
      return
    }
    const entry = pending.get(response.id)
    if (!entry) {
      protocolerror(`response for unknown id ${response.id}`)
      return
    }
    pending.delete(response.id)
    if (response.ok) {
      entry.resolve(response.result)
    } else {
      entry.reject(
        new Error(`${entry.method}: ${response.error || 'native rpc error'}`),
      )
    }
  })

  return {
    request<T>(method: string, args?: unknown): Promise<T> {
      if (exited) {
        return Promise.reject(new Error(`${method}: ${exited.message}`))
      }
      const id = nextid++
      return new Promise<T>((resolve, reject) => {
        pending.set(id, {
          method,
          resolve: resolve as (value: unknown) => void,
          reject,
        })
        child.stdin.write(`${JSON.stringify({ id, method, args })}\n`)
      })
    },
    stop() {
      // EOF, not a signal: the core cancels downloads and reaps its yt-dlp
      // children on stdin close, which a SIGTERM would skip.
      child.stdin.end()
    },
  }
}
