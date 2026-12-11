// Rule-based monthly roster.
// 1) plan one weekly off per employee per week  2) fill coverage, flag gaps
// Assumption: a week (Mon-Sun) belongs to the month its Sunday falls in
// or, for the last partial week, to the next month.

const pad = (n) => String(n).padStart(2, '0');

export function monthDays(year, month) {
  const count = new Date(year, month, 0).getDate();
  return Array.from({ length: count }, (_, i) => ({
    date: `${year}-${pad(month)}-${pad(i + 1)}`,
    dow: new Date(year, month - 1, i + 1).getDay(),
  }));
}

export function operates(process, day, holidays) {
  if (process.calendar === '365') return true;
  if (holidays.some((h) => h.date === day.date)) return false;
  return !(process.calendar === 'NO_SUN_HOLIDAYS' && day.dow === 0);
}

// A full-day absence (leave or comp-off). Half-day leave does not count: that person still works.
const restOn = (data, empId, date) =>
  data.leaves.some((l) => l.employeeId === empId && l.date === date && l.type !== 'half-day');
const halfOn = (data, empId, date) =>
  data.leaves.some((l) => l.employeeId === empId && l.date === date && l.type === 'half-day');

export function planWeeklyOffs(data, days) {
  const { employees, processes, assignments, holidays } = data;
  const offs = Object.fromEntries(employees.map((e) => [e.id, new Set()]));

  const weeks = [];
  days.forEach((d, i) => {
    if (i === 0 || d.dow === 1) weeks.push([]);
    weeks[weeks.length - 1].push(d);
  });

  // People who share a process with each other (primary or backup)
  const partners = (empId) => {
    const mine = assignments.filter((a) => a.employeeId === empId).map((a) => a.processId);
    return [...new Set(assignments
      .filter((a) => a.employeeId !== empId && mine.includes(a.processId))
      .map((a) => a.employeeId))];
  };

  // A rest day is a weekly off or leave. Max 6 working days between two rest days.
  const lastRest = (empId, i) => {
    for (let j = i - 1; j >= 0; j--) {
      if (offs[empId].has(days[j].date) || restOn(data, empId, days[j].date)) return j;
    }
    return -1;
  };

  weeks.forEach((week, w) => {
    const order = [...employees.slice(w), ...employees.slice(0, w)]; // rotate for fairness
    order.forEach((emp) => {
      const primary = assignments
        .filter((a) => a.employeeId === emp.id && a.role === 'primary')
        .map((a) => processes.find((p) => p.id === a.processId));
      const team = partners(emp.id);

      // Would this off leave one of their processes short?
      const breaks = (d) => assignments.some((a) => {
        if (a.employeeId !== emp.id) return false;
        const p = processes.find((x) => x.id === a.processId);
        if (!operates(p, d, holidays)) return false;
        const others = assignments.filter((o) => o.processId === p.id && o.employeeId !== emp.id
          && !offs[o.employeeId].has(d.date) && !restOn(data, o.employeeId, d.date));
        return others.length < (p.minStaffByDay[d.dow] ?? p.minStaff);
      });

      const cost = (d) => {
        const needed = primary.filter((p) => operates(p, d, holidays)).length;
        const partnersAway = team.filter(
          (id) => offs[id].has(d.date) || restOn(data, id, d.date)).length;
        const crowd = employees.filter((e) => offs[e.id].has(d.date)).length;
        const preference = d.dow === emp.preferredOff ? -5 : 0;
        // A fixed weekly off is a rule, so it beats everything else (a gap is flagged instead)
        const fixed = emp.fixedOff != null && d.dow === emp.fixedOff ? -5000 : 0;
        return (breaks(d) ? 1000 : 0) + needed * 10 + partnersAway * 20 + crowd + preference + fixed;
      };

      const end = days.indexOf(week[week.length - 1]);
      const free = week.filter((d) => !restOn(data, emp.id, d.date));
      const inLimit = free.filter((d) => days.indexOf(d) - lastRest(emp.id, days.indexOf(d)) <= 7);
      const options = inLimit.length ? inLimit : free;
      if (!options.length) return;
      let best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      // In a partial week the off is optional unless the streak would pass 6
      const optional = week.length < 7 && end - lastRest(emp.id, end + 1) <= 6;
      // A fixed weekly off next week may be out of reach (6-day limit), so take a safe one early
      const nextFixed = emp.fixedOff == null ? -1 : days.findIndex((d, i) => i > end && d.dow === emp.fixedOff);
      const wantEarly = optional && nextFixed > -1 && nextFixed - lastRest(emp.id, end + 1) > 7;
      if (wantEarly && breaks(best)) {
        const safe = options.filter((d) => !breaks(d));
        if (safe.length) best = safe.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      }
      if (optional && !(wantEarly && !breaks(best)) && (breaks(best) || !week.some((d) => d.dow === 0))) return;
      offs[emp.id].add(best.date);
    });
  });
  repair(data, days, offs, weeks);
  return offs;
}

