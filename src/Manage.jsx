import { useState } from 'react'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const newId = (prefix) => prefix + Date.now()

export default function Manage({ data, setData }) {
  const [section, setSection] = useState('employees')
  const named = (list) => list.map((x) => [x.id, x.name])
  const procs = data.processes.map((p) => [p.id, `${data.brands.find((b) => b.id === p.brandId)?.name} ${p.type}`])
  const first = (list) => list[0]?.id ?? ''

  // [field, label, input type or list of options]
  const SECTIONS = {
    employees: {
      cols: [['name', 'Name', 'text'], ['podId', 'Pod', named(data.pods)],
        ['preferredOff', 'Preferred off', DAYS.map((d, i) => [i, d])], ['maxLoad', 'Max load', 'number']],
      blank: () => ({ id: newId('e'), name: 'New employee', podId: first(data.pods), preferredOff: 0, maxLoad: 1.2 }),
    },
    pods: {
      cols: [['name', 'Name', 'text'], ['leadId', 'Pod lead', [['', 'not set'], ...named(data.employees)]]],
      blank: () => ({ id: newId('pod'), name: 'New pod', leadId: '' }),
    },
    brands: {
      cols: [['name', 'Name', 'text'], ['podId', 'Pod', named(data.pods)]],
      blank: () => ({ id: newId('b'), name: 'New brand', podId: first(data.pods) }),
    },
    processes: {
      cols: [['brandId', 'Brand', named(data.brands)], ['type', 'Process', 'text'],
        ['calendar', 'Calendar', [['365', 'All 365 days'], ['NO_HOLIDAYS', 'Holidays off'], ['NO_SUN_HOLIDAYS', 'Sundays and holidays off']]],
        ...DAYS.map((d, i) => [`day${i}`, `Min ${d}`, 'number'])],
      blank: () => ({ id: newId('p'), brandId: first(data.brands), type: 'CS', calendar: '365', minStaff: 1, minStaffByDay: {} }),
    },
    assignments: {
      cols: [['employeeId', 'Employee', named(data.employees)], ['processId', 'Process', procs],
        ['role', 'Role', [['primary', 'Primary'], ['backup', 'Backup']]]],
      blank: () => ({ employeeId: first(data.employees), processId: first(data.processes), role: 'primary', load: 0.3 }),
    },
    leaves: {
      cols: [['employeeId', 'Employee', named(data.employees)], ['date', 'Date', 'date'],
        ['type', 'Type', [['leave', 'Leave'], ['comp-off', 'Comp-off']]]],
      blank: () => ({ employeeId: first(data.employees), date: '2027-01-04', type: 'leave' }),
    },
    holidays: {
      cols: [['date', 'Date', 'date'], ['name', 'Name', 'text']],
      blank: () => ({ date: '2027-01-01', name: 'Holiday' }),
    },
  }
  const { cols, blank } = SECTIONS[section]
  const rows = data[section]
  const save = (next) => setData({ ...data, [section]: next })

  const read = (row, key) =>
    key.startsWith('day') ? row.minStaffByDay[key.slice(3)] ?? row.minStaff : row[key]

  function edit(i, key, type, raw) {
    const value = type === 'number' || key === 'preferredOff' ? Number(raw) : raw
    save(rows.map((row, n) => {
      if (n !== i) return row
      if (key.startsWith('day')) return { ...row, minStaffByDay: { ...row.minStaffByDay, [key.slice(3)]: value } }
      return { ...row, [key]: value }
    }))
  }

  return (
    <main>
      <div className="controls">
        {Object.keys(SECTIONS).map((s) => (
          <button key={s} className={s === section ? '' : 'plain'} onClick={() => setSection(s)}>{s}</button>
        ))}
      </div>
      <p><button className="add" onClick={() => save([...rows, blank()])}>+ Add new</button> New rows appear at the bottom.</p>
      <div className="scroll">
        <table>
          <thead><tr>{cols.map(([key, label]) => <th key={key}>{label}</th>)}<th /></tr></thead>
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
                <td><button className="remove" onClick={() => save(rows.filter((_, n) => n !== i))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}