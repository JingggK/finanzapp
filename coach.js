// Die Analyse des Fuchses: sucht in den echten Ausgaben nach Spar-Möglichkeiten.
// Reine Logik ohne Oberfläche. Jeder Hinweis: { kind, text, saving (Cent), ...Daten für die Grafik }.
import { addMonths, allCategories, daysBetween, daysLeft, formatEuro, isTip, monthItems, monthOf, occursIn, summary } from './logic.js';

const EATING_OUT = ['döner', 'pizza', 'burger', 'restaurant', 'mcdonald', 'imbiss', 'kfc', 'subway', 'sushi', 'lieferando', 'essen gehen', 'pommes', 'kebab', 'café', 'cafe', 'kaffee', 'bäcker', 'eisdiele'];
const GROCERIES = ['einkauf', 'supermarkt', 'rewe', 'edeka', 'aldi', 'lidl', 'netto', 'penny', 'kaufland'];
const NECESSARY = ['wohnen', 'gesundheit', 'transport'];
const has = (words, note) => words.some((w) => note.toLowerCase().includes(w));
const sum = (list) => list.reduce((n, e) => n + e.cents, 0);
export const roundEuro = (cents) => `${Math.round(cents / 100).toLocaleString('de-DE')}\u00a0€`;
const times = (n) => (n === 1 ? 'einmal' : `${n}\u00a0Mal`);

