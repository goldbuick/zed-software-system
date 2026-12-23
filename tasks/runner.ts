import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { gettask, gettaskmap, resolvetaskorder } from './registry'
import type { TaskDef } from './types'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

export function taskroot(): string {
  return ROOT
}

function mergedenv(
  task: TaskDef,
  inherited: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  return { ...inherited, ...task.env }
}

function runexec(
  argv: string[],
  env: NodeJS.ProcessEnv,
  extraargs: string[] = [],
): number {
  const fullargv = [...argv, ...extraargs]
  const [command, ...args] = fullargv
  if (!command) {
    throw new Error('exec task missing command')
  }
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    env,
    shell: false,
  })
  if (result.error) {
    throw result.error
  }
  return result.status ?? 1
}

function runshell(cmd: string, env: NodeJS.ProcessEnv): number {
  const result = spawnSync(cmd, {
    cwd: ROOT,
    stdio: 'inherit',
    env,
    shell: true,
  })
  if (result.error) {
    throw result.error
  }
  return result.status ?? 1
}

async function runbody(
  task: TaskDef,
  env: NodeJS.ProcessEnv,
  extraargs: string[],
): Promise<number> {
  const run = task.run
  if (run.kind === 'tasks') {
    return 0
  }
  if (run.kind === 'exec') {
    return runexec(run.argv, env, extraargs)
  }
  if (run.kind === 'shell') {
    if (extraargs.length > 0) {
      return runshell(`${run.cmd} ${extraargs.join(' ')}`, env)
    }
    return runshell(run.cmd, env)
  }
  if (run.kind === 'handler') {
    return run.handler({ root: ROOT, env, args: extraargs })
  }
  throw new Error(`unknown task run kind for ${task.id}`)
}

async function runone(
  id: string,
  inheritedenv: NodeJS.ProcessEnv,
  extraargs: string[],
): Promise<number> {
  const task = gettask(id)
  const env = mergedenv(task, inheritedenv)
  for (const dep of task.deps ?? []) {
    const code = await runone(dep, env, [])
    if (code !== 0) {
      return code
    }
  }
  return runbody(task, env, extraargs)
}

export async function runtask(
  id: string,
  extraargs: string[] = [],
  inheritedenv: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  return runone(id, inheritedenv, extraargs)
}

export function explaintask(id: string): { order: string[]; tasks: TaskDef[] } {
  const order = resolvetaskorder(id)
  return {
    order,
    tasks: order.map((taskid) => gettask(taskid)),
  }
}

export function isinternaltask(task: TaskDef): boolean {
  return task.description.includes('(internal)')
}

export function listtasks(filter?: {
  group?: string
  tag?: string
  all?: boolean
}): TaskDef[] {
  const all = Object.values(gettaskmap())
  return all
    .filter((task) => filter?.all || !isinternaltask(task))
    .filter((task) => !filter?.group || task.group === filter.group)
    .filter((task) => !filter?.tag || task.tags?.includes(filter.tag as never))
    .sort((a, b) => a.id.localeCompare(b.id))
}

export function findtasks(query: string, includeinternal = false): TaskDef[] {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
  if (tokens.length === 0) {
    return []
  }
  return listtasks({ all: includeinternal }).filter((task) => {
    const hay = `${task.id} ${task.description}`.toLowerCase()
    return tokens.every((token) => hay.includes(token))
  })
}

function editdistance(a: string, b: string): number {
  const rows = a.length + 1
  const cols = b.length + 1
  const grid: number[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 0),
  )
  for (let i = 0; i < rows; i++) {
    grid[i][0] = i
  }
  for (let j = 0; j < cols; j++) {
    grid[0][j] = j
  }
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      grid[i][j] = Math.min(
        grid[i - 1][j] + 1,
        grid[i][j - 1] + 1,
        grid[i - 1][j - 1] + cost,
      )
    }
  }
  return grid[a.length][b.length]
}

function idtokens(id: string): string[] {
  return id
    .toLowerCase()
    .split(/[:_-]+/)
    .filter((token) => token.length > 0)
}

export function suggesttaskids(input: string, limit = 8): string[] {
  const needle = input.toLowerCase().replace(/\s+/g, ':')
  const colonparts = needle.split(':').filter((part) => part.length > 0)
  const tokens = idtokens(needle)
  const last = tokens[tokens.length - 1] ?? ''
  const scored = Object.keys(gettaskmap())
    .map((id) => {
      const lower = id.toLowerCase()
      const idcolon = lower.split(':')
      const idtoks = idtokens(id)
      let score = 0
      if (colonparts[0] && idcolon[0] !== colonparts[0]) {
        return { id, score: 0 }
      }
      if (colonparts[1] && idcolon[1] !== colonparts[1]) {
        const dist = editdistance(colonparts[1], idcolon[1] ?? '')
        if (dist > 2) {
          return { id, score: 0 }
        }
      }
      if (lower === needle) {
        score += 100
      }
      if (lower.includes(needle) || needle.includes(lower)) {
        score += 40
      }
      if (colonparts[1] && idcolon[1] === colonparts[1]) {
        score += 30
      }
      if (last) {
        for (const token of idtoks) {
          if (token === last) {
            score += 40
          }
          const dist = editdistance(last, token)
          if (dist > 0 && dist <= 2) {
            score += 36 - dist * 8
          }
        }
      }
      for (const token of tokens) {
        if (idtoks.includes(token) || lower.includes(token)) {
          score += 8
        }
      }
      return { id, score }
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  return scored.slice(0, limit).map((row) => row.id)
}

export function nestedtaskid(
  group: string,
  segments: string[],
): string | undefined {
  if (segments.length === 0) {
    return undefined
  }
  const id = [group, ...segments].join(':')
  return gettaskmap()[id] ? id : undefined
}

export function nestedprefixids(group: string, segments: string[]): string[] {
  const prefix = [group, ...segments].join(':')
  return Object.keys(gettaskmap())
    .filter((id) => id === prefix || id.startsWith(`${prefix}:`))
    .sort()
}