// Longest run of days without a weekly off or leave
function longestRun(data, days, offs, empId) {
  let run = 0;
  let max = 0;
  days.forEach((d) => {
    run = offs[empId].has(d.date) || restOn(data, empId, d.date) ? 0 : run + 1;
    max = Math.max(max, run);
  });
  return max;
}

// Second pass: if a weekly off causes a gap, move that person's offs to another
// weekday, for the gap week and if needed the weeks before it (keeps runs <= 6)
function repair(data, days, offs, weeks) {
  let gaps = computeCoverage(data, days, offs).gaps;
  const tryMove = () => gaps.some((gap) => gap.reasons.some(({ employeeId, reason }) => {
    if (reason !== 'weekly-off') return false;
    const at = weeks.findIndex((w) => w.some((d) => d.date === gap.date));
    if (data.employees.find((e) => e.id === employeeId)?.fixedOff != null) return false;
    const original = offs[employeeId];

    for (let start = at; start >= 0; start--) {
      for (let dow = 0; dow < 7; dow++) {
        const trial = new Set(original);
        weeks.slice(start, at + 1).forEach((week) => {
          const target = week.find((d) => d.dow === dow);
          if (!target || restOn(data, employeeId, target.date)) return;
          if (!week.some((d) => trial.has(d.date))) return;
          week.forEach((d) => trial.delete(d.date));
          trial.add(target.date);
        });
        offs[employeeId] = trial;
        const next = computeCoverage(data, days, offs).gaps;
        if (next.length < gaps.length && longestRun(data, days, offs, employeeId) <= 6) {
          gaps = next;
          return true;
        }
        offs[employeeId] = original;
      }
    }
    return false;
  }));
  while (tryMove());
}

