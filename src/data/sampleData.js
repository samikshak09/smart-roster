// Fictional sample data: 32 employees, 4 pods, 25 brands (20 single-person).
// calendar: '365' | 'NO_HOLIDAYS' | 'NO_SUN_HOLIDAYS'
// Weekday numbers: 0 = Sunday ... 6 = Saturday

const NAMES = [
  'Aarav', 'Diya', 'Kabir', 'Isha', 'Rohan', 'Meera', 'Vivaan', 'Anaya',
  'Arjun', 'Sara', 'Dev', 'Nisha', 'Yash', 'Tara', 'Neil', 'Pooja',
  'Aditya', 'Riya', 'Karan', 'Sneha', 'Manav', 'Zoya', 'Om', 'Kavya',
  'Farhan', 'Aisha', 'Nikhil', 'Priya', 'Rahul', 'Simran', 'Tanvi', 'Varun',
];

const BRANDS = [
  'GlowKart', 'UrbanThread', 'BrewBox', 'PetNest', 'FitFuel', 'HomeHue',
  'KidoLand', 'SoleStreet', 'PureLeaf', 'GadgetGo', 'AuraSkin', 'SnackSutra',
  'BloomBay', 'TrailPeak', 'DesiWeave', 'NutriNest', 'LumeDecor', 'ChaiCraft',
  'ZenSleep', 'InkWell', 'VeloGear', 'MintMuse', 'CocoaCo', 'Saffron&Co', 'AquaPure',
];

// Team size of each brand, grouped by pod
const POD_PLAN = [
  { name: 'Falcon', brands: [1, 1, 1, 1, 1, 3] },
  { name: 'Orion', brands: [1, 1, 1, 1, 1, 3] },
  { name: 'Nova', brands: [1, 1, 1, 1, 1, 2] },
  { name: 'Atlas', brands: [1, 1, 1, 1, 1, 2, 2] },
];

const SINGLE_SETS = [
  [['CS', '365'], ['ACC', 'NO_SUN_HOLIDAYS']],
  [['CS', 'NO_HOLIDAYS'], ['NDR', 'NO_SUN_HOLIDAYS']],
  [['CS', 'NO_SUN_HOLIDAYS'], ['RETENTION', 'NO_SUN_HOLIDAYS']],
];

export const pods = [];
export const employees = [];
export const brands = [];
export const processes = [];
export const assignments = [];

const LOAD = 0.3;

// Each pod works one shift, so people never clash with their own backups
const SHIFTS = ['Morning', 'Morning', 'Evening', 'Evening'];
let shift = 'Morning';

function addProcess(brandId, type, calendar, minStaff = 1, minStaffByDay = {}) {
  const id = `${brandId}-${type}`;
  processes.push({ id, brandId, type, calendar, minStaff, minStaffByDay, shift });
  return id;
}

function assign(employeeId, processId, role) {
  assignments.push({ employeeId, processId, role, load: LOAD });
}

POD_PLAN.forEach((plan, p) => {
  const podId = `pod${p + 1}`;
  const singles = [];
  shift = SHIFTS[p];

  plan.brands.forEach((size) => {
    const b = brands.length;
    const brandId = `b${b + 1}`;
    brands.push({ id: brandId, name: BRANDS[b], podId });

    const team = Array.from({ length: size }, () => {
      const n = employees.length;
      const emp = {
        id: `e${n + 1}`,
        name: NAMES[n],
        podId,
        preferredOff: n % 7,
        fixedOff: null,
        maxLoad: 1.2,
      };
      employees.push(emp);
      return emp.id;
    });

    if (size === 1) {
      const procs = SINGLE_SETS[b % 3].map(([type, cal]) => addProcess(brandId, type, cal));
      procs.forEach((pid) => assign(team[0], pid, 'primary'));
      singles.push({ employeeId: team[0], procs });
      return;
    }

    // Shared brands: some processes have two people, others one
    const layout = size === 3
      ? [
          [addProcess(brandId, 'CS', '365', 2, { 0: 1 }), [0, 1]],
          [addProcess(brandId, 'ACC', 'NO_SUN_HOLIDAYS'), [1]],
          [addProcess(brandId, 'NDR', 'NO_HOLIDAYS'), [2]],
        ]
      : [
          [addProcess(brandId, 'CS', 'NO_HOLIDAYS'), b === 24 ? [0, 1] : [0]],
          [addProcess(brandId, 'NDR', 'NO_SUN_HOLIDAYS'), [1]],
        ];

    // Different fixed weekly offs inside one brand (Sunday, Wednesday, Friday)
    if (size >= 2) team.forEach((id, i) => { employees.find((e) => e.id === id).fixedOff = [0, 3, 5][i]; });

    layout.forEach(([pid, primary]) => {
      team.forEach((emp, i) => assign(emp, pid, primary.includes(i) ? 'primary' : 'backup'));
    });
  });

  pods.push({ id: podId, name: plan.name, leadId: singles[0].employeeId });

  // Each single-person brand is backed up by the next person in the pod
  singles.forEach((s, i) => {
    const backup = singles[(i + 1) % singles.length].employeeId;
    s.procs.forEach((pid) => assign(backup, pid, 'backup'));
  });
});

export const holidays = [{ date: '2027-01-26', name: 'Republic Day' }];

export const leaves = [
  { employeeId: 'e1', date: '2027-01-12', type: 'leave' }, // single-person brand
  { employeeId: 'e1', date: '2027-01-13', type: 'leave' },
  { employeeId: 'e6', date: '2027-01-18', type: 'leave' }, // 3-person brand
  { employeeId: 'e10', date: '2027-01-22', type: 'comp-off' },
];