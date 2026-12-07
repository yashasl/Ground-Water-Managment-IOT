const today = new Date();
const shortMonth = new Intl.DateTimeFormat('en-IN', { month: 'short' });
const longMonth = new Intl.DateTimeFormat('en-IN', { month: 'long' });
const year = today.getFullYear();

const buildDailyUsage = (values) =>
  values.map((litres, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (values.length - 1 - index));

    return {
      date: date.toISOString().slice(0, 10),
      label: `${date.getDate()} ${shortMonth.format(date)}`,
      litres,
    };
  });

const dailyValues = [700, 800, 750, 850, 780, 860, 820, 770, 900, 830, 870, 850, 810, 810];

export const dailyUsage = buildDailyUsage(dailyValues);

export const weeklyUsage = [
  { label: 'Week 1', litres: 2380 },
  { label: 'Week 2', litres: 2560 },
  { label: 'Week 3', litres: 2410 },
  { label: 'Week 4', litres: 2790 },
  { label: 'Week 5', litres: 2880 },
  { label: 'Week 6', litres: 2670 },
  { label: 'Week 7', litres: 3010 },
  { label: 'Week 8', litres: 2860 },
];

export const monthlyUsage = [
  { label: 'Jul', litres: 9200 },
  { label: 'Aug', litres: 9600 },
  { label: 'Sep', litres: 10400 },
  { label: 'Oct', litres: 9900 },
  { label: 'Nov', litres: 10800 },
  { label: shortMonth.format(today), litres: 11400 },
];

export const currentUsage = {
  period: 'Current billing cycle',
  cycleLabel: '20 Nov - 19 Dec',
  consumed: 11400,
  allowance: 10000,
  remaining: 0,
  percentage: 114,
  excess: 1400,
  averageDaily: 813,
  projected: 12100,
  updatedAt: 'Today, 09:45',
};

export const demoUser = {
  id: 'usr_aarav',
  name: 'Aarav Sharma',
  email: 'aarav@example.com',
  phone: '+91 98765 40001',
  address: '12 Lake View Colony, Sector 4, Pune',
  role: 'user',
  accountStatus: 'active',
  householdId: 'HH-1042',
  householdName: 'Sharma Residence',
  allowance: 10000,
  joinedOn: '12 Aug 2025',
};

export const demoAdmin = {
  id: 'usr_admin',
  name: 'System Administrator',
  email: 'admin@groundwater.local',
  phone: '+91 98765 40000',
  address: 'Groundwater Board Office, Pune',
  role: 'admin',
  accountStatus: 'active',
  joinedOn: '01 Jan 2025',
};

export const demoAccounts = {
  admin: { ...demoAdmin, password: 'Admin@123' },
  user: { ...demoUser, password: 'User@123' },
};

export const outstandingPenalty = {
  id: 'PEN-2026-12-001',
  period: 'Current cycle',
  cycleLabel: '20 Nov - 19 Dec',
  allowance: 10000,
  consumed: 11400,
  excess: 1400,
  rate: 0.05,
  amount: 70,
  status: 'unpaid',
  generatedOn: '03 Dec 2026',
  dueDate: '19 Dec 2026',
};

export const paymentHistory = [
  {
    id: 'PAY-2026-11-021',
    orderId: 'order_demo_9f2a17',
    period: 'Oct cycle',
    amount: 50,
    status: 'paid',
    paidOn: '05 Nov 2026',
    method: 'Razorpay (demo)',
    receipt: 'RCPT-1042-11',
  },
  {
    id: 'PAY-2026-10-018',
    orderId: 'order_demo_7c14b2',
    period: 'Sep cycle',
    amount: 35,
    status: 'paid',
    paidOn: '06 Oct 2026',
    method: 'UPI (demo)',
    receipt: 'RCPT-1042-10',
  },
  {
    id: 'PAY-2026-09-014',
    orderId: 'order_demo_3e91aa',
    period: 'Aug cycle',
    amount: 60,
    status: 'failed',
    paidOn: '08 Sep 2026',
    method: 'Card (demo)',
    receipt: '-',
  },
  {
    id: 'PAY-2026-08-011',
    orderId: 'order_demo_1b77d0',
    period: 'Jul cycle',
    amount: 45,
    status: 'paid',
    paidOn: '04 Aug 2026',
    method: 'Razorpay (demo)',
    receipt: 'RCPT-1042-08',
  },
  {
    id: 'PAY-2026-07-009',
    orderId: 'order_demo_5a01fc',
    period: 'Jun cycle',
    amount: 30,
    status: 'paid',
    paidOn: '07 Jul 2026',
    method: 'UPI (demo)',
    receipt: 'RCPT-1042-07',
  },
];

