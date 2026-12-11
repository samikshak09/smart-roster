import { useState } from 'react'
import { monthDays, buildPlan, computeCoverage, suggestCover } from './logic/generateRoster'
import Explain from './Explain'

const TYPE_NAMES = {
  CS: 'Customer Support',
  ACC: 'Abandoned Cart Conversion',
  NDR: 'Non-Delivery Reports',
  RETENTION: 'Retention',
}
const KNOWN = Object.keys(TYPE_NAMES)
const typeName = (t) => TYPE_NAMES[t] ?? t
const typeShort = (t) => (t === 'RETENTION' ? 'RET' : t)
const typeKey = (t) => (KNOWN.includes(t) ? t : 'OTHER')

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const STATUS_LABEL = {
  working: 'Working', 'weekly-off': 'Weekly off', leave: 'On leave',
  'comp-off': 'Comp-off', holiday: 'Public holiday', available: 'Free',
}
const MINI = { 'weekly-off': 'WO', leave: 'L', 'comp-off': 'CO', holiday: 'H', available: '·' }
const WHY = {
  leave: 'is on leave',
  'weekly-off': 'has a weekly off',
  'comp-off': 'is on a comp-off',
  holiday: 'is on a public holiday',
  'load limit': 'is already at full workload',
}
const VIEWS = [
  ['company', 'Everyone', 'The whole team across all pods.'],
  ['pod', 'By pod', 'One pod and the people under its lead.'],
  ['brand', 'By brand', 'One brand: its people and whether each day is covered.'],
  ['process', 'By process', 'One kind of work (for example Customer Support) across all brands.'],
  ['employee', 'By person', "One person's working days, weekly offs, holidays and leaves."],
]
const CHOICES = [
  ['working', 'Working', 'A normal day. They work their assigned processes.'],
  ['weekly-off', 'Weekly off', 'Their regular day off for this week.'],
  ['leave', 'Leave', 'Approved leave. They cannot be scheduled.'],
  ['comp-off', 'Comp-off', 'A day off given for earlier extra work.'],
]
const GUIDE = [
  ['Pick a month and a view', 'Use the tabs to look at everyone, one pod, one brand, one process or one person.'],
  ['Read the calendar', 'Each row is a person. Each card shows which brand they cover that day. Grey means a day off.'],
  ['Fix problems', 'Red warnings mean a brand does not have enough people. Click any day to change it, or press Assign.'],
  ['Publish', 'Publishing locks in the roster. It is only allowed when there are no coverage gaps or rule warnings.'],
]

const fmt = (d) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)

