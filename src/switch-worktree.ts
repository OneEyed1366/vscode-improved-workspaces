import { execFile } from "child_process"
import { existsSync } from "fs"
import path from "path"
import { promisify } from "util"
import {
  ConfigurationTarget,
  ExtensionContext,
  QuickPickItem,
  StatusBarAlignment,
  StatusBarItem,
  Uri,
  window,
  workspace,
  WorkspaceFolder,
} from "vscode"
import {
  findOwningWorktree,
  IExcludeMap,
  IWorktree,
  mergeExcludes,
  parseWorktreeList,
  resolveSwapTarget,
} from "./worktrees"

type IExcludeSection = "files" | "search"
type ISectionExcludes = Record<IExcludeSection, IExcludeMap>
type IPendingExcludes = Record<string, ISectionExcludes>

interface IRepoContext {
  worktrees: IWorktree[]
  folders: WorkspaceFolder[]
}

interface IWorktreeItem extends QuickPickItem {
  worktree: IWorktree
}

interface INewFolder {
  uri: Uri
  name: string
}

interface IMovedFolder {
  from: WorkspaceFolder
  to: Uri
}

export const SWITCH_COMMAND = "improvedWorkspaces.switchWorktree"

const PENDING_KEY = "improvedWorkspaces.pendingExcludes"
const EXCLUDE_KEY = "exclude"
const EXCLUDE_SECTIONS: readonly IExcludeSection[] = ["files", "search"]
const DETACHED_LABEL = "(detached)"
const SAVE_AND_SWITCH = "Save All and Switch"
const execFileAsync = promisify(execFile)

async function listWorktrees(cwd: string): Promise<IWorktree[]> {
  try {
    const { stdout } = await execFileAsync("git", [
      "-C",
      cwd,
      "worktree",
      "list",
      "--porcelain",
    ])
    return parseWorktreeList(stdout)
  } catch {
    return []
  }
}

function activeFolder(): WorkspaceFolder | undefined {
  const uri = window.activeTextEditor?.document.uri
  return uri && workspace.getWorkspaceFolder(uri)
}

async function chooseRepo(
  repos: IRepoContext[]
): Promise<IRepoContext | undefined> {
  const folder = activeFolder()
  const fromEditor = repos.find((repo) =>
    repo.folders.some((f) => f.uri.fsPath === folder?.uri.fsPath)
  )
  if (fromEditor || repos.length <= 1) return fromEditor || repos[0]

  const items = repos.map((repo) => ({
    label: path.basename(repo.worktrees[0].path),
    repo,
  }))
  const picked = await window.showQuickPick(items, {
    placeHolder: "Repository",
  })
  return picked?.repo
}

function toWorktreeItem(
  worktree: IWorktree,
  isCurrent: boolean
): IWorktreeItem {
  const lock = worktree.isLocked ? "$(lock) " : ""
  const mark = isCurrent ? "$(check) " : ""
  return {
    label: `${lock}${worktree.branch ?? DETACHED_LABEL}`,
    description: `${mark}${worktree.path}`,
    worktree,
  }
}

async function chooseWorktree(
  repo: IRepoContext
): Promise<IWorktree | undefined> {
  const current = new Set<string>()
  for (const folder of repo.folders) {
    const owner = findOwningWorktree(folder.uri.fsPath, repo.worktrees)
    if (owner) current.add(owner.path)
  }
  const items = repo.worktrees.map((worktree) =>
    toWorktreeItem(worktree, current.has(worktree.path))
  )
  const picked = await window.showQuickPick(items, {
    placeHolder: "Switch to worktree",
    matchOnDescription: true,
  })
  return picked?.worktree
}

function swapTarget(
  folder: WorkspaceFolder,
  repo: IRepoContext,
  target: IWorktree
): Uri | undefined {
  const owner = findOwningWorktree(folder.uri.fsPath, repo.worktrees)
  if (!owner || owner.path === target.path) return
  const fsPath = resolveSwapTarget(
    folder.uri.fsPath,
    owner.path,
    target.path,
    existsSync
  )
  return fsPath ? Uri.file(fsPath) : undefined
}

function planSwap(repo: IRepoContext, target: IWorktree) {
  const inRepo = new Set(repo.folders.map((f) => f.uri.fsPath))
  const folders: INewFolder[] = []
  const moved: IMovedFolder[] = []
  for (const folder of workspace.workspaceFolders || []) {
    const to = inRepo.has(folder.uri.fsPath)
      ? swapTarget(folder, repo, target)
      : undefined
    folders.push({ uri: to ?? folder.uri, name: folder.name })
    if (to) moved.push({ from: folder, to })
  }
  return { folders, moved }
}

