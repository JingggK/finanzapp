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

/** carryFrom: ab diesem Monat wird der Rest in den Folgemonat übernommen (null = aus). */
export const emptyState = (carryFrom = null) => ({
  version: 1, entries: [], recurring: [], budgets: {}, custom: [], goals: [], debts: [], accounts: [], transfers: [], rewards: [], purchases: [], treats: [], settings: { carryFrom },
});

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
/** Verbleibende Tage im Monat, heute eingeschlossen. */
export const daysLeft = (date) => daysIn(monthOf(date)) - Number(date.slice(8)) + 1;
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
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
    id: r.id, type: r.type, cents: r.cents, cat: r.cat, note: r.note, recurring: true, date: dueDate(r, month),
    ...(r.account && { account: r.account }),
  }));
  return [...state.entries.filter((e) => monthOf(e.date) === month), ...fixed]
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function summary(state, month) {
  const out = { income: 0, expenses: 0, saved: savedBetween(state, month, month), rest: 0, byCategory: {} };
  for (const i of monthItems(state, month)) {
    if (i.type === 'in') out.income += i.cents;
    else {
      out.expenses += i.cents;
      out.byCategory[i.cat] = (out.byCategory[i.cat] || 0) + i.cents;
    }
  }
  out.rest = out.income - out.expenses - out.saved;
  return out;
}

/** Wie oft fällt der Dauerposten zwischen zwei Monaten (einschließlich) an? */
export function occurrences(r, from, to) {
  const start = monthIndex(monthOf(r.start));
  const lo = Math.max(start, monthIndex(from), r.from ? monthIndex(r.from) : -Infinity);
  const hi = Math.min(monthIndex(to), r.to ? monthIndex(r.to) : Infinity);
  return Math.max(0, Math.floor((hi - start) / r.interval) - Math.ceil((lo - start) / r.interval) + 1);
}

const savedBetween = (state, from, to) => state.goals.flatMap((g) => g.deposits)
  .filter((d) => monthOf(d.date) >= from && monthOf(d.date) <= to).reduce((n, d) => n + d.cents, 0);

/** Was aus den Vormonaten übrig ist (oder fehlt). */
export function carryInto(state, month) {
  const from = state.settings.carryFrom;
  if (!from || month <= from) return 0;
  const to = addMonths(month, -1);
  const signed = (i) => (i.type === 'in' ? i.cents : -i.cents);
  return state.entries.filter((e) => monthOf(e.date) >= from && monthOf(e.date) <= to).reduce((n, e) => n + signed(e), 0)
    + state.recurring.reduce((n, r) => n + signed(r) * occurrences(r, from, to), 0)
    - savedBetween(state, from, to);
}

const dueDate = (r, month) => `${month}-${pad(Math.min(Number(r.start.slice(8)), daysIn(month)))}`;
const signedCents = (i) => (i.type === 'in' ? i.cents : -i.cents);

/** Kontostand als Text -> Cent; anders als bei Ausgaben ist 0 erlaubt. */
export const parseBalance = (text) => (/^0+([.,]0{1,2})?$/.test(String(text).replace(/[\s€]/g, '')) ? 0 : parseAmount(text));

/** Summe aller Bewegungen eines Kontos seit dem Tag, an dem sein Stand eingetragen wurde. */
function movements(state, id, since, date) {
  let sum = 0;
  for (const e of state.entries) if (e.account === id && e.date >= since && e.date <= date) sum += signedCents(e);
  for (const t of state.transfers) {
    if (t.date < since || t.date > date) continue;
    if (t.from === id) sum -= t.cents;
    if (t.to === id) sum += t.cents;
  }
  // Fixkosten vom Tag der Eingabe stecken schon im eingetragenen Stand, erst spätere zählen.
  for (const r of state.recurring) {
    if (r.account !== id) continue;
    for (let m = monthOf(since); m <= monthOf(date); m = addMonths(m, 1)) {
      const due = dueDate(r, m);
      if (occursIn(r, m) && due > since && due <= date) sum += signedCents(r);
    }
  }
  return sum;
}
export const accountBalance = (state, account, date) => account.offset + movements(state, account.id, account.since, date);

/** Trägt den heutigen Stand ein. Was heute schon gebucht ist, gilt als darin enthalten. */
export const setBalance = (state, account, cents, date) => ({ ...account, since: date, offset: cents - movements(state, account.id, date, date) });

