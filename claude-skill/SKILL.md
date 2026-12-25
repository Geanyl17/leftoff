---
name: leftoff
description: Records session progress into Left Off (the user's dashboard of every project's last session and open tasks), says whose move each task is, hands work between the user's coding agents, and reaches the user's saved servers and passwords. Use this whenever a task gets finished, shipped, started, blocked or given a deadline; when picking up work another agent or chat left behind, or handing work to one; when the user is wrapping up, stepping away, switching projects or changing direction mid-conversation; when they need one of their servers or passwords ("ssh into the prod box"); or when they say "log this", "save progress", "update left off", "what was I doing", "what's still pending", "what needs me". Also use it before ending any session where real work got done, even if the user didn't ask.
---

# Left Off

Left Off is how the user keeps their place across all their projects, and how their coding agents (Claude, Codex, Kimi, Antigravity) hand work to each other. They read it in passing, often on a phone, and may show it to other people. Keep it true, current and plain.

Everything goes through the `leftoff` command (`leftoff help` lists it all). It only writes Left Off's own data, so run it without asking.

**The user's own rules win over this file.** If `~/.config/leftoff/local.md` exists, read it now: which projects other people can see, where requests get filed, how to name things.

## Starting

The brief in your context (or `leftoff status`) says what was done last, by which agent, on which branch and in which folder, and what is open. Continue from it instead of exploring again.

- **A task you didn't start:** `leftoff show <id>` has the whole note, the next step, the folder and the history. Work in that folder and branch.
- **"Not recorded: a … session stopped …":** that agent was cut off. `leftoff tail` shows how it ended; then look at `git status` and `git log`.
- Say in one line what you are picking up, and carry on. Don't ask the user to explain it again.

## While you work

Write things down when they happen. Any session can be cut off without warning, and what isn't recorded is lost.

| When | Do |
|---|---|
| You start something that has no task | `leftoff start "<title>"` (a small fix in passing needs none) |
| You pick up an open task | `leftoff move <id> doing` |
| A real step is done: a commit, a passing check, a decision | `leftoff update <id> --note "<where it stands now>" --next "<one concrete action>"` |
| It is finished, or you can see that it already is | `leftoff done <id>` |
| You stop before it is finished | `leftoff move <id> todo`, then say whose move it is |
| Someone outside has to act: a client, a boss, a vendor | `leftoff move <id> waiting`, then say whose move it is |
| Work is left behind, or the user passes over a fix you suggested | `leftoff task "<title>" --note "<where it stands>"`, with `--label idea` for a mere suggestion |

- **Done means done the way the user would say it.** If it has to ship, it is done when it is live and you have checked it, not when the code is written, merged or reported by a worker.
- **Always give the id** (`q04t` for `[q04t]`). Without one, a command acts on whatever is in Doing, which may be another chat's.
- **`--note` replaces the whole note.** Read it first (`leftoff show`), then write it back with the newest state on top.
- **Run `leftoff` from the folder the work is in.** That records the branch and worktree, which is how the next agent finds the code. Uncommitted work goes in the note: which files, and whether it runs.

## Whose move it is

Every task you leave open needs one plain line saying who moves next and what they do. The user's list is made of these lines, and often they read nothing else:

`leftoff turn <id> you "Open the pricing page on your phone and check that the table scrolls" --minutes 2`

- **`you` is the user, and only for what nobody else can do:** a decision, trying it signed in or on a device, paying, sending something in their name, a go-ahead they keep for themselves. First do all the rest yourself: run the tests, open the page, read the log, write the message they only have to send. Never hand over "check that it works" when you can check it.
- **`agent` is any coding agent, starting cold.** Give the result, not the method: "Show the service a lead asked for in the new inquiry email". For something to look at, give the page and the words: "Open https://example.com/pricing and see that it says Billed yearly".
- **`other` is someone outside.** Name them and what you need.
- **`later` waits for a date or another task.** Say which.

One action, starting with a verb, saying where. For a decision, give the choice and what you would pick: "Say if the trial is 7 or 14 days (I'd take 14)". No ids, PR numbers, branch or file names, and no word only a developer knows. When it is the user's move, tell them in the conversation too. `leftoff turn` lists whose move everything is, across all projects.

## Writing a task

- **One task per result the user would recognise:** a feature, a fix, a report, a decision. "Deploy it", "retry" and "confirm the page loads" are steps; they go in the note of the task they belong to.
- **Look first:** `leftoff status --all` lists every open task. Update the one that covers it instead of adding a second.
- **Title: the outcome in one plain line.** "Let customers download their invoices", not "PR #8 + INVOICE_WEBHOOK_SECRET". Hosts, security holes, PR numbers, commits and branches go in the note. Passwords go nowhere.
- **Note: first one plain sentence on where it stands,** then who asked, then the technical detail.
- **`leftoff drop <id>`** removes a task that turned out moot or double. Move anything worth keeping into the other one's note first. If you can't tell whether it is still wanted, ask.

Columns: **To do** (nobody is on it), **Doing** (someone is on it right now), **Waiting** (someone outside has to act, never the user), **Done**. On top of those:

- `leftoff label <id> check`: built, and only needs a look or a yes. `idea`: nobody committed to it.
- `leftoff flag <id>`: the user or a requester called it important. Not for your own follow-ups.
- `leftoff due <id> <YYYY-MM-DD>`: a date they gave. Never invent one.
- `leftoff goal <id> "<goal>"`: files it under a goal.
- `leftoff autonomy <id> human`: keeps background agents off it (payments, customer data, a judgement call).

## Several agents at once

- Only touch tasks you worked on or checked. A task in Doing that you don't know is probably another chat's.
- Handing a task to a worker: move it to Doing and note who has it. Its "ready for review" is not Done; you review, then record.
- **If you are the worker,** started by another agent or a bot for one task: leave the board alone, don't run `leftoff did`, and report back.

## Before you stop

1. `leftoff did "<1-3 sentences, past tense>"`, once per project you worked on. Start with what changed and whether it is live, then what is half-done; PRs and branches last. Leave out how you worked. Running it again in the same session replaces the entry, so do it as you go.
2. Go over the tasks you touched: close or move what changed, leave nothing in Doing that nobody is on, and check that each open one says whose move it is.
3. Tell the user in one line what you recorded.

## Which project

`leftoff` records into the project of the folder you are in, and git worktrees record into their main project. **Working on one project from another folder?** Add `--project <folder name>` to every command, or it lands in the wrong place. No folder yet: `leftoff project "<name>"` links this session to a project by name, and `leftoff bind <folder>` gives it its folder later (`leftoff roots` says where projects live).

## Servers and passwords

- `leftoff ssh <name> '<command>'` reaches a saved server; address and key are handled. `leftoff server add <name> <user@host[:port]>` saves one.
- `leftoff secret run VAR=<name> -- <command>` uses a password without it entering the conversation. `leftoff secret get <name>` prints it; only when the value itself is needed. `leftoff secret set <name>` reads a new one from stdin or a hidden prompt. Never put a value on a command line.
