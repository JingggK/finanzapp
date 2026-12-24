import * as L from './logic.js';
import { h } from './dom.js';
import { reviewOf, reviewWeek, roundEuro, tipForecast } from './coach.js';
import { BADGES, balance, buy, coins, LEVELS, levelOf, newRewards, owns, RULES, SHOP, use } from './rewards.js';
import { DAYS, dressFox, foxHead, LONG, openAnalysis, openCelebration, openWeek, weekLabel } from './fox.js';

const KEY = 'finanzapp.v1';
const VIEW = document.getElementById('view');
const SHEET = document.getElementById('sheet');
const today = () => L.isoDate(new Date());
const thisMonth = () => L.monthOf(today());
const uid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

let state = load();
let month = thisMonth();
let tab = 'monat';
let yearView = false;

// ---------- Speicher ----------
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    const loaded = raw ? L.validateState(JSON.parse(raw), thisMonth()) : L.emptyState(thisMonth());
    // Startmonat des Übertrags festhalten, sonst würde er jeden Monat weiterwandern.
    try { localStorage.setItem(KEY, JSON.stringify(loaded)); } catch { /* wird beim nächsten Speichern gemeldet */ }
    return loaded;
  } catch {
    // Unlesbare Daten nie überschreiben, sondern beiseitelegen.
    try { if (raw) localStorage.setItem(`${KEY}.defekt.${Date.now()}`, raw); } catch { /* Speicher gesperrt */ }
    setTimeout(() => toast('Gespeicherte Daten konnten nicht gelesen werden. Bitte Sicherung einspielen.'));
    return L.emptyState(thisMonth());
  }
}
function commit(next, extra = []) {
  const added = newRewards(next, today(), extra);
  if (added.length) next = { ...next, rewards: [...next.rewards, ...added] };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    toast('Speichern hat nicht geklappt. Der Speicher ist voll oder gesperrt.');
    return false;
  }
  const before = coins(state);
  state = next;
  render();
  if (added.length) celebrate(added, before);
  return true;
}

// ---------- Helfer ----------
let toastTimer;
function toast(text, undo) {
  const el = document.getElementById('toast');
  el.replaceChildren(h('span', {}, text), undo ? h('button', { onclick: () => { el.classList.remove('show'); undo(); } }, 'Rückgängig') : '');
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 6000 : 3500);
}
const at = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1);
const monthName = (m) => at(m).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const monthShort = (m) => at(m).toLocaleDateString('de-DE', { month: 'short' }).replace('.', '');
const dayName = (d) => `${Number(d.slice(8))}. ${at(d.slice(0, 7)).toLocaleDateString('de-DE', { month: 'long' })}`;
const category = (id) => L.allCategories(state).find((c) => c.id === id);
const INTERVALS = { 1: 'Monatlich', 3: 'Alle 3 Monate', 12: 'Jährlich' };
const isActive = (r) => !r.to || r.to >= thisMonth();

function itemRow(i, detail, onclick) {
  const c = i.type === 'in' ? { name: 'Einnahme', emoji: '💶', color: '#0aac23' } : category(i.cat);
  return h('button', { class: 'row', onclick },
    h('span', { class: 'emoji', 'aria-hidden': 'true', style: { '--tint': c.color } }, L.pictureFor(i.note) || c.emoji),
    h('span', { class: 'grow' }, h('span', {}, i.note || c.name), h('span', { class: 'muted' }, detail(c))),
    h('span', { class: 'num' }, (i.type === 'in' ? '+' : '−') + L.formatEuro(i.cents)));
}