export const paymentSummary = {
  totalPaid: 160,
  paidThisYear: 5,
  lastPaymentAmount: 50,
  lastPaymentDate: '05 Nov 2026',
  outstanding: 70,
  nextDue: '19 Dec 2026',
};

export const device = {
  id: 'dev_gw001',
  deviceId: 'GW001',
  name: 'Aarav household meter',
  household: 'Aarav Sharma',
  status: 'online',
  pumpStatus: 'restricted',
  lastSeen: '2 minutes ago',
  installedOn: '12 Aug 2025',
  firmware: 'v1.2.0',
  signal: -62,
  ipAddress: '192.168.1.42',
  uptime: '18d 4h',
  readingsToday: 6,
  flowRate: '0.0 L/min',
  activity: [
    { id: 1, label: 'Water reading received', detail: '810 L recorded by GW001', time: 'Today, 09:42', tone: 'info' },
    { id: 2, label: 'Pump command acknowledged', detail: 'Restriction state confirmed', time: 'Today, 09:40', tone: 'warning' },
    { id: 3, label: 'Allowance threshold crossed', detail: 'Consumption moved above 100%', time: 'Yesterday, 18:12', tone: 'danger' },
    { id: 4, label: 'Device heartbeat', detail: 'Signal strength -62 dBm', time: 'Yesterday, 17:00', tone: 'success' },
  ],
};

export const alerts = [
  {
    id: 'alert-1',
    type: 'danger',
    title: 'Monthly allowance exceeded',
    message: 'You have consumed 1,400 L more than the current cycle allowance. The pump has been restricted.',
  },
  {
    id: 'alert-2',
    type: 'warning',
    title: 'Penalty payment due',
    message: 'An outstanding penalty of ₹70 is due on 19 Dec 2026. Demo payment is available from the Payments page.',
  },
];

export const recentReadings = [
  { id: 'rdg-001', eventId: 'evt_gw001_0942', deviceId: 'GW001', litres: 810, recordedAt: 'Today, 09:42', status: 'verified' },
  { id: 'rdg-002', eventId: 'evt_gw001_0841', deviceId: 'GW001', litres: 740, recordedAt: 'Today, 08:41', status: 'verified' },
  { id: 'rdg-003', eventId: 'evt_gw001_0720', deviceId: 'GW001', litres: 790, recordedAt: 'Today, 07:20', status: 'verified' },
  { id: 'rdg-004', eventId: 'evt_gw001_2311', deviceId: 'GW001', litres: 860, recordedAt: 'Yesterday, 23:11', status: 'verified' },
  { id: 'rdg-005', eventId: 'evt_gw001_1905', deviceId: 'GW001', litres: 900, recordedAt: 'Yesterday, 19:05', status: 'verified' },
  { id: 'rdg-006', eventId: 'evt_gw001_1428', deviceId: 'GW001', litres: 820, recordedAt: 'Yesterday, 14:28', status: 'verified' },
  { id: 'rdg-007', eventId: 'evt_gw001_1033', deviceId: 'GW001', litres: 850, recordedAt: 'Yesterday, 10:33', status: 'verified' },
  { id: 'rdg-008', eventId: 'evt_gw001_0654', deviceId: 'GW001', litres: 700, recordedAt: 'Yesterday, 06:54', status: 'verified' },
];

