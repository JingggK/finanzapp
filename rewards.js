// Belohnungen: Münzen, Level und Abzeichen. Reine Logik ohne Oberfläche.
// Einmal Verdientes steht fest in state.rewards und geht nicht wieder verloren.
import { addMonths, goalSaved, monthOf, summary } from './logic.js';
import { addDays, reviewOf, reviewWeek } from './coach.js';

export const LEVELS = [[0, 'Fuchswelpe'], [100, 'Spar-Lehrling'], [300, 'Münzensammler'], [700, 'Sparfuchs'], [1500, 'Schlauer Fuchs'], [3000, 'Goldfuchs'], [6000, 'Spar-Legende']];

export const BADGES = [
  { id: 'first', emoji: '🐾', name: 'Erste Spur', text: 'Ersten Eintrag gemacht', points: 10 },
  { id: 'days7', emoji: '📝', name: 'Drangeblieben', text: 'An 7 Tagen eingetragen', points: 30 },
  { id: 'days30', emoji: '🔥', name: 'Gewohnheit', text: 'An 30 Tagen eingetragen', points: 100 },
  { id: 'days100', emoji: '💯', name: 'Hundert Tage', text: 'An 100 Tagen eingetragen', points: 300 },
  { id: 'thrift1', emoji: '📉', name: 'Gebremst', text: 'Eine Woche weniger ausgegeben als davor', points: 20 },
  { id: 'thrift5', emoji: '🧘', name: 'Ruhige Hand', text: 'Fünf solcher Wochen geschafft', points: 150 },
  { id: 'budget', emoji: '🎯', name: 'Punktlandung', text: 'Ein Budget den ganzen Monat gehalten', points: 50 },
  { id: 'saved100', emoji: '🐷', name: 'Sparschwein', text: '100 € für Ziele zurückgelegt', points: 50 },
  { id: 'saved1000', emoji: '💎', name: 'Schatzkammer', text: '1.000 € für Ziele zurückgelegt', points: 250 },
  { id: 'goal', emoji: '🏆', name: 'Ziel erreicht', text: 'Ein Sparziel ganz geschafft', points: 200 },
  { id: 'review', emoji: '🔍', name: 'Durchblick', text: 'Ersten Wochenrückblick angesehen', points: 10 },
  { id: 'backup', emoji: '💾', name: 'Auf Nummer sicher', text: 'Daten gesichert', points: 20 },
];
/** So verdient man laufend Münzen. */
export const RULES = [['📝', 'Tag mit Eintrag', 5], ['🔍', 'Wochenrückblick angesehen', 10], ['📉', 'Woche mit weniger Ausgaben als davor', 30], ['🎯', 'Budget im Monat gehalten', 50]];

export const coins = (state) => state.rewards.reduce((n, r) => n + r.points, 0);
export function levelOf(points) {
  const i = LEVELS.findLastIndex(([min]) => points >= min);
  return { number: i + 1, name: LEVELS[i][1], from: LEVELS[i][0], next: LEVELS[i + 1]?.[0] ?? null };
}

/** Neue Belohnungen, die noch nicht in state.rewards stehen. `extra`: { id, points } aus einer Aktion in der App. */
export function newRewards(state, today, extra = []) {
  const have = new Set(state.rewards.map((r) => r.id));
  const added = [];
  const give = (id, points) => { if (!have.has(id)) { have.add(id); added.push({ id, points, date: today }); } };
  const count = (prefix) => [...have].filter((id) => id.startsWith(prefix)).length;
  extra.forEach((x) => give(x.id, x.points));

  const dates = [...new Set(state.entries.map((e) => e.date).filter((d) => d <= today))].sort();
  for (const d of dates) give(`day:${d}`, 5);

  if (dates.length) {
    // Abgeschlossene Wochen, deren Vorwoche schon ganz erfasst war.
    for (let week = reviewWeek(today), n = 0; n < 60 && addDays(week, -7) >= dates[0]; week = addDays(week, -7), n += 1) {
      if (addDays(week, 6) >= today) continue; // sonntags läuft die Woche noch
      const r = reviewOf(state, week);
      if (r.count >= 3 && r.before !== null && r.total < r.before) give(`week:${week}`, 30);
    }
    const last = addMonths(monthOf(today), -1);
    if (dates[0] <= `${last}-05`) {
      const spent = summary(state, last).byCategory;
      for (const [cat, limit] of Object.entries(state.budgets)) if (spent[cat] > 0 && spent[cat] <= limit) give(`budget:${cat}:${last}`, 50);
    }
  }

  const saved = state.goals.reduce((n, g) => n + goalSaved(g), 0);
  const reached = {
    first: count('day:') >= 1, days7: count('day:') >= 7, days30: count('day:') >= 30, days100: count('day:') >= 100,
    thrift1: count('week:') >= 1, thrift5: count('week:') >= 5, budget: count('budget:') >= 1,
    saved100: saved >= 100_00, saved1000: saved >= 1000_00, goal: state.goals.some((g) => goalSaved(g) >= g.target),
    review: count('review:') >= 1, backup: count('backup:') >= 1,
  };
  for (const b of BADGES) if (reached[b.id]) give(`badge:${b.id}`, b.points);
  return added;
}

// ---------- Shop ----------
export const SHOP = [
  { id: 'theme:meer', kind: 'theme', name: 'Meer', points: 100, colors: ['#6fe0e6', '#6f97ff'] },
  { id: 'theme:wald', kind: 'theme', name: 'Wald', points: 100, colors: ['#c6ec6a', '#38b89a'] },
  { id: 'theme:beere', kind: 'theme', name: 'Beere', points: 150, colors: ['#ffb0d0', '#c58af8'] },
  { id: 'theme:gold', kind: 'theme', name: 'Gold', points: 500, colors: ['#ffe98a', '#f5a83a'] },
  { id: 'wear:party', kind: 'wear', name: 'Partyhut', points: 40 },
  { id: 'wear:winter', kind: 'wear', name: 'Wintermütze', points: 60 },
  { id: 'wear:brille', kind: 'wear', name: 'Sonnenbrille', points: 80 },
  { id: 'wear:krone', kind: 'wear', name: 'Krone', points: 400 },
];
/** Münzen zum Ausgeben. Das Level zählt weiter alles, was je verdient wurde. */
export const balance = (state) => coins(state) - state.purchases.reduce((n, p) => n + p.points, 0);
export const owns = (state, id) => state.purchases.some((p) => p.id === id);
/** Kauft etwas; null, wenn die Münzen nicht reichen. Shop-Artikel werden dabei gleich benutzt. */
export function buy(state, item, date) {
  if (balance(state) < item.points || (item.kind && owns(state, item.id))) return null;
  const next = { ...state, purchases: [...state.purchases, { id: item.kind ? item.id : `treat:${item.id}`, points: item.points, date }] };
  return item.kind ? use(next, item) : next;
}
/** Schaltet Gekauftes ein oder, wenn es schon an ist, wieder aus. */
export function use(state, item) {
  if (!owns(state, item.id)) return state;
  const { [item.kind]: current, ...rest } = state.settings;
  return { ...state, settings: current === item.id ? rest : { ...rest, [item.kind]: item.id } };
}