// ---------- Ansichten ----------
const views = {
  monat() {
    const s = L.summary(state, month);
    const items = L.monthItems(state, month);
    const budgets = Object.entries(state.budgets);
    const carry = L.carryInto(state, month);
    const money = state.accounts.length && month === thisMonth() ? L.available(state, today()) : null;
    const future = state.accounts.length && month > thisMonth();
    const left = money ? money.left : future ? L.projected(state, month, today()) : s.rest + carry;
    const free = money ? L.spendable(state) : [];
    const spent = money?.limited ? items.filter((i) => i.type === 'out' && free.some((a) => a.id === i.account)).reduce((n, i) => n + i.cents, 0) : s.expenses;
    const share = money ? left / Math.max(1, left + spent) : left / (s.income + carry);
    const days = L.daysLeft(today());
    const stat = (label, cents) => h('div', {}, h('span', { class: 'muted' }, label), h('b', {}, L.formatEuro(cents)));
    return [
      h('section', { class: left < 0 ? 'card hero minus' : 'card hero' },
        h('div', { class: 'herotop' },
          h('div', {}, h('span', { class: 'muted' }, left < 0 ? 'Im Minus' : future ? 'Voraussichtlich auf allen Konten' : money?.limited ? 'Zum Ausgeben' : 'Noch übrig'), heroAmount(left)),
          !future && (money ? left > 0 : s.income + carry > 0) && ring(share)),
        month === thisMonth() && left > 0 && h('span', { class: 'daily' }, `${L.formatEuro(Math.floor(left / days))} pro Tag${days > 1 ? `, noch ${days} Tage` : ', letzter Tag'}`),
        h('span', { class: 'muted' }, money ? [`${money.limited ? free.map((a) => a.name).join(' + ') : 'Auf deinen Konten'}: ${L.formatEuro(money.total)}`, money.comingOut && `kommt noch weg: ${L.formatEuro(money.comingOut)}`,
          money.comingIn && `kommt noch rein: ${L.formatEuro(money.comingIn)}`, money.reserved && `für Sparziele: ${L.formatEuro(money.reserved)}`, money.limited && `🔒\u00a0geschützt: ${L.formatEuro(money.guarded)}`].filter(Boolean).join(' · ')
          : future ? 'Dein heutiges Geld plus alles, was bis dahin eingetragen ist.'
            : `Alle Fixkosten des Monats sind schon abgezogen.${carry ? ` Übertrag aus dem Vormonat: ${L.formatEuro(carry)}.` : ''}`),
        month === thisMonth() && tipHint(),
        h('div', { class: 'pair' },
          stat('Einnahmen', s.income), stat('Ausgaben', s.expenses), s.saved !== 0 && stat('Gespart', s.saved))),
      month === thisMonth() && tipRepair(),
      month === thisMonth() && weekDue() && weekCard(),
      month === thisMonth() && quickCard(),
      month === thisMonth() && accountsCard(),
      month === thisMonth() && state.rewards.length > 0 && rewardsCard(),
      backupDue() && h('section', { class: 'card notice' },
        h('p', {}, lastBackup() ? `💾 Deine letzte Sicherung ist ${L.daysBetween(lastBackup(), today())} Tage her.` : '💾 Du hast deine Daten noch nie gesichert. Sie liegen nur auf diesem Gerät.'),
        h('div', { class: 'quick' }, h('button', { class: 'btn primary', onclick: exportFile }, 'Jetzt sichern'),
          h('button', { class: 'btn', onclick: () => { setLocal(SNOOZE, today()); render(); } }, 'Später'))),
      budgets.length > 0 && h('section', { class: 'card' }, h('h2', {}, 'Budgets'),
        budgets.map(([id, limit]) => budgetRow(category(id), s.byCategory[id] || 0, limit))),
      h('section', { class: 'card' }, h('div', { class: 'cardhead' }, h('h2', {}, 'Einträge'), h('button', { class: 'chipbtn', onclick: openSearch }, '🔍 Suchen')),
        items.length
          ? groupedEntries(items)
          : h('p', { class: 'muted' }, 'Noch nichts eingetragen. Tippe unten auf +, um zu starten.')),
    ];
  },
  fix() {
    const list = state.recurring.filter(isActive).sort((a, b) => a.type.localeCompare(b.type) || b.cents - a.cents);
    const perMonth = (type) => list.filter((r) => r.type === type).reduce((n, r) => n + r.cents / r.interval, 0);
    return [
      h('section', { class: 'card hero' },
        h('span', { class: 'muted' }, 'Fixkosten pro Monat im Schnitt'),
        h('strong', {}, L.formatEuro(perMonth('out'))),
        h('span', { class: 'muted' }, `Feste Einnahmen pro Monat: ${L.formatEuro(perMonth('in'))}`)),
      h('section', { class: 'card' },
        list.length
          ? list.map((r) => itemRow(r, () => [INTERVALS[r.interval], accountName(r.account), `erstmals ${dayName(r.start)} ${r.start.slice(0, 4)}`].filter(Boolean).join(' · '), () => editRecurring(r.id)))
          : h('p', { class: 'muted' }, 'Lege hier Miete, Abos, Versicherungen oder dein Gehalt an. Sie erscheinen dann von selbst.'),
        h('button', { class: 'btn', onclick: () => openForm(null, true) }, 'Fixkosten hinzufügen')),
      h('section', { class: 'card' }, h('h2', {}, 'Sparziele'),
        state.goals.length ? state.goals.map(goalRow) : h('p', { class: 'muted' }, 'Zum Beispiel Urlaub oder ein neues Handy. Was du zurücklegst, wird von deinem Restbetrag abgezogen.'),
        h('button', { class: 'btn', onclick: () => openGoal() }, 'Sparziel anlegen')),
      h('section', { class: 'card' }, h('h2', {}, 'Schulden'),
        state.debts.length > 0 && h('div', { class: 'pair flat' }, [['get', 'Bekommst du'], ['owe', 'Schuldest du']].map(([kind, label]) => h('div', {},
          h('span', { class: 'muted' }, label), h('b', {}, L.formatEuro(state.debts.filter((d) => d.kind === kind).reduce((n, d) => n + d.cents, 0)))))),
        state.debts.length ? state.debts.map((d) => h('button', { class: 'row', onclick: () => openDebt(d) },
          h('span', { class: 'emoji', 'aria-hidden': 'true', style: { '--tint': d.kind === 'get' ? '#0aac23' : '#eb6263' } }, d.kind === 'get' ? '📥' : '📤'),
          h('span', { class: 'grow' }, h('span', {}, d.person), h('span', { class: 'muted' }, [d.kind === 'get' ? 'schuldet dir' : 'bekommt von dir', dayName(d.date), d.note].filter(Boolean).join(' · '))),
          h('span', { class: 'num' }, L.formatEuro(d.cents)))) : h('p', { class: 'muted' }, 'Merke dir, wer dir Geld schuldet oder wem du etwas schuldest. Das zählt nicht in deinen Restbetrag.'),
        h('button', { class: 'btn', onclick: () => openDebt() }, 'Schulden eintragen')),
    ];
  },
  charts() {
    const toggle = h('div', { class: 'segment', role: 'group', 'aria-label': 'Zeitraum' }, [[false, 'Monat'], [true, 'Jahr']].map(([y, label]) => h('button', {
      'aria-pressed': String(y === yearView), onclick: () => { yearView = y; render(); },
    }, label)));
    if (yearView) return [toggle, ...yearCards()];
    const s = L.summary(state, month);
    const before = L.summary(state, L.addMonths(month, -1));
    const cats = s.byCategory;
    const diff = s.expenses - before.expenses;
    const prevName = monthShort(L.addMonths(month, -1));
    const months = Array.from({ length: 6 }, (_, i) => L.addMonths(month, i - 5));
    const sums = months.map((m) => L.summary(state, m));
    const max = Math.max(...sums.map((x) => x.expenses), 1);
    return [toggle,
      month === thisMonth() && state.entries.length > 0 && weekCard(),
      h('section', { class: 'card' }, h('h2', {}, 'Wofür dein Geld weggeht'), categoryBars(cats, s.expenses, 'In diesem Monat gibt es noch keine Ausgaben.')),
      h('section', { class: 'card' }, h('h2', {}, 'Ausgaben im Vergleich'),
        before.expenses > 0 && h('p', { class: 'muted' }, diff === 0 ? `Genauso viel wie im ${prevName}.`
          : `${L.formatEuro(Math.abs(diff))} ${diff > 0 ? 'mehr' : 'weniger'} als im ${prevName}.`),
        h('div', { class: 'cols' }, months.map((m, i) => h('button', {
          class: m === month ? 'col on' : 'col', title: `${monthName(m)}: ${L.formatEuro(sums[i].expenses)}`,
          'aria-label': `${monthName(m)}: ${L.formatEuro(sums[i].expenses)}`, onclick: () => { month = m; render(); },
        }, (m === month || sums[i].expenses === max) && sums[i].expenses > 0
          && h('b', {}, `${Math.round(sums[i].expenses / 100).toLocaleString('de-DE')} €`),
        h('i', { style: { height: `${(sums[i].expenses / max) * 140}px` } })))),
        h('div', { class: 'labels', 'aria-hidden': 'true' }, months.map((m) => h('span', { class: m === month && 'on' }, monthShort(m)))),
        h('details', {}, h('summary', {}, 'Als Tabelle zeigen'), h('div', { class: 'scroll' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Monat', 'Einnahmen', 'Ausgaben', 'Rest'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, months.map((m, i) => h('tr', {}, h('td', {}, `${monthShort(m)} ${m.slice(2, 4)}`),
            [sums[i].income, sums[i].expenses, sums[i].rest].map((n) => h('td', {}, L.formatEuro(n)))))))))),
    ];
  },
  more() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => importFile(e.target) });
    return [
      h('section', { class: 'card' }, h('h2', {}, 'Budgets und Kategorien'),
        h('p', { class: 'muted' }, 'Tippe auf eine Kategorie, um ein Monatsbudget festzulegen.'),
        L.allCategories(state).map((c) => h('button', { class: 'row', onclick: () => openBudget(c) },
          h('span', { class: 'emoji', 'aria-hidden': 'true', style: { '--tint': c.color } }, c.emoji), h('span', { class: 'grow' }, c.name),
          h('span', { class: 'num muted' }, state.budgets[c.id] ? L.formatEuro(state.budgets[c.id]) : 'Kein Budget'))),
        h('button', { class: 'btn', onclick: openCategory }, 'Eigene Kategorie anlegen')),
      h('section', { class: 'card' }, h('h2', {}, 'Übertrag'),
        h('button', { class: 'row', role: 'switch', 'aria-checked': String(Boolean(state.settings.carryFrom)), onclick: () => commit({ ...state, settings: { ...state.settings, carryFrom: state.settings.carryFrom ? null : thisMonth() } }) },
          h('span', { class: 'grow' }, h('span', {}, 'Rest in den nächsten Monat mitnehmen'),
            h('span', { class: 'muted' }, state.settings.carryFrom ? `Zählt ab ${monthName(state.settings.carryFrom)}. Ein Minus wird auch übernommen.${state.accounts.length ? ' Im laufenden Monat zählt dein echter Kontostand.' : ''}` : 'Jeder Monat startet bei null.')),
          h('span', { class: 'switch', 'aria-hidden': 'true' }))),
      h('section', { class: 'card' }, h('h2', {}, 'Sicherung'),
        h('p', {}, lastBackup() ? `Letzte Sicherung: ${dayName(lastBackup())} ${lastBackup().slice(0, 4)}` : 'Noch keine Sicherung gespeichert.'),
        h('p', { class: 'muted' }, 'Deine Daten liegen nur auf diesem Gerät. Löschst du die App oder verlierst das Handy, sind sie weg. Speichere deshalb ab und zu eine Sicherung. Die Datei ist nicht verschlüsselt.'),
        h('button', { class: 'btn primary', onclick: exportFile }, 'Sicherung speichern'),
        h('button', { class: 'btn', onclick: () => file.click() }, 'Sicherung einspielen'), file),
    ];
  },
};

function addQuick(entry) {
  if (!commit({ ...state, entries: [...state.entries, entry] })) return;
  navigator.storage?.persist?.().catch(() => {});
  const label = entry.type === 'in' ? 'Einnahme' : category(entry.cat).name;
  toast(`${entry.note || label} ${entry.type === 'in' ? '+' : '−'}${L.formatEuro(entry.cents)} gespeichert${entry.note ? ` (${label})` : ''}`,
    () => commit({ ...state, entries: state.entries.filter((e) => e.id !== entry.id) }));
}

// ---------- Belohnungen ----------
let party = null;
/** Abzeichen und Level feiert Fino, einzelne Münzen laufen still mit. */
function celebrate(added, before) {
  const badges = added.map((r) => BADGES.find((b) => `badge:${b.id}` === r.id)).filter(Boolean);
  const from = levelOf(before);
  const to = levelOf(coins(state));
  if (!badges.length && to.number <= from.number) return;
  const waiting = party !== null;
  party = { badges: [...(party?.badges ?? []), ...badges], coins: (party?.coins ?? 0) + added.reduce((n, r) => n + r.points, 0), level: to.number > from.number ? to : party?.level ?? null };
  if (waiting) return;
  const start = () => {
    // Nicht dazwischenfunken, solange noch ein Fenster offen ist oder gerade getippt wird.
    if (document.querySelector('dialog[open]') || (document.activeElement?.id === 'quick' && document.activeElement.value)) { setTimeout(start, 800); return; }
    const show = party;
    party = null;
    openCelebration({ ...show, onAll: openRewards });
  };
  setTimeout(start, 1200);
}

