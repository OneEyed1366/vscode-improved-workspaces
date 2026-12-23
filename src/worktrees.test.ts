import { describe, expect, it } from "vitest"

import {
  findOwningWorktree,
  mergeExcludes,
  parseWorktreeList,
  resolveSwapTarget,
} from "./worktrees"

describe("parseWorktreeList", () => {
  it("lists main and linked worktrees with plain branch names", () => {
    const output = [
      "worktree /repo",
      "HEAD 1111111",
      "branch refs/heads/main",
      "",
      "worktree /repo-feature",
      "HEAD 2222222",
      "branch refs/heads/feature/x",
      "",
    ].join("\n")

    expect(parseWorktreeList(output)).toEqual([
      { path: "/repo", branch: "main", isLocked: false },
      { path: "/repo-feature", branch: "feature/x", isLocked: false },
    ])
  })

  it("a detached worktree has no branch", () => {
    const output = ["worktree /repo-detached", "HEAD 3333333", "detached", ""]

    expect(parseWorktreeList(output.join("\n"))).toEqual([
      { path: "/repo-detached", branch: undefined, isLocked: false },
    ])
  })

  it("bare entries are dropped because there is no checkout to switch to", () => {
    const output = ["worktree /repo.git", "bare", ""].join("\n")

    expect(parseWorktreeList(output)).toEqual([])
  })

  it("prunable entries are dropped because their directory is gone", () => {
    const output = [
      "worktree /repo-gone",
      "HEAD 4444444",
      "branch refs/heads/gone",
      "prunable gitdir file points to non-existent location",
      "",
    ].join("\n")

    expect(parseWorktreeList(output)).toEqual([])
  })

  it("locked worktrees stay listed and are flagged, with or without a reason", () => {
    const output = [
      "worktree /repo-a",
      "HEAD 5555555",
      "branch refs/heads/a",
      "locked",
      "",
      "worktree /repo-b",
      "HEAD 6666666",
      "branch refs/heads/b",
      "locked on a removable drive",
      "",
    ].join("\n")

    expect(parseWorktreeList(output)).toEqual([
      { path: "/repo-a", branch: "a", isLocked: true },
      { path: "/repo-b", branch: "b", isLocked: true },
    ])
  })

  it("a path containing spaces stays whole", () => {
    const output = [
      "worktree /my projects/repo",
      "HEAD 7777777",
      "branch refs/heads/main",
      "",
    ].join("\n")

    expect(parseWorktreeList(output)).toEqual([
      { path: "/my projects/repo", branch: "main", isLocked: false },
    ])
  })

  it("empty output gives an empty list", () => {
    expect(parseWorktreeList("")).toEqual([])
  })

  // no Negative group: the parser is total, it drops entries instead of throwing
})

describe("findOwningWorktree", () => {
  const main = { path: "/repo", branch: "main", isLocked: false }
  const nested = { path: "/repo/.worktrees/x", branch: "x", isLocked: false }
  const sibling = { path: "/repo-feature", branch: "f", isLocked: false }

  it("a root equal to a worktree top belongs to that worktree", () => {
    expect(findOwningWorktree("/repo", [main, sibling])).toBe(main)
  })

  it("a folder inside a worktree belongs to that worktree", () => {
    const owner = findOwningWorktree("/repo-feature/packages/app", [
      main,
      sibling,
    ])

    expect(owner).toBe(sibling)
  })

  it("a folder inside a worktree nested in the main checkout belongs to the nested one", () => {
    const owner = findOwningWorktree("/repo/.worktrees/x/packages/app", [
      main,
      nested,
    ])

    expect(owner).toBe(nested)
  })

  it("a directory that only shares a name prefix with a worktree is not inside it", () => {
    expect(findOwningWorktree("/repo-other/pkg", [main])).toBeUndefined()
  })

  it("a folder outside every worktree has no owner", () => {
    expect(findOwningWorktree("/elsewhere", [main, nested])).toBeUndefined()
  })

  // no Negative group: nothing throws, "no owner" is a plain undefined
})

describe("resolveSwapTarget", () => {
  it("the old worktree top maps to the new worktree top", () => {
    const target = resolveSwapTarget(
      "/repo",
      "/repo",
      "/repo-feature",
      () => true
    )

    expect(target).toBe("/repo-feature")
  })

  it("a subfolder root keeps its relative path in the new worktree", () => {
    const target = resolveSwapTarget(
      "/repo/packages/app",
      "/repo",
      "/repo-feature",
      () => true
    )

    expect(target).toBe("/repo-feature/packages/app")
  })

  it("falls back to the new worktree top when the subfolder is missing there", () => {
    const target = resolveSwapTarget(
      "/repo/packages/app",
      "/repo",
      "/repo-feature",
      () => false
    )

    expect(target).toBe("/repo-feature")
  })

  it("a root outside the old worktree cannot be swapped", () => {
    const target = resolveSwapTarget(
      "/elsewhere",
      "/repo",
      "/repo-feature",
      () => true
    )

    expect(target).toBeUndefined()
  })

  // no Negative group: an unswappable root is a plain undefined, not a throw
})

describe("mergeExcludes", () => {
  it("copies entries that the new worktree lacks", () => {
    const merged = mergeExcludes({ "packages/legacy": true }, {})

    expect(merged).toEqual({ "packages/legacy": true })
  })

  it("keeps the new worktree's own value when both define the same entry", () => {
    const merged = mergeExcludes(
      { "packages/legacy": true },
      { "packages/legacy": false }
    )

    expect(merged).toEqual({ "packages/legacy": false })
  })

  it("keeps entries that only the new worktree has", () => {
    const merged = mergeExcludes({}, { "**/dist": true })

    expect(merged).toEqual({ "**/dist": true })
  })

  it("does not modify either input", () => {
    const fromOld = Object.freeze({ a: true })
    const inNew = Object.freeze({ b: true })

    const merged = mergeExcludes(fromOld, inNew)

    expect(merged).toEqual({ a: true, b: true })
    expect(merged).not.toBe(inNew)
  })

  // no Negative group: merging is total over its inputs
})
