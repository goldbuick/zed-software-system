import {
  autocomplete,
  cancel,
  confirm,
  intro,
  isCancel,
  outro,
  select,
  text,
} from '@clack/prompts'

import { getalltasks } from './registry'
import { isinternaltask, listtasks, runtask } from './runner'
import { NESTED_TASK_GROUPS, TASK_GROUPS } from './types'
import type { TaskDef } from './types'

const BACK = '__back__'
const QUIT = '__quit__'
const SEARCH = '__search__'
const AREA = '__area__'

function publictasks(): TaskDef[] {
  return listtasks()
}

function taskoption(task: TaskDef): {
  value: string
  label: string
} {
  return {
    value: task.id,
    label: `(${task.id}) ${task.description}`,
  }
}

function groupareas(tasks: TaskDef[]): Map<string, TaskDef[]> {
  const areas = new Map<string, TaskDef[]>()
  for (const task of tasks) {
    const area = task.id.split(':')[1] ?? task.id
    const list = areas.get(area) ?? []
    list.push(task)
    areas.set(area, list)
  }
  return areas
}

function taskneedsflags(task: TaskDef): boolean {
  return /--|flags?:/i.test(task.description)
}

function splitextraargs(line: string): string[] {
  return line
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0)
}

async function picktask(tasks: TaskDef[], message: string): Promise<string> {
  const choice = await select({
    message,
    options: [
      ...tasks.map(taskoption),
      { value: BACK, label: 'Back' },
      { value: QUIT, label: 'Quit' },
    ],
  })
  if (isCancel(choice)) {
    return BACK
  }
  if (choice === QUIT) {
    return QUIT
  }
  return String(choice)
}

async function searchtask(): Promise<string> {
  const choice = await autocomplete({
    message: 'Search tasks',
    placeholder: 'Type to filter by id or description',
    options: [...publictasks().map(taskoption), { value: BACK, label: 'Back' }],
  })
  if (isCancel(choice)) {
    return BACK
  }
  return String(choice)
}

async function runchosen(task: TaskDef): Promise<'menu' | 'quit'> {
  let extraargs: string[] = []
  if (taskneedsflags(task)) {
    const extra = await text({
      message: `Optional extra args for ${task.id}`,
      placeholder: 'leave empty for none',
      defaultValue: '',
    })
    if (isCancel(extra)) {
      return 'menu'
    }
    extraargs = splitextraargs(String(extra ?? ''))
  }

  const ok = await confirm({
    message: `Run ${task.id}?`,
    initialValue: true,
  })
  if (isCancel(ok) || !ok) {
    return 'menu'
  }

  const code = await runtask(task.id, extraargs)
  if (code !== 0) {
    console.error(`task ${task.id} exited ${code}`)
  }
  if (task.tags?.includes('dev')) {
    outro(code === 0 ? 'done' : `failed (${code})`)
    process.exit(code)
  }
  return 'menu'
}

async function pickfromgroup(group: string): Promise<string> {
  const tasks = publictasks().filter((task) => task.group === group)
  if (!(NESTED_TASK_GROUPS as readonly string[]).includes(group)) {
    return picktask(tasks, `${group} tasks`)
  }

  const areas = groupareas(tasks)
  const options = [...areas].map(([name, list]) => {
    const [only] = list
    if (list.length === 1 && only) {
      return taskoption(only)
    }
    return { value: `${AREA}${name}`, label: `${group}:${name}` }
  })
  const choice = await select({
    message: `${group} area`,
    options: [
      ...options,
      { value: BACK, label: 'Back' },
      { value: QUIT, label: 'Quit' },
    ],
  })
  if (isCancel(choice)) {
    return BACK
  }
  const picked = String(choice)
  if (!picked.startsWith(AREA)) {
    return picked
  }
  const area = picked.slice(AREA.length)
  return picktask(areas.get(area) ?? [], `${group}:${area}`)
}

export async function runtaskmenu(): Promise<number> {
  intro('ZSS tasks')

  let running = true
  while (running) {
    const group = await select({
      message: 'Pick a group',
      options: [
        ...TASK_GROUPS.map((name) => ({ value: name, label: name })),
        { value: SEARCH, label: 'Search' },
        { value: QUIT, label: 'Quit' },
      ],
    })

    if (isCancel(group) || group === QUIT) {
      cancel('bye')
      running = false
      continue
    }

    let taskid = ''
    if (group === SEARCH) {
      taskid = await searchtask()
    } else {
      taskid = await pickfromgroup(String(group))
    }

    if (taskid === QUIT) {
      cancel('bye')
      running = false
      continue
    }
    if (taskid === BACK || taskid.length === 0) {
      continue
    }

    const task = getalltasks().find((item) => item.id === taskid)
    if (!task || isinternaltask(task)) {
      continue
    }
    const next = await runchosen(task)
    if (next === 'quit') {
      running = false
    }
  }
  return 0
}
