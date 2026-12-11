import { useEffect, useRef, useState } from 'react'
import * as sample from './data/sampleData'
import { buildPlan } from './logic/generateRoster'
import { loadState, saveState } from './db'
import { Dropdown, analyze, fmt } from './shared'
import Roster from './Roster'
import Manage from './Manage'
import './App.css'

const KEY = 'smart-roster-v1'
const PROFILE = { company: 'Datastraw Tech', manager: 'Pratik Ghag', role: 'Operations Manager' }
const fresh = () => {
  const data = { ...sample, covers: [] }
  return { data, saved: buildPlan(data, '2027-01'), log: [] }
}
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso)) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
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

// [id, name in the menu, what it is for]
const MANAGE = [
  ['employees', 'People', 'Everyone on the team', 'sky'],
  ['pods', 'Pods', 'Teams and their pod leads', 'pink'],
  ['brands', 'Brands', 'The client brands you look after', 'amber'],
  ['processes', 'Work Rules', 'Which days and shifts each kind of work runs, and how many people it needs', 'green'],
  ['assignments', 'Who Works on What', 'Links people to the work they do', 'teal'],
  ['leaves', 'Time Off & Leaves', 'Approved leaves, half-days and comp-offs', 'orange'],
  ['holidays', 'Public Holidays', 'Dates when closed brands need no cover', 'rose'],
]

export default function App() {
  const [state, setState] = useState(null)
  const [tab, setTab] = useState('roster')
  const [section, setSection] = useState('employees')
  const [status, setStatus] = useState('')
  const canSave = useRef(false)
  const seen = useRef(undefined)
  const warned = useRef(false)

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

  const notify = (text) => setState((s) => ({
    ...s,
    log: [{ id: Date.now() + Math.random(), text, at: new Date().toISOString(), read: false }, ...(s.log ?? [])].slice(0, 40),
  }))

  const info = state ? analyze(state.data, state.saved) : null

  // Tell the manager when a published roster changes afterwards
  useEffect(() => {
    if (!state) return
    if (seen.current === undefined) { seen.current = info.version; return }
    if (state.saved.published === info.version) { warned.current = false; seen.current = info.version; return }
    if (info.version !== seen.current) {
      seen.current = info.version
      if (state.saved.published != null && !warned.current) {
        warned.current = true
        notify('The published roster has changed. Publish again to confirm the new version.')
      }
    }
  }, [info?.version])

  if (!state) return <p className="loading">Loading your roster...</p>

  const setData = (data) => setState((s) => ({ ...s, data: clean(data) }))
  const setSaved = (saved) => setState((s) => ({ ...s, saved }))
  const { data, saved } = state
  const log = state.log ?? []
  const unread = log.filter((l) => !l.read).length
  const readAll = () => setState((s) => ({ ...s, log: (s.log ?? []).map((l) => ({ ...l, read: true })) }))
  const reset = () => {
    if (!window.confirm('Replace everything with the original sample data? Your changes will be lost.')) return
    warned.current = false
    seen.current = undefined
    setState(() => ({ ...fresh(), log: [{ id: Date.now(), text: 'Sample data was reset.', at: new Date().toISOString(), read: false }] }))
  }
  const go = (id) => { setSection(id); setTab('manage') }
  const showIssues = () => {
    setTab('roster')
    setTimeout(() => document.getElementById('issues')?.scrollIntoView({ behavior: 'smooth' }), 80)
  }

  // Notifications: what needs the manager's attention right now
  const notes = []
  if (saved.published != null && saved.published !== info.version) notes.push(['The roster changed after it was published', 'Publish again to confirm the new version.'])
  info.result.gaps.slice(0, 5).forEach((g) =>
    notes.push([`Coverage gap: ${info.procLabel(g.processId)}`, `${fmt(g.date)}: needs ${g.required}, only ${g.assigned.length} available.`]))
  if (info.result.gaps.length > 5) notes.push([`${info.result.gaps.length - 5} more coverage gaps`, 'Open the Schedule to see them all.'])
  info.warnAll.slice(0, 3).forEach((w) => notes.push(['Rule warning', w.text]))

  return (
    <div className="app">
      <header className="topbar">
        <div className="brandmark"><span>SR</span><b>Smart Roster</b><i className="pill">Operations</i></div>
        <div className="company">{PROFILE.company}</div>
        <div className="spacer" />
        <Dropdown btnClass="icon-btn" caret={false} align="right" badge={unread || null}
          label={<span title="Notifications">🔔</span>}>
          <div className="notes">
            <div className="notes-head">
              <p className="panel-title">Notifications</p>
              <button className="link" disabled={!unread} onClick={(e) => { e.stopPropagation(); readAll() }}>Mark all as read</button>
            </div>
            {notes.length > 0 && <p className="note-label">Needs attention now</p>}
            {notes.map(([title, text], i) => (
              <button key={i} className="note" onClick={showIssues}><b>{title}</b><small>{text}</small></button>
            ))}
            <p className="note-label">Recent activity</p>
            {log.length === 0 && <p className="note-empty">Nothing yet. Leaves, cover and publishing will show up here.</p>}
            {log.slice(0, 12).map((l) => (
              <div key={l.id} className={`note log ${l.read ? '' : 'new'}`}><b>{l.text}</b><small>{ago(l.at)}</small></div>
            ))}
            {notes.length === 0 && log.length > 0 && <p className="note-empty">Nothing else needs attention.</p>}
          </div>
        </Dropdown>
        <div className="me">
          <span className="avatar">{initials(PROFILE.manager)}</span>
          <span><b>{PROFILE.manager}</b><small>{PROFILE.role}</small></span>
        </div>
      </header>

      <div className="body">
        <aside className="side">
          <p className="side-title">Roster</p>
          <button className={`item k-violet ${tab === 'roster' ? 'on' : ''}`} title="Build, check and publish the monthly roster" onClick={() => setTab('roster')}>
            Monthly Schedule
          </button>
          <p className="side-title">Setup</p>
          {MANAGE.map(([id, label, help, kind]) => (
            <button key={id} className={`item k-${kind} ${tab === 'manage' && section === id ? 'on' : ''}`} title={help} onClick={() => go(id)}>
              {label}
            </button>
          ))}
          <button className="reset-btn" title="Puts back the original example team, brands and leaves. Your changes will be lost." onClick={reset}>
            ↺ Reset sample data
          </button>
        </aside>
        <div className="content">
          {status && <div className="banner">{status}</div>}
          {tab === 'roster' && <Roster data={data} setData={setData} saved={saved} setSaved={setSaved} info={info} go={go} notify={notify} />}
          {tab === 'manage' && <Manage data={data} setData={setData} section={section} setSection={setSection} />}
        </div>
      </div>
    </div>
  )
}