export const adminStats = {
  totalHouseholds: 128,
  activeHouseholds: 121,
  totalDevices: 134,
  onlineDevices: 119,
  offlineDevices: 15,
  totalConsumption: 864200,
  outstandingPenalties: 2840,
  paymentsThisMonth: 46200,
  allowancesExceeded: 18,
  collectionRate: 92.4,
  averageConsumption: 6752,
  newHouseholds: 9,
};

export const households = [
  { id: 'HH-1042', name: 'Aarav Sharma', email: 'aarav@example.com', phone: '+91 98765 40001', address: 'Sector 4, Pune', deviceId: 'GW001', allowance: 10000, consumed: 11400, status: 'Exceeded', deviceStatus: 'online', penalty: 70, pump: 'Restricted' },
  { id: 'HH-2018', name: 'Meera Iyer', email: 'meera@example.com', phone: '+91 98765 40002', address: 'Kalyani Nagar, Pune', deviceId: 'GW002', allowance: 9000, consumed: 6240, status: 'Within limit', deviceStatus: 'online', penalty: 0, pump: 'Allowed' },
  { id: 'HH-3091', name: 'Rohan Patel', email: 'rohan@example.com', phone: '+91 98765 40003', address: 'Baner, Pune', deviceId: 'GW003', allowance: 12000, consumed: 12980, status: 'Exceeded', deviceStatus: 'online', penalty: 49, pump: 'Restricted' },
  { id: 'HH-4127', name: 'Fatima Khan', email: 'fatima@example.com', phone: '+91 98765 40004', address: 'Wakad, Pune', deviceId: 'GW004', allowance: 8500, consumed: 7100, status: 'Within limit', deviceStatus: 'offline', penalty: 0, pump: 'Allowed' },
  { id: 'HH-5204', name: 'Vikram Singh', email: 'vikram@example.com', phone: '+91 98765 40005', address: 'Kothrud, Pune', deviceId: 'GW005', allowance: 11000, consumed: 11050, status: 'Exceeded', deviceStatus: 'online', penalty: 3, pump: 'Restricted' },
  { id: 'HH-6310', name: 'Ananya Rao', email: 'ananya@example.com', phone: '+91 98765 40006', address: 'Hinjewadi, Pune', deviceId: 'GW006', allowance: 9500, consumed: 4800, status: 'Within limit', deviceStatus: 'online', penalty: 0, pump: 'Allowed' },
  { id: 'HH-7422', name: 'Kabir Mehta', email: 'kabir@example.com', phone: '+91 98765 40007', address: 'Aundh, Pune', deviceId: 'GW007', allowance: 10500, consumed: 10200, status: 'Warning', deviceStatus: 'online', penalty: 0, pump: 'Allowed' },
  { id: 'HH-8539', name: 'Diya Nair', email: 'diya@example.com', phone: '+91 98765 40008', address: 'Viman Nagar, Pune', deviceId: 'GW008', allowance: 8000, consumed: 8650, status: 'Exceeded', deviceStatus: 'offline', penalty: 33, pump: 'Restricted' },
];

