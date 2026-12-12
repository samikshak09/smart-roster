import { useState } from 'react'
import { buildPlan, computeCoverage, suggestCover } from './logic/generateRoster'
import { Dropdown, fmt, typeName, TYPE_NAMES } from './shared'
import Explain from './Explain'

const KNOWN = Object.keys(TYPE_NAMES)
const typeShort = (t) => (t === 'RETENTION' ? 'RET' : t)
const typeKey = (t) => (KNOWN.includes(t) ? t : 'OTHER')

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const STATUS_LABEL = {
  working: 'Working', 'weekly-off': 'Weekly off', leave: 'On leave', 'comp-off': 'Comp-off',
  holiday: 'Public holiday', available: 'Free', 'half-day': 'Half-day leave',
}
const MINI = { 'weekly-off': 'WO', leave: 'L', 'comp-off': 'CO', holiday: 'H', available: '·' }
const WHY = {
  leave: 'is on leave',
  'weekly-off': 'has a weekly off',
  'comp-off': 'is on a comp-off',
  holiday: 'is on a public holiday',
  'load limit': 'is already at full workload',
  'shift clash': 'works a different shift that day',
}
const VIEWS = [
  ['company', 'Everyone', 'The whole team across all pods.'],
  ['pod', 'By pod', 'One pod: the people working under one pod lead.'],
  ['brand', 'By brand', 'One brand: who works on it and whether every day is covered.'],
  ['process', 'By process', 'One kind of work (for example Customer Support) across all brands.'],
  ['employee', 'By person', "One person's working days, weekly offs, holidays and leaves."],
]
const CHOICES = [
  ['working', 'Working', 'A normal working day.'],
  ['half-day', 'Half-day leave', 'Works only about half the day. Counts as part cover.'],
  ['weekly-off', 'Weekly off', 'Their regular day off for this week.'],
  ['leave', 'Full-day leave', 'Approved leave. They cannot be scheduled.'],
  ['comp-off', 'Comp-off', 'A day off given for earlier extra work.'],
]
const LEAVE_TYPES = [['leave', 'Full-day leave'], ['half-day', 'Half-day leave'], ['comp-off', 'Comp-off']]
const STEPS = [
  ['Choose a month and a view', 'See everyone, or narrow it down to one pod, brand, process or person.'],
  ['Read the calendar', 'Each row is a person. Each card shows the brand and work they cover that day, plus their hours.'],
  ['Fix anything in red', 'A red “Needs cover” card means a brand is short of people. Click it to see why and who can help.'],
  ['Publish', 'Publishing locks the roster. It only works when no brand is short and no rule is broken.'],
]

const fmtShort = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)
const hrs = (n) => `${Math.round(n * 10) / 10}h`

function Item({ title, text, onClick }) {
  return (
    <button className="dd-item" onClick={onClick}>
      <b>{title}</b>
      <small>{text}</small>
    </button>
  )
}

