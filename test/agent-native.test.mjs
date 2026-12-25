import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const CLI = join(ROOT, 'out', 'main', 'cli.js')

function runCli(args, { cwd, env }) {
  return execFileSync(process.execPath, [CLI, ...args], {
    cwd,
    env: { ...process.env, ...env },
    encoding: 'utf8'
  })
}

function initGitRepo(dir, dirty = false) {
  mkdirSync(dir, { recursive: true })
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' })
  writeFileSync(join(dir, 'README.md'), '# demo\n')
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' })
  if (dirty) writeFileSync(join(dir, 'dirty.txt'), 'uncommitted\n')
}

test('agent-native leftoff CLI: board --json, status --json, show --json, link, autonomy', () => {
  const base = mkdtempSync(join(tmpdir(), 'leftoff-stage0-'))
  try {
    const xdg = join(base, 'config')
    const projectsRoot = join(base, 'projects')
    const alpha = join(projectsRoot, 'alpha')
    const beta = join(projectsRoot, 'beta')
    initGitRepo(alpha, true)
    initGitRepo(beta, false)

    mkdirSync(join(xdg, 'leftoff'), { recursive: true })
    writeFileSync(
      join(xdg, 'leftoff', 'config.json'),
      JSON.stringify({ settings: { roots: [projectsRoot] }, meta: {} }, null, 2)
    )
    const env = { XDG_CONFIG_HOME: xdg, LEFTOFF_AGENT: '', CLAUDECODE: '', CODEX_THREAD_ID: '' }

    // Create tasks in alpha and beta + folderless project
    runCli(['start', 'Ship webhook guard', '--note', 'Needs smoke test', '--next', 'Run npm test'], { cwd: alpha, env })
    runCli(['task', 'Review staging logs', '--priority', 'high'], { cwd: alpha, env })
    runCli(['did', 'Implemented initial webhook guard'], { cwd: alpha, env })
    runCli(['task', 'Waiting on DNS propagation'], { cwd: beta, env })
    runCli(['project', 'ops-notes'], { cwd: base, env })
    runCli(['task', 'Draft Q4 roadmap', '--project', 'ops-notes'], { cwd: base, env })

    // Inspect alpha via status --json
    const alphaStatus = JSON.parse(runCli(['status', '--json'], { cwd: alpha, env }))
    assert.equal(alphaStatus.schemaVersion, 1)
    assert.equal(alphaStatus.project.name, 'alpha')
    assert.equal(alphaStatus.git.branch, 'main')
    assert.equal(alphaStatus.git.dirty, 1)
    assert.equal(alphaStatus.tasks.length, 2)

    const webhookTask = alphaStatus.tasks.find((t) => t.title === 'Ship webhook guard')
    const reviewTask = alphaStatus.tasks.find((t) => t.title === 'Review staging logs')
    assert.ok(webhookTask)
    assert.ok(reviewTask)
    assert.equal(webhookTask.column, 'doing')
    assert.equal(webhookTask.next, 'Run npm test')

    // Label reviewTask as check, set due date, link external refs, set autonomy
    runCli(['label', reviewTask.id, 'check'], { cwd: alpha, env })
    runCli(['due', reviewTask.id, '2026-10-01'], { cwd: alpha, env })
    const linkedOut = JSON.parse(
      runCli(
        [
          'link',
          webhookTask.id,
          '--linear',
          'lin_abc123',
          '--linear-key',
          'ENG-42',
          '--discord',
          '1234567890',
          '--obsidian',
          'Projects/alpha.md',
          '--herdr',
          't7',
          '--json'
        ],
        { cwd: alpha, env }
      )
    )
    assert.equal(linkedOut.task.links.linearId, 'lin_abc123')
    assert.equal(linkedOut.task.links.linearIdentifier, 'ENG-42')
    assert.equal(linkedOut.task.links.discordThreadId, '1234567890')
    assert.equal(linkedOut.task.links.obsidianNote, 'Projects/alpha.md')
    assert.equal(linkedOut.task.links.herdrTerminal, 't7')

    const autoOut = JSON.parse(runCli(['autonomy', webhookTask.id, 'auto-plan', '--json'], { cwd: alpha, env }))
    assert.equal(autoOut.task.autonomy, 'auto-plan')

    // Move beta task to waiting
    const betaStatus = JSON.parse(runCli(['status', '--json'], { cwd: beta, env }))
    runCli(['move', betaStatus.tasks[0].id, 'waiting'], { cwd: beta, env })

    // Verify show --json
    const shown = JSON.parse(runCli(['show', webhookTask.id, '--json'], { cwd: alpha, env }))
    assert.equal(shown.task.id, webhookTask.id)
    assert.equal(shown.task.autonomy, 'auto-plan')
    assert.equal(shown.task.links.herdrTerminal, 't7')

    // Clear one link field and verify others stay intact
    runCli(['link', webhookTask.id, '--herdr', 'none'], { cwd: alpha, env })
    const shownAfterClear = JSON.parse(runCli(['show', webhookTask.id, '--json'], { cwd: alpha, env }))
    assert.equal(shownAfterClear.task.links.herdrTerminal, undefined)
    assert.equal(shownAfterClear.task.links.linearId, 'lin_abc123')

    // Verify cross-project board --json
    const board = JSON.parse(runCli(['board', '--json', '--stale-hours', '0'], { cwd: base, env }))
    assert.equal(board.schemaVersion, 1)
    assert.equal(board.summary.projects, 3)
    assert.equal(board.summary.totalOpen, 4)
    assert.equal(board.summary.doing, 1)
    assert.equal(board.summary.check, 1)
    assert.equal(board.summary.waiting, 1)
    assert.equal(board.summary.flagged, 1)
    assert.equal(board.summary.overdue, 1)
    assert.ok(board.projects.some((p) => p.name === 'ops-notes' && p.custom === true))
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
