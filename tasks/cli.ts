#!/usr/bin/env node
import { gettaskmap } from './registry'
import {
  explaintask,
  findtasks,
  listtasks,
  nestedprefixids,
  nestedtaskid,
  runtask,
  suggesttaskids,
} from './runner'
import { TASK_GROUPS } from './types'

const RESERVED = new Set(['list', 'run', 'explain', 'index', 'find', 'help'])

function isgroup(name: string): boolean {
  return (TASK_GROUPS as readonly string[]).includes(name)
}

function printhelp() {
  console.log(`ZSS task runner

Interactive:
  yarn task                 open the menu (TTY only)

Scripted:
  yarn task list [--group cafe] [--tag dev] [--all]
  yarn task find <words>
  yarn task run <task-id> [args...]
  yarn task explain <task-id>
  yarn task index [--check]
  yarn task <group>
  yarn task <group> <segment> ... [args...]

Groups:
  ${TASK_GROUPS.join(', ')}

Examples:
  yarn task cafe dev
  yarn task ci test
  yarn task docs dev
  yarn task daisy build
`)
}

function printunknown(id: string) {
  console.error(`unknown task: ${id}`)
  const suggestions = suggesttaskids(id)
  if (suggestions.length > 0) {
    console.error('did you mean:')
    for (const suggestion of suggestions) {
      console.error(`  ${suggestion}`)
    }
  }
  const words = id.replace(/:/g, ' ')
  console.error(`search: yarn task find ${words}`)
}

function readflag(argv: string[], name: string): string | undefined {
  const eq = `--${name}=`
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === `--${name}`) {
      return argv[i + 1]
    }
    if (arg?.startsWith(eq)) {
      return arg.slice(eq.length)
    }
  }
  return undefined
}

function hasflag(argv: string[], name: string): boolean {
  return argv.includes(`--${name}`)
}

function printlist(argv: string[]): number {
  const group = readflag(argv, 'group')
  if (group !== undefined && !isgroup(group)) {
    console.error(`unknown group: ${group}`)
    console.error(`groups: ${TASK_GROUPS.join(', ')}`)
    return 1
  }
  const tasks = listtasks({
    group,
    tag: readflag(argv, 'tag'),
    all: hasflag(argv, 'all'),
  })
  for (const name of TASK_GROUPS) {
    const members = tasks.filter((task) => task.group === name)
    if (members.length === 0) {
      continue
    }
    console.log(`\n[${name}]`)
    for (const task of members) {
      const tags = task.tags?.length ? ` (${task.tags.join(', ')})` : ''
      console.log(`  ${task.id}${tags}`)
      console.log(`    ${task.description}`)
    }
  }
  console.log('')
  return 0
}

function printexplain(id: string) {
  if (!gettaskmap()[id]) {
    printunknown(id)
    return 1
  }
  const { order, tasks } = explaintask(id)
  console.log(`Task: ${id}\n`)
  console.log('Execution order:')
  for (const [index, taskid] of order.entries()) {
    const task = tasks[index]
    if (!task) {
      continue
    }
    console.log(`  ${index + 1}. ${taskid}`)
    console.log(`     ${task.description}`)
    if (task.env && Object.keys(task.env).length > 0) {
      console.log(
        `     env: ${Object.entries(task.env)
          .map(([k, v]) => `${k}=${String(v)}`)
          .join(', ')}`,
      )
    }
    if (task.deps?.length) {
      console.log(`     deps: ${task.deps.join(', ')}`)
    }
  }
  console.log('')
  return 0
}