function levelBar() {
  const points = coins(state);
  const level = levelOf(points);
  const share = level.next ? ((points - level.from) / (level.next - level.from)) * 100 : 100;
  return [h('span', { class: 'barhead' }, h('b', {}, `Level ${level.number} · ${level.name}`), h('span', { class: 'num' }, `🪙\u00a0${balance(state)}`)),
    h('span', { class: 'meter gold' }, h('i', { style: { width: `${share}%` } })),
    h('span', { class: 'muted' }, level.next ? `Noch ${level.next - points} Münzen verdienen bis ${LEVELS[level.number][1]}` : 'Höchstes Level erreicht!')];
}
const rewardsCard = () => h('button', { class: 'card level', onclick: openRewards }, levelBar());

/** Füllt das Fenster; anders als replaceChildren versteht h() auch Listen und leere Teile. */
function fillSheet(...parts) {
  SHEET.replaceChildren(h('div', {}, parts));
}

function openRewards() {
  const have = new Set(state.rewards.map((r) => r.id));
  const got = BADGES.filter((b) => have.has(`badge:${b.id}`)).length;
  fillSheet(
    h('div', { class: 'sheethead' }, h('h2', { id: 'sheet-title' }, 'Deine Belohnungen'), h('button', { class: 'icon', 'aria-label': 'Schließen', onclick: () => SHEET.close() }, '×')),
    h('div', { class: 'level' }, levelBar(), h('button', { class: 'btn primary', onclick: openShop }, '🛍️ Münzen ausgeben')),
    h('h2', {}, `Abzeichen ${got} von ${BADGES.length}`),
    h('div', { class: 'badges' }, BADGES.map((b) => {
      const mine = have.has(`badge:${b.id}`);
      return h('div', { class: mine ? 'badge' : 'badge locked' }, h('i', { 'aria-hidden': 'true' }, b.emoji), h('b', {}, b.name), h('span', { class: 'muted' }, b.text), h('span', { class: 'sr' }, mine ? 'verdient' : 'noch offen'));
    })),
    h('h2', {}, 'So verdienst du Münzen'),
    RULES.map(([emoji, text, points]) => h('div', { class: 'row' }, h('span', { class: 'emoji', 'aria-hidden': 'true' }, emoji), h('span', { class: 'grow' }, text), h('span', { class: 'num' }, `+${points}`))),
    h('p', { class: 'muted' }, 'Die Münzen sind nur zum Spaß und kein echtes Geld. Einmal verdient, bleiben sie dir.'));
  if (!SHEET.open) SHEET.showModal();
  SHEET.scrollTop = 0;
}

// ---------- Shop ----------
function openShop() {
  const money = balance(state);
  const act = (item) => {
    if (item.kind && owns(state, item.id)) commit(use(state, item));
    else {
      if (balance(state) < item.points || !confirm(`${item.name} für ${item.points} Münzen ${item.kind ? 'kaufen' : 'einlösen'}?`)) return;
      const next = buy(state, item, today());
      if (!next || !commit(next)) return;
    }
    const top = SHEET.scrollTop;
    openShop();
    SHEET.scrollTop = top;
  };
  const tile = (item, picture) => {
    const mine = item.kind && owns(state, item.id);
    const on = mine && state.settings[item.kind] === item.id;
    const missing = item.points - money;
    return h('button', { class: on ? 'badge on' : 'badge', disabled: !mine && missing > 0, 'aria-pressed': mine ? String(on) : null, onclick: () => act(item) },
      picture, h('b', {}, item.name), h('span', { class: 'price' }, on ? '✓ Aktiv' : mine ? 'Benutzen' : `🪙\u00a0${item.points}`),
      !mine && missing > 0 && h('span', { class: 'muted' }, `noch ${missing}`));
  };
  const items = (kind) => SHOP.filter((i) => i.kind === kind);
  fillSheet(
    h('div', { class: 'sheethead' }, h('h2', { id: 'sheet-title' }, 'Finos Shop'), h('button', { class: 'icon', 'aria-label': 'Schließen', onclick: () => SHEET.close() }, '×')),
    h('div', { class: 'purse' }, h('span', {}, 'Deine Münzen'), h('span', {}, `🪙\u00a0${money}`)),
    h('h2', {}, 'Farben für die App'),
    h('div', { class: 'badges' }, items('theme').map((i) => tile(i, h('i', { class: 'swatch', style: { '--c1': i.colors[0], '--c2': i.colors[1] } })))),
    h('h2', {}, 'Für Fino'),
    h('div', { class: 'badges' }, items('wear').map((i) => tile(i, foxHead(i.id)))),
    h('h2', {}, 'Deine eigenen Belohnungen'),
    h('p', { class: 'muted' }, 'Denk dir etwas aus, das du dir gönnst, zum Beispiel einen Kinoabend für 200 Münzen. Die Münzen werden abgezogen, bezahlen musst du es natürlich selbst.'),
    state.treats.length > 0 && h('div', { class: 'badges' }, state.treats.map((t) => tile(t, h('i', {}, t.emoji)))),
    state.treats.map((t) => h('button', { class: 'row', onclick: () => openTreat(t) }, h('span', { class: 'grow' }, `${t.emoji} ${t.name} bearbeiten`), h('span', { class: 'num muted' }, `${state.purchases.filter((p) => p.id === `treat:${t.id}`).length}× eingelöst`))),
    h('button', { class: 'btn', onclick: () => openTreat() }, 'Eigene Belohnung anlegen'),
    h('p', { class: 'muted' }, 'Dein Level bleibt gleich, auch wenn du Münzen ausgibst.'));
  if (!SHEET.open) SHEET.showModal();
  SHEET.scrollTop = 0;
}

function openTreat(t) {
  const back = () => setTimeout(openShop);
  openSheet(t ? 'Belohnung bearbeiten' : 'Eigene Belohnung', [
    field('Was gönnst du dir?', h('input', { name: 'name', maxlength: 40, autocomplete: 'off', placeholder: 'Kinoabend', value: t?.name ?? '' })),
    field('Preis in Münzen', h('input', { name: 'points', inputmode: 'numeric', autocomplete: 'off', placeholder: '200', value: t?.points ?? '' })),
    field('Emoji (optional)', h('input', { name: 'emoji', maxlength: 12, autocomplete: 'off', placeholder: '🎁', value: t?.emoji ?? '' })),
  ], (f) => {
    const name = f.get('name').trim();
    const points = /^\d{1,5}$/.test(f.get('points').trim()) ? Number(f.get('points')) : 0;
    if (!name) return 'Bitte gib einen Namen ein.';
    if (!points) return 'Bitte gib den Preis als ganze Zahl ein, zum Beispiel 200.';
    const next = { id: t?.id ?? uid(), name, points, emoji: f.get('emoji').trim() || '🎁' };
    if (!commit({ ...state, treats: t ? state.treats.map((x) => (x.id === t.id ? next : x)) : [...state.treats, next] })) return 'Speichern hat nicht geklappt.';
    back();
  }, t && {
    label: 'Belohnung löschen',
    run: () => { if (!confirm(`„${t.name}“ löschen?`) || !commit({ ...state, treats: state.treats.filter((x) => x.id !== t.id) })) return false; back(); return true; },
  });
}

/** Farbwelt und Finos Zubehör anwenden. */
let look = null;
function applyLook() {
  const { theme = '', wear = null } = state.settings;
  if (look === `${theme}|${wear}`) return;
  look = `${theme}|${wear}`;
  document.documentElement.dataset.theme = theme;
  dressFox(wear);
  document.getElementById('fox-button').replaceChildren(foxHead(), h('span', {}, 'Analyse'));
}

