const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const newId = (prefix) => prefix + Date.now()

const INFO = {
  employees: ['People', 'Everyone on the team. Hours per day is used to count hours worked. Fixed weekly off is a rule: the roster always uses that day. Preferred weekly off is only a wish. Max workload is how much work one person can take in a day (1 = one full day).'],
  pods: ['Pods', 'Small groups of people, each looked after by a pod lead.'],
  brands: ['Brands', 'The client brands your team looks after. Each brand belongs to one pod.'],
  processes: ['Work & coverage rules', 'Each kind of work a brand needs (for example Customer Support). Choose the days it runs, the shift, and how many people it needs each day. One person cannot work two different shifts on the same day.'],
  assignments: ['Who works on what', 'Links people to work. Primary means this is their normal job. Backup means they only step in when the primary person is away.'],
  leaves: ['Leaves & comp-offs', 'Approved days off. These people will never be scheduled on these dates.'],
  holidays: ['Public holidays', 'Dates when brands that are closed on public holidays do not need cover.'],
}

const KIND = { employees: 'sky', pods: 'pink', brands: 'amber', processes: 'green', assignments: 'teal', leaves: 'orange', holidays: 'rose' }

export default function Manage({ data, setData, section, setSection }) {
  const named = (list) => list.map((x) => [x.id, x.name])
  const procs = data.processes.map((p) => [p.id, `${data.brands.find((b) => b.id === p.brandId)?.name} · ${p.type}`])
  const first = (list) => list[0]?.id ?? ''

  // [field, label, input type or list of options]
  const SECTIONS = {
    employees: {
      cols: [['name', 'Name', 'text'], ['podId', 'Pod', named(data.pods)],
        ['hoursPerDay', 'Hours per day', 'number'], ['fixedOff', 'Fixed weekly off (rule)', [['', 'Not fixed'], ...DAYS.map((d, i) => [i, d])]], ['preferredOff', 'Preferred weekly off (wish)', DAYS.map((d, i) => [i, d])], ['maxLoad', 'Max workload', 'number']],
      blank: () => ({ id: newId('e'), name: 'New employee', podId: first(data.pods), hoursPerDay: 8, preferredOff: 0, fixedOff: null, maxLoad: 1.2 }),
    },
    pods: {
      cols: [['name', 'Pod name', 'text'], ['leadId', 'Pod lead', [['', 'Not set'], ...named(data.employees)]]],
      blank: () => ({ id: newId('pod'), name: 'New pod', leadId: '' }),
    },
    brands: {
      cols: [['name', 'Brand name', 'text'], ['podId', 'Pod', named(data.pods)]],
      blank: () => ({ id: newId('b'), name: 'New brand', podId: first(data.pods) }),
    },
    processes: {
      cols: [['brandId', 'Brand', named(data.brands)], ['type', 'Process (CS, ACC, NDR...)', 'text'],
        ['shift', 'Shift', [['Morning', 'Morning'], ['Evening', 'Evening'], ['Night', 'Night']]],
        ['calendar', 'Runs on', [['365', 'Every day of the year'], ['NO_HOLIDAYS', 'Every day except public holidays'], ['NO_SUN_HOLIDAYS', 'Not on Sundays or public holidays']]],
        ...DAYS.map((d, i) => [`day${i}`, `People needed ${d}`, 'number'])],
      blank: () => ({ id: newId('p'), brandId: first(data.brands), type: 'CS', shift: 'Morning', calendar: '365', minStaff: 1, minStaffByDay: {} }),
    },
    assignments: {
      cols: [['employeeId', 'Person', named(data.employees)], ['processId', 'Works on', procs],
        ['role', 'Role', [['primary', 'Primary (normal job)'], ['backup', 'Backup (steps in)']]]],
      blank: () => ({ employeeId: first(data.employees), processId: first(data.processes), role: 'primary', load: 0.3 }),
    },
    leaves: {
      cols: [['employeeId', 'Person', named(data.employees)], ['date', 'Date', 'date'],
        ['type', 'Type', [['leave', 'Full-day leave'], ['half-day', 'Half-day leave (still works about half)'], ['comp-off', 'Comp-off']]]],
      blank: () => ({ employeeId: first(data.employees), date: '2027-01-04', type: 'leave' }),
    },
    holidays: {
      cols: [['date', 'Date', 'date'], ['name', 'Holiday name', 'text']],
      blank: () => ({ date: '2027-01-01', name: 'Holiday' }),
    },
  }
  const { cols, blank } = SECTIONS[section]
  const rows = data[section]
  const save = (next) => setData({ ...data, [section]: next })

  const read = (row, key) =>
    key.startsWith('day') ? row.minStaffByDay[key.slice(3)] ?? row.minStaff : key === 'hoursPerDay' ? row.hoursPerDay ?? 8 : key === 'fixedOff' ? row.fixedOff ?? '' : key === 'shift' ? row.shift ?? 'Morning' : row[key]

  function edit(i, key, type, raw) {
    const value = key === 'fixedOff' ? (raw === '' ? null : Number(raw)) : type === 'number' || key === 'preferredOff' ? Number(raw) : raw
    save(rows.map((row, n) => {
      if (n !== i) return row
      if (key.startsWith('day')) return { ...row, minStaffByDay: { ...row.minStaffByDay, [key.slice(3)]: value } }
      return { ...row, [key]: value }
    }))
  }

  return (
    <div className="page">
      <div className={`page-head tint k-${KIND[section]}`}>
        <div>
          <p className="crumb">Setup <span>›</span> <b>{INFO[section][0]}</b></p>
          <h1>{INFO[section][0]}</h1>
          <p className="sub">{INFO[section][1]}</p>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => save([...rows, blank()])}>+ Add new</button>
        </div>
      </div>

      <div className="seg wide mobile-only" role="tablist" aria-label="Choose what to edit">
        {Object.keys(SECTIONS).map((s) => (
          <button key={s} className={s === section ? 'on' : ''} title={INFO[s][1]} onClick={() => setSection(s)}>{INFO[s][0]}</button>
        ))}
      </div>
      <p className="help">Changes save automatically and show up on the Schedule straight away. New rows appear at the bottom.</p>

      <section className="card">
        <div className="scroll">
          <table className="form">
            <thead>
              <tr>{cols.map(([key, label]) => <th key={key}>{label}</th>)}<th /></tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.id ?? i}>
                  {cols.map(([key, label, type]) => (
                    <td key={key}>
                      {Array.isArray(type) ? (
                        <select aria-label={label} value={read(row, key)} onChange={(e) => edit(i, key, type, e.target.value)}>
                          {type.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
                        </select>
                      ) : (
                        <input aria-label={label} type={type} min="0" step={key === 'maxLoad' ? 0.1 : 1} value={read(row, key)}
                          onChange={(e) => edit(i, key, type, e.target.value)} />
                      )}
                    </td>
                  ))}
                  <td><button className="btn danger small" title="Removes this row. Anything linked to it is cleaned up too." onClick={() => save(rows.filter((_, n) => n !== i))}>Remove</button></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={cols.length + 1} className="empty">Nothing here yet. Press “+ Add new”.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}