export const TASK_GROUPS = [
  'cafe',
  'ci',
  'docs',
  'headless',
  'daisy',
  'mediapipe',
  'zns',
  'workers',
  'deploy',
  'content',
] as const

export type TaskGroup = (typeof TASK_GROUPS)[number]

/** Larger groups split by their second id segment in the menu and docs. */
export const NESTED_TASK_GROUPS: readonly TaskGroup[] = [
  'ci',
  'daisy',
  'deploy',
  'content',
]

export type TaskTag = 'ci' | 'dev' | 'deploy' | 'slow' | 'calibrate'

export type TaskContext = {
  root: string
  env: NodeJS.ProcessEnv
  args: string[]
}

export type TaskHandler = (ctx: TaskContext) => number | Promise<number>

export type TaskRun =
  | { kind: 'tasks' }
  | { kind: 'exec'; argv: string[] }
  | { kind: 'shell'; cmd: string }
  | { kind: 'handler'; handler: TaskHandler }

export type TaskDef = {
  id: string
  group: TaskGroup
  description: string
  tags?: TaskTag[]
  env?: Record<string, string>
  deps?: string[]
  run: TaskRun
}
