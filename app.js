import * as L from './logic.js';

const KEY = 'finanzapp.v1';
const VIEW = document.getElementById('view');
const SHEET = document.getElementById('sheet');
const today = () => L.isoDate(new Date());
const thisMonth = () => L.monthOf(today());
const uid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

let state = load();
let month = thisMonth();
let tab = 'monat';

// ---------- Speicher ----------
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    return raw ? L.validateState(JSON.parse(raw)) : L.emptyState();
  } catch {
    // Unlesbare Daten nie überschreiben, sondern beiseitelegen.
    try { if (raw) localStorage.setItem(`${KEY}.defekt.${Date.now()}`, raw); } catch { /* Speicher gesperrt */ }
    setTimeout(() => toast('Gespeicherte Daten konnten nicht gelesen werden. Bitte Sicherung einspielen.'));
    return L.emptyState();
  }
}
function commit(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    toast('Speichern hat nicht geklappt. Der Speicher ist voll oder gesperrt.');
    return false;
  }
  state = next;
  render();
  return true;
}

// ---------- Helfer ----------
/** Baut ein Element. Texte landen immer als Text, nie als HTML. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}
let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}
const at = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1);
const monthName = (m) => at(m).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const monthShort = (m) => at(m).toLocaleDateString('de-DE', { month: 'short' }).replace('.', '');
const dayName = (d) => `${Number(d.slice(8))}. ${at(d.slice(0, 7)).toLocaleDateString('de-DE', { month: 'long' })}`;
const category = (id) => L.allCategories(state).find((c) => c.id === id);
const INTERVALS = { 1: 'Monatlich', 3: 'Alle 3 Monate', 12: 'Jährlich' };
const isActive = (r) => !r.to || r.to >= thisMonth();

function itemRow(i, detail, onclick) {
  const c = i.type === 'in' ? { name: 'Einnahme', emoji: '💶' } : category(i.cat);
  return h('button', { class: 'row', onclick },
    h('span', { class: 'emoji', 'aria-hidden': 'true' }, c.emoji),
    h('span', { class: 'grow' }, h('span', {}, i.note || c.name), h('span', { class: 'muted' }, detail(c))),
    h('span', { class: 'num' }, (i.type === 'in' ? '+' : '−') + L.formatEuro(i.cents)));
}

// ---------- Ansichten ----------
const views = {
  monat() {
    const s = L.summary(state, month);
    const items = L.monthItems(state, month);
    const budgets = Object.entries(state.budgets);
    return [
      month === thisMonth() && quickCard(),
      h('section', { class: 'card hero' },
        h('span', { class: 'muted' }, s.rest < 0 ? 'Im Minus' : 'Noch übrig'),
        h('strong', {}, L.formatEuro(s.rest)),
        h('span', { class: 'muted' }, 'Alle Fixkosten des Monats sind schon abgezogen.'),
        h('div', { class: 'pair' },
          h('div', {}, h('span', { class: 'muted' }, 'Einnahmen'), h('b', {}, L.formatEuro(s.income))),
          h('div', {}, h('span', { class: 'muted' }, 'Ausgaben'), h('b', {}, L.formatEuro(s.expenses))))),
      budgets.length > 0 && h('section', { class: 'card' }, h('h2', {}, 'Budgets'),
        budgets.map(([id, limit]) => budgetRow(category(id), s.byCategory[id] || 0, limit))),
      h('section', { class: 'card' }, h('h2', {}, 'Einträge'),
        items.length
          ? items.map((i) => itemRow(i, (c) => [dayName(i.date), i.note && c.name, i.recurring && '🔁\u00a0Fix'].filter(Boolean).join(' · '),
            () => (i.recurring ? editRecurring(i.id) : openForm(state.entries.find((e) => e.id === i.id)))))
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
          ? list.map((r) => itemRow(r, () => `${INTERVALS[r.interval]} · erstmals ${dayName(r.start)} ${r.start.slice(0, 4)}`, () => editRecurring(r.id)))
          : h('p', { class: 'muted' }, 'Lege hier Miete, Abos, Versicherungen oder dein Gehalt an. Sie erscheinen dann von selbst.'),
        h('button', { class: 'btn', onclick: () => openForm(null, true) }, 'Fixkosten hinzufügen')),
    ];
  },
  charts() {
    const s = L.summary(state, month);
    const before = L.summary(state, L.addMonths(month, -1));
    const cats = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]);
    const diff = s.expenses - before.expenses;
    const prevName = monthShort(L.addMonths(month, -1));
    const months = Array.from({ length: 6 }, (_, i) => L.addMonths(month, i - 5));
    const sums = months.map((m) => L.summary(state, m));
    const max = Math.max(...sums.map((x) => x.expenses), 1);
    return [
      h('section', { class: 'card' }, h('h2', {}, 'Wofür dein Geld weggeht'),
        cats.length ? cats.map(([id, cents]) => {
          const c = category(id);
          return h('div', { class: 'barrow' },
            h('div', { class: 'barhead' }, h('span', {}, `${c.emoji} ${c.name}`),
              h('span', { class: 'num' }, L.formatEuro(cents), h('span', { class: 'muted' }, `  ${Math.round((cents / s.expenses) * 100)} %`))),
            h('div', { class: 'bar', style: { width: `${(cents / cats[0][1]) * 100}%`, background: c.color } }));
        }) : h('p', { class: 'muted' }, 'In diesem Monat gibt es noch keine Ausgaben.')),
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
          h('span', { class: 'emoji', 'aria-hidden': 'true' }, c.emoji), h('span', { class: 'grow' }, c.name),
          h('span', { class: 'num muted' }, state.budgets[c.id] ? L.formatEuro(state.budgets[c.id]) : 'Kein Budget'))),
        h('button', { class: 'btn', onclick: openCategory }, 'Eigene Kategorie anlegen')),
      h('section', { class: 'card' }, h('h2', {}, 'Sicherung'),
        h('p', { class: 'muted' }, 'Deine Daten liegen nur auf diesem Gerät. Löschst du die App oder verlierst das Handy, sind sie weg. Speichere deshalb ab und zu eine Sicherung. Die Datei ist nicht verschlüsselt.'),
        h('button', { class: 'btn primary', onclick: exportFile }, 'Sicherung speichern'),
        h('button', { class: 'btn', onclick: () => file.click() }, 'Sicherung einspielen'), file),
    ];
  },
};

function quickCard() {
  const input = h('input', {
    id: 'quick', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: 100, enterkeyhint: 'done',
    placeholder: 'einkaufen -20', 'aria-label': 'Was und wie viel, zum Beispiel einkaufen -20',
  });
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const save = (tip) => {
    const entry = L.quickEntry(state, input.value, today(), uid(), tip);
    if (!entry) {
      error.textContent = 'Bitte mit Betrag eingeben, zum Beispiel: einkaufen -20';
      error.hidden = false;
      input.focus();
      return;
    }
    if (commit({ ...state, entries: [...state.entries, entry] })) {
      navigator.storage?.persist?.().catch(() => {});
      const label = entry.type === 'in' ? 'Einnahme' : category(entry.cat).name;
      toast(`${entry.note || label} ${entry.type === 'in' ? '+' : '−'}${L.formatEuro(entry.cents)} gespeichert${entry.note ? ` (${label})` : ''}`);
    }
  };
  return h('form', { class: 'card', novalidate: true, onsubmit: (e) => { e.preventDefault(); save(false); } },
    h('h2', {}, 'Schnell eintragen'), input, error,
    h('div', { class: 'quick' },
      h('button', { class: 'btn primary' }, 'Eintragen'),
      h('button', { type: 'button', class: 'btn', onclick: () => save(true) }, '💶 Trinkgeld')),
    h('span', { class: 'muted' }, `Trinkgeld diesen Monat: ${L.formatEuro(L.tipTotal(state, month))}`));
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

function render() {
  const scoped = tab === 'monat' || tab === 'charts';
  document.getElementById('title').textContent = scoped ? monthName(month) : { fix: 'Fixkosten', more: 'Mehr' }[tab];
  for (const id of ['prev', 'next']) document.getElementById(id).style.visibility = scoped ? 'visible' : 'hidden';
  for (const b of document.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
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
  SHEET.showModal();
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
    (!item || recurring) && field('Wiederholung', h('select', { name: 'interval' }, options)),
    item && recurring && h('p', { class: 'muted' }, 'Änderungen gelten ab diesem Monat. Frühere Monate bleiben, wie sie waren.'),
  ], (f) => {
    const cents = L.parseAmount(f.get('amount'));
    if (!cents) return AMOUNT_ERROR;
    const date = f.get('date');
    if (!L.isDate(date)) return 'Bitte wähle ein Datum.';
    const type = f.get('type');
    const base = { type, cents, cat: type === 'out' ? f.get('cat') : null, note: f.get('note').trim() };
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

function openBudget(c) {
  const own = state.custom.some((x) => x.id === c.id);
  const used = [...state.entries, ...state.recurring].some((x) => x.cat === c.id);
  openSheet(`${c.emoji} ${c.name}`, [
    field('Budget pro Monat in Euro', amountInput(state.budgets[c.id])),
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

// ---------- Sicherung ----------
async function exportFile() {
  const file = new File([JSON.stringify(state, null, 2)], `finanzen-sicherung-${today()}.json`, { type: 'application/json' });
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
async function importFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  let next;
  try { next = L.validateState(JSON.parse(await file.text())); } catch {
    toast('Die Datei ist keine gültige Sicherung dieser App.');
    return;
  }
  if (confirm(`Sicherung mit ${next.entries.length} Einträgen und ${next.recurring.length} Fixkosten einspielen? Deine jetzigen Daten werden ersetzt.`)
    && commit(next)) toast('Sicherung eingespielt');
}

// ---------- Start ----------
document.getElementById('prev').onclick = () => { month = L.addMonths(month, -1); render(); };
document.getElementById('next').onclick = () => { month = L.addMonths(month, 1); render(); };
document.getElementById('add').onclick = () => openForm(null, tab === 'fix');
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; render(); scrollTo(0, 0); };
addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); render(); } });

// Beim Zurückkehren nach einem Monatswechsel wieder den aktuellen Monat zeigen.
let seenMonth = thisMonth();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && thisMonth() !== seenMonth) { seenMonth = month = thisMonth(); render(); }
});
render();

// Lokal aus, damit Änderungen beim Entwickeln sofort sichtbar sind (Test mit ?offline).
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search === '?offline')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
