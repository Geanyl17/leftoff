import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Whose move a task is, and Antigravity as one of the agents.

const CLI = join(resolve(import.meta.dirname, '..'), 'out', 'main', 'cli.js')

function setup(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'leftoff-turns-')))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const project = join(base, 'code', 'demo')
  const other = join(base, 'code', 'shop')
  for (const dir of [project, other]) {
    mkdirSync(dir, { recursive: true })
    const git = (...a) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=T', ...a], { cwd: dir, stdio: 'ignore' })
    git('init', '-b', 'main')
    git('commit', '--allow-empty', '-m', 'init')
  }
  const dir = join(base, 'config', 'leftoff')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ settings: { roots: [join(base, 'code')] } }))
  const file = join(dir, 'threads.json')
  const env = { ...process.env, HOME: base, XDG_CONFIG_HOME: join(base, 'config'), LEFTOFF_AGENT: 'claude', LEFTOFF_SESSION: 's-1' }
  const run = (args, { cwd = project, agent = 'claude', session = 's-1', input = '' } = {}) =>
    spawnSync(process.execPath, [CLI, ...args], { cwd, input, encoding: 'utf8', env: { ...env, LEFTOFF_AGENT: agent, LEFTOFF_SESSION: session } })
  const read = () => JSON.parse(readFileSync(file, 'utf8'))
  const task = (title) => Object.values(read().projects).flat().find((x) => x.title === title)
  const age = (title, ms) => {
    const data = read()
    for (const x of Object.values(data.projects).flat()) if (x.title === title && x.turn) x.turn.at -= ms
    writeFileSync(file, JSON.stringify(data))
  }
  return { base, project, other, env, run, read, task, age }
}

