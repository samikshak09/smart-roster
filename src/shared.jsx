import { useState } from 'react'
import { monthDays, computeCoverage } from './logic/generateRoster'

export const TYPE_NAMES = {
  CS: 'Customer Support',
  ACC: 'Abandoned Cart Conversion',
  NDR: 'Non-Delivery Reports',
  RETENTION: 'Retention',
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const typeName = (t) => TYPE_NAMES[t] ?? t
export const fmt = (d) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

// A small drop-down menu. Pass keepOpen for panels with form controls inside.
export function Dropdown({ label, badge, align, keepOpen, btnClass = 'btn', caret = true, children }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="dd">
      <button className={btnClass} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
        {badge ? <i className="badge">{badge}</i> : null}
        {caret && <span className="caret">▾</span>}
      </button>
      {open && (
        <>
          <div className="dd-shade" onClick={() => setOpen(false)} />
          <div className={`dd-menu ${align === 'right' ? 'right' : ''}`} onClick={() => !keepOpen && setOpen(false)}>
            {children}
          </div>
        </>
      )}
    </div>
  )
}

export function labelsOf(data) {
  const brandName = (id) => data.brands.find((b) => b.id === id)?.name ?? 'Unknown brand'
  const empName = (id) => data.employees.find((e) => e.id === id)?.name ?? 'Someone'
  const procOf = (id) => data.processes.find((p) => p.id === id)
  const procLabel = (id) => {
    const p = procOf(id)
    return p ? `${brandName(p.brandId)} · ${typeName(p.type)}` : 'Unknown process'
  }
  return { brandName, empName, procOf, procLabel }
}

// Works out the whole roster once, so every screen shows the same numbers
export function analyze(data, saved) {
  const [y, m] = saved.month.split('-').map(Number)
  const days = monthDays(y, m)
  const offs = Object.fromEntries(data.employees.map((e) => [e.id, new Set(saved.offs[e.id] ?? [])]))
  const result = computeCoverage(data, days, offs)
  const L = labelsOf(data)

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
      const rest = offs[e.id].has(d.date) ||
        data.leaves.some((l) => l.employeeId === e.id && l.date === d.date && l.type !== 'half-day')
      run = rest ? 0 : run + 1
      if (run === 7) warnAll.push({ id: e.id, text: `${e.name} works more than 6 days in a row (reached ${fmt(d.date)}).` })
    })
  })
  // Fixed weekly off days are mandatory: a different day is a rule break
  days.forEach((d, i) => {
    if (d.dow !== 1 || i + 6 >= days.length) return
    const week = days.slice(i, i + 7)
    data.employees.forEach((e) => {
      if (e.fixedOff == null) return
      const fixed = week.find((x) => x.dow === e.fixedOff)
      const onLeave = data.leaves.some((l) => l.employeeId === e.id && l.date === fixed.date && l.type !== 'half-day')
      const off = week.find((x) => offs[e.id].has(x.date))
      if (off && off.date !== fixed.date && !onLeave) {
        warnAll.push({ id: e.id, text: `${e.name} has a fixed weekly off on ${DAYS[e.fixedOff]}, but is off on ${fmt(off.date)} in the week starting ${fmt(d.date)}.` })
      }
    })
  })
  result.shiftClashes.forEach((o) =>
    warnAll.push({ id: o.employeeId, text: `${L.empName(o.employeeId)} has work on different shifts on ${fmt(o.date)}, which cannot be combined (${L.procLabel(o.processId)}).` }))
  result.overloads.forEach((o) =>
    warnAll.push({ id: o.employeeId, text: `${L.empName(o.employeeId)} is over their workload limit on ${fmt(o.date)} and cannot take ${L.procLabel(o.processId)}.` }))

  // Publishing checks the whole company, and notices when the roster changes afterwards
  const version = [...JSON.stringify(result.roster)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)
  const blockers = result.gaps.length + warnAll.length
  const published = saved.published === version && blockers === 0
  return { days, offs, result, warnAll, version, blockers, published, ...L }
}