// Also used to re-validate after manual edits or new leave
export function computeCoverage(data, days, offs) {
  const { employees, processes, assignments, holidays } = data;
  const roster = Object.fromEntries(employees.map((e) => [e.id, {}]));
  const coverage = [];
  const gaps = [];
  const preferenceMisses = [];
  const overloads = [];
  const shiftClashes = [];

  days.forEach((day) => {
    const load = {};
    employees.forEach((e) => {
      const rest = data.leaves.find((l) => l.employeeId === e.id && l.date === day.date && l.type !== 'half-day');
      let status = 'available';
      if (rest) status = rest.type;
      else if (offs[e.id].has(day.date)) status = 'weekly-off';
      // A half-day leave person can still work, with half the capacity
      roster[e.id][day.date] = { status, work: [], half: status === 'available' && halfOn(data, e.id, day.date) };
      load[e.id] = 0;
      if (status === 'weekly-off' && day.dow !== e.preferredOff) {
        preferenceMisses.push({ employeeId: e.id, date: day.date });
      }
    });

    const open = processes
      .filter((p) => operates(p, day, holidays))
      .map((p) => ({
        process: p,
        required: p.minStaffByDay[day.dow] ?? p.minStaff,
        assigned: [],
        usedBackup: false,
      }));

    const isFree = (a) =>
      roster[a.employeeId][day.date].status === 'available' ||
      roster[a.employeeId][day.date].status === 'working';
    const capacity = (id) => employees.find((e) => e.id === id).maxLoad * (roster[id][day.date].half ? 0.5 : 1);
    const hasRoom = (a) => load[a.employeeId] + a.load <= capacity(a.employeeId) + 0.001;
    // Two processes on different shifts cannot be worked by one person on the same day
    const clash = (a, slot) => roster[a.employeeId][day.date].work.some((pid) => {
      const other = processes.find((p) => p.id === pid);
      return other?.shift && slot.process.shift && other.shift !== slot.process.shift;
    });

    const give = (slot, a) => {
      if (slot.assigned.includes(a.employeeId)) return;
      slot.assigned.push(a.employeeId);
      load[a.employeeId] += a.load;
      const cell = roster[a.employeeId][day.date];
      cell.status = 'working';
      cell.work.push(slot.process.id);
    };

    const candidates = (slot, role) =>
      assignments.filter((a) => a.processId === slot.process.id && a.role === role);

    // All primaries first, so backups only use spare capacity
    open.forEach((slot) => {
      candidates(slot, 'primary').filter(isFree).forEach((a) => {
        if (clash(a, slot)) shiftClashes.push({ employeeId: a.employeeId, date: day.date, processId: slot.process.id });
        else if (hasRoom(a)) give(slot, a);
        else overloads.push({ employeeId: a.employeeId, date: day.date, processId: slot.process.id });
      });
    });

    open.forEach((slot) => {
      candidates(slot, 'backup')
        .sort((a, b) => load[a.employeeId] - load[b.employeeId])
        .forEach((a) => {
          if (slot.assigned.length < slot.required && isFree(a) && hasRoom(a) && !clash(a, slot)) {
            give(slot, a);
            slot.usedBackup = true;
          }
        });

      // Cover approved by the manager for a gap
      (data.covers ?? [])
        .filter((c) => c.date === day.date && c.processId === slot.process.id)
        .forEach((c) => {
          const a = { ...c, load: 0.3 };
          if (!slot.assigned.includes(c.employeeId) && isFree(a) && hasRoom(a) && !clash(a, slot)) give(slot, a);
        });

      const entry = {
        date: day.date,
        processId: slot.process.id,
        required: slot.required,
        assigned: slot.assigned,
        usedBackup: slot.usedBackup,
        // Enough people, but not enough of them for the full day
        partial: slot.assigned.length >= slot.required
          && slot.assigned.filter((id) => !roster[id][day.date].half).length < slot.required,
      };
      coverage.push(entry);

      if (slot.assigned.length < slot.required) {
        const reasons = assignments
          .filter((a) => a.processId === slot.process.id && !slot.assigned.includes(a.employeeId))
          .map((a) => ({
            employeeId: a.employeeId,
            reason: isFree(a) ? (clash(a, slot) ? 'shift clash' : 'load limit') : roster[a.employeeId][day.date].status,
          }));
        gaps.push({ ...entry, reasons });
      }
    });

    if (holidays.some((h) => h.date === day.date)) {
      employees.forEach((e) => {
        const cell = roster[e.id][day.date];
        if (cell.status === 'available') cell.status = 'holiday';
      });
    }
  });

  return { days, roster, coverage, gaps, preferenceMisses, overloads, shiftClashes };
}

export function generateRoster(data, year, month) {
  const days = monthDays(year, month);
  return computeCoverage(data, days, planWeeklyOffs(data, days));
}

// Free people with spare capacity for a gap, same pod first
export function suggestCover(data, result, gap) {
  const process = data.processes.find((p) => p.id === gap.processId);
  const podId = data.brands.find((b) => b.id === process.brandId).podId;
  const load = (id) => result.roster[id][gap.date].work.length * 0.3;
  return data.employees
    .filter((e) => ['working', 'available', 'holiday'].includes(result.roster[e.id][gap.date].status))
    .filter((e) => !result.roster[e.id][gap.date].half)
    .filter((e) => !gap.assigned.includes(e.id) && load(e.id) + 0.3 <= e.maxLoad + 0.001)
    .filter((e) => result.roster[e.id][gap.date].work.every((pid) => {
      const other = data.processes.find((p) => p.id === pid);
      return !other?.shift || !process.shift || other.shift === process.shift;
    }))
    .sort((a, b) => (b.podId === podId) - (a.podId === podId) || load(a.id) - load(b.id))
    .slice(0, 3);
}

export function buildPlan(data, month) {
  const [y, m] = month.split('-').map(Number);
  const offs = planWeeklyOffs(data, monthDays(y, m));
  return { month, offs: Object.fromEntries(Object.entries(offs).map(([id, set]) => [id, [...set]])) };
}