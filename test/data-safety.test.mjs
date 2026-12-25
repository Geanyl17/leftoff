import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// What must never happen to the data file, whoever runs the command.

const CLI = join(resolve(import.meta.dirname, '..'), 'out', 'main', 'cli.js')

function setup(t) {
  const base = mkdtempSync(join(tmpdir(), 'leftoff-safety-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const project = join(base, 'code', 'demo')
  mkdirSync(project, { recursive: true })
  const git = (...a) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=T', ...a], { cwd: project, stdio: 'ignore' })
  git('init', '-b', 'main')
  git('commit', '--allow-empty', '-m', 'init')
  const dir = join(base, 'config', 'leftoff')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ settings: { roots: [join(base, 'code')] } }))
  const file = join(dir, 'threads.json')
  const run = (args, { cwd = project, agent = 'claude', session = 's-1', input = '' } = {}) =>
    spawnSync(process.execPath, [CLI, ...args], {
      cwd,
      input,
      encoding: 'utf8',
      env: { ...process.env, XDG_CONFIG_HOME: join(base, 'config'), LEFTOFF_AGENT: agent, LEFTOFF_SESSION: session }
    })
  const tasks = () => Object.values(JSON.parse(readFileSync(file, 'utf8')).projects).flat()
  return { base, project, dir, file, git, run, tasks }
}

test('a damaged data file is reported and left alone, never replaced by an empty one', (t) => {
  const { run, file } = setup(t)
  run(['task', 'Real work'])
  const damaged = readFileSync(file, 'utf8').slice(0, 200)
  writeFileSync(file, damaged)
  for (const args of [['task', 'Another'], ['status'], ['did', 'Something']]) {
    const r = run(args)
    assert.equal(r.status, 1, args[0])
    assert.match(r.stderr, /can't be read/)
  }
  assert.equal(readFileSync(file, 'utf8'), damaged)
  // A session starting on it is told, instead of being shown a project with nothing in it.
  const hook = run(['hook', 'session-start'], { input: '{}' })
  assert.equal(hook.status, 0)
  assert.match(JSON.parse(hook.stdout).hookSpecificOutput.additionalContext, /can't be read/)
})

test('the first change of a day keeps a copy, and only two weeks of copies stay', (t) => {
  const { run, dir, tasks } = setup(t)
  run(['task', 'First'])
  assert.equal(existsSync(join(dir, 'backups')), false) // there was nothing to copy yet
  mkdirSync(join(dir, 'backups'))
  for (let i = 1; i <= 20; i++) writeFileSync(join(dir, 'backups', `threads-2020-01-${String(i).padStart(2, '0')}.json`), '{}')
  run(['task', 'Second'])
  run(['task', 'Third'])
  const kept = readdirSync(join(dir, 'backups')).sort()
  assert.equal(kept.length, 14)
  const copy = JSON.parse(readFileSync(join(dir, 'backups', kept.at(-1)), 'utf8'))
  assert.deepEqual(Object.values(copy.projects).flat().map((x) => x.title), ['First'])
  assert.equal(tasks().length, 3)
})

test('sections this version does not know survive a change', (t) => {
  const { run, file } = setup(t)
  run(['task', 'First'])
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), goals: { q1: 'Ship' } }))
  run(['task', 'Second'])
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).goals, { q1: 'Ship' })
})

test('an option that does not exist changes nothing', (t) => {
  const { run, file, tasks } = setup(t)
  run(['start', 'In progress', '--note', 'Keep me'])
  const id = tasks()[0].id
  const before = readFileSync(file, 'utf8')
  for (const args of [
    ['done', '--id', id],
    ['done', id, '--dry-run'],
    ['done', '--help'],
    ['update', id, '--note'],
    ['update', id, '--note', ''],
    ['update', id, '--note', '--next', 'x'],
    ['drop', id, '--yes']
  ]) {
    run(args)
    assert.equal(readFileSync(file, 'utf8'), before, args.join(' '))
  }
  // A command that only shows something carries on.
  const shown = run(['show', id, '--full'])
  assert.equal(shown.status, 0)
  assert.match(shown.stdout, /Keep me/)
})

test('--label and --due work on the task they are given with', (t) => {
  const { run, tasks } = setup(t)
  run(['task', 'Maybe later', '--label', 'idea', '--due', '2026-12-30'])
  assert.deepEqual([tasks()[0].kind, tasks()[0].due], ['idea', '2026-12-30'])
  run(['update', tasks()[0].id, '--label', 'check'])
  assert.equal(tasks()[0].kind, 'check')
  assert.equal(run(['task', 'Wrong', '--label', 'urgent']).status, 1)
  assert.equal(tasks().length, 1)
})

test('a bot tidying the board keeps who did the work, and where', (t) => {
  const { run, tasks, git, base, project } = setup(t)
  const worktree = join(base, 'code', 'demo-login')
  git('worktree', 'add', '-b', 'fix-login', worktree)
  run(['start', 'Fix login', '--note', 'Half done'], { cwd: worktree })
  const before = tasks()[0]
  assert.deepEqual([before.agent, before.sessionId, before.branch], ['claude', 's-1', 'fix-login'])
  const bot = (...args) => run([...args, '--project', project], { cwd: base, agent: 'bot', session: '' })

  bot('update', before.id, '--note', 'Half done\n\n[Bot note: PR open]')
  const noted = tasks()[0]
  assert.equal(noted.updatedAt, before.updatedAt) // a line from the bot is not work on it
  assert.equal(noted.history[0].agent, 'bot')

  // Rewording that line over and over takes one place in the history, so the agent's own notes stay in it.
  for (let i = 0; i < 40; i++) bot('update', before.id, '--note', `Half done\n\n[Bot note: PR open, look ${i}]`)
  assert.equal(tasks()[0].history.length, noted.history.length)
  assert.match(tasks()[0].history[0].text, /look 39/)
  assert.match(tasks()[0].history[1].text, /Half done$/)

  bot('move', before.id, 'todo')
  const moved = tasks()[0]
  for (const k of ['agent', 'sessionId', 'branch', 'dir']) assert.equal(moved[k], before[k], k)
  const shown = run(['show', before.id]).stdout
  assert.match(shown, /Last touched .* by Bot, branch fix-login/)
  assert.match(shown, /claude --resume s-1/)

  // Another agent, from another folder, doesn't move the work to the main folder's branch either.
  run(['update', before.id, '--note', 'Reviewed', '--project', project], { cwd: base, agent: 'codex', session: 's-2' })
  assert.deepEqual([tasks()[0].agent, tasks()[0].branch], ['codex', 'fix-login'])
})

test('the session brief names only this project\'s servers and passwords', (t) => {
  const { run, file, project } = setup(t)
  run(['task', 'First'])
  const d = JSON.parse(readFileSync(file, 'utf8'))
  d.connections = {
    mine: { name: 'mine', user: 'u', host: '192.0.2.1', project },
    theirs: { name: 'theirs', user: 'u', host: '192.0.2.2', project: '/elsewhere' }
  }
  d.secrets = { a: { name: 'my-pass', project }, b: { name: 'shared-pass' }, c: { name: 'their-pass', project: '/elsewhere' } }
  writeFileSync(file, JSON.stringify(d))
  const text = JSON.parse(run(['hook', 'session-start'], { input: '{}' }).stdout).hookSpecificOutput.additionalContext
  assert.match(text, /my-pass, shared-pass/)
  assert.match(text, /1 more belong to other projects/)
  assert.match(text, /For other projects: theirs/)
  assert.doesNotMatch(text, /their-pass|192\.0\.2/)
})