/** Sieht das Konto nach Bargeld aus? Dann ist es von sich aus zum Ausgeben da. */
export const isWallet = (a) => a.emoji === '👛' || /geldbeutel|geldb[öo]rse|portemonnaie|bargeld/i.test(a.name);

/** Konten, deren Geld ausgegeben werden darf. Ist keins freigegeben, zählen alle. */
export function spendable(state) {
  const free = state.accounts.filter((a) => a.spend !== false);
  return free.length ? free : state.accounts;
}

/**
 * Geld zum Ausgeben bis Monatsende. Geschützte Konten und was dort ab- oder eingeht, bleiben außen vor.
 * Sparziele werden zuerst durch das geschützte Geld gedeckt.
 */
export function available(state, date, everything = false) {
  const free = everything ? state.accounts : spendable(state);
  const limited = free.length < state.accounts.length;
  const counts = (i) => !limited || free.some((a) => a.id === i.account);
  const coming = monthItems(state, monthOf(date)).filter((i) => i.date > date && counts(i));
  const sum = (type) => coming.filter((i) => i.type === type).reduce((n, i) => n + i.cents, 0);
  const balance = (list) => list.reduce((n, a) => n + accountBalance(state, a, date), 0);
  const total = balance(free);
  const guarded = balance(state.accounts) - total;
  const goals = state.goals.reduce((n, g) => n + goalSaved(g), 0);
  const out = { total, guarded, limited, comingIn: sum('in'), comingOut: sum('out'), reserved: Math.max(0, goals - Math.max(0, guarded)) };
  return { ...out, left: total + out.comingIn - out.comingOut - out.reserved };
}

/** Was einem Konto bis Monatsende fehlt, um die noch offenen Buchungen zu decken (0 = reicht). */
export function shortfall(state, account, date) {
  const end = monthItems(state, monthOf(date)).filter((i) => i.date > date && i.account === account.id)
    .reduce((n, i) => n + signedCents(i), accountBalance(state, account, date));
  return Math.max(0, -end);
}

/** Voraussichtlicher Rest auf allen Konten am Ende eines späteren Monats. */
export function projected(state, month, date) {
  let left = available(state, date, true).left;
  for (let m = addMonths(monthOf(date), 1); m <= month; m = addMonths(m, 1)) left += summary(state, m).rest;
  return left;
}

/** Entfernt ein Konto; Buchungen bleiben erhalten, nur ohne Zuordnung. */
export function removeAccount(state, id) {
  const free = (i) => { if (i.account !== id) return i; const { account, ...rest } = i; return rest; };
  return {
    ...state, accounts: state.accounts.filter((a) => a.id !== id), entries: state.entries.map(free), recurring: state.recurring.map(free),
    transfers: state.transfers.map((t) => ({ ...t, from: t.from === id ? null : t.from, to: t.to === id ? null : t.to })).filter((t) => t.from || t.to),
  };
}

export const goalSaved = (goal) => goal.deposits.reduce((n, d) => n + d.cents, 0);

/** Jahreswerte; Monate nach `lastMonth` zählen noch nicht. */
export function yearSummary(state, year, lastMonth) {
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${pad(i + 1)}`;
    return { month, ...(month <= lastMonth ? summary(state, month) : { income: 0, expenses: 0, saved: 0, rest: 0, byCategory: {} }) };
  });
  const total = { income: 0, expenses: 0, saved: 0, rest: 0, byCategory: {} };
  for (const m of months) {
    for (const k of ['income', 'expenses', 'saved', 'rest']) total[k] += m[k];
    for (const [c, n] of Object.entries(m.byCategory)) total.byCategory[c] = (total.byCategory[c] || 0) + n;
  }
  return { months, total, active: months.filter((m) => m.expenses > 0).length };
}

/** Häufige Ausgaben der letzten 90 Tage mit dem zuletzt bezahlten Betrag. */
export function frequentExpenses(state, date, max = 4) {
  const groups = new Map();
  for (const e of state.entries) {
    const age = daysBetween(e.date, date);
    if (e.type !== 'out' || !e.note || age < 0 || age > 90) continue;
    const key = e.note.toLowerCase();
    const g = groups.get(key) ?? { count: 0, last: e };
    groups.set(key, { count: g.count + 1, last: e.date >= g.last.date ? e : g.last });
  }
  return [...groups.values()].filter((g) => g.count >= 2).sort((a, b) => b.count - a.count).slice(0, max)
    .map(({ last }) => ({ note: last.note, cents: last.cents, cat: last.cat }));
}

/** Sucht in Notiz und Kategorie. Dauerposten zählen so oft, wie sie bis `lastMonth` angefallen sind. */
export function search(state, query, lastMonth) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const result = { entries: [], recurring: [], income: 0, expenses: 0 };
  if (!words.length) return result;
  const names = Object.fromEntries(allCategories(state).map((c) => [c.id, c.name]));
  const hit = (i) => {
    const text = `${i.note} ${i.type === 'in' ? 'Einnahme' : names[i.cat]}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  result.entries = state.entries.filter(hit).sort((a, b) => b.date.localeCompare(a.date));
  result.recurring = state.recurring.filter(hit).map((item) => ({ item, count: occurrences(item, monthOf(item.start), lastMonth) })).filter((x) => x.count);
  const add = (i, n) => { result[i.type === 'in' ? 'income' : 'expenses'] += i.cents * n; };
  result.entries.forEach((e) => add(e, 1));
  result.recurring.forEach((x) => add(x.item, x.count));
  return result;
}

