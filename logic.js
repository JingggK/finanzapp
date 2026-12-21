// Reine Rechenlogik ohne Oberfläche. Beträge sind immer ganze Cent.

export const CATEGORIES = [
  { id: 'wohnen', name: 'Wohnen', emoji: '🏠', color: '#338ced' },
  { id: 'essen', name: 'Essen', emoji: '🛒', color: '#e76624' },
  { id: 'transport', name: 'Transport', emoji: '🚆', color: '#00a888' },
  { id: 'freizeit', name: 'Freizeit', emoji: '🎉', color: '#d28e05' },
  { id: 'shopping', name: 'Shopping', emoji: '🛍️', color: '#e24d8b' },
  { id: 'gesundheit', name: 'Gesundheit', emoji: '💊', color: '#0aac23' },
  { id: 'abos', name: 'Abos & Versicherung', emoji: '📄', color: '#9887ef' },
  { id: 'reisen', name: 'Reisen', emoji: '✈️', color: '#eb6263' },
  { id: 'spontan', name: 'Spontan', emoji: '⚡', color: '#8a8a8a' },
  { id: 'sonstiges', name: 'Sonstiges', emoji: '📦', color: '#8a8a8a' },
];
const CUSTOM_COLOR = '#8a8a8a';
export const MAX_CENTS = 99_999_999_99;

export const emptyState = () => ({ version: 1, entries: [], recurring: [], budgets: {}, custom: [] });

export const allCategories = (state) => [
  ...CATEGORIES,
  ...state.custom.map((c) => ({ ...c, color: CUSTOM_COLOR })),
];

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (date) => date.slice(0, 7);
const monthIndex = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
export const addMonths = (m, n) => {
  const i = monthIndex(m) + n;
  return `${String(Math.floor(i / 12)).padStart(4, '0')}-${pad((i % 12) + 1)}`;
};
const daysIn = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();

