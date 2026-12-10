import { useState } from 'react'
import { monthDays, buildPlan, computeCoverage, suggestCover } from './logic/generateRoster'

const CODES = { working: 'W', 'weekly-off': 'WO', leave: 'L', 'comp-off': 'CO', holiday: 'H', available: '-' }

export default function Roster({ data, setData, saved, setSaved }) {
  const brandName = (id) => data.brands.find((b) => b.id === id).name
  const empName = (id) => data.employees.find((e) => e.id === id)?.name ?? 'not set'
  const procOf = (id) => data.processes.find((p) => p.id === id)
  const procLabel = (id) => `${brandName(procOf(id).brandId)} ${procOf(id).type}`

  const OPTIONS = {
    company: [],
    pod: data.pods.map((p) => [p.id, `${p.name} (lead: ${empName(p.leadId)})`]),
    brand: data.brands.map((b) => [b.id, b.name]),
    process: [...new Set(data.processes.map((p) => p.type))].map((t) => [t, t]),
    employee: data.employees.map((e) => [e.id, e.name]),
  }


  const { leaves, covers } = data
  const { month } = saved
  const [y, m] = month.split('-').map(Number)
  const plan = {
    days: monthDays(y, m),
    offs: Object.fromEntries(data.employees.map((e) => [e.id, new Set(saved.offs[e.id] ?? [])])),
  }
  const setLeaves = (next) => setData({ ...data, leaves: next })
  const setCovers = (next) => setData({ ...data, covers: next })
  const [view, setView] = useState('company')
  const [pick, setPick] = useState('')

  const result = computeCoverage(data, plan.days, plan.offs)

  const inScope = (a) => {
    const p = procOf(a.processId)
    if (view === 'pod') return data.brands.find((b) => b.id === p.brandId).podId === pick
    if (view === 'brand') return p.brandId === pick
    if (view === 'process') return p.type === pick
    if (view === 'employee') return a.employeeId === pick
    return true
  }
  const scoped = data.assignments.filter(inScope)
  // Include processes nobody is assigned to, so their gaps still show
  const procIds = new Set(view === 'employee'
    ? scoped.map((a) => a.processId)
    : data.processes.filter((p) => inScope({ processId: p.id })).map((p) => p.id))
  const people = data.employees.filter((e) => view === 'company' || scoped.some((a) => a.employeeId === e.id))
  const gaps = result.gaps.filter((g) => procIds.has(g.processId))

  // Manual edits must still leave exactly one weekly off per full week
  const weekWarnings = []
  plan.days.forEach((d, i) => {
    if (d.dow !== 1 || i + 6 >= plan.days.length) return
    const week = plan.days.slice(i, i + 7)
    people.forEach((e) => {
      const count = week.filter((x) => plan.offs[e.id].has(x.date)).length
      if (count !== 1) weekWarnings.push(`${e.name}: ${count} weekly offs in week of ${d.date}`)
    })
  })

  people.forEach((e) => {
    let run = 0
    plan.days.forEach((d) => {
      const rest = plan.offs[e.id].has(d.date) || leaves.some((l) => l.employeeId === e.id && l.date === d.date)
      run = rest ? 0 : run + 1
      if (run === 7) weekWarnings.push(`${e.name}: more than 6 days in a row, reached ${d.date}`)
    })
  })

  // Click cycles: working -> weekly off -> leave -> working
  function toggle(empId, date) {
    const isLeave = leaves.some((l) => l.employeeId === empId && l.date === date)
    const set = new Set(plan.offs[empId])
    if (isLeave) {
      setLeaves(leaves.filter((l) => !(l.employeeId === empId && l.date === date)))
      set.delete(date)
    } else if (set.has(date)) {
      set.delete(date)
      setLeaves([...leaves, { employeeId: empId, date, type: 'leave' }])
    } else set.add(date)
    setSaved({ month, offs: { ...saved.offs, [empId]: [...set] } })
  }

  return (
    <main>
      <header>
        <h1>Smart Roster</h1>
        <p>Monthly coverage planner for pods, brands and processes</p>
      </header>
      <section className="stats">
        <div><b>{people.length}</b>employees</div>
        <div><b>{procIds.size}</b>processes</div>
        <div className={gaps.length ? 'bad' : 'good'}><b>{gaps.length}</b>coverage gaps</div>
        <div className={weekWarnings.length ? 'warn' : 'good'}><b>{weekWarnings.length}</b>rule warnings</div>
      </section>
      <div className="controls">
        <input type="month" value={month} onChange={(e) => {
          if (!e.target.value) return
          setSaved(buildPlan(data, e.target.value))
        }} />
        <button onClick={() => setSaved(buildPlan(data, month))}>Regenerate</button>
        <select value={view} onChange={(e) => {
          setView(e.target.value)
          setPick(OPTIONS[e.target.value][0]?.[0] ?? '')
        }}>
          {Object.keys(OPTIONS).map((v) => <option key={v} value={v}>{v} view</option>)}
        </select>
        {view !== 'company' && (
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            {OPTIONS[view].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        )}
      </div>
      <div className="legend">
        {Object.entries(CODES).map(([status, code]) => (
          <span key={status}><i className={status}>{code}</i>{status === 'available' ? 'standby' : status.replace('-', ' ')}</span>
        ))}
        <span><i className="working">W*</i>backup cover</span>
        <em>Click a cell to change it</em>
      </div>

      <div className="scroll">
        <table>
          <thead>
            <tr><th>Name</th>{plan.days.map((d) => <th key={d.date}>{'SMTWTFS'[d.dow]}<br />{Number(d.date.slice(8))}</th>)}</tr>
          </thead>
          <tbody>
            {people.map((e) => (
              <tr key={e.id}>
                <th>{e.name}</th>
                {plan.days.map((d) => {
                  const cell = result.roster[e.id][d.date]
                  const backup = cell.work.some((pid) => data.assignments.some(
                    (a) => a.employeeId === e.id && a.processId === pid && a.role === 'primary') === false)
                  return (
                    <td key={d.date} className={cell.status} title={cell.work.map(procLabel).join(', ')}
                      onClick={() => toggle(e.id, d.date)}>
                      {CODES[cell.status]}{backup && '*'}
                    </td>
                  )
                })}
              </tr>
            ))}
            {(view === 'brand' || view === 'process') && [...procIds].map((pid) => (
              <tr key={pid}>
                <th>{procLabel(pid)}</th>
                {plan.days.map((d) => {
                  const c = result.coverage.find((x) => x.date === d.date && x.processId === pid)
                  return <td key={d.date} className={c && c.assigned.length < c.required ? 'gap' : ''}>
                    {c ? `${c.assigned.length}/${c.required}` : ''}
                  </td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>{gaps.length} coverage gaps (mandatory)</h2>
      <ul>
        {gaps.map((g) => (
          <li key={g.date + g.processId}>
            {g.date}, {procLabel(g.processId)}: {g.assigned.length} of {g.required}.{' '}
            {g.reasons.map((r) => `${empName(r.employeeId)} (${r.reason})`).join(', ')}
            <div className="suggest">
              Suggested cover:
              {suggestCover(data, result, g).map((e) => (
                <button key={e.id} onClick={() => setCovers([...covers, { employeeId: e.id, processId: g.processId, date: g.date }])}>
                  Assign {e.name}
                </button>
              ))}
              {!suggestCover(data, result, g).length && ' none free. Move a weekly off or revisit leave.'}
            </div>
          </li>
        ))}
      </ul>

      <h2>{weekWarnings.length} weekly-off rule warnings</h2>
      <ul>{weekWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
      <p>{result.preferenceMisses.filter((p) => people.some((e) => e.id === p.employeeId)).length} weekly offs fall outside the preferred day.</p>
    </main>
  )
}