test('a task says whose move it is, across every project, quickest first', (t) => {
  const { run, other, task } = setup(t)
  run(['task', 'Yearly prices'])
  run(['task', 'Photo upload'])
  run(['task', 'Shop banner'], { cwd: other })
  run(['task', 'Nobody looked at this'])
  assert.equal(run(['turn', task('Yearly prices').id, 'you', 'Open the pricing page and check the yearly prices', '--minutes', '15']).status, 0)
  assert.equal(run(['turn', task('Shop banner').id, 'you', 'Say yes to the new banner', '--minutes', '1'], { cwd: other }).status, 0)
  assert.match(run(['turn', task('Photo upload').id, 'agent', 'Shrink large photos before uploading']).stdout, /^An agent can take it: \[\w+\] Shrink large photos/)
  const all = run(['turn']).stdout
  assert.match(all, /Your move \(2\)\n {2}\[\w+\] Say yes to the new banner {2}\(shop; 1 min\)\n {2}\[\w+\] Open the pricing page[^\n]*\(demo; 15 min\)\nAn agent can take it \(1\)/)
  assert.match(all, /1 open task where nobody has said whose move it is\./)
  const json = JSON.parse(run(['turn', 'agent', '--json']).stdout)
  assert.deepEqual(json.groups.map((g) => [g.who, g.tasks.length]), [['agent', 1]])
  assert.equal(json.unsaid, 1)
  assert.match(run(['show', task('Yearly prices').id]).stdout, /The user's move: Open the pricing page and check the yearly prices \(15 min\)/)
  const board = JSON.parse(run(['board', '--json']).stdout)
  assert.equal(board.projects.flatMap((p) => p.tasks).find((x) => x.title === 'Shop banner').turn.who, 'you')
  for (const bad of [['turn', 'Yearly', 'boss', 'x'], ['turn', 'Yearly', 'you'], ['turn', 'Yearly', 'you', 'x', '--minutes', 'soon']]) assert.equal(run(bad).status, 1, bad.join(' '))
  assert.equal(task('Yearly prices').turn.say, 'Open the pricing page and check the yearly prices')
})

test("the bot saying whose move it is changes nothing else, and real work on the task takes it away", (t) => {
  const { run, task, age } = setup(t)
  run(['task', 'Yearly prices', '--note', 'Built'])
  const before = task('Yearly prices')
  run(['turn', before.id, 'you', 'Check the page'], { agent: 'bot', session: '' })
  const { turn, ...rest } = task('Yearly prices')
  assert.deepEqual(rest, before)
  assert.equal(turn.agent, 'bot')
  // Written in the same few minutes as the note: it stays.
  run(['update', before.id, '--note', 'Built and live'])
  assert.ok(task('Yearly prices').turn)
  // The bot's own line under the note, or a due date, later on: it stays.
  age('Yearly prices', 3600_000)
  run(['update', before.id, '--note', 'Built and live. Bot: seen.'], { agent: 'bot', session: '' })
  run(['due', before.id, '2030-01-01'])
  assert.ok(task('Yearly prices').turn)
  // An agent changes what the task says: somebody has to look again.
  run(['update', before.id, '--next', 'Fix the rounding'])
  assert.equal(task('Yearly prices').turn, undefined)
  run(['turn', before.id, 'agent', 'Fix the rounding'])
  run(['done', before.id])
  assert.equal(task('Yearly prices').turn, undefined)
  assert.match(run(['turn', before.id, 'you', 'x']).stderr, /is done/)
})

test('Antigravity is recognised by its own process, whatever it was started from', { skip: process.platform !== 'linux' }, (t) => {
  const { base, project, env, read } = setup(t)
  const agy = join(base, 'agy')
  copyFileSync(realpathSync('/bin/bash'), agy)
  chmodSync(agy, 0o755)
  const { LEFTOFF_AGENT: _a, LEFTOFF_SESSION: _s, ...plain } = env
  const r = spawnSync(agy, ['-c', `"${process.execPath}" "${CLI}" did "Moved the menu"; true`], {
    cwd: project,
    encoding: 'utf8',
    env: { ...plain, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'outer', ANTIGRAVITY_CONVERSATION_ID: 'sub', ANTIGRAVITY_ROOT_CONVERSATION_ID: 'root' }
  })
  assert.equal(r.status, 0, r.stderr)
  const [entry] = Object.values(read().log).flat()
  assert.deepEqual([entry.agent, entry.sessionId], ['agy', 'root'])
})

test("Antigravity's own chats are found by folder, and runs started by a script are not", (t) => {
  const { base, project, other, run } = setup(t)
  const home = join(base, '.gemini', 'antigravity-cli')
  const now = Date.now()
  const chat = (id, prompt, minutesAgo) => {
    const dir = join(home, 'brain', id, '.system_generated', 'logs')
    mkdirSync(dir, { recursive: true })
    const at = now - minutesAgo * 60_000
    const lines = [
      { type: 'USER_INPUT', created_at: new Date(at).toISOString(), content: `<USER_REQUEST>\n${prompt}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>` },
      { type: 'PLANNER_RESPONSE', content: 'Looking at the menu.', tool_calls: [{ name: 'run_command', args: { CommandLine: '"npm test"' } }] },
      { type: 'GENERIC', content: 'a very long command output' },
      { type: 'PLANNER_RESPONSE', content: 'The menu closes now. The tests still fail.' }
    ]
    const file = join(dir, 'transcript.jsonl')
    writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n')
    utimesSync(file, new Date(at + 60_000), new Date(at + 60_000))
    return { display: prompt, timestamp: at, workspace: project }
  }
  const history = [
    { ...chat('aaaa-1', 'Fix the menu on phones', 40), conversationId: undefined }, // a chat's first prompt has no id yet
    { ...chat('bbbb-2', 'Something in the shop', 30), workspace: other, conversationId: 'bbbb-2' }
  ]
  chat('cccc-3', 'You are a worker. Build the menu.', 20) // not in the history: started by a script
  writeFileSync(join(home, 'history.jsonl'), history.map((h) => JSON.stringify(h)).join('\n') + '\n')

  const list = run(['tail', '--list']).stdout
  assert.match(list, /^Antigravity session aaaa-1.*\[not recorded\]\n$/)
  const tail = run(['tail', '--agent', 'agy']).stdout
  assert.match(tail, /USER: Fix the menu on phones\nANTIGRAVITY: Looking at the menu\.\n {2}\(run_command: npm test\)\nANTIGRAVITY: The menu closes now\. The tests still fail\./)
  assert.match(tail, /agy --conversation aaaa-1/)
  assert.doesNotMatch(tail, /very long command output/)
  assert.match(run(['status']).stdout, /Not recorded: an Antigravity session stopped/)
  const hook = JSON.parse(run(['hook', 'session-start'], { agent: 'agy', input: JSON.stringify({ cwd: project, session_id: 'zzzz' }) }).stdout)
  assert.match(hook.hookSpecificOutput.additionalContext, /\(Claude, Codex, Kimi, Antigravity\).*read ~\/\.gemini\/skills\/leftoff\/SKILL\.md/s)
})