/** "1.234,56", "12,5", "12.50" oder "1.234" -> Cent; null bei ungültiger Eingabe. */
export function parseAmount(text) {
  let s = String(text).replace(/[\s€]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+([.,]\d{1,2})?$/.test(s)) return null;
  const [euros, dec = ''] = s.split(/[.,]/);
  const cents = Number(euros) * 100 + Number(dec.padEnd(2, '0'));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const formatEuro = (cents) => euro.format(cents / 100);
export const amountForInput = (cents) => (cents / 100).toFixed(2).replace('.', ',');

/** Fällt der Dauerposten in diesen Monat? */
export function occursIn(r, month) {
  const start = monthOf(r.start);
  if (month < start || (r.from && month < r.from) || (r.to && month > r.to)) return false;
  return (monthIndex(month) - monthIndex(start)) % r.interval === 0;
}

/** Alle Buchungen eines Monats, Dauerposten eingerechnet, neueste zuerst. */
export function monthItems(state, month) {
  const fixed = state.recurring.filter((r) => occursIn(r, month)).map((r) => ({
    id: r.id, type: r.type, cents: r.cents, cat: r.cat, note: r.note, recurring: true,
    date: `${month}-${pad(Math.min(Number(r.start.slice(8)), daysIn(month)))}`,
  }));
  return [...state.entries.filter((e) => monthOf(e.date) === month), ...fixed]
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function summary(state, month) {
  const out = { income: 0, expenses: 0, rest: 0, byCategory: {} };
  for (const i of monthItems(state, month)) {
    if (i.type === 'in') out.income += i.cents;
    else {
      out.expenses += i.cents;
      out.byCategory[i.cat] = (out.byCategory[i.cat] || 0) + i.cents;
    }
  }
  out.rest = out.income - out.expenses;
  return out;
}

export const TIP_NOTE = 'Trinkgeld';

/** Eintrag aus der Schnelleingabe: Trinkgeld ist eine Einnahme, Spontanes eine Ausgabe. */
export const quickEntry = (kind, cents, date, id) => (kind === 'tip'
  ? { id, type: 'in', cents, cat: null, note: TIP_NOTE, date }
  : { id, type: 'out', cents, cat: 'spontan', note: '', date });

export function quickTotals(state, month) {
  const sum = (match) => monthItems(state, month).filter(match).reduce((n, i) => n + i.cents, 0);
  return {
    tips: sum((i) => i.type === 'in' && i.note.trim().toLowerCase() === TIP_NOTE.toLowerCase()),
    spontaneous: sum((i) => i.type === 'out' && i.cat === 'spontan'),
  };
}

export function budgetStatus(spent, limit) {
  if (spent > limit) return 'over';
  return spent >= limit * 0.8 ? 'near' : 'ok';
}

/** Beendet einen Dauerposten ab `month`; frühere Monate bleiben unverändert. */
export function endRecurring(list, id, month) {
  return list.flatMap((r) => {
    if (r.id !== id) return [r];
    const first = r.from && r.from > monthOf(r.start) ? r.from : monthOf(r.start);
    return first >= month ? [] : [{ ...r, to: addMonths(month, -1) }];
  });
}

/** Ändert einen Dauerposten ab `month`; frühere Monate behalten die alten Werte. */
export function changeRecurring(list, id, next, month, newId) {
  const old = list.find((r) => r.id === id);
  if (!old) return list;
  const rest = endRecurring(list, id, month);
  const split = rest.some((r) => r.id === id);
  const from = split ? month : old.from;
  return [...rest, { ...next, id: split ? newId : id, ...(from ? { from } : {}) }];
}

const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && isMonth(s.slice(0, 7))
  && Number(s.slice(8)) >= 1 && Number(s.slice(8)) <= daysIn(s.slice(0, 7));

/** Prüft geladene Daten bzw. eine Sicherung. Wirft einen Fehler, statt still etwas zu verlieren. */
export function validateState(raw) {
  const bad = () => { throw new Error('Die Datei ist keine gültige Sicherung dieser App.'); };
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(raw) || raw.version !== 1 || !isObj(raw.budgets)) bad();
  if (![raw.entries, raw.recurring, raw.custom].every(Array.isArray)) bad();
  const str = (x) => typeof x === 'string';
  const cents = (x) => Number.isInteger(x) && x > 0 && x <= MAX_CENTS;
  const ids = new Set();
  const newId = (x) => str(x) && x !== '' && !ids.has(x) && !!ids.add(x);
  const custom = raw.custom.map((c) => {
    if (!isObj(c) || !newId(c.id) || !str(c.name) || !str(c.emoji) || CATEGORIES.some((k) => k.id === c.id)) bad();
    return { id: c.id, name: c.name, emoji: c.emoji };
  });
  const known = new Set([...CATEGORIES, ...custom].map((c) => c.id));
  const base = (e) => {
    if (!isObj(e) || !newId(e.id) || !['in', 'out'].includes(e.type) || !cents(e.cents) || !str(e.note)) bad();
    if (e.type === 'out' && !known.has(e.cat)) bad();
    return { id: e.id, type: e.type, cents: e.cents, cat: e.type === 'out' ? e.cat : null, note: e.note };
  };
  const entries = raw.entries.map((e) => {
    const b = base(e);
    if (!isDate(e.date)) bad();
    return { ...b, date: e.date };
  });
  const recurring = raw.recurring.map((r) => {
    const b = base(r);
    if (!isDate(r.start) || ![1, 3, 12].includes(r.interval)) bad();
    if ((r.from && !isMonth(r.from)) || (r.to && !isMonth(r.to))) bad();
    return { ...b, start: r.start, interval: r.interval, ...(r.from && { from: r.from }), ...(r.to && { to: r.to }) };
  });
  const budgets = {};
  for (const [k, v] of Object.entries(raw.budgets)) {
    if (!known.has(k) || !cents(v)) bad();
    budgets[k] = v;
  }
  return { version: 1, entries, recurring, budgets, custom };
}
