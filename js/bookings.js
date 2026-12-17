/*
  Mock data (sample data, not a real airline database).

  A real airline keeps bookings in a database on a server. Here they sit in this
  file so the project runs by double-clicking index.html.

  departureInHours = how many hours from "now" the flight leaves. A relative time
  means the check-in window rule can always be demonstrated.
*/

const HOUR = 60 * 60 * 1000;

const BOOKINGS = [
  {
    pnr: "ABC123", ticket: "098-2145678901", lastName: "David",
    flight: "SK 204", fromCode: "HYD", fromCity: "Hyderabad", toCode: "DEL", toCity: "Delhi",
    terminal: "T1", international: false, departureInHours: 24,
    contact: { phone: "9876543210", email: "maneesh@example.com" },
    passengers: [
      { name: "Maneesh David", type: "Adult", seat: "14A" },
      { name: "Sneha David",   type: "Adult", seat: "14B" },
      { name: "Aarav David",   type: "Infant", infantOf: 0 }
    ],
    demo: "Family: 2 adults and 1 infant. Full flow, seats, lounge"
  },
  {
    pnr: "DEF321", ticket: "098-2145678902", lastName: "Samuel",
    flight: "SK 330", fromCode: "BLR", fromCity: "Bengaluru", toCode: "CCU", toCity: "Kolkata",
    terminal: "T1", international: false, departureInHours: 6,
    contact: { phone: "9123456780", email: "lakshmi@example.com" },
    passengers: [{ name: "Lakshmi Samuel", type: "Adult", seat: "12C" }],
    demo: "One passenger. Lounge is in another terminal"
  },
  {
    pnr: "DXB202", ticket: "098-2145678903", lastName: "Joseph",
    flight: "SK 971", fromCode: "HYD", fromCity: "Hyderabad", toCode: "DXB", toCity: "Dubai",
    terminal: "T1", international: true, departureInHours: 20,
    contact: { phone: "9000011111", email: "rahul@example.com" },
    passengers: [{ name: "Rahul Joseph", type: "Adult", seat: "13A" }],
    demo: "International: passport details, closes 2 hours before"
  },
  {
    pnr: "XYZ789", ticket: "098-2145678904", lastName: "Isaac",
    flight: "SK 507", fromCode: "BOM", fromCity: "Mumbai", toCode: "MAA", toCity: "Chennai",
    terminal: "T2", international: false, departureInHours: 72,
    contact: { phone: "9988776655", email: "anita@example.com" },
    passengers: [{ name: "Anita Isaac", type: "Adult", seat: "16D" }],
    demo: "Too early: check-in not open yet"
  },
  {
    pnr: "LMN456", ticket: "098-2145678905", lastName: "Daniel",
    flight: "SK 811", fromCode: "DEL", fromCity: "Delhi", toCode: "GOI", toCity: "Goa",
    terminal: "T3", international: false, departureInHours: 0.5,
    contact: { phone: "9012345678", email: "imran@example.com" },
    passengers: [{ name: "Imran Daniel", type: "Adult", seat: "11B" }],
    demo: "Too late: check-in is closed"
  },
  {
    pnr: "SPL900", ticket: "098-2145678906", lastName: "Abraham",
    flight: "SK 150", fromCode: "CCU", fromCity: "Kolkata", toCode: "HYD", toCity: "Hyderabad",
    terminal: "T2", international: false, departureInHours: 10, specialAssistance: true,
    contact: { phone: "9811122233", email: "abraham@example.com" },
    passengers: [{ name: "Gopal Abraham", type: "Adult", seat: "10C" }],
    demo: "Special assistance requested: counter check-in only"
  },
  {
    pnr: "PAY404", ticket: "098-2145678907", lastName: "Thomas",
    flight: "SK 620", fromCode: "MAA", fromCity: "Chennai", toCode: "BOM", toCity: "Mumbai",
    terminal: "T1", international: false, departureInHours: 10, paymentPending: true,
    contact: { phone: "9822233344", email: "thomas@example.com" },
    passengers: [{ name: "Divya Thomas", type: "Adult", seat: "18F" }],
    demo: "Pending payment: pay first, then check in"
  }
];

/* Seats already taken on every sample flight. */
const TAKEN_SEATS = ["10A", "10B", "11C", "12D", "13E", "15F", "16A", "17B"];

/* Rows 10 and 11 are shown as extra-legroom rows (free in this demo). */
const EXTRA_LEGROOM_ROWS = [10, 11];

/* Turn "hours from now" into a real Date (rounded to 5 minutes). */
BOOKINGS.forEach(function (b) {
  const t = Date.now() + b.departureInHours * HOUR;
  b.departure = new Date(Math.round(t / 300000) * 300000);
});

/*
  Demo debit cards and lounges (made-up names, not real bank offers).
  Real programmes differ by bank: many ask for a minimum spend in a quarter,
  give a limited number of visits, and verify entry with a voucher or a card check.
  spend = what the cardholder spent this quarter (in rupees), minSpend = what the card needs.
*/
const CARDS = [
  { id: "none",     name: "No card / not using a card",          benefit: false },
  { id: "classic",  name: "SkyBank Classic Debit",               benefit: false },
  { id: "gold",     name: "SkyBank Gold Debit",                  benefit: true, perQuarter: 2, left: 2, minSpend: 5000,  spend: 7200 },
  { id: "platinum", name: "SkyBank Platinum Debit",              benefit: true, perQuarter: 4, left: 3, minSpend: 10000, spend: 12500 },
  { id: "lowspend", name: "SkyBank Platinum Debit (low spend)",  benefit: true, perQuarter: 4, left: 4, minSpend: 10000, spend: 3200 },
  { id: "titanium", name: "SkyBank Titanium Debit (visits used)", benefit: true, perQuarter: 2, left: 0, minSpend: 5000,  spend: 9000 }
];

/* Partner lounges by departure airport. Airports not listed have none. */
const LOUNGES = {
  HYD: { name: "SkyLounge Hyderabad", terminal: "T1", where: "Terminal 1, near Gate 5" },
  DEL: { name: "SkyLounge Delhi",     terminal: "T3", where: "Terminal 3, level 2" },
  BLR: { name: "SkyLounge Bengaluru", terminal: "T2", where: "Terminal 2, near Gate 12" },
  BOM: { name: "SkyLounge Mumbai",    terminal: "T2", where: "Terminal 2, level 1" }
};

const LOUNGE_HOURS_BEFORE = 3; // lounge entry opens 3 hours before departure
const LOUNGE_STAY_HOURS = 2;   // typical maximum stay
