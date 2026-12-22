# Improved Workspaces

Multi-root workspaces and monorepos clutter VS Code's Explorer and search, but removing a folder from the workspace tears down its Git status, IntelliSense, and file watchers. **Improved Workspaces** hides and shows any workspace folder or monorepo package via `files.exclude` and `search.exclude`, keeping every root open while clearing the noise.

> Forked from [`vscode-monorepo-workspace`](https://github.com/folke/vscode-monorepo-workspace). If you've used it before, you already know the monorepo package picker and folder prefixes. What's different here is that show/hide works on **any** workspace (not just monorepos) and toggles exclude globs instead of adding/removing workspace roots.

## Install

Requires VS Code `>= 1.74.0`.

- **VS Code Marketplace / Open VSX:** search for `Improved Workspaces` (`OneEyed1366.vscode-improved-workspaces`), or install from the terminal:

```bash
code --install-extension OneEyed1366.vscode-improved-workspaces
```

<details>
<summary>Build and install from source (.vsix)</summary>

```bash
git clone https://github.com/OneEyed1366/vscode-improved-workspaces.git
cd vscode-improved-workspaces
yarn install
npx @vscode/vsce package
code --install-extension vscode-improved-workspaces-*.vsix
```

</details>

### What It Touches

| Concern | Behavior |
|---|---|
| **Files modified** | Updates `files.exclude` and `search.exclude` in folder-scoped workspace settings when you hide/show folders. `Sync` and `Open Package (Workspace Folder)` update the open workspace folder list. |
| **Network / telemetry** | None. Runs locally in the extension host with zero telemetry or network calls. |
| **Activation** | On-demand only. Does not run at startup; activates only when you invoke one of its commands. |
| **Reversibility & uninstall** | Re-check folders in **Select Workspace Folders** (or remove the keys from `files.exclude` / `search.exclude`). Uninstall anytime with `code --uninstall-extension OneEyed1366.vscode-improved-workspaces`. |

## See It Work

Open the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`) and run **`Improved Workspaces: Select Workspace Folders`**.

Folders are grouped into **Workspace** (your open roots) and **Monorepo** (auto-detected Lerna, Yarn, pnpm, and Rush packages):

```text
Select Workspace Folders
-----------------------------------------
-- Workspace
  [x] api
  [ ] legacy-docs
-- Monorepo
  [x] ✨ root            Yarn Workspace Root
  [x] 🚀 web             at apps/web
  [ ] 📦 shared-ui       at packages/shared-ui
```

Unchecking `legacy-docs` and `packages/shared-ui` writes only folder-scoped exclude rules; neither root is removed from the workspace:

```jsonc
// legacy-docs/.vscode/settings.json
{
  "files.exclude": { "**": true },
  "search.exclude": { "**": true }
}

// <monorepo-root>/.vscode/settings.json
{
  "files.exclude": { "packages/shared-ui": true },
  "search.exclude": { "packages/shared-ui": true }
}
```

Re-checking an item deletes its key from both `files.exclude` and `search.exclude`.

## Commands

All commands live in the Command Palette under **`Improved Workspaces:`**:

| Command | What it does |
|---|---|
| `Improved Workspaces: Select Workspace Folders` | Multi-select picker to show or hide any open workspace folder or detected monorepo package via `files.exclude` and `search.exclude`. |
| `Improved Workspaces: Open Package (Current Window)` | Open a detected monorepo package in the current window. |
| `Improved Workspaces: Open Package (New Window)` | Open a detected monorepo package in a new window. |
| `Improved Workspaces: Open Package (Workspace Folder)` | Add a detected monorepo package as a workspace folder (or update its label in place if already added). |
| `Improved Workspaces: Sync Workspace Folders` | Add all detected monorepo packages as workspace folders while keeping existing non-package workspace folders. |

<details>
<summary>How visibility toggling works under the hood</summary>

1. **Discovery:** Combines all currently open `workspace.workspaceFolders` with any monorepo packages detected from the first workspace folder (Lerna, Yarn, pnpm, Rush).
2. **Owning root resolution:** For each item, VS Code locates its owning workspace folder (`workspace.getWorkspaceFolder(uri)`).
   - If the item *is* that root, the exclude glob is `"**"`.
   - If the item is nested inside that root (e.g. a monorepo package), the exclude glob is its path relative to the root (e.g. `"packages/shared-ui"`).
3. **Toggle:** Hiding sets `exclude[glob] = true` on both `files.exclude` and `search.exclude` at `ConfigurationTarget.WorkspaceFolder`. Showing deletes `exclude[glob]` from both.

</details>

## Configuration

When displaying monorepo packages, **Improved Workspaces** labels folders by matching each package's relative path against configurable regexes. Custom rules in `improvedWorkspaces.folders.custom` are evaluated first:

```json
{
  "improvedWorkspaces.folders.custom": [
    { "regex": "^apps/admin", "prefix": "🔥 " },
    { "regex": "^docs", "prefix": "📚 " }
  ]
}
```

<details>
<summary>All settings reference</summary>

| Setting | Type | Default | Description |
|---|---|---|---|
| `improvedWorkspaces.includeRoot` | `boolean` | `true` | Include the top-level monorepo root path when running **Sync Workspace Folders**. |
| `improvedWorkspaces.folders.custom` | `array` | `[]` | Custom `{ "regex": string, "prefix": string }` pairs checked before built-in rules. |
| `improvedWorkspaces.folders.regex.apps` | `string` | `"^app\|web\|api\|frontend\|backend"` | Regex matching app-like package paths. |
| `improvedWorkspaces.folders.prefix.apps` | `string` | `"🚀 "` | Prefix for matched app packages. |
| `improvedWorkspaces.folders.regex.libs` | `string` | `"^common\|package\|lib\|private"` | Regex matching library-like package paths. |
| `improvedWorkspaces.folders.prefix.libs` | `string` | `"📦 "` | Prefix for matched library packages. |
| `improvedWorkspaces.folders.regex.tools` | `string` | `"^tool\|script\|util"` | Regex matching tool-like package paths. |
| `improvedWorkspaces.folders.prefix.tools` | `string` | `"⚙️ "` | Prefix for matched tool packages. |
| `improvedWorkspaces.folders.prefix.unknown` | `string` | `""` | Prefix for packages that don't match any rule. |
| `improvedWorkspaces.folders.prefix.root` | `string` | `"✨ "` | Prefix for the monorepo root folder. |

</details>

## Release Notes

See [CHANGELOG.md](CHANGELOG.md).

## License

[Apache-2.0](LICENSE)