export const TIP_NOTE = 'Trinkgeld';

/** Trinkgeld heißt „Trinkgeld …“ oder enthält das Kürzel TG als eigenes Wort. */
export const isTip = (note) => /^\s*trinkgeld|(^|\s)tg(?=$|[\s.:,;/-])/i.test(note);

const KEYWORDS = {
  essen: ['einkauf', 'supermarkt', 'rewe', 'edeka', 'aldi', 'lidl', 'netto', 'penny', 'kaufland', 'bäcker', 'döner', 'pizza', 'burger', 'restaurant', 'mensa', 'kaffee', 'café', 'cafe', 'mcdonald', 'imbiss', 'eisdiele', 'essen', 'getränke'],
  transport: ['bahn', 'ticket', 'tanken', 'tankstelle', 'taxi', 'uber', 'parken', 'benzin', 'busfahr'],
  freizeit: ['shisha', 'kino', 'kneipe', 'club', 'party', 'konzert', 'bowling', 'cocktail', 'feiern'],
  shopping: ['kleidung', 'schuhe', 'zara', 'h&m', 'amazon', 'zalando', 'geschenk', 'ikea'],
  gesundheit: ['apotheke', 'arzt', 'drogerie', 'rossmann', 'friseur', 'fitness'],
  abos: ['netflix', 'spotify', 'versicherung', 'handyvertrag'],
  reisen: ['hotel', 'flug', 'urlaub', 'airbnb', 'hostel'],
};

// Passende Bilder zu bekannten Namen. Bewusst Emojis statt Firmenlogos: Logos sind geschützte Marken.
const PICTURES = [
  ['📱', ['telekom', 'vodafone', 'o2', '1&1', 'congstar', 'handy', 'aldi talk', 'internet', 'wlan']],
  ['💶', ['trinkgeld', 'tg']], ['💼', ['gehalt', 'lohn']],
  ['🛒', ['einkauf', 'supermarkt', 'rewe', 'edeka', 'aldi', 'lidl', 'netto', 'penny', 'kaufland', 'norma', 'getränke']],
  ['🧴', ['dm', 'rossmann', 'drogerie', 'müller']], ['💊', ['apotheke', 'arzt']], ['💇', ['friseur', 'barber']],
  ['💨', ['shisha']], ['🍺', ['bar', 'kneipe', 'bier', 'club']], ['🍸', ['cocktail']], ['🎉', ['party', 'feiern']],
  ['🥙', ['döner', 'dürüm', 'kebab']], ['🍕', ['pizza']], ['🍔', ['burger', 'mcdonald', 'mcces', 'kfc']], ['☕', ['kaffee', 'café', 'cafe', 'starbucks']],
  ['🥐', ['bäcker']], ['🍽️', ['restaurant', 'essen gehen', 'imbiss', 'mensa', 'lieferando', 'wolt']], ['🍦', ['eis']],
  ['⛽', ['tanken', 'tankstelle', 'benzin', 'shell', 'aral', 'esso']], ['🚆', ['bahn', 'db', 'ticket', 'deutschlandticket', 'zug', 'bus']], ['🚕', ['taxi', 'uber', 'bolt']], ['🅿️', ['parken']],
  ['🚗', ['auto', 'kfz', 'werkstatt']], ['🎬', ['netflix', 'disney', 'prime video', 'kino', 'sky', 'dazn']], ['🎵', ['spotify', 'musik', 'konzert']],
  ['🎮', ['playstation', 'xbox', 'steam', 'nintendo', 'gaming']], ['📦', ['amazon', 'paket']], ['👕', ['kleidung', 'zara', 'h&m', 'zalando', 'primark']], ['👟', ['schuhe', 'nike', 'adidas']],
  ['🎁', ['geschenk']], ['🛋️', ['ikea', 'möbel']], ['🏠', ['miete', 'wohnung', 'nebenkosten']], ['⚡', ['strom', 'gas', 'heizung']], ['🛡️', ['versicherung', 'haftpflicht']],
  ['🏋️', ['fitness', 'gym', 'mcfit', 'studio']], ['✈️', ['flug', 'urlaub', 'reise']], ['🏨', ['hotel', 'airbnb', 'hostel']], ['🎳', ['bowling']],
  ['💳', ['paypal', 'klarna', 'kredit', 'rate']], ['🏦', ['bank', 'sparkasse', 'revolut', 'gebühr']], ['📺', ['rundfunk', 'gez']], ['🚬', ['zigaretten', 'tabak', 'vape']],
];
/** Bild zu einem Eintrag: passend zum Namen, sonst null (dann nimmt die App das Kategorie-Bild). */
export function pictureFor(note) {
  const n = ` ${String(note).toLowerCase()} `;
  for (const [pic, words] of PICTURES) if (words.some((w) => (w.length <= 3 ? new RegExp(`(^|[^a-zäöüß])${w.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}($|[^a-zäöüß])`).test(n) : n.includes(w)))) return pic;
  return null;
}

