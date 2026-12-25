import { useState } from 'react'
import { Flag } from 'lucide-react'
import { byTurn, dueLabel, minutesLabel, todayYmd, turnOf, type Thread } from '@shared/threads'
import type { ProjectView } from '../lib/view'

const FEW = 5

// The top of the window, across every project: what waits for the user, each as the one plain line that says what to do,
// then whatever else is late or due this week, so a deadline never hides inside a collapsed card.
export function Today({ views, onPick }: { views: ProjectView[]; onPick: (id: string) => void }) {
  const today = todayYmd()
  const week = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  const all = views.flatMap((v) => v.tasks.map((t) => ({ t, v })))
  const yours = all.filter((x) => turnOf(x.t)?.who === 'you').sort((a, b) => byTurn(a.t, b.t))
  const dated = all
    .filter((x) => !yours.includes(x) && x.t.due && x.t.due <= week && x.t.kind !== 'idea')
    .sort((a, b) => a.t.due!.localeCompare(b.t.due!))
  const when = (t: Thread): string => (t.due && t.due <= week ? dueLabel(t.due, today) : minutesLabel(t.turn?.minutes))
  return (
    <>
      <Strip title={`Your move · ${yours.length}`} items={yours} line={(t) => t.turn!.say} when={when} today={today} few={FEW} onPick={onPick} />
      <Strip title="This week" items={dated} line={(t) => t.title} when={when} today={today} few={8} onPick={onPick} />
    </>
  )
}

function Strip({
  title,
  items,
  line,
  when,
  today,
  few,
  onPick
}: {
  title: string
  items: { t: Thread; v: ProjectView }[]
  line: (t: Thread) => string
  when: (t: Thread) => string
  today: string
  few: number
  onPick: (id: string) => void
}) {
  const [all, setAll] = useState(false)
  if (!items.length) return null
  const late = items.filter((x) => x.t.due && x.t.due < today).length

  return (
    <section className="today">
      <div className="today-head">
        <span>{title}</span>
        {late > 0 && <span className="today-late">{late} late</span>}
      </div>
      <ul>
        {items.slice(0, all ? undefined : few).map(({ t, v }) => (
          <li key={`${v.id}:${t.id}`} onClick={() => onPick(v.id)} title={[t.title, t.note].filter(Boolean).join('\n\n')}>
            <span className={`today-when ${t.due && t.due < today ? 'late' : ''}`}>{when(t)}</span>
            <span className="today-title">
              {t.priority === 'high' && <Flag size={11} className="task-flag" />}
              {line(t)}
            </span>
            <span className="today-project">{v.name}</span>
          </li>
        ))}
      </ul>
      {items.length > few && (
        <button className="link today-more" onClick={() => setAll(!all)}>
          {all ? 'Show less' : `${items.length - few} more`}
        </button>
      )}
    </section>
  )
}
