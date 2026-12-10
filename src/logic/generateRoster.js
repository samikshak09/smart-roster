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

const leaveOn = (data, empId, date) =>
  data.leaves.find((l) => l.employeeId === empId && l.date === date);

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
      if (offs[empId].has(days[j].date) || leaveOn(data, empId, days[j].date)) return j;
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
          && !offs[o.employeeId].has(d.date) && !leaveOn(data, o.employeeId, d.date));
        return others.length < (p.minStaffByDay[d.dow] ?? p.minStaff);
      });

      const cost = (d) => {
        const needed = primary.filter((p) => operates(p, d, holidays)).length;
        const partnersAway = team.filter(
          (id) => offs[id].has(d.date) || leaveOn(data, id, d.date)).length;
        const crowd = employees.filter((e) => offs[e.id].has(d.date)).length;
        const preference = d.dow === emp.preferredOff ? -5 : 0;
        return (breaks(d) ? 1000 : 0) + needed * 10 + partnersAway * 20 + crowd + preference;
      };

      const end = days.indexOf(week[week.length - 1]);
      const free = week.filter((d) => !leaveOn(data, emp.id, d.date));
      const inLimit = free.filter((d) => days.indexOf(d) - lastRest(emp.id, days.indexOf(d)) <= 7);
      const options = inLimit.length ? inLimit : free;
      if (!options.length) return;
      const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      // In a partial week the off is optional unless the streak would pass 6
      const optional = week.length < 7 && end - lastRest(emp.id, end + 1) <= 6;
      if (optional && (breaks(best) || !week.some((d) => d.dow === 0))) return;
      offs[emp.id].add(best.date);
    });
  });
  return offs;
}

// Also used to re-validate after manual edits or new leave
export function computeCoverage(data, days, offs) {
  const { employees, processes, assignments, holidays } = data;
  const roster = Object.fromEntries(employees.map((e) => [e.id, {}]));
  const coverage = [];
  const gaps = [];
  const preferenceMisses = [];

  days.forEach((day) => {
    const load = {};
    employees.forEach((e) => {
      const leave = leaveOn(data, e.id, day.date);
      let status = 'available';
      if (leave) status = leave.type;
      else if (offs[e.id].has(day.date)) status = 'weekly-off';
      roster[e.id][day.date] = { status, work: [] };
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
    const hasRoom = (a) =>
      load[a.employeeId] + a.load <= employees.find((e) => e.id === a.employeeId).maxLoad + 0.001;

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
      candidates(slot, 'primary').filter((a) => isFree(a) && hasRoom(a)).forEach((a) => give(slot, a));
    });

    open.forEach((slot) => {
      candidates(slot, 'backup')
        .sort((a, b) => load[a.employeeId] - load[b.employeeId])
        .forEach((a) => {
          if (slot.assigned.length < slot.required && isFree(a) && hasRoom(a)) {
            give(slot, a);
            slot.usedBackup = true;
          }
        });

      // Cover approved by the manager for a gap
      (data.covers ?? [])
        .filter((c) => c.date === day.date && c.processId === slot.process.id)
        .forEach((c) => {
          const a = { ...c, load: 0.3 };
          if (!slot.assigned.includes(c.employeeId) && isFree(a) && hasRoom(a)) give(slot, a);
        });

      const entry = {
        date: day.date,
        processId: slot.process.id,
        required: slot.required,
        assigned: slot.assigned,
        usedBackup: slot.usedBackup,
      };
      coverage.push(entry);

      if (slot.assigned.length < slot.required) {
        const reasons = assignments
          .filter((a) => a.processId === slot.process.id && !slot.assigned.includes(a.employeeId))
          .map((a) => ({
            employeeId: a.employeeId,
            reason: isFree(a) ? 'load limit' : roster[a.employeeId][day.date].status,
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

  return { days, roster, coverage, gaps, preferenceMisses };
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
    .filter((e) => !gap.assigned.includes(e.id) && load(e.id) + 0.3 <= e.maxLoad + 0.001)
    .sort((a, b) => (b.podId === podId) - (a.podId === podId) || load(a.id) - load(b.id))
    .slice(0, 3);
}

export function buildPlan(data, month) {
  const [y, m] = month.split('-').map(Number);
  const offs = planWeeklyOffs(data, monthDays(y, m));
  return { month, offs: Object.fromEntries(Object.entries(offs).map(([id, set]) => [id, [...set]])) };
}