export default function Roster({ data, setData, saved, setSaved }) {
  const { leaves, covers } = data
  const { month } = saved
  const [y, m] = month.split('-').map(Number)
  const days = monthDays(y, m)
  const offs = Object.fromEntries(data.employees.map((e) => [e.id, new Set(saved.offs[e.id] ?? [])]))
  const result = computeCoverage(data, days, offs)

  const [view, setView] = useState('company')
  const [pick, setPick] = useState('')
  const [mode, setMode] = useState('week')
  const [weekNo, setWeekNo] = useState(0)
  const [menu, setMenu] = useState(null)
  const [guide, setGuide] = useState(true)

  const brandName = (id) => data.brands.find((b) => b.id === id)?.name ?? 'Unknown brand'
  const empName = (id) => data.employees.find((e) => e.id === id)?.name ?? 'Someone'
  const procOf = (id) => data.processes.find((p) => p.id === id)
  const procLabel = (id) => {
    const p = procOf(id)
    return p ? `${brandName(p.brandId)} · ${typeName(p.type)}` : 'Unknown process'
  }

  const options = {
    company: [],
    pod: data.pods.map((p) => [p.id, `${p.name} pod (lead: ${p.leadId ? empName(p.leadId) : 'not set'})`]),
    brand: data.brands.map((b) => [b.id, b.name]),
    process: [...new Set(data.processes.map((p) => p.type))].map((t) => [t, typeName(t)]),
    employee: data.employees.map((e) => [e.id, e.name]),
  }
  const cur = options[view].some(([id]) => id === pick) ? pick : options[view][0]?.[0] ?? ''

  // Which people and processes are in the current view
  const peopleOf = (pids) =>
    data.employees.filter((e) => data.assignments.some((a) => a.employeeId === e.id && pids.has(a.processId)))
  let people, procIds
  if (view === 'company') {
    people = data.employees
    procIds = new Set(data.processes.map((p) => p.id))
  } else if (view === 'pod') {
    const brandIds = new Set(data.brands.filter((b) => b.podId === cur).map((b) => b.id))
    procIds = new Set(data.processes.filter((p) => brandIds.has(p.brandId)).map((p) => p.id))
    people = data.employees.filter((e) => e.podId === cur)
  } else if (view === 'brand') {
    procIds = new Set(data.processes.filter((p) => p.brandId === cur).map((p) => p.id))
    people = peopleOf(procIds)
  } else if (view === 'process') {
    procIds = new Set(data.processes.filter((p) => p.type === cur).map((p) => p.id))
    people = peopleOf(procIds)
  } else {
    people = data.employees.filter((e) => e.id === cur)
    procIds = new Set(data.assignments.filter((a) => a.employeeId === cur).map((a) => a.processId))
  }
  const gaps = result.gaps.filter((g) => procIds.has(g.processId))
  const inView = (x) => people.some((e) => e.id === (x.id ?? x.employeeId))

  // Rule warnings: one weekly off per full week, max 6 days in a row, workload limit
  const warnAll = []
  days.forEach((d, i) => {
    if (d.dow !== 1 || i + 6 >= days.length) return
    const week = days.slice(i, i + 7)
    data.employees.forEach((e) => {
      const n = week.filter((x) => offs[e.id].has(x.date)).length
      if (n !== 1) warnAll.push({ id: e.id, text: `${e.name} has ${n} weekly offs in the week starting ${fmt(d.date)} (it should be 1).` })
    })
  })
  data.employees.forEach((e) => {
    let run = 0
    days.forEach((d) => {
      const rest = offs[e.id].has(d.date) || leaves.some((l) => l.employeeId === e.id && l.date === d.date)
      run = rest ? 0 : run + 1
      if (run === 7) warnAll.push({ id: e.id, text: `${e.name} works more than 6 days in a row (reached ${fmt(d.date)}).` })
    })
  })
  result.overloads.forEach((o) =>
    warnAll.push({ id: o.employeeId, text: `${empName(o.employeeId)} is over their workload limit on ${fmt(o.date)} and cannot take ${procLabel(o.processId)}.` }))
  const warnings = warnAll.filter(inView)
  const misses = result.preferenceMisses.filter(inView)

  // Publishing checks the whole company, not just this view
  const version = [...JSON.stringify(result.roster)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)
  const blockers = result.gaps.length + warnAll.length
  const published = saved.published === version && blockers === 0

  const weeks = []
  days.forEach((d, i) => {
    if (i === 0 || d.dow === 1) weeks.push([])
    weeks[weeks.length - 1].push(d)
  })
  const wk = Math.min(weekNo, weeks.length - 1)
  const shown = mode === 'week' ? weeks[wk] : days
  const compact = mode === 'month'
  const holidayOn = (date) => data.holidays.find((h) => h.date === date)
  const cov = new Map(result.coverage.map((c) => [c.date + '|' + c.processId, c]))
  const gapsOn = (date) => gaps.filter((g) => g.date === date).length
  const leadIds = new Set(data.pods.map((p) => p.leadId))

  const monthStats = (e) => {
    const c = { working: 0, off: 0, leave: 0 }
    days.forEach((d) => {
      const s = result.roster[e.id][d.date].status
      if (s === 'working') c.working++
      else if (s === 'weekly-off') c.off++
      else if (s === 'leave' || s === 'comp-off') c.leave++
    })
    return c
  }

  // Group a person's work for one day by brand
  const groupsOf = (empId, cell) => {
    const map = new Map()
    cell.work.forEach((pid) => {
      const p = procOf(pid)
      if (!p) return
      const main = data.assignments.some((a) => a.employeeId === empId && a.processId === pid && a.role === 'primary')
      const g = map.get(p.brandId) ?? { brandId: p.brandId, types: [], backup: true }
      g.types.push(p.type)
      if (main) g.backup = false
      map.set(p.brandId, g)
    })
    return [...map.values()]
  }

  function setDay(empId, date, status) {
    const rest = (saved.offs[empId] ?? []).filter((d) => d !== date)
    setSaved({ ...saved, offs: { ...saved.offs, [empId]: status === 'weekly-off' ? [...rest, date] : rest } })
    const others = leaves.filter((l) => !(l.employeeId === empId && l.date === date))
    setData({
      ...data,
      leaves: status === 'leave' || status === 'comp-off' ? [...others, { employeeId: empId, date, type: status }] : others,
    })
    setMenu(null)
  }

  function renderCell(e, d) {
    const cell = result.roster[e.id][d.date]
    const gs = groupsOf(e.id, cell)
    const detail = cell.status === 'working'
      ? gs.map((g) => `${brandName(g.brandId)} (${g.types.map(typeName).join(', ')})${g.backup ? ' as backup' : ''}`).join('; ')
      : STATUS_LABEL[cell.status]
    const tip = `${e.name}, ${fmt(d.date)}: ${detail}. Click to change.`
    const open = () => setMenu({ empId: e.id, date: d.date })
    if (compact) {
      const code = cell.status === 'working' ? (gs.every((g) => g.backup) ? 'B' : 'W') : MINI[cell.status]
      return <button className={`mini ${cell.status}`} title={tip} onClick={open}>{code}</button>
    }
    return (
      <button className={`cell ${cell.status}`} title={tip} onClick={open}>
        {cell.status === 'working' ? (
          <>
            {gs.slice(0, 2).map((g) => (
              <span key={g.brandId} className={`shift t-${typeKey(g.types[0])}`}>
                <span className="chips">
                  {g.types.map((t) => <i key={t} className={`chip c-${typeKey(t)}`}>{typeShort(t)}</i>)}
                </span>
                <b>{brandName(g.brandId)}</b>
                <small>{g.backup ? 'Backup cover' : 'Main role'}</small>
              </span>
            ))}
            {gs.length > 2 && <span className="more">+{gs.length - 2} more</span>}
          </>
        ) : (
          <span className="state">{STATUS_LABEL[cell.status]}</span>
        )}
      </button>
    )
  }

  const menuCell = menu && result.roster[menu.empId]?.[menu.date]
  const menuNow = menuCell && (['weekly-off', 'leave', 'comp-off'].includes(menuCell.status) ? menuCell.status : 'working')
  const outsideView = blockers - gaps.length - warnings.length
  const showCoverage = ['pod', 'brand', 'process'].includes(view)
  const procRows = [...procIds].filter((id) => procOf(id))
    .sort((a, b) => procLabel(a).localeCompare(procLabel(b)))

  return (
    <div className="roster">
      <div className="page-head">
        <div>
          <p className="crumb">Schedule</p>
          <h1>Monthly roster</h1>
          <p className="sub">See who is working, who is off, and whether every brand has enough people each day.</p>
        </div>
        <div className="actions">
          <button className="btn ghost" onClick={() => setGuide(!guide)}>{guide ? 'Hide guide' : 'How does this work?'}</button>
          <button className="btn ghost" title="Re-plans every weekly off automatically. This replaces weekly offs you changed by hand."
            onClick={() => setSaved(buildPlan(data, month))}>Auto-plan weekly offs</button>
          <button className="btn primary" disabled={blockers > 0 || published}
            title="Locks in this roster. Only possible when nothing needs attention."
            onClick={() => setSaved({ ...saved, published: version })}>
            {published ? 'Published ✓' : 'Publish roster'}{blockers > 0 && ` (${blockers} to fix)`}
          </button>
        </div>
      </div>

      {guide && (
        <section className="guide">
          {GUIDE.map(([title, text], i) => (
            <div key={title}><span>{i + 1}</span><b>{title}</b><p>{text}</p></div>
          ))}
        </section>
      )}

      <section className="stats">
        <div><b>{people.length}</b><span>People shown</span><small>Team members in this view</small></div>
        <div><b>{procIds.size}</b><span>Processes tracked</span><small>Kinds of work that need cover</small></div>
        <button className={gaps.length ? 'bad' : 'good'} onClick={() => document.getElementById('issues')?.scrollIntoView({ behavior: 'smooth' })}>
          <b>{gaps.length}</b><span>Coverage gaps</span><small>Days a process lacks enough people</small>
        </button>
        <button className={warnings.length ? 'warn' : 'good'} onClick={() => document.getElementById('issues')?.scrollIntoView({ behavior: 'smooth' })}>
          <b>{warnings.length}</b><span>Rule warnings</span><small>Weekly-off or workload rules broken</small>
        </button>
      </section>

      <section className="card toolbar">
        <div className="tool-row">
          <label className="field">Month
            <input type="month" value={month} onChange={(e) => {
              if (!e.target.value) return
              setWeekNo(0)
              setSaved(buildPlan(data, e.target.value))
            }} />
          </label>
          <div className="seg" role="tablist" aria-label="Choose a view">
            {VIEWS.map(([id, label, help]) => (
              <button key={id} className={view === id ? 'on' : ''} title={help}
                onClick={() => { setView(id); setPick('') }}>{label}</button>
            ))}
          </div>
          {view !== 'company' && (
            <select aria-label="Choose which one to show" value={cur} onChange={(e) => setPick(e.target.value)}>
              {options[view].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          )}
          <div className="seg right" aria-label="Calendar size">
            <button className={mode === 'week' ? 'on' : ''} title="Big readable cards, one week at a time" onClick={() => setMode('week')}>Week</button>
            <button className={mode === 'month' ? 'on' : ''} title="Compact view of the whole month" onClick={() => setMode('month')}>Whole month</button>
          </div>
        </div>
        <p className="help">{VIEWS.find((v) => v[0] === view)[2]} Click any day on the calendar to change it.</p>
      </section>

      <section className="card">
        {mode === 'week' && (
          <div className="weeknav">
            <button className="btn ghost small" disabled={wk === 0} onClick={() => setWeekNo(wk - 1)}>‹ Previous week</button>
            <b>{fmt(shown[0].date)} to {fmt(shown[shown.length - 1].date)}</b>
            <button className="btn ghost small" disabled={wk >= weeks.length - 1} onClick={() => setWeekNo(wk + 1)}>Next week ›</button>
          </div>
        )}
        <div className="scroll">
          <table className={`grid ${compact ? 'compact' : ''}`}>
            <thead>
              <tr>
                <th className="namecol">Team member <small>{people.length} people</small></th>
                {shown.map((d) => {
                  const g = gapsOn(d.date)
                  const h = holidayOn(d.date)
                  return (
                    <th key={d.date} className={`dayh ${d.dow === 0 || d.dow === 6 ? 'wkend' : ''}`}>
                      <span>{compact ? DAY[d.dow][0] : DAY[d.dow]}</span>
                      <b>{Number(d.date.slice(8))}</b>
                      {h && !compact && <em>{h.name}</em>}
                      {compact
                        ? (g > 0 && <span className="dot" title={`${g} gap(s)`} />)
                        : <small className={g ? 'bad' : 'ok'}>{g ? `${g} gap${g > 1 ? 's' : ''}` : 'All covered'}</small>}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {people.map((e) => {
                const c = monthStats(e)
                const color = hue(e.name)
                return (
                  <tr key={e.id}>
                    <th className="namecol">
                      <span className="person">
                        <span className="avatar" style={{ background: `hsl(${color} 80% 92%)`, color: `hsl(${color} 55% 32%)` }}>
                          {e.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span>
                          <b>{e.name}{leadIds.has(e.id) && <i className="lead">Pod lead</i>}</b>
                          <small>{data.pods.find((p) => p.id === e.podId)?.name ?? 'No pod'} pod</small>
                          {!compact && <small>{c.working} days worked · {c.off} off{c.leave ? ` · ${c.leave} leave` : ''}</small>}
                        </span>
                      </span>
                    </th>
                    {shown.map((d) => <td key={d.date}>{renderCell(e, d)}</td>)}
                  </tr>
                )
              })}
              {!people.length && <tr><td colSpan={shown.length + 1} className="empty">Nobody is assigned here yet. Add people under Team &amp; rules.</td></tr>}
            </tbody>
            <tfoot>
              <tr>
                <th className="namecol">Daily summary</th>
                {shown.map((d) => {
                  const st = (s) => people.filter((e) => result.roster[e.id][d.date].status === s).length
                  const away = people.filter((e) => ['weekly-off', 'leave', 'comp-off'].includes(result.roster[e.id][d.date].status)).length
                  return <td key={d.date}>{compact ? st('working') : <>{st('working')} working<br />{away} away</>}</td>
                })}
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="legend">
          {compact ? (
            <>
              {[['working', 'W', 'Working'], ['working', 'B', 'Backup cover'], ['weekly-off', 'WO', 'Weekly off'],
                ['leave', 'L', 'Leave'], ['comp-off', 'CO', 'Comp-off'], ['holiday', 'H', 'Public holiday'], ['available', '·', 'Free']]
                .map(([s, code, label]) => <span key={label}><i className={`mini ${s}`}>{code}</i>{label}</span>)}
              <span><i className="dot" />Day with a coverage gap</span>
            </>
          ) : (
            <>
              {KNOWN.map((t) => <span key={t}><i className={`chip c-${t}`}>{typeShort(t)}</i>{typeName(t)}</span>)}
              <span><i className="swatch weekly-off" />Weekly off</span>
              <span><i className="swatch leave" />Leave</span>
              <span><i className="swatch comp-off" />Comp-off</span>
              <span><i className="swatch holiday" />Public holiday</span>
            </>
          )}
        </div>
      </section>

      {showCoverage && (
        <section className="card">
          <h2>Daily coverage by process</h2>
          <p className="help">Shows how many people are working compared with how many are needed. Green = enough, amber = covered using a backup, red = not enough, dash = process is closed that day.</p>
          <div className="scroll">
            <table className="grid cover">
              <thead>
                <tr>
                  <th className="namecol">Brand and process</th>
                  {shown.map((d) => <th key={d.date} className="dayh"><span>{DAY[d.dow].slice(0, compact ? 1 : 3)}</span><b>{Number(d.date.slice(8))}</b></th>)}
                </tr>
              </thead>
              <tbody>
                {procRows.map((pid) => (
                  <tr key={pid}>
                    <th className="namecol"><b>{brandName(procOf(pid).brandId)}</b><small>{typeName(procOf(pid).type)}</small></th>
                    {shown.map((d) => {
                      const c = cov.get(d.date + '|' + pid)
                      if (!c) return <td key={d.date}><span className="pill closed">–</span></td>
                      const short = c.assigned.length < c.required
                      return (
                        <td key={d.date}>
                          <span className={`pill ${short ? 'bad' : c.usedBackup ? 'backup' : 'ok'}`}
                            title={`${c.assigned.map(empName).join(', ') || 'Nobody'} (needs ${c.required})`}>
                            {c.assigned.length}/{c.required}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card" id="issues">
        <h2>Needs your attention</h2>
        {!gaps.length && !warnings.length && (
          <p className="allclear">All clear in this view. Every process has enough people on every working day.</p>
        )}
        {gaps.map((g) => {
          const helpers = suggestCover(data, result, g)
          return (
            <article className="issue" key={g.date + g.processId}>
              <h3>{procLabel(g.processId)} on {fmt(g.date)}</h3>
              <p>Needs <b>{g.required}</b> {g.required === 1 ? 'person' : 'people'} but only <b>{g.assigned.length}</b> {g.assigned.length === 1 ? 'is' : 'are'} available.</p>
              <p className="why">
                {g.reasons.length
                  ? g.reasons.map((r) => `${empName(r.employeeId)} ${WHY[r.reason] ?? r.reason}`).join(' · ')
                  : 'Nobody is assigned to this process yet. Add people under Team & rules → Who works on what.'}
              </p>
              <div className="fix">
                <span>{helpers.length ? 'Who could cover?' : 'Nobody is free. Try moving a weekly off or leave.'}</span>
                {helpers.map((e) => (
                  <button key={e.id} className="btn primary small" title={`Ask ${e.name} to cover this on ${fmt(g.date)}`}
                    onClick={() => setData({ ...data, covers: [...covers, { employeeId: e.id, processId: g.processId, date: g.date }] })}>
                    Assign {e.name}
                  </button>
                ))}
              </div>
              <Explain facts={`${g.date}, ${procLabel(g.processId)}: ${g.assigned.length} of ${g.required} staff. Unavailable: ${g.reasons.map((r) => `${empName(r.employeeId)} (${r.reason})`).join(', ')}. Free to cover: ${helpers.map((e) => e.name).join(', ') || 'nobody'}`} />
            </article>
          )
        })}
        {warnings.map((w, i) => (
          <article className="issue warn" key={i}><h3>Rule warning</h3><p>{w.text}</p></article>
        ))}
        {outsideView > 0 && <p className="help">{outsideView} more issue{outsideView > 1 ? 's are' : ' is'} outside this view. Switch to “Everyone” to see all.</p>}
        <details>
          <summary>{misses.length} weekly offs are not on the person's preferred day (this does not block publishing)</summary>
          <ul className="plain">
            {misses.map((p) => <li key={p.employeeId + p.date}>{empName(p.employeeId)}: weekly off on {fmt(p.date)}</li>)}
          </ul>
        </details>
        <p className="help">
          {published ? 'This roster is published.' : blockers
            ? `Publishing is blocked until the ${blockers} company-wide issue${blockers > 1 ? 's are' : ' is'} fixed.`
            : saved.published ? 'The roster changed after it was published. Publish again to confirm.' : 'Nothing is blocking publishing.'}
        </p>
      </section>

      {menu && (
        <div className="overlay" onClick={() => setMenu(null)}>
          <div className="dialog" role="dialog" aria-label="Change this day" onClick={(e) => e.stopPropagation()}>
            <h3>{empName(menu.empId)} · {fmt(menu.date)}</h3>
            <p className="help">Currently: {STATUS_LABEL[menuCell.status]}. Choose what this day should be. Problems will show up straight away.</p>
            {CHOICES.map(([id, title, text]) => (
              <button key={id} className={`choice ${menuNow === id ? 'on' : ''}`} onClick={() => setDay(menu.empId, menu.date, id)}>
                <b>{title}</b><span>{text}</span>
              </button>
            ))}
            <button className="btn ghost" onClick={() => setMenu(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}