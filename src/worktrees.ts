import path from "path"

export interface IWorktree {
  path: string
  branch: string | undefined
  isLocked: boolean
}

export type IExcludeMap = Record<string, boolean>

const BLOCK_SEPARATOR = "\n\n"
const LINE_BREAK = "\n"
const WORKTREE_KEY = "worktree"
const BRANCH_KEY = "branch"
const BARE_KEY = "bare"
const PRUNABLE_KEY = "prunable"
const LOCKED_KEY = "locked"
const HEADS_PREFIX = "refs/heads/"
const PARENT_SEGMENT = ".."

function parseBlock(lines: string[]): IWorktree | undefined {
  const fields = new Map<string, string>()
  for (const line of lines) {
    const separator = line.indexOf(" ")
    const key = separator === -1 ? line : line.slice(0, separator)
    fields.set(key, separator === -1 ? "" : line.slice(separator + 1))
  }

  const worktreePath = fields.get(WORKTREE_KEY)
  if (!worktreePath || fields.has(BARE_KEY) || fields.has(PRUNABLE_KEY)) return
  return {
    path: worktreePath,
    branch: fields.get(BRANCH_KEY)?.replace(HEADS_PREFIX, ""),
    isLocked: fields.has(LOCKED_KEY),
  }
}

// Parses `git worktree list --porcelain`, bare and prunable entries can't be switched to
export function parseWorktreeList(output: string): IWorktree[] {
  const worktrees: IWorktree[] = []
  for (const block of output.split(BLOCK_SEPARATOR)) {
    const worktree = parseBlock(block.split(LINE_BREAK))
    if (worktree) worktrees.push(worktree)
  }
  return worktrees
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  const escapes =
    relative === PARENT_SEGMENT ||
    relative.startsWith(PARENT_SEGMENT + path.sep) ||
    path.isAbsolute(relative)
  return !escapes
}

// A worktree can sit inside the main checkout (`.worktrees/x`), so the longest path wins
export function findOwningWorktree(
  root: string,
  worktrees: IWorktree[]
): IWorktree | undefined {
  let owner: IWorktree | undefined
  for (const worktree of worktrees) {
    const isDeeper = !owner || worktree.path.length > owner.path.length
    if (isInside(worktree.path, root) && isDeeper) owner = worktree
  }
  return owner
}

export function resolveSwapTarget(
  root: string,
  fromWorktree: string,
  toWorktree: string,
  exists: (candidate: string) => boolean
): string | undefined {
  if (!isInside(fromWorktree, root)) return
  const candidate = path.join(toWorktree, path.relative(fromWorktree, root))
  return exists(candidate) ? candidate : toWorktree
}

// The new worktree's own entries win, since whatever it already sets must not be overwritten
export function mergeExcludes(
  fromOld: IExcludeMap,
  inNew: IExcludeMap
): IExcludeMap {
  return { ...fromOld, ...inNew }
}