export const adminDevices = [
  { id: 'GW001', name: 'Aarav household meter', household: 'Aarav Sharma', status: 'online', lastSeen: '2 min ago', pump: 'Restricted', firmware: 'v1.2.0', signal: -62, installedOn: '12 Aug 2025' },
  { id: 'GW002', name: 'Meera household meter', household: 'Meera Iyer', status: 'online', lastSeen: '1 min ago', pump: 'Allowed', firmware: 'v1.2.0', signal: -55, installedOn: '20 Aug 2025' },
  { id: 'GW003', name: 'Rohan household meter', household: 'Rohan Patel', status: 'online', lastSeen: '4 min ago', pump: 'Restricted', firmware: 'v1.1.9', signal: -67, installedOn: '02 Sep 2025' },
  { id: 'GW004', name: 'Fatima household meter', household: 'Fatima Khan', status: 'offline', lastSeen: '3 hr ago', pump: 'Allowed', firmware: 'v1.1.9', signal: -91, installedOn: '15 Sep 2025' },
  { id: 'GW005', name: 'Vikram household meter', household: 'Vikram Singh', status: 'online', lastSeen: '6 min ago', pump: 'Restricted', firmware: 'v1.2.0', signal: -70, installedOn: '28 Sep 2025' },
  { id: 'GW006', name: 'Ananya household meter', household: 'Ananya Rao', status: 'online', lastSeen: '1 min ago', pump: 'Allowed', firmware: 'v1.2.0', signal: -49, installedOn: '10 Oct 2025' },
  { id: 'GW007', name: 'Kabir household meter', household: 'Kabir Mehta', status: 'online', lastSeen: '8 min ago', pump: 'Allowed', firmware: 'v1.2.0', signal: -74, installedOn: '22 Oct 2025' },
  { id: 'GW008', name: 'Diya household meter', household: 'Diya Nair', status: 'offline', lastSeen: '6 hr ago', pump: 'Restricted', firmware: 'v1.1.7', signal: -88, installedOn: '05 Nov 2025' },
];

export const adminPenalties = [
  { id: 'PEN-2026-12-001', household: 'Aarav Sharma', householdId: 'HH-1042', period: 'Current cycle', excess: 1400, rate: 0.05, amount: 70, status: 'unpaid', dueDate: '19 Dec 2026' },
  { id: 'PEN-2026-12-002', household: 'Rohan Patel', householdId: 'HH-3091', period: 'Current cycle', excess: 980, rate: 0.05, amount: 49, status: 'unpaid', dueDate: '19 Dec 2026' },
  { id: 'PEN-2026-12-003', household: 'Diya Nair', householdId: 'HH-8539', period: 'Current cycle', excess: 650, rate: 0.05, amount: 33, status: 'unpaid', dueDate: '19 Dec 2026' },
  { id: 'PEN-2026-12-004', household: 'Vikram Singh', householdId: 'HH-5204', period: 'Current cycle', excess: 50, rate: 0.05, amount: 3, status: 'unpaid', dueDate: '19 Dec 2026' },
  { id: 'PEN-2026-11-014', household: 'Aarav Sharma', householdId: 'HH-1042', period: 'Oct cycle', excess: 1000, rate: 0.05, amount: 50, status: 'paid', dueDate: '19 Nov 2026' },
  { id: 'PEN-2026-11-018', household: 'Diya Nair', householdId: 'HH-8539', period: 'Oct cycle', excess: 700, rate: 0.05, amount: 35, status: 'paid', dueDate: '19 Nov 2026' },
  { id: 'PEN-2026-10-011', household: 'Rohan Patel', householdId: 'HH-3091', period: 'Sep cycle', excess: 1200, rate: 0.05, amount: 60, status: 'waived', dueDate: '19 Oct 2026' },
  { id: 'PEN-2026-09-006', household: 'Kabir Mehta', householdId: 'HH-7422', period: 'Aug cycle', excess: 600, rate: 0.05, amount: 30, status: 'paid', dueDate: '19 Sep 2026' },
];