export default function Roster({ data, setData, saved, setSaved, info, go, notify }) {
  const { leaves, covers } = data
  const { month } = saved
  const { days, offs, result, warnAll, version, blockers, published, brandName, empName, procOf, procLabel } = info

  const [view, setView] = useState('company')
  const [pick, setPick] = useState('')
  const [mode, setMode] = useState('week')
  const [weekNo, setWeekNo] = useState(0)
  const [menu, setMenu] = useState(null)
  const [gapView, setGapView] = useState(null)
  const [timeOff, setTimeOff] = useState(false)
  const [form, setForm] = useState({ employeeId: data.employees[0]?.id ?? '', date: `${month}-01`, type: 'leave' })
  const [search, setSearch] = useState('')
  const [podFilter, setPodFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [built, setBuilt] = useState(false)

  const options = {
    company: [],
    pod: data.pods.map((p) => [p.id, `${p.name} pod (lead: ${p.leadId ? empName(p.leadId) : 'not set'})`]),
    brand: data.brands.map((b) => [b.id, b.name]),
    process: [...new Set(data.processes.map((p) => p.type))].map((t) => [t, typeName(t)]),
    employee: data.employees.map((e) => [e.id, e.name]),
  }
  const cur = options[view].some(([id]) => id === pick) ? pick : options[view][0]?.[0] ?? ''

  // Which people and processes belong to the chosen view
  const peopleOf = (pids) =>
    data.employees.filter((e) => data.assignments.some((a) => a.employeeId === e.id && pids.has(a.processId)))
  let scope, procIds
  if (view === 'company') {
    scope = data.employees
    procIds = new Set(data.processes.map((p) => p.id))
  } else if (view === 'pod') {
    const brandIds = new Set(data.brands.filter((b) => b.podId === cur).map((b) => b.id))
    procIds = new Set(data.processes.filter((p) => brandIds.has(p.brandId)).map((p) => p.id))
    scope = data.employees.filter((e) => e.podId === cur)
  } else if (view === 'brand') {
    procIds = new Set(data.processes.filter((p) => p.brandId === cur).map((p) => p.id))
    scope = peopleOf(procIds)
  } else if (view === 'process') {
    procIds = new Set(data.processes.filter((p) => p.type === cur).map((p) => p.id))
    scope = peopleOf(procIds)
  } else {
    scope = data.employees.filter((e) => e.id === cur)
    procIds = new Set(data.assignments.filter((a) => a.employeeId === cur).map((a) => a.processId))
  }
  const gaps = result.gaps.filter((g) => procIds.has(g.processId))

  const weeks = []
  days.forEach((d, i) => {
    if (i === 0 || d.dow === 1) weeks.push([])
    weeks[weeks.length - 1].push(d)
  })
  const wk = Math.min(weekNo, weeks.length - 1)
  const shown = mode === 'week' ? weeks[wk] : days
  const compact = mode === 'month'

  // Filters and search
  const involved = new Set([...warnAll.map((w) => w.id), ...gaps.flatMap((g) => g.reasons.map((r) => r.employeeId))])
  const isAway = (e) => shown.some((d) => {
    const c = result.roster[e.id][d.date]
    return c.half || c.status === 'leave' || c.status === 'comp-off'
  })
  const people = scope
    .filter((e) => !podFilter || e.podId === podFilter)
    .filter((e) => !search || e.name.toLowerCase().includes(search.toLowerCase()))
    .filter((e) => statusFilter === 'all' || (statusFilter === 'issues' ? involved.has(e.id) : isAway(e)))
  const filterCount = (podFilter ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0)
  const inView = (x) => people.some((e) => e.id === (x.id ?? x.employeeId))
  const warnings = warnAll.filter(inView)
  const misses = result.preferenceMisses.filter(inView)
  const outsideView = blockers - gaps.length - warnings.length

  const holidayOn = (date) => data.holidays.find((h) => h.date === date)
  const cov = new Map(result.coverage.map((c) => [c.date + '|' + c.processId, c]))
  const gapsOn = (date) => gaps.filter((g) => g.date === date).length
  const leadIds = new Set(data.pods.map((p) => p.leadId))
  const monthLeaves = leaves.filter((l) => l.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date))

  // Hours worked: a full day is the person's hours per day, a half day is half of that
  const hoursOn = (e, d) => {
    const cell = result.roster[e.id][d.date]
    return cell.status === 'working' ? (e.hoursPerDay ?? 8) * (cell.half ? 0.5 : 1) : 0
  }
  const hoursIn = (e, list) => list.reduce((sum, d) => sum + hoursOn(e, d), 0)
  const totalHours = people.reduce((sum, e) => sum + hoursIn(e, shown), 0)
  const daysOff = (e) => shown.filter((d) => ['weekly-off', 'leave', 'comp-off'].includes(result.roster[e.id][d.date].status)).length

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
      leaves: ['leave', 'comp-off', 'half-day'].includes(status) ? [...others, { employeeId: empId, date, type: status }] : others,
    })
    setMenu(null)
    if (['leave', 'comp-off', 'half-day'].includes(status)) {
      notify(`${empName(empId)}: ${LEAVE_TYPES.find((t) => t[0] === status)[1].toLowerCase()} added for ${fmt(date)}.`)
    }
  }

  // Re-plan the weekly offs and show a clear confirmation
  function buildRoster() {
    setSaved(buildPlan(data, month))
    notify(`Roster for ${month} was built. Weekly offs were re-planned for all ${data.employees.length} people.`)
    setBuilt(true)
    setTimeout(() => setBuilt(false), 2500)
  }

  function assignCover(g, e) {
    notify(`${e.name} will cover ${procLabel(g.processId)} on ${fmt(g.date)}.`)
    setData({ ...data, covers: [...covers, { employeeId: e.id, processId: g.processId, date: g.date }] })
  }

  // Auto: give every gap the best free person, one by one
  function coverAllGaps() {
    let cv = [...covers]
    for (let i = 0; i < 30; i++) {
      const d2 = { ...data, covers: cv }
      const res = computeCoverage(d2, days, offs)
      let next = null
      for (const g of res.gaps) {
        const helper = suggestCover(d2, res, g)[0]
        if (helper) { next = { employeeId: helper.id, processId: g.processId, date: g.date }; break }
      }
      if (!next) break
      cv = [...cv, next]
    }
    if (cv.length > covers.length) notify(`Suggested cover assigned to ${cv.length - covers.length} gap(s).`)
    setData({ ...data, covers: cv })
  }

  function exportCsv() {
    const head = ['Name', 'Pod', ...days.map((d) => d.date), 'Hours worked']
    const rows = people.map((e) => [
      e.name,
      data.pods.find((p) => p.id === e.podId)?.name ?? '',
      ...days.map((d) => {
        const c = result.roster[e.id][d.date]
        return c.half ? 'Half day' : STATUS_LABEL[c.status]
      }),
      hoursIn(e, days),
    ])
    const csv = [head, ...rows].map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `roster-${month}.csv`
    a.click()
  }

  const goIssues = () => document.getElementById('issues')?.scrollIntoView({ behavior: 'smooth' })
  const moveWeek = (n) => setWeekNo(Math.max(0, Math.min(weeks.length - 1, wk + n)))

  function renderCell(e, d) {
    const cell = result.roster[e.id][d.date]
    const gs = groupsOf(e.id, cell)
    const h = hoursOn(e, d)
    const detail = cell.status === 'working'
      ? `${gs.map((g) => `${brandName(g.brandId)} (${g.types.map(typeName).join(', ')})${g.backup ? ' as backup' : ''}`).join('; ')}. ${hrs(h)}${cell.half ? ', half day' : ''}`
      : cell.half ? 'Half-day leave, no work assigned' : STATUS_LABEL[cell.status]
    const tip = `${e.name}, ${fmt(d.date)}: ${detail}. Click to change.`
    const open = () => setMenu({ empId: e.id, date: d.date })
    if (compact) {
      const code = cell.half ? '½' : cell.status === 'working' ? (gs.every((g) => g.backup) ? 'B' : 'W') : MINI[cell.status]
      return <button className={`mini ${cell.half ? 'half' : cell.status}`} title={tip} onClick={open}>{code}</button>
    }
    return (
      <button className={`cell ${cell.status} ${cell.half ? 'half' : ''}`} title={tip} onClick={open}>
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
            <span className="hrs">{hrs(h)}{cell.half ? ' · half day' : ''}</span>
          </>
        ) : (
          <span className="state">{cell.half ? 'Half-day leave' : STATUS_LABEL[cell.status]}</span>
        )}
      </button>
    )
  }

  // One problem card, used in the list below and in the pop-up
  function renderGap(g) {
    const helpers = suggestCover(data, result, g)
    return (
      <article className="issue" key={g.date + g.processId}>
        <h3>{procLabel(g.processId)} on {fmt(g.date)}</h3>
        <p>Needs <b>{g.required}</b> {g.required === 1 ? 'person' : 'people'} but only <b>{g.assigned.length}</b> {g.assigned.length === 1 ? 'is' : 'are'} available.</p>
        <p className="why">
          {g.reasons.length
            ? g.reasons.map((r) => `${empName(r.employeeId)} ${WHY[r.reason] ?? r.reason}`).join(' · ')
            : 'Nobody is assigned to this process yet. Add people under Who Works on What.'}
        </p>
        <div className="fix">
          <span>{helpers.length ? 'Who could cover?' : 'Nobody is free. Try moving a weekly off or leave.'}</span>
          {helpers.map((e) => (
            <button key={e.id} className="btn primary small" title={`Ask ${e.name} to cover this on ${fmt(g.date)}`}
              onClick={() => assignCover(g, e)}>
              Assign {e.name}
            </button>
          ))}
        </div>
        <Explain facts={`${g.date}, ${procLabel(g.processId)}: ${g.assigned.length} of ${g.required} staff. Unavailable: ${g.reasons.map((r) => `${empName(r.employeeId)} (${r.reason})`).join(', ')}. Free to cover: ${helpers.map((e) => e.name).join(', ') || 'nobody'}`} />
      </article>
    )
  }

  const menuCell = menu && result.roster[menu.empId]?.[menu.date]
  const menuNow = menuCell && (menuCell.half ? 'half-day'
    : ['weekly-off', 'leave', 'comp-off'].includes(menuCell.status) ? menuCell.status : 'working')
  const openGap = gapView && result.gaps.find((g) => g.date === gapView.date && g.processId === gapView.processId)
  const showCoverage = ['pod', 'brand', 'process'].includes(view)
  const procRows = [...procIds].filter((id) => procOf(id)).sort((a, b) => procLabel(a).localeCompare(procLabel(b)))

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="crumb">Roster <span>›</span> <b>Monthly Schedule</b></p>
          <h1>Monthly Schedule</h1>
        </div>
        <div className="actions">
          <Dropdown btnClass="btn k-sky" label="Filters" badge={filterCount} keepOpen>
            <div className="panel">
              <p className="panel-title">Narrow down who you see</p>
              <label className="field">Pod
                <select value={podFilter} onChange={(e) => setPodFilter(e.target.value)}>
                  <option value="">All pods</option>
                  {data.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label className="field">Show people
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">Everyone</option>
                  <option value="issues">Only people linked to a problem</option>
                  <option value="away">Only people on leave or half-day this period</option>
                </select>
              </label>
              <button className="btn small" onClick={() => { setPodFilter(''); setStatusFilter('all'); setSearch('') }}>Clear filters</button>
            </div>
          </Dropdown>
          <button className="btn k-amber" title="See, add or remove leaves, half-days and comp-offs for this month" onClick={() => setTimeOff(true)}>
            Time off <i className="badge">{monthLeaves.length}</i>
          </button>
          <Dropdown btnClass="btn k-teal" label="✨ Auto">
            <Item title="Assign suggested cover" text="Fills every gap with the best free person." onClick={coverAllGaps} />
            <Item title="Re-plan weekly offs" text="Gives each person one day off a week, keeping brands covered."
              onClick={buildRoster} />
          </Dropdown>
          <button className="btn accent" disabled={blockers > 0 || published}
            title="Locks in this roster. Only possible when nothing needs attention."
            onClick={() => { setSaved({ ...saved, published: version }); notify(`Roster for ${month} was published.`) }}>
            {published ? 'Published ✓' : blockers ? `Publish (${blockers} to fix)` : 'Publish roster'}
          </button>
        </div>
      </div>

      <section className="intro">
        <div>
          <h2>Welcome to Smart Roster</h2>
          <p>
            This is a planning tool for an operations team that looks after several client brands. Every brand needs
            a minimum number of people on certain days. This page builds the monthly roster, shows who is working,
            off or on leave, and warns you when a brand would be left without cover.
          </p>
        </div>
        <ol className="steps">
          {STEPS.map(([title, text]) => (
            <li key={title}><b>{title}</b><span>{text}</span></li>
          ))}
        </ol>
      </section>

      <section className="card">
        <div className="tool-row">
          <div className="range">
            <button aria-label="Previous week" disabled={compact || wk === 0} onClick={() => moveWeek(-1)}>‹</button>
            <b>{compact ? new Date(month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
              : `${fmtShort(shown[0].date)} – ${fmtShort(shown[shown.length - 1].date)}`}</b>
            <button aria-label="Next week" disabled={compact || wk >= weeks.length - 1} onClick={() => moveWeek(1)}>›</button>
          </div>
          <label className="inline" title="Change the month. This re-plans the weekly offs.">Month
            <input type="month" value={month} onChange={(e) => {
              if (!e.target.value) return
              setWeekNo(0)
              setSaved(buildPlan(data, e.target.value))
            }} />
          </label>
          <input className="search" type="search" placeholder="Search people" aria-label="Search people" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="spacer" />
          <Dropdown btnClass="btn k-violet" label="View options" align="right">
            <Item title="Week view" text="Large readable cards, one week at a time." onClick={() => setMode('week')} />
            <Item title="Whole month view" text="A compact grid of the entire month." onClick={() => setMode('month')} />
          </Dropdown>
          <Dropdown btnClass="btn k-slate" label="Actions" align="right">
            <Item title="Download as CSV" text="Opens in Excel or Google Sheets." onClick={exportCsv} />
            <Item title="Print" text="Prints the roster as shown." onClick={() => window.print()} />
          </Dropdown>
          <Dropdown btnClass="btn k-green" label="Add" align="right">
            <Item title="Time off" text="Record a leave, half-day or comp-off." onClick={() => setTimeOff(true)} />
            <Item title="Person" text="Add a new team member." onClick={() => go('employees')} />
            <Item title="Brand" text="Add a new client brand." onClick={() => go('brands')} />
            <Item title="Work rule" text="Add a process and its coverage rules." onClick={() => go('processes')} />
            <Item title="Public holiday" text="Add a holiday date." onClick={() => go('holidays')} />
          </Dropdown>
          <button className="btn dark" title="Re-plans every weekly off automatically. This replaces weekly offs you changed by hand."
            onClick={buildRoster}>{built ? 'Roster built ✓' : 'Build Roster'}</button>
        </div>

        <div className="tool-row views">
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
        </div>
        <p className="help">
          {VIEWS.find((v) => v[0] === view)[2]} Click any day on the calendar to change it. Hover over a card for details.
          {filterCount > 0 && ' Filters are on.'}
        </p>

        <div className="scroll">
          <table className={`grid ${compact ? 'compact' : ''}`}>
            <thead>
              <tr>
                <th className="namecol">Team member <small>{people.length} shown</small></th>
                {shown.map((d) => {
                  const g = gapsOn(d.date)
                  const hol = holidayOn(d.date)
                  return (
                    <th key={d.date} className={`dayh ${d.dow === 0 || d.dow === 6 ? 'wkend' : ''}`}>
                      <span>{compact ? DAY[d.dow][0] : DAY[d.dow]}</span>
                      <b>{Number(d.date.slice(8))}</b>
                      {hol && !compact && <em>{hol.name}</em>}
                      {compact
                        ? (g > 0 && <span className="dot" title={`${g} gap(s)`} />)
                        : <small className={g ? 'bad' : 'ok'}>{g ? `${g} gap${g > 1 ? 's' : ''}` : 'All covered'}</small>}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              <tr className="open-row">
                <th className="namecol" title="Work that nobody is free to do. Click a red card to fix it.">
                  <span className="person">
                    <span className="avatar nc">!</span>
                    <span><b>Needs cover</b><small>Work nobody is free to do</small></span>
                  </span>
                </th>
                {shown.map((d) => {
                  const list = gaps.filter((g) => g.date === d.date)
                  return (
                    <td key={d.date}>
                      {compact
                        ? (list.length > 0 && <button className="mini gapbtn" title={`${list.length} gap(s). Click to fix`} onClick={() => setGapView(list[0])}>{list.length}</button>)
                        : list.slice(0, 3).map((g) => (
                          <button key={g.processId} className="open-card" title="Click to see why and who can help" onClick={() => setGapView(g)}>
                            <b>{brandName(procOf(g.processId).brandId)}</b>
                            <small>{typeShort(procOf(g.processId).type)} · needs {g.required - g.assigned.length}</small>
                          </button>
                        ))}
                    </td>
                  )
                })}
              </tr>
              <tr className="sect">
                <th className="namecol">
                  Team members <span>({people.length})</span>
                  <button className="btn accent small" onClick={() => go('employees')}>+ Add person</button>
                </th>
                <td colSpan={shown.length} />
              </tr>
              {people.map((e) => {
                const color = hue(e.name)
                return (
                  <tr key={e.id}>
                    <th className="namecol">
                      <span className="person">
                        <span className="avatar" style={{ background: `hsl(${color} 70% 92%)`, color: `hsl(${color} 45% 36%)` }}>
                          {e.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span>
                          <b>{e.name}{leadIds.has(e.id) && <i className="lead">Pod lead</i>}</b>
                          <small>{hrs(hoursIn(e, shown))} worked{!compact && ` · ${daysOff(e)} off`}</small>
                          {!compact && <small>{data.pods.find((p) => p.id === e.podId)?.name ?? 'No pod'} pod</small>}
                        </span>
                      </span>
                    </th>
                    {shown.map((d) => <td key={d.date}>{renderCell(e, d)}</td>)}
                  </tr>
                )
              })}
              {!people.length && <tr><td colSpan={shown.length + 1} className="empty">Nobody matches. Clear the filters or search, or add people under Setup.</td></tr>}
            </tbody>
            <tfoot>
              <tr>
                <th className="namecol">Daily summary</th>
                {shown.map((d) => {
                  const working = people.filter((e) => result.roster[e.id][d.date].status === 'working').length
                  const away = people.filter((e) => ['weekly-off', 'leave', 'comp-off'].includes(result.roster[e.id][d.date].status)).length
                  const total = people.reduce((sum, e) => sum + hoursOn(e, d), 0)
                  return <td key={d.date}>{compact ? working : <>{working} working · {away} away<br />{hrs(total)}</>}</td>
                })}
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="summary">
          <b>{mode === 'week' ? 'Weekly summary' : 'Monthly summary'}</b>
          <span title="Total hours worked by the people shown, for the days shown"><i>⏱</i>{hrs(totalHours)} <small>hours worked</small></span>
          <span title="People currently shown"><i>👥</i>{people.length} <small>people</small></span>
          <button className={gaps.length ? 'bad' : 'good'} title="Days when a process does not have enough people" onClick={goIssues}>
            <i>⚠️</i>{gaps.length} <small>coverage gaps</small>
          </button>
          <button className={warnings.length ? 'warn' : 'good'} title="Weekly-off or workload rules that are broken" onClick={goIssues}>
            <i>📋</i>{warnings.length} <small>rule warnings</small>
          </button>
        </div>

        <div className="legend">
          {compact ? (
            <>
              {[['working', 'W', 'Working'], ['working', 'B', 'Backup cover'], ['half', '½', 'Half-day leave'], ['weekly-off', 'WO', 'Weekly off'],
                ['leave', 'L', 'Leave'], ['comp-off', 'CO', 'Comp-off'], ['holiday', 'H', 'Public holiday'], ['available', '·', 'Free']]
                .map(([s, code, label]) => <span key={label}><i className={`mini ${s}`}>{code}</i>{label}</span>)}
              <span><i className="dot" />Day with a coverage gap</span>
            </>
          ) : (
            <>
              {KNOWN.map((t) => <span key={t}><i className={`chip c-${t}`}>{typeShort(t)}</i>{typeName(t)}</span>)}
              <span><i className="swatch weekly-off" />Weekly off</span>
              <span><i className="swatch leave" />Leave</span>
              <span><i className="swatch half" />Half-day</span>
              <span><i className="swatch comp-off" />Comp-off</span>
              <span><i className="swatch holiday" />Holiday</span>
            </>
          )}
        </div>
        <p className="help">
          “Main role” means it is the person’s normal job. “Backup cover” means they are stepping in while someone else is away.
          Hours are counted from each person’s hours per day (a half day counts as half).
        </p>
      </section>

      {showCoverage && (
        <section className="card">
          <h2>Daily coverage by process</h2>
          <p className="help">People working compared with people needed. Green: enough. Yellow: covered with a backup or only part of the day. Red: not enough. Dash: closed that day.</p>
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
                      const kind = short ? 'bad' : c.usedBackup || c.partial ? 'backup' : 'ok'
                      return (
                        <td key={d.date}>
                          <span className={`pill ${kind}`}
                            title={`${c.assigned.map(empName).join(', ') || 'Nobody'} (needs ${c.required})${c.partial ? '. Only part-day cover.' : ''}`}>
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
        <p className="help">Each card says what is missing, why, and who could help. Rule warnings are things like too many days in a row without a day off.</p>
        {!gaps.length && !warnings.length && (
          <p className="allclear">All clear in this view. Every process has enough people on every working day.</p>
        )}
        {gaps.map((g) => renderGap(g))}
        {warnings.map((w, i) => (
          <article className="issue warn" key={i}><h3>Rule warning</h3><p>{w.text}</p></article>
        ))}
        {outsideView > 0 && <p className="help">{outsideView} more issue{outsideView > 1 ? 's are' : ' is'} outside this view. Switch to “Everyone” and clear the filters to see all.</p>}
        <details>
          <summary>{misses.length} weekly offs are not on the person's preferred day (does not block publishing)</summary>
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
            <p className="help">Currently: {menuCell.half ? STATUS_LABEL['half-day'] : STATUS_LABEL[menuCell.status]}. Choose what this day should be. Problems show up straight away.</p>
            {CHOICES.map(([id, title, text]) => (
              <button key={id} className={`choice c-${id} ${menuNow === id ? 'on' : ''}`} onClick={() => setDay(menu.empId, menu.date, id)}>
                <b>{title}</b><span>{text}</span>
              </button>
            ))}
            <button className="btn" onClick={() => setMenu(null)}>Cancel</button>
          </div>
        </div>
      )}

      {openGap && (
        <div className="overlay" onClick={() => setGapView(null)}>
          <div className="dialog wide" role="dialog" aria-label="Fix this gap" onClick={(e) => e.stopPropagation()}>
            {renderGap(openGap)}
            <button className="btn" onClick={() => setGapView(null)}>Close</button>
          </div>
        </div>
      )}

      {timeOff && (
        <div className="overlay" onClick={() => setTimeOff(false)}>
          <div className="dialog wide" role="dialog" aria-label="Time off" onClick={(e) => e.stopPropagation()}>
            <h3>Time off</h3>
            <p className="help">Record a leave, half-day or comp-off. Any problem it causes shows up straight away on the Schedule.</p>
            <div className="form-row">
              <label className="field">Person
                <select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
                  {data.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
              <label className="field">Date
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </label>
              <label className="field">Type
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  {LEAVE_TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
              <button className="btn accent" disabled={!form.employeeId || !form.date}
                onClick={() => setDay(form.employeeId, form.date, form.type)}>Add</button>
            </div>
            <h3>Already recorded this month ({monthLeaves.length})</h3>
            <ul className="plain">
              {monthLeaves.map((l, i) => (
                <li key={i} className="row">
                  <span>{empName(l.employeeId)} · {fmt(l.date)} · {LEAVE_TYPES.find((t) => t[0] === l.type)?.[1] ?? l.type}</span>
                  <button className="btn danger small" onClick={() => { setData({ ...data, leaves: leaves.filter((x) => x !== l) }); notify(`${empName(l.employeeId)}: time off on ${fmt(l.date)} removed.`) }}>Remove</button>
                </li>
              ))}
              {!monthLeaves.length && <li>No time off recorded this month.</li>}
            </ul>
            <button className="btn" onClick={() => setTimeOff(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  )

}