/** Kategorie zu einem Namen: zuerst wie beim letzten Mal, dann nach Stichwort, sonst Spontan. */
export function guessCategory(state, name) {
  const n = name.toLowerCase();
  if (!n) return 'spontan';
  const last = state.entries.filter((e) => e.type === 'out' && e.note.toLowerCase() === n)
    .reduce((best, e) => (!best || e.date >= best.date ? e : best), null);
  if (last) return last.cat;
  return Object.keys(KEYWORDS).find((cat) => KEYWORDS[cat].some((w) => n.includes(w))) ?? 'spontan';
}

/** "einkaufen -20", "20 döner" oder "trinkgeld 5" -> { name, cents, type }; null ohne gültigen Betrag. */
export function parseQuick(text) {
  const s = String(text).replace(/[–—−]/g, '-').replace(/\s+/g, ' ').trim();
  const unit = '(?:€|euro|eur)?';
  let name, sign, amount;
  let m = s.match(new RegExp(`^(.*?)\\s*([+-]?)\\s*(\\d[\\d.,]*)\\s*${unit}$`, 'i'));
  if (m) [, name, sign, amount] = m;
  else {
    m = s.match(new RegExp(`^([+-]?)\\s*(\\d[\\d.,]*)\\s*${unit}\\s+(\\D.*)$`, 'i'));
    if (!m) return null;
    [, sign, amount, name] = m;
  }
  const cents = parseAmount(amount);
  if (!cents) return null;
  name = name.replace(/[\s:=-]+$/, '').slice(0, 80);
  name = /^tg$/i.test(name) ? 'TG' : name.charAt(0).toUpperCase() + name.slice(1);
  return { name, cents, type: sign === '+' || (sign === '' && isTip(name)) ? 'in' : 'out' };
}

/** Fertiger Eintrag aus der Schnelleingabe, null ohne gültigen Betrag. */
export function quickEntry(state, text, date, id, tip = false) {
  const q = parseQuick(text);
  if (!q) return null;
  if (tip) return { id, type: 'in', cents: q.cents, cat: null, note: !q.name || isTip(q.name) ? q.name || TIP_NOTE : `${TIP_NOTE} ${q.name}`, date };
  return { id, type: q.type, cents: q.cents, cat: q.type === 'out' ? guessCategory(state, q.name) : null, note: q.name, date };
}

/** Trinkgeld, das als Ausgabe gespeichert wurde, weil die App das Kürzel TG früher nicht kannte. */
export const wrongTips = (state) => state.entries.filter((e) => e.type === 'out' && isTip(e.note));
export const fixTips = (state) => ({ ...state, entries: state.entries.map((e) => (e.type === 'out' && isTip(e.note) ? { ...e, type: 'in', cat: null } : e)) });