// Only the folder's own `.vscode/settings.json` entries, not the merged user and workspace values
function readSection(section: IExcludeSection, folder: WorkspaceFolder) {
  const config = workspace.getConfiguration(section, folder.uri)
  return config.inspect<IExcludeMap>(EXCLUDE_KEY)?.workspaceFolderValue ?? {}
}

async function dropPending(
  context: ExtensionContext,
  keys: string[]
): Promise<void> {
  const pending = context.globalState.get<IPendingExcludes>(PENDING_KEY, {})
  const rest = { ...pending }
  for (const key of keys) delete rest[key]
  await context.globalState.update(PENDING_KEY, rest)
}

export async function applyPendingExcludes(
  context: ExtensionContext
): Promise<void> {
  const pending = context.globalState.get<IPendingExcludes>(PENDING_KEY, {})
  const applied: string[] = []
  for (const folder of workspace.workspaceFolders || []) {
    const carried = pending[folder.uri.fsPath]
    if (!carried) continue
    for (const section of EXCLUDE_SECTIONS) {
      const merged = mergeExcludes(carried[section], readSection(section, folder))
      await workspace
        .getConfiguration(section, folder.uri)
        .update(EXCLUDE_KEY, merged, ConfigurationTarget.WorkspaceFolder)
    }
    applied.push(folder.uri.fsPath)
  }
  if (applied.length > 0) await dropPending(context, applied)
}

export async function switchWorktree(context: ExtensionContext): Promise<void> {
  // The first porcelain entry is always the main worktree, so it identifies the repo
  const reposMap = new Map<string, IRepoContext>()
  for (const folder of workspace.workspaceFolders || []) {
    const worktrees = await listWorktrees(folder.uri.fsPath)
    if (worktrees.length === 0) continue
    const entry = reposMap.get(worktrees[0].path) || { worktrees, folders: [] }
    entry.folders.push(folder)
    reposMap.set(worktrees[0].path, entry)
  }
  const repo = await chooseRepo([...reposMap.values()])
  if (!repo) {
    void window.showInformationMessage(
      "No git worktrees found in this workspace"
    )
    return
  }
  const target = await chooseWorktree(repo)
  if (!target) return

  const plan = planSwap(repo, target)
  if (plan.moved.length === 0) {
    void window.showInformationMessage("Already on this worktree")
    return
  }
  const roots = new Set(plan.moved.map((m) => m.from.uri.fsPath))
  const dirty = workspace.textDocuments.filter((doc) => {
    const owner = workspace.getWorkspaceFolder(doc.uri)
    return doc.isDirty && owner !== undefined && roots.has(owner.uri.fsPath)
  })
  if (dirty.length > 0) {
    const answer = await window.showWarningMessage(
      `${dirty.length} unsaved file(s) in the current worktree`,
      { modal: true },
      SAVE_AND_SWITCH
    )
    if (answer !== SAVE_AND_SWITCH) return
    const saved = await Promise.all(dirty.map((doc) => doc.save()))
    if (!saved.every(Boolean)) return
  }

  // Changing the first folder restarts the extension host, so excludes travel via `globalState`
  const pending = context.globalState.get<IPendingExcludes>(PENDING_KEY, {})
  const next = { ...pending }
  for (const { from, to } of plan.moved) {
    const excludes: ISectionExcludes = { files: {}, search: {} }
    for (const section of EXCLUDE_SECTIONS) {
      excludes[section] = readSection(section, from)
    }
    next[to.fsPath] = excludes
  }
  await context.globalState.update(PENDING_KEY, next)

  const total = (workspace.workspaceFolders || []).length
  if (workspace.updateWorkspaceFolders(0, total, ...plan.folders)) return
  await dropPending(
    context,
    plan.moved.map((m) => m.to.fsPath)
  )
  void window.showErrorMessage("Could not switch the worktree")
}

async function refreshStatusBar(item: StatusBarItem): Promise<void> {
  const folder = activeFolder()
  const worktrees = folder ? await listWorktrees(folder.uri.fsPath) : []
  const owner = folder && findOwningWorktree(folder.uri.fsPath, worktrees)
  if (!owner) {
    item.hide()
    return
  }
  item.text = `$(git-branch) ${owner.branch ?? DETACHED_LABEL}`
  item.tooltip = owner.path
  item.show()
}

export function registerWorktreeStatusBar(context: ExtensionContext): void {
  const item = window.createStatusBarItem(StatusBarAlignment.Left)
  item.command = SWITCH_COMMAND
  const refresh = () => void refreshStatusBar(item)
  context.subscriptions.push(
    item,
    window.onDidChangeActiveTextEditor(refresh),
    workspace.onDidChangeWorkspaceFolders(refresh)
  )
  refresh()
}
