import { describe, expect, it } from "vitest"

import { planFolderUpdate, resolveExcludeGlob } from "./workspace-folders"

describe("planFolderUpdate", () => {
  it("folder not present yet -> appends at the end", () => {
    // Adding a package that isn't a workspace folder must not disturb
    // the existing folders, only add a new one after them
    const plan = planFolderUpdate([{ fsPath: "/repo/a", name: "a" }], {
      fsPath: "/repo/b",
      name: "b",
    })
    expect(plan).toEqual({ start: 1, deleteCount: 0 })
  })

  it("folder already present with the same name -> no-op", () => {
    // Re-running "add as workspace folder" on an already-added,
    // unrenamed package must not touch the workspace folder list
    const plan = planFolderUpdate([{ fsPath: "/repo/a", name: "a" }], {
      fsPath: "/repo/a",
      name: "a",
    })
    expect(plan).toBeUndefined()
  })

  it("folder already present under a different name -> replaces it in place", () => {
    // The folder's display name (emoji prefix, custom label) can change
    // between calls; the existing entry must be renamed, not duplicated
    const plan = planFolderUpdate([{ fsPath: "/repo/a", name: "old-name" }], {
      fsPath: "/repo/a",
      name: "new-name",
    })
    expect(plan).toEqual({ start: 0, deleteCount: 1 })
  })

  it("no folders yet -> appends as the only folder", () => {
    const plan = planFolderUpdate([], { fsPath: "/repo/a", name: "a" })
    expect(plan).toEqual({ start: 0, deleteCount: 0 })
  })
})

describe("resolveExcludeGlob", () => {
  it("target is the owning root itself -> excludes everything under it", () => {
    // Hiding a top-level workspace folder must not remove it as a root
    // (git/IntelliSense/watchers must stay), only hide its contents
    const glob = resolveExcludeGlob("/repo/pkg-a", "/repo/pkg-a")
    expect(glob).toBe("**")
  })

  it("target is nested inside the owning root -> relative glob", () => {
    // A monorepo package living inside an already-open root can only be
    // hidden via `files.exclude`/`search.exclude`, not by removing a root
    const glob = resolveExcludeGlob("/repo", "/repo/packages/pkg-a")
    expect(glob).toBe("packages/pkg-a")
  })
})