async function runindex(argv: string[]): Promise<number> {
  const {
    checkfirmwarecatalogdocs,
    checktasksdoc,
    writefirmwarecatalogdocs,
    writetasksdoc,
  } = await import('./docs')
  if (hasflag(argv, 'check')) {
    if (!checktasksdoc()) {
      console.error('ops/docs/tasks.md is out of date — run: yarn task index')
      return 1
    }
    console.log('ops/docs/tasks.md is up to date')
    if (!checkfirmwarecatalogdocs()) {
      console.error(
        'firmware command catalog is out of date — run: yarn task index',
      )
      return 1
    }
    console.log('firmware command catalog is up to date')
    return 0
  }
  writetasksdoc()
  console.log('wrote ops/docs/tasks.md')
  writefirmwarecatalogdocs()
  console.log('wrote firmware command catalog (overview)')
  return 0
}

function printfind(query: string) {
  const tasks = findtasks(query)
  if (tasks.length === 0) {
    console.error(`no tasks match: ${query}`)
    return 1
  }
  for (const task of tasks) {
    const shorthand = task.id.split(':').join(' ')
    console.log(`${task.id}`)
    console.log(`  yarn task ${shorthand}`)
    console.log(`  ${task.description}`)
  }
  return 0
}

function splitnested(
  group: string,
  argv: string[],
): {
  id?: string
  extra: string[]
  prefix: string[]
} {
  const prefix: string[] = []
  let index = 0
  while (index < argv.length) {
    const next = argv[index]
    if (!next || next.startsWith('-')) {
      break
    }
    const candidate = [...prefix, next]
    const matches = nestedprefixids(group, candidate)
    if (matches.length === 0) {
      break
    }
    prefix.push(next)
    index += 1
  }
  return {
    id: nestedtaskid(group, prefix),
    extra: argv.slice(index),
    prefix,
  }
}

async function runid(id: string, extra: string[]): Promise<number> {
  if (!gettaskmap()[id]) {
    printunknown(id)
    return 1
  }
  return runtask(id, extra)
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)

  if (argv.length === 0) {
    if (process.stdin.isTTY && process.stdout.isTTY) {
      const { runtaskmenu } = await import('./menu')
      return runtaskmenu()
    }
    printhelp()
    return 1
  }

  const cmd = argv[0] ?? ''
  if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
    printhelp()
    return 0
  }

  if (cmd === 'list') {
    return printlist(argv.slice(1))
  }

  if (cmd === 'find') {
    const query = argv.slice(1).join(' ').trim()
    if (!query) {
      console.error('usage: yarn task find <words>')
      return 1
    }
    return printfind(query)
  }

  if (cmd === 'run') {
    const id = argv[1]
    if (!id) {
      console.error('usage: yarn task run <task-id> [args...]')
      return 1
    }
    return runid(id, argv.slice(2))
  }

  if (cmd === 'explain') {
    const id = argv[1]
    if (!id) {
      console.error('usage: yarn task explain <task-id>')
      return 1
    }
    return printexplain(id)
  }

  if (cmd === 'index') {
    return runindex(argv.slice(1))
  }

  if (isgroup(cmd) && !RESERVED.has(cmd)) {
    const rest = argv.slice(1)
    if (rest.length === 0) {
      return printlist(['--group', cmd])
    }
    if (rest.includes('--help') || rest.includes('-h')) {
      printhelp()
      return 0
    }
    const nested = splitnested(cmd, rest)
    if (nested.id) {
      return runid(nested.id, nested.extra)
    }
    const leftover = nested.extra.filter((arg) => !arg.startsWith('-'))
    const attempted =
      nested.prefix.length > 0 || leftover.length > 0
        ? [cmd, ...nested.prefix, ...leftover].join(':')
        : cmd
    if (nested.prefix.length > 0 && leftover.length === 0) {
      const matches = nestedprefixids(cmd, nested.prefix)
      console.error(`unknown task: ${attempted}`)
      if (matches.length > 0) {
        console.error('tasks under that path:')
        for (const match of matches.slice(0, 12)) {
          console.error(`  ${match}`)
        }
      }
      return 1
    }
    printunknown(attempted)
    return 1
  }

  if (cmd.includes(':')) {
    return runid(cmd, argv.slice(1))
  }

  printunknown(cmd)
  return 1
}

void main()
  .then((code) => {
    process.exit(code)
  })
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