// ---------- Wochenrückblick ----------
const WEEK = 'finanzapp.woche';
/** Auf der Startseite von Sonntag bis Mittwoch, bis er angesehen wurde. */
function weekDue() {
  const start = reviewWeek(today());
  return L.daysBetween(start, today()) <= 9 && getDate(WEEK) !== start && reviewOf(state, start).count > 0;
}
function weekCard() {
  const start = reviewWeek(today());
  return h('button', { class: 'card week', onclick: () => {
    setLocal(WEEK, start);
    commit(state, [{ id: `review:${start}`, points: 10 }]);
    const left = state.accounts.length ? L.available(state, today()).left : L.summary(state, thisMonth()).rest + L.carryInto(state, thisMonth());
    openWeek({ state, start, categories: L.allCategories(state), outlook: { left, days: L.daysLeft(today()) } });
    render();
  } }, h('span', { class: 'weekfox' }, foxHead()),
  h('span', { class: 'grow' }, h('b', {}, 'Dein Wochenrückblick'), h('span', { class: 'muted' }, `Woche ${weekLabel(reviewOf(state, start))}`)), h('span', { 'aria-hidden': 'true' }, '›'));
}

// ---------- Geldbeutel und Konten ----------
const PAY = 'finanzapp.konto';
const accountName = (id) => { const a = state.accounts.find((x) => x.id === id); return a && `${a.emoji}\u00a0${a.name}`; };
/** Zuletzt gewähltes Konto der Schnelleingabe. */
function payAccount() {
  let last = null;
  try { last = localStorage.getItem(PAY); } catch { /* dann eben das erste */ }
  return (state.accounts.find((a) => a.id === last) ?? state.accounts[0])?.id;
}
const payWith = () => (state.accounts.length ? { account: payAccount() } : {});
const accountSelect = (name, selected, empty) => h('select', { name }, empty && h('option', { value: '' }, empty),
  state.accounts.map((a) => h('option', { value: a.id, selected: a.id === selected }, `${a.emoji} ${a.name}`)));
const unassigned = () => state.recurring.filter((r) => isActive(r) && !r.account);

function accountsCard() {
  const suggestions = [['👛', 'Geldbeutel'], ['🏦', 'Kreissparkasse'], ['💳', 'Revolut']].filter(([, name]) => !state.accounts.some((a) => a.name === name));
  if (!state.accounts.length) {
    return h('section', { class: 'card' }, h('h2', {}, 'Dein Geld'),
      h('p', { class: 'muted' }, 'Trage ein, wie viel du gerade hast. Die App rechnet ab dann mit deinem echten Geld.'),
      h('div', { class: 'chips' }, suggestions.map(([emoji, name]) => h('button', { class: 'chipbtn', onclick: () => openAccount(null, { emoji, name }) }, `${emoji} ${name}`)),
        h('button', { class: 'chipbtn', onclick: () => openAccount() }, '+ Anderes')));
  }
  const open = unassigned().length;
  return h('section', { class: 'card' },
    h('div', { class: 'cardhead' }, h('h2', {}, 'Dein Geld'), h('b', { class: 'num' }, L.formatEuro(L.available(state, today(), true).total))),
    state.accounts.map((a) => {
      const next = L.monthItems(state, thisMonth()).filter((i) => i.account === a.id && i.date > today()).at(-1);
      const cents = L.accountBalance(state, a, today());
      const missing = L.shortfall(state, a, today());
      const locked = !L.spendable(state).includes(a);
      return h('button', { class: 'row', onclick: () => openAccount(a) },
        h('span', { class: 'emoji', 'aria-hidden': 'true', style: { '--tint': '#ff8f45' } }, a.emoji),
        h('span', { class: 'grow' }, h('span', {}, locked ? `${a.name} 🔒` : a.name), h('span', { class: 'muted' }, missing ? `⚠️ Für die Fixkosten fehlen noch ${L.formatEuro(missing)}` : next
          ? `${dayName(next.date)}: ${next.type === 'in' ? '+' : '−'}${L.formatEuro(next.cents)} ${next.note || category(next.cat)?.name || 'Einnahme'}` : 'Diesen Monat nichts offen')),
        h('span', { class: cents < 0 ? 'num minus' : 'num' }, L.formatEuro(cents)));
    }),
    open > 0 && h('button', { class: 'btn', onclick: openAssign }, open === 1 ? '⚠️ 1 Fixkosten-Eintrag ohne Konto' : `⚠️ ${open} Fixkosten-Einträge ohne Konto`),
    h('div', { class: 'quick' }, state.accounts.length > 1 && h('button', { class: 'btn', onclick: () => openTransfer() }, '⇄ Umbuchen'),
      h('button', { class: 'btn', onclick: () => openAccount(null, suggestions.length ? { emoji: suggestions[0][0], name: suggestions[0][1] } : {}) }, '+ Konto')));
}

function openAccount(a, preset = {}) {
  const cents = a ? L.accountBalance(state, a, today()) : 0;
  const fresh = { name: preset.name ?? '', emoji: preset.emoji ?? '' };
  const spend = a ? a.spend !== false : L.isWallet(fresh) || !(state.accounts.some(L.isWallet) || fresh.name);
  openSheet(a ? `${a.emoji} ${a.name}` : 'Geld eintragen', [
    field('Name', h('input', { name: 'name', maxlength: 30, autocomplete: 'off', value: a?.name ?? preset.name ?? '' })),
    field('Wie viel ist gerade drauf? (Euro)', h('input', { id: 'amount', name: 'amount', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: a ? L.amountForInput(Math.abs(cents)) : '' })),
    h('fieldset', {}, h('legend', {}, 'Stand'), h('div', { class: 'chips' }, chip('sign', 'plus', cents >= 0, 'Im Plus'), chip('sign', 'minus', cents < 0, 'Im Minus'))),
    h('fieldset', {}, h('legend', {}, 'Wofür ist das Geld da?'), h('div', { class: 'chips' },
      chip('spend', 'yes', spend, '💸 Zum Ausgeben'), chip('spend', 'no', !spend, '🔒 Nicht anrühren'))),
    field('Emoji (optional)', h('input', { name: 'emoji', maxlength: 12, autocomplete: 'off', placeholder: '🏦', value: a?.emoji ?? preset.emoji ?? '' })),
    h('p', { class: 'muted' }, 'Trage den Stand von jetzt ein. Was heute schon abgebucht wurde, gilt als abgezogen.'),
  ], (f) => {
    const name = f.get('name').trim();
    const amount = L.parseBalance(f.get('amount'));
    if (!name) return 'Bitte gib einen Namen ein.';
    if (amount === null) return 'Bitte gib den Betrag ein, zum Beispiel 600. Auch 0 geht.';
    const signed = f.get('sign') === 'minus' ? -amount : amount;
    const named = { ...(a ?? { id: uid() }), name, emoji: f.get('emoji').trim() || '🏦', spend: f.get('spend') === 'yes' };
    // Nur Name oder Emoji geändert: den laufenden Stand nicht neu festschreiben.
    const next = a && signed === cents ? named : L.setBalance(state, named, signed, today());
    if (!commit({ ...state, accounts: a ? state.accounts.map((x) => (x.id === a.id ? next : x)) : [...state.accounts, next] })) return 'Speichern hat nicht geklappt.';
    toast('Gespeichert');
  }, a && {
    label: 'Konto entfernen',
    run: () => confirm(`„${a.name}“ entfernen? Deine Einträge bleiben erhalten, gehören dann aber zu keinem Konto mehr.`) && commit(L.removeAccount(state, a.id)),
  });
}

function openTransfer() {
  openSheet('Umbuchen', [
    h('p', { class: 'muted' }, 'Zum Beispiel, wenn du Geld abhebst oder Revolut auflädst. Das zählt nicht als Ausgabe.'),
    field('Von', accountSelect('from', state.accounts.find((a) => a.name !== 'Geldbeutel')?.id)),
    field('Nach', accountSelect('to', (state.accounts.find((a) => a.name === 'Geldbeutel') ?? state.accounts[1]).id)),
    field('Betrag in Euro', amountInput()),
  ], (f) => {
    const cents = L.parseAmount(f.get('amount'));
    if (f.get('from') === f.get('to')) return 'Bitte wähle zwei verschiedene Konten.';
    if (!cents) return AMOUNT_ERROR;
    const t = { id: uid(), from: f.get('from'), to: f.get('to'), cents, date: today() };
    if (!commit({ ...state, transfers: [...state.transfers, t] })) return 'Speichern hat nicht geklappt.';
    toast(`${L.formatEuro(cents)} umgebucht`, () => commit({ ...state, transfers: state.transfers.filter((x) => x.id !== t.id) }));
  });
}