export function analyse(state, month, today) {
  const cats = Object.fromEntries(allCategories(state).map((c) => [c.id, c]));
  const running = month === monthOf(today);
  // Läuft der Monat noch, wird nur mit denselben Tagen der Vormonate verglichen.
  const lastDay = running ? today.slice(8) : '31';
  const variable = (m) => state.entries.filter((e) => e.type === 'out' && monthOf(e.date) === m && e.date.slice(8) <= lastDay);
  const now = variable(month);
  const total = summary(state, month);

  // Vergleichsmonate: höchstens drei, nur vollständig erfasste.
  const first = state.entries.reduce((min, e) => (e.type === 'out' && e.date < min ? e.date : min), '9999-12-31');
  const firstFull = Number(first.slice(8)) <= 5 ? monthOf(first) : addMonths(monthOf(first), 1);
  const past = [1, 2, 3].map((n) => addMonths(month, -n)).filter((m) => m >= firstFull).map(variable).filter((l) => l.length);
  const usual = (cat) => (past.length ? Math.round(sum(past.flat().filter((e) => e.cat === cat)) / past.length) : null);

  const subs = monthItems(state, month).filter((i) => i.recurring && i.type === 'out' && i.cat === 'abos');
  const activeSubs = state.recurring.filter((r) => r.type === 'out' && r.cat === 'abos' && (occursIn(r, month) || (r.interval > 1 && !r.to && monthOf(r.start) <= month)));
  if (now.length < 5 && activeSubs.length < 2) return { enough: false, count: now.length, tips: [], potential: 0 };

  const tips = [];
  const claimed = {};
  const claim = (cat, cents) => { claimed[cat] = (claimed[cat] || 0) + cents; };

  const ranked = Object.entries(total.byCategory).sort((a, b) => b[1] - a[1]);
  if (ranked.length) {
    const [cat, cents] = ranked[0];
    tips.push({
      kind: 'top', saving: 0, rows: ranked.slice(0, 4).map(([id, n]) => ({ ...cats[id], cents: n })),
      text: `Ich hab alles durchgeschnüffelt! Am meisten geht für ${cats[cat].name} weg: ${formatEuro(cents)}. Das sind ${Math.round((cents / total.expenses) * 100)}\u00a0% deiner Ausgaben.`,
    });
  }

  const habit = (list, emoji, title, text) => {
    const skip = Math.max(1, Math.round(list.length / 3));
    const saving = Math.round((sum(list) / list.length) * skip);
    for (const e of list) claim(e.cat, saving / list.length);
    return { kind: 'habit', emoji, title, count: list.length, skip, total: sum(list), saving, text: text(list.length, skip, saving) };
  };
  const eating = now.filter((e) => e.cat === 'essen' && has(EATING_OUT, e.note) && !has(GROCERIES, e.note));
  if (eating.length >= 3) {
    tips.push(habit(eating, '🍔', 'Essen unterwegs', (n, skip, save) => `Also, diesen Monat warst du oft essen: ${n}\u00a0Mal für zusammen ${formatEuro(sum(eating))}. Das kann man sparen! Koch ${times(skip)} selbst, dann bleiben dir rund ${roundEuro(save)}.`));
  }
  const groups = new Map();
  for (const e of now) {
    if (!e.note || eating.includes(e) || has(GROCERIES, e.note) || NECESSARY.includes(e.cat)) continue;
    const key = e.note.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  [...groups.values()].filter((g) => g.length >= 3).sort((a, b) => sum(b) - sum(a)).slice(0, 2).forEach((g) => {
    tips.push(habit(g, cats[g[0].cat].emoji, g[0].note, (n, skip, save) => `„${g[0].note}“ steht ziemlich oft auf deiner Liste: ${n}\u00a0Mal, zusammen ${formatEuro(sum(g))}. Lass es ${times(skip)} aus und du hast rund ${roundEuro(save)} mehr.`));
  });

  const byCat = [];
  for (const [cat, spent] of ranked) {
    const limit = state.budgets[cat];
    const c = cats[cat];
    const mine = sum(now.filter((e) => e.cat === cat));
    const normal = usual(cat);
    const more = normal === null ? 0 : mine - normal;
    if (limit && spent > limit) {
      byCat.push({
        kind: 'budget', cat, title: c.name, emoji: c.emoji, spent, limit, saving: Math.max(0, spent - limit - (claimed[cat] || 0)), size: spent - limit,
        text: `Oh oh, dein Budget für ${c.name} ist gesprengt! Du liegst ${formatEuro(spent - limit)} drüber. Schau, was davon wirklich sein musste.`,
      });
    } else if (normal >= 500 && more >= 1500 && more >= normal * 0.2 && more - (claimed[cat] || 0) >= 1000) {
      // Nur mit echtem Vergleichswert, und nicht für Geld, das oben schon Thema war.
      byCat.push({
        kind: 'more', cat, title: c.name, emoji: c.emoji, now: mine, usual: normal, saving: Math.max(0, more - (claimed[cat] || 0)), size: more,
        text: `Bei ${c.name} bist du gerade großzügig: ${formatEuro(more)} mehr als sonst${running ? ' um diese Zeit' : ''}. Mit einem Budget behalte ich das für dich im Auge.`,
      });
    }
  }
  tips.push(...byCat.sort((a, b) => b.size - a.size).slice(0, 2));

  if (activeSubs.length >= 2) {
    const yearly = activeSubs.reduce((n, r) => n + (r.cents * 12) / r.interval, 0);
    const list = [...activeSubs].sort((a, b) => b.cents / b.interval - a.cents / a.interval);
    tips.push({
      kind: 'subs', saving: 0, yearly, rows: list.slice(0, 5).map((r) => ({ name: r.note || 'Ohne Namen', cents: Math.round(r.cents / r.interval) })),
      text: `Deine ${activeSubs.length} Abos und Versicherungen kosten im Jahr ${roundEuro(yearly)}! Nutzt du wirklich alle? Jedes, das du kündigst, spart dir jeden Monat Geld.`,
    });
  }
  const small = now.filter((e) => e.cents < 1000);
  if (small.length >= 8) {
    tips.push({ kind: 'small', saving: 0, count: small.length, total: sum(small), text: `Kleinvieh macht auch Mist: ${small.length} Ausgaben unter 10\u00a0€ ergeben zusammen ${formatEuro(sum(small))}. Einzeln merkt man das kaum.` });
  }
  const fixed = sum(monthItems(state, month).filter((i) => i.recurring && i.type === 'out'));
  if (total.income > 0 && fixed / total.income > 0.5) {
    tips.push({ kind: 'share', saving: 0, percent: Math.round((fixed / total.income) * 100), text: `Deine Fixkosten fressen ${Math.round((fixed / total.income) * 100)}\u00a0% deiner Einnahmen. Ein Preisvergleich bei Strom, Handy oder Versicherung kann sich lohnen.` });
  }

  const better = Object.keys(cats).map((cat) => ({ cat, normal: usual(cat), mine: sum(now.filter((e) => e.cat === cat)) }))
    .filter((x) => x.normal !== null && x.normal - x.mine >= 1000 && x.normal - x.mine >= x.normal * 0.15)
    .sort((a, b) => (b.normal - b.mine) - (a.normal - a.mine))[0];
  const shown = tips.slice(0, 7);
  if (better) {
    const c = cats[better.cat];
    shown.push({
      kind: 'less', cat: better.cat, title: c.name, emoji: c.emoji, now: better.mine, usual: better.normal, saving: 0,
      text: `Und jetzt ein Lob! Bei ${c.name} hast du ${formatEuro(better.normal - better.mine)} weniger ausgegeben als sonst${running ? ' um diese Zeit' : ''}. Pfote drauf!`,
    });
  }
  const potential = Math.round(sum(shown.map((t) => ({ cents: t.saving }))));
  return { enough: true, count: now.length + subs.length, tips: shown, potential };
}

// ---------- Wochenrückblick ----------
export const addDays = (date, n) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (date) => (new Date(date).getUTCDay() + 6) % 7; // Montag = 0

/** Montag der Woche, die gerade besprochen wird: sonntags die laufende, sonst die letzte. */
export const reviewWeek = (today) => addDays(today, weekday(today) === 6 ? -6 : -weekday(today) - 7);

/** Woche ab `start`. Fixkosten zählen nicht mit, weil man sie nicht täglich beeinflusst. */
export function reviewOf(state, start) {
  const end = addDays(start, 6);
  const within = (a, b) => state.entries.filter((e) => e.date >= a && e.date <= b);
  const outs = within(start, end).filter((e) => e.type === 'out');
  const days = Array.from({ length: 7 }, (_, i) => sum(outs.filter((e) => e.date === addDays(start, i))));
  const lastStart = addDays(start, -7);
  // Nur vergleichen, wenn die Vorwoche ganz erfasst sein kann.
  const tracked = state.entries.some((e) => e.date <= lastStart);
  const before = sum(within(lastStart, addDays(start, -1)).filter((e) => e.type === 'out'));
  const byCategory = {};
  for (const e of outs) byCategory[e.cat] = (byCategory[e.cat] || 0) + e.cents;
  return {
    start, end, days, total: sum(outs), count: outs.length, before: tracked && before > 0 ? before : null,
    free: days.filter((d) => d === 0).length, biggest: outs.reduce((max, e) => (!max || e.cents > max.cents ? e : max), null),
    ranked: Object.entries(byCategory).sort((a, b) => b[1] - a[1]), income: sum(within(start, end).filter((e) => e.type === 'in')),
  };
}

// ---------- Trinkgeld-Prognose ----------
/**
 * Schätzt das Trinkgeld für den laufenden Monat und die nächste Woche.
 * Grundlage sind höchstens 12 ganze Wochen; Tage ohne Trinkgeld zählen als 0 und stehen für freie Tage.
 */
export function tipForecast(state, today) {
  const tips = state.entries.filter((e) => e.type === 'in' && isTip(e.note) && e.date <= today);
  const received = sum(tips.filter((e) => monthOf(e.date) === monthOf(today)));
  const tipDays = new Set(tips.map((e) => e.date)).size;
  // Heute zählt erst als beobachtet, wenn schon Trinkgeld eingetragen ist.
  const end = tips.some((e) => e.date === today) ? today : addDays(today, -1);
  const first = tips.reduce((min, e) => (e.date < min ? e.date : min), today);
  const span = tips.length ? daysBetween(first, end) + 1 : 0;
  const weeks = Math.min(12, Math.floor(span / 7));
  if (weeks < 1 || tipDays < 3) return { ready: false, received, needDays: Math.max(0, 3 - tipDays), needSpan: Math.max(0, 7 - span) };

  const start = addDays(end, 1 - weeks * 7);
  const raw = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)).map((date) => ({ day: weekday(date), cents: sum(tips.filter((e) => e.date === date)) }));
  // Einzelne Ausreißer-Tage (z. B. ein Sammeleintrag) zählen höchstens doppelt so viel wie ein typischer Trinkgeld-Tag.
  const paid = raw.map((d) => d.cents).filter((c) => c > 0).sort((a, b) => a - b);
  const cap = 2 * paid[Math.floor((paid.length - 1) / 2)];
  const daily = raw.map((d) => ({ ...d, cents: Math.min(d.cents, cap) }));
  const overall = daily.reduce((n, d) => n + d.cents, 0) / daily.length;
  // Wochentage mit wenig Daten werden zum Gesamtschnitt hingezogen.
  const expected = Array.from({ length: 7 }, (_, day) => (daily.filter((d) => d.day === day).reduce((n, d) => n + d.cents, 0) + 2 * overall) / (weeks + 2));
  const variance = daily.reduce((n, d) => n + (d.cents - expected[d.day]) ** 2, 0) / Math.max(1, daily.length - 1);
  const guess = (from, days, base = 0) => {
    const mid = Array.from({ length: days }, (_, i) => expected[weekday(addDays(from, i))]).reduce((n, x) => n + x, 0);
    const sigma = Math.sqrt(variance * days * (1 + days / daily.length));
    const spread = 1.28 * sigma; // etwa 8 von 10 Fällen
    // Vorsichtig: ein Wert, den man in etwa 8 von 10 Fällen erreicht, bei wenig Daten noch etwas niedriger.
    const careful = Math.max(0, mid - 0.84 * sigma) * (rough ? 0.8 : 1);
    const low = Math.max(0, mid - spread);
    return { value: Math.round(base + Math.max(low, careful)), low: Math.round(base + low), high: Math.round(base + mid + spread) };
  };
  const rough = weeks < 4 || tipDays < 8;
  const from = addDays(end, 1);
  const left = daysLeft(today) - (end === today ? 1 : 0);
  const nextMonday = addDays(today, 7 - weekday(today));
  return {
    ready: true, received, weeks, tipDays, expected, rough,
    month: guess(from, left, received), week: { start: nextMonday, end: addDays(nextMonday, 6), ...guess(nextMonday, 7) },
  };
}