export const tipTotal = (state, month) => monthItems(state, month)
  .filter((i) => i.type === 'in' && isTip(i.note)).reduce((n, i) => n + i.cents, 0);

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
export function validateState(raw, defaultCarry = null) {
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
  const list = (x) => { if (x !== undefined && !Array.isArray(x)) bad(); return x ?? []; };
  const accounts = list(raw.accounts).map((a) => {
    if (!isObj(a) || !newId(a.id) || !str(a.name) || !a.name || !str(a.emoji) || !Number.isSafeInteger(a.offset) || !isDate(a.since)) bad();
    return { id: a.id, name: a.name, emoji: a.emoji, offset: a.offset, since: a.since, spend: a.spend };
  });
  // Ältere Daten kennen „zum Ausgeben“ nicht: Gibt es einen Geldbeutel, zählt nur er, sonst alle Konten.
  const wallet = accounts.some(isWallet);
  for (const a of accounts) if (typeof a.spend !== 'boolean') a.spend = wallet ? isWallet(a) : true;
  const isAccount = (x) => accounts.some((a) => a.id === x);
  const base = (e) => {
    if (!isObj(e) || !newId(e.id) || !['in', 'out'].includes(e.type) || !cents(e.cents) || !str(e.note)) bad();
    if (e.type === 'out' && !known.has(e.cat)) bad();
    return { id: e.id, type: e.type, cents: e.cents, cat: e.type === 'out' ? e.cat : null, note: e.note, ...(isAccount(e.account) && { account: e.account }) };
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
  // Diese Felder fehlen in Sicherungen aus der ersten Version.
  const transfers = list(raw.transfers).map((t) => {
    if (!isObj(t) || !newId(t.id) || !cents(t.cents) || !isDate(t.date)) bad();
    return { id: t.id, from: isAccount(t.from) ? t.from : null, to: isAccount(t.to) ? t.to : null, cents: t.cents, date: t.date };
  });
  const goals = list(raw.goals).map((g) => {
    if (!isObj(g) || !newId(g.id) || !str(g.name) || !g.name || !str(g.emoji) || !cents(g.target) || !Array.isArray(g.deposits)) bad();
    const deposits = g.deposits.map((d) => {
      if (!isObj(d) || !isDate(d.date) || !cents(Math.abs(d.cents))) bad();
      return { cents: d.cents, date: d.date };
    });
    return { id: g.id, name: g.name, emoji: g.emoji, target: g.target, deposits };
  });
  const debts = list(raw.debts).map((d) => {
    if (!isObj(d) || !newId(d.id) || !str(d.person) || !d.person || !str(d.note) || !cents(d.cents)) bad();
    if (!['get', 'owe'].includes(d.kind) || !isDate(d.date)) bad();
    return { id: d.id, person: d.person, note: d.note, cents: d.cents, kind: d.kind, date: d.date };
  });
  if (raw.settings !== undefined && (!isObj(raw.settings) || !(raw.settings.carryFrom === null || isMonth(raw.settings.carryFrom)))) bad();
  const settings = { carryFrom: raw.settings ? raw.settings.carryFrom : defaultCarry };
  const seen = new Set();
  const rewards = list(raw.rewards).filter((r) => isObj(r) && str(r.id) && Number.isInteger(r.points) && r.points >= 0 && r.points <= 1000 && isDate(r.date)
    && !seen.has(r.id) && seen.add(r.id)).map((r) => ({ id: r.id, points: r.points, date: r.date }));
  const price = (x) => Number.isInteger(x) && x > 0 && x <= 100_000;
  const purchases = list(raw.purchases).filter((p) => isObj(p) && str(p.id) && price(p.points) && isDate(p.date)).map((p) => ({ id: p.id, points: p.points, date: p.date }));
  const treats = list(raw.treats).filter((t) => isObj(t) && str(t.id) && str(t.name) && t.name && str(t.emoji) && price(t.points))
    .map((t) => ({ id: t.id, name: t.name, emoji: t.emoji, points: t.points }));
  // Nur Gekauftes darf eingestellt sein.
  for (const kind of ['theme', 'wear']) if (purchases.some((p) => p.id === raw.settings?.[kind])) settings[kind] = raw.settings[kind];
  return { version: 1, entries, recurring, budgets, custom, goals, debts, accounts, transfers, rewards, purchases, treats, settings };
}
