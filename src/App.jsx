import { useEffect, useRef, useState } from 'react'
import * as sample from './data/sampleData'
import { buildPlan } from './logic/generateRoster'
import { loadState, saveState } from './db'
import Roster from './Roster'
import Manage from './Manage'
import './App.css'

const KEY = 'smart-roster-v1'
const fresh = () => {
  const data = { ...sample, covers: [] }
  return { data, saved: buildPlan(data, '2027-01') }
}
function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? fresh()
  } catch {
    return fresh()
  }
}

// Drop records that point to something that was removed
function clean(d) {
  const has = (list, id) => list.some((x) => x.id === id)
  const processes = d.processes.filter((p) => has(d.brands, p.brandId))
  const valid = (x) => has(d.employees, x.employeeId) && has(processes, x.processId)
  return {
    ...d,
    processes,
    assignments: d.assignments.filter(valid),
    covers: d.covers.filter(valid),
    leaves: d.leaves.filter((l) => has(d.employees, l.employeeId)),
  }
}

const PAGES = [
  ['roster', 'Schedule', 'See and edit the monthly roster'],
  ['manage', 'Team & rules', 'People, brands, work rules, leaves and holidays'],
]

export default function App() {
  const [state, setState] = useState(null)
  const [tab, setTab] = useState('roster')
  const [status, setStatus] = useState('')
  const canSave = useRef(false)

  useEffect(() => {
    loadState()
      .then((s) => {
        canSave.current = true
        setState(s ?? fresh())
      })
      .catch(() => {
        setState(load())
        setStatus('Offline: changes are saved in this browser only')
      })
  }, [])

  useEffect(() => {
    if (!state) return
    localStorage.setItem(KEY, JSON.stringify(state))
    if (!canSave.current) return
    const timer = setTimeout(() => {
      saveState(state)
        .then(() => setStatus(''))
        .catch(() => setStatus('Could not save to the database'))
    }, 600)
    return () => clearTimeout(timer)
  }, [state])

  if (!state) return <p className="loading">Loading your roster...</p>

  const setData = (data) => setState((s) => ({ ...s, data: clean(data) }))
  const setSaved = (saved) => setState((s) => ({ ...s, saved }))

  return (
    <div className="shell">
      <aside className="side">
        <div className="logo"><span>SR</span> Smart Roster</div>
        <nav>
          {PAGES.map(([id, label, help]) => (
            <button key={id} className={tab === id ? 'on' : ''} title={help} onClick={() => setTab(id)}>
              <b>{label}</b>
              <small>{help}</small>
            </button>
          ))}
        </nav>
        <button className="reset" title="Puts back the original example team, brands and leaves. Your changes will be lost."
          onClick={() => window.confirm('Replace everything with the original sample data?') && setState(fresh())}>
          Reset sample data
        </button>
      </aside>
      <div className="content">
        {status && <div className="banner">{status}</div>}
        {tab === 'roster'
          ? <Roster data={state.data} setData={setData} saved={state.saved} setSaved={setSaved} />
          : <Manage data={state.data} setData={setData} />}
      </div>
    </div>
  )
}