function openAssign() {
  const list = unassigned();
  openSheet('Fixkosten zuordnen', [
    h('p', { class: 'muted' }, 'Wähle, wo es abgebucht wird oder eingeht. Am jeweiligen Tag ändert sich der Kontostand dann von selbst.'),
    list.map((r) => field(`${r.note || category(r.cat)?.name || 'Einnahme'} · ${r.type === 'in' ? '+' : '−'}${L.formatEuro(r.cents)}`, accountSelect(r.id, null, 'Noch kein Konto'))),
  ], (f) => {
    if (!commit({ ...state, recurring: state.recurring.map((r) => (f.get(r.id) ? { ...r, account: f.get(r.id) } : r)) })) return 'Speichern hat nicht geklappt.';
    toast('Gespeichert');
  });
}

// ---------- Trinkgeld-Prognose ----------
function tipLine() {
  const f = tipForecast(state, today());
  return h('button', { type: 'button', class: 'tipline', onclick: openTips },
    h('span', {}, `Trinkgeld diesen Monat: ${L.formatEuro(L.tipTotal(state, month))}`),
    h('b', {}, f.ready ? `Prognose ${roundEuro(f.month.value)} ›` : 'Prognose ›'));
}

/** Bietet an, als Ausgabe gespeichertes Trinkgeld umzustellen. */
const KEEP = 'finanzapp.tg';
function tipRepair() {
  const wrong = L.wrongTips(state);
  let kept = 0;
  try { kept = Number(localStorage.getItem(KEEP)) || 0; } catch { /* dann wird eben gefragt */ }
  if (wrong.length <= kept) return null;
  const sum = L.formatEuro(wrong.reduce((n, e) => n + e.cents, 0));
  return h('section', { class: 'card notice' },
    h('p', {}, `💶 ${wrong.length === 1 ? 'Ein Trinkgeld-Eintrag ist' : `${wrong.length} Trinkgeld-Einträge sind`} als Ausgabe gespeichert (${sum}). Hast du das Geld bekommen?`),
    h('div', { class: 'quick' }, h('button', { class: 'btn primary', onclick: () => { const before = state.entries; if (commit(L.fixTips(state))) toast('Als Einnahme gespeichert', () => commit({ ...state, entries: before })); } }, 'Ja, umstellen'),
      h('button', { class: 'btn', onclick: () => { setLocal(KEEP, String(wrong.length)); render(); } }, 'Nein, so lassen')));
}

/** Prognose in der Hauptkarte: steht neben dem Geld zum Ausgeben und wird nie dazugerechnet. */
function tipHint() {
  if (!state.entries.some((e) => e.type === 'in' && L.isTip(e.note))) return null;
  const f = tipForecast(state, today());
  return h('button', { class: 'tiphint', onclick: openTips }, h('span', { 'aria-hidden': 'true' }, '💶'),
    h('span', { class: 'grow' }, h('span', {}, 'Trinkgeld nächste Woche'), h('span', { class: 'muted' }, f.ready ? 'Vorsichtig geschätzt, nicht eingerechnet' : 'Fino sammelt noch Daten')),
    h('b', {}, f.ready ? `ca. ${roundEuro(f.week.value)} ›` : '›'));
}

function openTips() {
  const f = tipForecast(state, today());
  const range = (g) => (g.high - g.low < 200 ? 'Ziemlich sicher, dein Trinkgeld schwankt kaum.' : `Wahrscheinlich zwischen ${roundEuro(g.low)} und ${roundEuro(g.high)}`);
  const short = (d) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;
  const head = h('div', { class: 'sheethead' }, h('h2', { id: 'sheet-title' }, 'Trinkgeld-Prognose'), h('button', { class: 'icon', 'aria-label': 'Schließen', onclick: () => SHEET.close() }, '×'));
  if (!f.ready) {
    const need = [f.needDays && `an ${f.needDays === 1 ? 'einem weiteren Tag' : `${f.needDays} weiteren Tagen`} Trinkgeld einträgst`, f.needSpan && `noch ${f.needSpan === 1 ? 'einen Tag' : `${f.needSpan} Tage`} sammelst`].filter(Boolean).join(' und ');
    fillSheet(head, h('div', { class: 'tipfox' }, foxHead()),
      h('p', {}, `Fino braucht noch etwas Futter. Die erste Prognose kommt, sobald du ${need}.`),
      h('p', { class: 'muted' }, `Bisher diesen Monat: ${L.formatEuro(f.received)}. Trag dein Trinkgeld am besten an jedem Arbeitstag ein, dann lernt er auch, welche Tage gut laufen.`));
  } else {
    const max = Math.max(...f.expected, 1);
    const best = f.expected.indexOf(Math.max(...f.expected));
    const clear = f.weeks >= 3 && f.expected[best] > 1.3 * (f.expected.reduce((n, x) => n + x, 0) / 7);
    fillSheet(head,
      h('div', { class: 'purse tips' }, h('span', {}, `${at(thisMonth()).toLocaleDateString('de-DE', { month: 'long' })} insgesamt`), h('strong', {}, `ca. ${roundEuro(f.month.value)}`), h('span', {}, range(f.month))),
      h('div', { class: 'barrow' }, h('div', { class: 'meter gold' }, h('i', { style: { width: `${f.month.value ? Math.min(100, (f.received / f.month.value) * 100) : 0}%` } })),
        h('span', { class: 'muted' }, `Schon bekommen: ${L.formatEuro(f.received)}`)),
      h('div', { class: 'nextweek' }, h('span', { class: 'muted' }, `Nächste Woche, ${short(f.week.start)} – ${short(f.week.end)}`), h('strong', {}, `ca. ${roundEuro(f.week.value)}`), h('span', { class: 'muted' }, range(f.week))),
      h('h2', {}, 'Deine Wochentage'),
      h('div', { class: 'fx-week' }, f.expected.map((c, i) => h('div', { class: clear && i === best ? 'on' : '', role: 'img', 'aria-label': `${LONG[i]}: im Schnitt ${roundEuro(c)}` },
        h('b', {}, roundEuro(c)), h('i', { style: { height: `${(c / max) * 90}px` } }), h('span', {}, DAYS[i])))),
      clear && h('p', {}, `🦊 Am meisten bekommst du ${LONG[best].toLowerCase()}s.`),
      h('p', { class: 'muted' }, `${f.rough ? 'Noch eine grobe Schätzung, sie wird mit jeder Woche genauer. ' : ''}Berechnet aus ${f.tipDays} Tagen mit Trinkgeld, höchstens aus den letzten 12 Wochen. Tage ohne Eintrag gelten als frei. Fino schätzt bewusst vorsichtig: Den Betrag erreichst du in etwa 8 von 10 Wochen, besonders hohe Einzeltage zählen nur gedämpft. Die Prognose zählt nicht zu deinem Geld, erst was du wirklich einträgst.`));
  }
  if (!SHEET.open) SHEET.showModal();
  SHEET.scrollTop = 0;
}

function quickCard() {
  const input = h('input', {
    id: 'quick', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: 100, enterkeyhint: 'done',
    placeholder: 'einkaufen -20', 'aria-label': 'Was und wie viel, zum Beispiel einkaufen -20',
  });
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const save = (tip) => {
    const quick = L.quickEntry(state, input.value, today(), uid(), tip);
    const entry = quick && { ...quick, ...payWith() };
    if (!entry) {
      error.textContent = 'Bitte mit Betrag eingeben, zum Beispiel: einkaufen -20';
      error.hidden = false;
      input.focus();
      return;
    }
    addQuick(entry);
  };
  const often = L.frequentExpenses(state, today());
  return h('form', { class: 'card', novalidate: true, onsubmit: (e) => { e.preventDefault(); save(false); } },
    h('h2', {}, 'Schnell eintragen'), input, error,
    state.accounts.length > 0 && h('div', { class: 'pay', role: 'radiogroup', 'aria-label': 'Bezahlt mit' }, state.accounts.map((a) => chip('pay', a.id, a.id === payAccount(), `${a.emoji} ${a.name}`, () => setLocal(PAY, a.id)))),
    h('div', { class: 'quick' },
      h('button', { class: 'btn primary' }, 'Eintragen'),
      h('button', { type: 'button', class: 'btn', onclick: () => save(true) }, '💶 Trinkgeld')),
    often.length > 0 && h('div', { class: 'often', role: 'group', 'aria-label': 'Häufige Ausgaben' }, often.map((o) => h('button', {
      type: 'button', class: 'chipbtn', style: { '--tint': category(o.cat).color }, onclick: () => addQuick({ ...o, id: uid(), type: 'out', date: today(), ...payWith() }),
    }, `${category(o.cat).emoji} ${o.note} ${L.formatEuro(o.cents)}`))),
    tipLine());
}