export const adminPayments = [
  { id: 'PAY-2026-12-031', household: 'Meera Iyer', householdId: 'HH-2018', orderId: 'order_demo_2a91cf', amount: 0, status: 'not due', paidOn: '-', method: '-', period: 'Current cycle' },
  { id: 'PAY-2026-11-021', household: 'Aarav Sharma', householdId: 'HH-1042', orderId: 'order_demo_9f2a17', amount: 50, status: 'paid', paidOn: '05 Nov 2026', method: 'Razorpay (demo)', period: 'Oct cycle' },
  { id: 'PAY-2026-11-024', household: 'Rohan Patel', householdId: 'HH-3091', orderId: 'order_demo_8d02ea', amount: 60, status: 'paid', paidOn: '07 Nov 2026', method: 'UPI (demo)', period: 'Oct cycle' },
  { id: 'PAY-2026-11-027', household: 'Diya Nair', householdId: 'HH-8539', orderId: 'order_demo_6be410', amount: 35, status: 'paid', paidOn: '09 Nov 2026', method: 'Razorpay (demo)', period: 'Oct cycle' },
  { id: 'PAY-2026-10-018', household: 'Aarav Sharma', householdId: 'HH-1042', orderId: 'order_demo_7c14b2', amount: 35, status: 'paid', paidOn: '06 Oct 2026', method: 'UPI (demo)', period: 'Sep cycle' },
  { id: 'PAY-2026-10-022', household: 'Kabir Mehta', householdId: 'HH-7422', orderId: 'order_demo_4bc118', amount: 30, status: 'paid', paidOn: '10 Oct 2026', method: 'Razorpay (demo)', period: 'Sep cycle' },
  { id: 'PAY-2026-09-014', household: 'Aarav Sharma', householdId: 'HH-1042', orderId: 'order_demo_3e91aa', amount: 60, status: 'failed', paidOn: '08 Sep 2026', method: 'Card (demo)', period: 'Aug cycle' },
  { id: 'PAY-2026-09-017', household: 'Vikram Singh', householdId: 'HH-5204', orderId: 'order_demo_1a72bb', amount: 45, status: 'paid', paidOn: '11 Sep 2026', method: 'UPI (demo)', period: 'Aug cycle' },
];

export const adminAlerts = [
  { id: 'admin-alert-1', type: 'danger', title: '15 devices are offline', message: 'Three households have missed two consecutive heartbeats. Review the device register.' },
  { id: 'admin-alert-2', type: 'warning', title: '18 households exceeded allowance', message: 'Current cycle penalties total ₹2,840. Follow up with the highest consumers.' },
  { id: 'admin-alert-3', type: 'info', title: 'Collection rate is 92.4%', message: '₹46,200 has been collected this month across 214 successful demo payments.' },
];

export const reportData = {
  monthlyTrend: monthlyUsage,
  topConsumers: [...households]
    .sort((a, b) => b.consumed - a.consumed)
    .slice(0, 5)
    .map((row) => ({ label: row.name.split(' ')[0], litres: row.consumed })),
  statusDistribution: [
    { name: 'Online', value: 119, color: '#16a34a' },
    { name: 'Offline', value: 15, color: '#dc2626' },
  ],
  collection: [
    { name: 'Collected', value: 46200, color: '#1474c4' },
    { name: 'Outstanding', value: 2840, color: '#d97706' },
  ],
  summary: {
    totalConsumption: 864200,
    averageConsumption: 6752,
    collectionRate: 92.4,
    outstandingPenalties: 2840,
    activeDevices: 119,
    totalDevices: 134,
  },
};

// Demo-only entitlement figures (VITE_DEMO_MODE=true). Real values come from
// GET /api/water/entitlement.
export const entitlement = {
  period: 'daily',
  periodKey: 'demo',
  resetsAt: null,
  enforcementEnabled: true,
  freeAllowanceLitres: 2,
  consumedLitres: 1.4,
  freeUsedLitres: 1.4,
  remainingFreeLitres: 0.6,
  purchasedLitres: 0,
  paidUsedLitres: 0,
  remainingPaidLitres: 0,
  overdrawnLitres: 0,
  totalAvailableLitres: 0.6,
  exhausted: false,
  reason: 'WITHIN_FREE_ALLOWANCE',
};

export const userDashboard = {
  entitlement,
  currentUsage,
  dailyUsage,
  weeklyUsage,
  monthlyUsage,
  recentReadings,
  outstandingPenalty,
  device,
  alerts,
  paymentSummary,
};

export const adminDashboard = {
  stats: adminStats,
  dailyUsage,
  monthlyUsage,
  households,
  devices: adminDevices,
  penalties: adminPenalties,
  payments: adminPayments,
  alerts: adminAlerts,
  reportData,
};