function budgetRow(c, spent, limit) {
  const status = L.budgetStatus(spent, limit);
  const text = {
    ok: `Noch ${L.formatEuro(limit - spent)}`,
    near: spent === limit ? '⚠️ Aufgebraucht' : `⚠️ Wird knapp, noch ${L.formatEuro(limit - spent)}`,
    over: `⛔ ${L.formatEuro(spent - limit)} über dem Budget`,
  }[status];
  return h('div', { class: 'barrow' },
    h('div', { class: 'barhead' }, h('span', {}, `${c.emoji} ${c.name}`),
      h('span', { class: 'num muted' }, `${L.formatEuro(spent)} / ${L.formatEuro(limit)}`)),
    h('div', { class: `meter ${status}` }, h('i', { style: { width: `${Math.min(100, (spent / limit) * 100)}%` } })),
    h('span', { class: 'muted' }, text));
}

/** Einträge nach Kategorie, jede Gruppe mit Pfeil aufklappbar. Offene Gruppen bleiben offen. */
const openGroups = new Set();
function groupedEntries(items) {
  const groups = new Map();
  for (const i of items) {
    const key = i.type === 'in' ? (L.isTip(i.note) ? '_tip' : '_in') : i.cat;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const look = (key) => (key === '_tip' ? { name: 'Trinkgeld', emoji: '💶', color: '#0aac23' } : key === '_in' ? { name: 'Einnahmen', emoji: '💼', color: '#0aac23' } : category(key));
  const when = (d) => { const ago = L.daysBetween(d, today()); return ago === 0 ? 'Heute' : ago === 1 ? 'Gestern' : dayName(d); };
  return [...groups].sort(([a, x], [b, y]) => (a[0] === '_') - (b[0] === '_') || y.reduce((n, i) => n + i.cents, 0) - x.reduce((n, i) => n + i.cents, 0))
    .map(([key, list]) => {
      const c = look(key);
      const total = list.reduce((n, i) => n + i.cents, 0);
      const box = h('details', { class: 'group', open: openGroups.has(key), ontoggle: () => (box.open ? openGroups.add(key) : openGroups.delete(key)) },
        h('summary', {},
          h('span', { class: 'emoji', 'aria-hidden': 'true', style: { '--tint': c.color } }, c.emoji),
          h('span', { class: 'grow' }, h('span', {}, c.name), h('span', { class: 'muted' }, `${list.length} ${list.length === 1 ? 'Eintrag' : 'Einträge'}`)),
          h('span', { class: 'num' }, (key[0] === '_' ? '+' : '−') + L.formatEuro(total)),
          h('span', { class: 'arrow', 'aria-hidden': 'true' }, '›')),
        list.map((i) => itemRow(i, () => [when(i.date), accountName(i.account), i.recurring && '🔁\u00a0Fix'].filter(Boolean).join(' · '),
          () => (i.recurring ? editRecurring(i.id) : openForm(state.entries.find((e) => e.id === i.id))))));
      return box;
    });
}

/** Anteil, der von den Einnahmen noch übrig ist. */
function ring(share) {
  const percent = Math.round(Math.min(1, Math.max(0, share)) * 100);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 84 84');
  for (const cls of percent > 0 ? ['', 'value'] : ['']) {
    const c = document.createElementNS(NS, 'circle');
    for (const [k, v] of Object.entries({ cx: 42, cy: 42, r: 36, pathLength: 100, class: cls })) c.setAttribute(k, v);
    c.style.setProperty('--off', 100 - percent);
    svg.append(c);
  }
  return h('div', { class: 'ring', role: 'img', 'aria-label': `${percent} Prozent deiner Einnahmen sind übrig` }, svg, h('span', { 'aria-hidden': 'true' }, h('b', {}, `${percent} %`), 'übrig'));
}

/** Der Restbetrag läuft sichtbar vom alten zum neuen Wert. */
let shownLeft = null;
function heroAmount(cents) {
  const el = h('strong', {}, L.formatEuro(cents));
  const from = shownLeft?.month === month ? shownLeft.cents : cents;
  shownLeft = { month, cents };
  if (from !== cents && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const start = performance.now();
    const step = (t) => {
      const p = Math.min(1, Math.max(0, (t - start) / 600));
      el.textContent = L.formatEuro(p === 1 ? cents : Math.round(from + (cents - from) * (1 - (1 - p) ** 3)));
      if (p < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  return el;
}

function categoryBars(byCategory, total, empty) {
  const cats = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  if (!cats.length) return h('p', { class: 'muted' }, empty);
  return cats.map(([id, cents]) => {
    const c = category(id);
    return h('div', { class: 'barrow' },
      h('div', { class: 'barhead' }, h('span', {}, `${c.emoji} ${c.name}`),
        h('span', { class: 'num' }, L.formatEuro(cents), h('span', { class: 'muted' }, `  ${Math.round((cents / total) * 100)} %`))),
      h('div', { class: 'bar', style: { width: `${(cents / cats[0][1]) * 100}%`, background: c.color } }));
  });
}

function yearCards() {
  const year = month.slice(0, 4);
  const { months, total, active } = L.yearSummary(state, year, thisMonth());
  const max = Math.max(...months.map((m) => m.expenses), 1);
  const stat = (label, cents) => h('div', {}, h('span', { class: 'muted' }, label), h('b', {}, L.formatEuro(cents)));
  return [
    h('section', { class: 'card hero' }, h('span', { class: 'muted' }, year === thisMonth().slice(0, 4) ? 'Ausgaben in diesem Jahr bisher' : `Ausgaben ${year}`),
      h('strong', {}, L.formatEuro(total.expenses)),
      h('span', { class: 'muted' }, active ? `Im Schnitt ${L.formatEuro(total.expenses / active)} pro Monat mit Ausgaben` : 'Noch keine Ausgaben in diesem Jahr.'),
      h('div', { class: 'pair' }, stat('Einnahmen', total.income), stat('Gespart', total.saved), stat('Übrig', total.rest))),
    h('section', { class: 'card' }, h('h2', {}, 'Ausgaben pro Monat'),
      h('div', { class: 'cols year' }, months.map((m) => {
        const label = `${monthName(m.month)}: ${L.formatEuro(m.expenses)}`;
        return h('button', { class: m.expenses === max ? 'col on' : 'col', title: label, 'aria-label': label, onclick: () => { month = m.month; yearView = false; render(); } },
          m.expenses === max && h('b', {}, `${Math.round(m.expenses / 100).toLocaleString('de-DE')} €`), h('i', { style: { height: `${(m.expenses / max) * 140}px` } }));
      })),
      h('div', { class: 'labels', 'aria-hidden': 'true' }, months.map((m) => h('span', {}, monthShort(m.month)[0]))),
      h('details', {}, h('summary', {}, 'Als Tabelle zeigen'), h('div', { class: 'scroll' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Monat', 'Einnahmen', 'Ausgaben', 'Rest'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, months.map((m) => h('tr', {}, h('td', {}, monthShort(m.month)), [m.income, m.expenses, m.rest].map((n) => h('td', {}, L.formatEuro(n)))))))))),
    h('section', { class: 'card' }, h('h2', {}, 'Wofür dein Geld weggeht'), categoryBars(total.byCategory, total.expenses, 'Noch keine Ausgaben in diesem Jahr.')),
  ];
}

function goalRow(g) {
  const saved = L.goalSaved(g);
  const percent = Math.floor((saved / g.target) * 100);
  return h('button', { class: 'row', onclick: () => openDeposit(g) },
    h('span', { class: 'emoji', 'aria-hidden': 'true', style: { '--tint': '#00a888' } }, g.emoji),
    h('span', { class: 'grow' },
      h('span', { class: 'barhead' }, h('span', {}, g.name), h('span', { class: 'num' }, `${percent} %`)),
      h('span', { class: 'meter' }, h('i', { style: { width: `${Math.min(100, percent)}%` } })),
      h('span', { class: 'muted' }, saved >= g.target ? `🎉 Geschafft! ${L.formatEuro(saved)} gespart` : `${L.formatEuro(saved)} von ${L.formatEuro(g.target)}`)));
}

let lastPlace = '';
function render() {
  applyLook();
  const scoped = tab === 'monat' || tab === 'charts';
  document.getElementById('title').textContent = scoped ? (tab === 'charts' && yearView ? month.slice(0, 4) : monthName(month)) : { fix: 'Planen', more: 'Mehr' }[tab];
  for (const id of ['prev', 'next']) document.getElementById(id).style.visibility = scoped ? 'visible' : 'hidden';
  for (const b of document.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  document.getElementById('fox-button').hidden = !scoped || (tab === 'charts' && yearView);
  // Nur beim Wechsel der Ansicht animieren, nicht bei jedem Speichern.
  const place = [tab, month, yearView].join();
  VIEW.classList.toggle('enter', place !== lastPlace);
  lastPlace = place;
  VIEW.replaceChildren(...views[tab]().filter(Boolean));
}

// ---------- Formulare ----------
/** Öffnet ein Formular von unten. onsave gibt eine Fehlermeldung zurück oder nichts bei Erfolg. */
function openSheet(title, fields, onsave, danger) {
  const error = h('p', { class: 'error', role: 'alert' });
  SHEET.replaceChildren(h('form', {
    novalidate: true,
    onsubmit: (e) => {
      e.preventDefault();
      const problem = onsave(new FormData(e.target));
      if (problem) error.textContent = problem; else SHEET.close();
    },
  },
  h('div', { class: 'sheethead' }, h('h2', { id: 'sheet-title' }, title),
    h('button', { type: 'button', class: 'icon', 'aria-label': 'Schließen', onclick: () => SHEET.close() }, '×')),
  fields, error, h('button', { class: 'btn primary' }, 'Speichern'),
  danger && h('button', { type: 'button', class: 'btn danger', onclick: () => { if (danger.run() !== false) SHEET.close(); } }, danger.label)));
  if (!SHEET.open) SHEET.showModal();
  SHEET.scrollTop = 0;
}
const field = (label, input) => h('label', {}, h('span', {}, label), input);
const chip = (name, value, checked, text, onchange) => h('label', { class: 'chip' },
  h('input', { type: 'radio', name, value, checked, onchange }), h('span', {}, text));
const amountInput = (cents) => h('input', {
  id: 'amount', name: 'amount', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: cents ? L.amountForInput(cents) : '',
});
const AMOUNT_ERROR = 'Bitte gib einen Betrag ein, zum Beispiel 12,50.';

function editRecurring(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (isActive(r)) openForm(r, true);
  else toast('Diese Fixkosten sind beendet oder wurden später geändert. Alte Monate bleiben so stehen.');
}

function openForm(item, recurring = false) {
  const cats = h('fieldset', { hidden: item?.type === 'in' }, h('legend', {}, 'Kategorie'), h('div', { class: 'chips' },
    L.allCategories(state).map((c) => chip('cat', c.id, (item?.cat || 'essen') === c.id, `${c.emoji} ${c.name}`))));
  const onType = (e) => { cats.hidden = e.target.value === 'in'; };
  const options = Object.entries(item ? INTERVALS : { 0: 'Einmalig', ...INTERVALS })
    .map(([v, t]) => h('option', { value: v, selected: Number(v) === (item?.interval ?? (recurring ? 1 : 0)) }, t));
  const defaultDate = month === thisMonth() || tab === 'fix' || tab === 'more' ? today() : `${month}-01`;

  openSheet(item ? 'Eintrag bearbeiten' : recurring ? 'Neue Fixkosten' : 'Neuer Eintrag', [
    h('fieldset', {}, h('legend', {}, 'Art'), h('div', { class: 'chips' },
      chip('type', 'out', item?.type !== 'in', 'Ausgabe', onType), chip('type', 'in', item?.type === 'in', 'Einnahme', onType))),
    field('Betrag in Euro', amountInput(item?.cents)),
    cats,
    field('Notiz (optional)', h('input', { name: 'note', maxlength: 80, autocomplete: 'off', value: item?.note ?? '' })),
    field(item && recurring ? 'Erste Zahlung' : 'Datum', h('input', { type: 'date', name: 'date', value: item?.date ?? item?.start ?? defaultDate })),
    state.accounts.length > 0 && field(recurring ? 'Konto (Abbuchung oder Eingang)' : 'Konto', accountSelect('account', item ? item.account : recurring ? state.recurring.at(-1)?.account : payAccount(), 'Kein Konto')),
    (!item || recurring) && field('Wiederholung', h('select', { name: 'interval' }, options)),
    item && recurring && h('p', { class: 'muted' }, 'Änderungen gelten ab diesem Monat. Frühere Monate bleiben, wie sie waren.'),
  ], (f) => {
    const cents = L.parseAmount(f.get('amount'));
    if (!cents) return AMOUNT_ERROR;
    const date = f.get('date');
    if (!L.isDate(date)) return 'Bitte wähle ein Datum.';
    const type = f.get('type');
    const base = { type, cents, cat: type === 'out' ? f.get('cat') : null, note: f.get('note').trim(), ...(f.get('account') && { account: f.get('account') }) };
    const interval = Number(f.get('interval') ?? 0);
    let next;
    if (interval) {
      const r = { ...base, start: date, interval };
      next = { ...state, recurring: item ? L.changeRecurring(state.recurring, item.id, r, thisMonth(), uid()) : [...state.recurring, { ...r, id: uid() }] };
    } else {
      const e = { ...base, date, id: item?.id ?? uid() };
      next = { ...state, entries: item ? state.entries.map((x) => (x.id === e.id ? e : x)) : [...state.entries, e] };
    }
    if (!commit(next)) return 'Speichern hat nicht geklappt.';
    navigator.storage?.persist?.().catch(() => {});
    toast('Gespeichert');
  }, item && (recurring ? {
    label: 'Ab diesem Monat beenden',
    run: () => confirm('Ab diesem Monat nicht mehr abziehen? Frühere Monate bleiben erhalten.')
      && commit({ ...state, recurring: L.endRecurring(state.recurring, item.id, thisMonth()) }),
  } : {
    label: 'Eintrag löschen',
    run: () => confirm('Diesen Eintrag endgültig löschen?') && commit({ ...state, entries: state.entries.filter((x) => x.id !== item.id) }),
  }));
}

function openBudget(c, suggestion) {
  const own = state.custom.some((x) => x.id === c.id);
  const used = [...state.entries, ...state.recurring].some((x) => x.cat === c.id);
  openSheet(`${c.emoji} ${c.name}`, [
    field('Budget pro Monat in Euro', amountInput(state.budgets[c.id] ?? suggestion)),
    h('p', { class: 'muted' }, 'Leer lassen für kein Budget. Ab 80 % bekommst du einen Hinweis.'),
  ], (f) => {
    const budgets = { ...state.budgets };
    if (f.get('amount').trim() === '') delete budgets[c.id];
    else {
      const cents = L.parseAmount(f.get('amount'));
      if (!cents) return AMOUNT_ERROR;
      budgets[c.id] = cents;
    }
    if (!commit({ ...state, budgets })) return 'Speichern hat nicht geklappt.';
  }, own && !used && {
    label: 'Kategorie löschen',
    run: () => {
      if (!confirm(`Kategorie „${c.name}“ löschen?`)) return false;
      const { [c.id]: _, ...budgets } = state.budgets;
      return commit({ ...state, budgets, custom: state.custom.filter((x) => x.id !== c.id) });
    },
  });
}

function openCategory() {
  openSheet('Eigene Kategorie', [
    field('Name', h('input', { name: 'name', maxlength: 30, autocomplete: 'off' })),
    field('Emoji (optional)', h('input', { name: 'emoji', maxlength: 12, autocomplete: 'off', placeholder: '🏷️' })),
  ], (f) => {
    const name = f.get('name').trim();
    if (!name) return 'Bitte gib einen Namen ein.';
    if (L.allCategories(state).some((c) => c.name.toLowerCase() === name.toLowerCase())) return 'Diese Kategorie gibt es schon.';
    if (!commit({ ...state, custom: [...state.custom, { id: uid(), name, emoji: f.get('emoji').trim() || '🏷️' }] })) return 'Speichern hat nicht geklappt.';
  });
}

function openGoal(g, suggestion) {
  openSheet(g ? 'Sparziel bearbeiten' : 'Neues Sparziel', [
    field('Wofür sparst du?', h('input', { name: 'name', maxlength: 40, autocomplete: 'off', value: g?.name ?? '' })),
    field('Zielbetrag in Euro', amountInput(g?.target ?? suggestion)),
    field('Emoji (optional)', h('input', { name: 'emoji', maxlength: 12, autocomplete: 'off', placeholder: '🎯', value: g?.emoji ?? '' })),
  ], (f) => {
    const name = f.get('name').trim();
    const target = L.parseAmount(f.get('amount'));
    if (!name) return 'Bitte gib einen Namen ein.';
    if (!target) return AMOUNT_ERROR;
    const next = { id: g?.id ?? uid(), name, target, emoji: f.get('emoji').trim() || '🎯', deposits: g?.deposits ?? [] };
    if (!commit({ ...state, goals: g ? state.goals.map((x) => (x.id === g.id ? next : x)) : [...state.goals, next] })) return 'Speichern hat nicht geklappt.';
    toast(g ? 'Gespeichert' : `Sparziel „${name}“ angelegt. Du findest es unter Planen.`);
  }, g && {
    label: 'Sparziel löschen',
    run: () => confirm(`„${g.name}“ löschen? Das zurückgelegte Geld zählt dann wieder zu deinem Restbetrag.`)
      && commit({ ...state, goals: state.goals.filter((x) => x.id !== g.id) }),
  });
}

function openDeposit(g) {
  const saved = L.goalSaved(g);
  openSheet(`${g.emoji} ${g.name}`, [
    h('p', { class: 'muted' }, `${L.formatEuro(saved)} von ${L.formatEuro(g.target)} gespart${saved < g.target ? `, es fehlen ${L.formatEuro(g.target - saved)}` : ''}.`),
    h('fieldset', {}, h('legend', {}, 'Was möchtest du tun?'), h('div', { class: 'chips' },
      chip('way', 'put', true, 'Zurücklegen'), chip('way', 'take', false, 'Entnehmen'))),
    field('Betrag in Euro', amountInput()),
    h('button', { type: 'button', class: 'btn', onclick: () => openGoal(g) }, 'Ziel bearbeiten'),
  ], (f) => {
    const cents = L.parseAmount(f.get('amount'));
    if (!cents) return AMOUNT_ERROR;
    const take = f.get('way') === 'take';
    if (take && cents > saved) return `Es sind nur ${L.formatEuro(saved)} zurückgelegt.`;
    const next = { ...g, deposits: [...g.deposits, { cents: take ? -cents : cents, date: today() }] };
    if (!commit({ ...state, goals: state.goals.map((x) => (x.id === g.id ? next : x)) })) return 'Speichern hat nicht geklappt.';
    toast(!take && saved < g.target && saved + cents >= g.target ? `🎉 Ziel „${g.name}“ erreicht!` : 'Gespeichert');
  });
}

function openDebt(d) {
  openSheet(d ? 'Schulden bearbeiten' : 'Schulden eintragen', [
    h('fieldset', {}, h('legend', {}, 'Wer schuldet wem?'), h('div', { class: 'chips' },
      chip('kind', 'get', d?.kind !== 'owe', 'Ich bekomme Geld'), chip('kind', 'owe', d?.kind === 'owe', 'Ich schulde Geld'))),
    field('Name', h('input', { name: 'person', maxlength: 40, autocomplete: 'off', value: d?.person ?? '' })),
    field('Betrag in Euro', amountInput(d?.cents)),
    field('Notiz (optional)', h('input', { name: 'note', maxlength: 80, autocomplete: 'off', value: d?.note ?? '' })),
  ], (f) => {
    const person = f.get('person').trim();
    const cents = L.parseAmount(f.get('amount'));
    if (!person) return 'Bitte gib einen Namen ein.';
    if (!cents) return AMOUNT_ERROR;
    const next = { id: d?.id ?? uid(), kind: f.get('kind'), person, cents, note: f.get('note').trim(), date: d?.date ?? today() };
    if (!commit({ ...state, debts: d ? state.debts.map((x) => (x.id === d.id ? next : x)) : [...state.debts, next] })) return 'Speichern hat nicht geklappt.';
  }, d && {
    label: '✓ Beglichen',
    run: () => confirm(`Schulden mit ${d.person} als beglichen entfernen?`) && commit({ ...state, debts: state.debts.filter((x) => x.id !== d.id) }),
  });
}

function openSearch() {
  const results = h('div', { 'aria-live': 'polite' });
  const update = (query) => {
    const r = L.search(state, query, thisMonth());
    const found = r.entries.length + r.recurring.length;
    results.replaceChildren(...(!query.trim() ? [h('p', { class: 'muted' }, 'Suche nach einem Namen oder einer Kategorie, zum Beispiel „döner“.')]
      : !found ? [h('p', { class: 'muted' }, 'Nichts gefunden.')] : [
        h('div', { class: 'pair flat' }, [['Ausgaben', r.expenses], ['Einnahmen', r.income]].map(([label, n]) => h('div', {}, h('span', { class: 'muted' }, label), h('b', {}, L.formatEuro(n))))),
        ...r.recurring.map(({ item, count }) => itemRow(item, () => `🔁\u00a0${count}× bisher, zusammen ${L.formatEuro(item.cents * count)}`, () => { SHEET.close(); editRecurring(item.id); })),
        ...r.entries.slice(0, 100).map((e) => itemRow(e, (c) => `${dayName(e.date)} ${e.date.slice(0, 4)}${e.note ? ` · ${c.name}` : ''}`, () => openForm(e))),
        ...(r.entries.length > 100 ? [h('p', { class: 'muted' }, `Die neuesten 100 von ${r.entries.length} Treffern, die Summe zählt alle.`)] : []),
      ]));
  };
  update('');
  fillSheet(
    h('div', { class: 'sheethead' }, h('h2', { id: 'sheet-title' }, 'Suchen'), h('button', { class: 'icon', 'aria-label': 'Schließen', onclick: () => SHEET.close() }, '×')),
    h('div', { class: 'searchbox' }, h('input', { type: 'search', autocomplete: 'off', placeholder: 'döner', 'aria-label': 'Suchbegriff', oninput: (e) => update(e.target.value) })), results);
  if (!SHEET.open) SHEET.showModal();
}

// ---------- Sicherung ----------
const BACKUP = 'finanzapp.sicherung';
const SNOOZE = 'finanzapp.sicherung.spaeter';
const getDate = (key) => { try { const v = localStorage.getItem(key); return L.isDate(v) ? v : null; } catch { return null; } };
const setLocal = (key, value) => { try { localStorage.setItem(key, value); } catch { /* nur eine Erinnerung */ } };
const lastBackup = () => getDate(BACKUP);
function backupDue() {
  if (month !== thisMonth() || state.entries.length + state.recurring.length < 5) return false;
  const snoozed = getDate(SNOOZE);
  if (snoozed && L.daysBetween(snoozed, today()) < 7) return false;
  return !lastBackup() || L.daysBetween(lastBackup(), today()) >= 30;
}
const backupDone = () => { setLocal(BACKUP, today()); if (!commit(state, [{ id: `backup:${thisMonth()}`, points: 0 }])) render(); };
async function exportFile() {
  const file = new File([JSON.stringify(state, null, 2)], `finanzen-sicherung-${today()}.json`, { type: 'application/json' });
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); backupDone(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  backupDone();
}
async function importFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  let next;
  try { next = L.validateState(JSON.parse(await file.text()), thisMonth()); } catch {
    toast('Die Datei ist keine gültige Sicherung dieser App.');
    return;
  }
  if (confirm(`Sicherung mit ${next.entries.length} Einträgen und ${next.recurring.length} Fixkosten einspielen? Deine jetzigen Daten werden ersetzt.`)
    && commit(next)) toast('Sicherung eingespielt');
}

// ---------- Start ----------
document.getElementById('prev').onclick = () => { month = L.addMonths(month, tab === 'charts' && yearView ? -12 : -1); render(); };
document.getElementById('next').onclick = () => { month = L.addMonths(month, tab === 'charts' && yearView ? 12 : 1); render(); };
document.getElementById('add').onclick = () => openForm(null, tab === 'fix');
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; render(); scrollTo(0, 0); };
addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); render(); } });

const foxButton = document.getElementById('fox-button');
foxButton.onclick = () => openAnalysis({
  state, month, today: today(), monthLabel: monthName(month), categories: L.allCategories(state),
  actions: { budget: (cat, cents) => openBudget(category(cat), cents), goal: (cents) => openGoal(null, cents) },
});

// Beim Zurückkehren an einem neuen Tag neu rechnen, im neuen Monat auch dorthin wechseln.
let seenDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || today() === seenDay) return;
  if (L.monthOf(seenDay) !== thisMonth()) month = thisMonth();
  seenDay = today();
  render();
});
render();
// Belohnungen nachtragen, die seit dem letzten Öffnen dazugekommen sind.
if (newRewards(state, today()).length) commit(state);

// Lokal aus, damit Änderungen beim Entwickeln sofort sichtbar sind (Test mit ?offline).
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search === '?offline')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
