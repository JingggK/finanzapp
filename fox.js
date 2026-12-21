// Fino, der Sparfuchs: Vollbild-Analyse mit Sprechblase und Grafiken.
import { h } from './dom.js';
import { analyse, roundEuro } from './coach.js';
import { formatEuro } from './logic.js';

const DIALOG = document.getElementById('analysis');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const stopTimers = () => { timers.forEach(clearTimeout); timers = []; };
DIALOG.addEventListener('close', () => { stopTimers(); DIALOG.replaceChildren(); });

export const foxPicture = () => document.getElementById('fox').content.firstElementChild.cloneNode(true);
/** Nur der Kopf, für den Knopf auf der Startseite. */
export function foxHead() {
  const svg = foxPicture();
  svg.setAttribute('viewBox', '26 0 168 150');
  svg.querySelectorAll('.fox-tail, .fox-body, .fox-lens').forEach((x) => x.remove());
  return svg;
}

/** Zahl, die von 0 hochzählt. Der Endwert steht für Screenreader sofort bereit. */
function counter(value, format, cls = 'big') {
  const shown = h('span', { 'aria-hidden': 'true' }, format(calm.matches ? value : 0));
  if (!calm.matches) {
    const start = performance.now();
    const step = (t) => {
      const p = Math.min(1, Math.max(0, (t - start) / 900));
      shown.textContent = format(Math.round(value * (1 - (1 - p) ** 3)));
      if (p < 1 && DIALOG.open) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  return h('strong', { class: cls }, h('span', { class: 'sr' }, format(value)), shown);
}

const delay = (i, base = 0) => ({ '--delay': `${base + i * 90}ms` });
const bar = (label, cents, max, i, color) => h('div', { class: 'fx-bar', style: delay(i, 150) },
  h('div', { class: 'barhead' }, h('span', {}, label), h('span', { class: 'num' }, formatEuro(cents))),
  h('i', { style: { width: `${Math.max(2, (cents / max) * 100)}%`, background: color } }));

const visuals = {
  top: (t) => t.rows.map((r, i) => bar(`${r.emoji} ${r.name}`, r.cents, t.rows[0].cents, i, r.color)),
  habit(t) {
    const show = Math.min(t.count, 12);
    const skip = Math.min(t.skip, show);
    return [h('span', { class: 'muted' }, t.title), counter(t.total, formatEuro),
      h('div', { class: 'fx-tokens', role: 'img', 'aria-label': `${t.count} Mal, davon ${t.skip} einsparen` },
        Array.from({ length: show }, (_, i) => h('span', { class: i >= show - skip ? 'token skip' : 'token', style: delay(i, 200) }, t.emoji))),
      h('span', { class: 'fx-save' }, `${t.skip}× weniger = rund ${roundEuro(t.saving)} gespart`)];
  },
  budget: (t) => [h('span', { class: 'muted' }, `${t.emoji} ${t.title}`), counter(t.spent, formatEuro),
    bar('Budget', t.limit, t.spent, 0, '#6b6b70'), bar('Ausgegeben', t.spent, t.spent, 2, 'var(--over)')],
  more: (t) => [h('span', { class: 'muted' }, `${t.emoji} ${t.title}`), counter(t.now - t.usual, (n) => `+${formatEuro(n)}`),
    bar('Sonst', t.usual, Math.max(t.now, t.usual), 0, '#6b6b70'), bar('Jetzt', t.now, Math.max(t.now, t.usual), 2, 'var(--accent)')],
  less: (t) => [h('span', { class: 'muted' }, `${t.emoji} ${t.title}`), counter(t.usual - t.now, (n) => `−${formatEuro(n)}`),
    bar('Sonst', t.usual, t.usual, 0, '#6b6b70'), bar('Jetzt', t.now, t.usual, 2, '#0aac23'), confetti()],
  subs: (t) => [h('span', { class: 'muted' }, 'Abos und Versicherungen pro Jahr'), counter(t.yearly, roundEuro),
    h('div', { class: 'fx-list' }, t.rows.map((r, i) => h('div', { class: 'fx-item', style: delay(i, 200) }, h('span', {}, r.name), h('span', { class: 'num' }, `${formatEuro(r.cents)} / Monat`))))],
  small: (t) => [h('span', { class: 'muted' }, 'Kleine Ausgaben zusammen'), counter(t.total, formatEuro),
    h('div', { class: 'fx-tokens', 'aria-hidden': 'true' }, Array.from({ length: Math.min(t.count, 18) }, (_, i) => h('span', { class: 'token', style: delay(i, 100) }, '🪙')))],
  share: (t) => [h('span', { class: 'muted' }, 'Fixkosten von deinen Einnahmen'), counter(t.percent, (n) => `${n} %`),
    h('div', { class: 'fx-bar' }, h('div', { class: 'fx-track' }, h('i', { style: { width: `${Math.min(100, t.percent)}%`, background: 'var(--accent)' } })))],
};
const confetti = () => h('div', { class: 'confetti', 'aria-hidden': 'true' }, Array.from({ length: 18 }, (_, i) => h('i', {
  style: { left: `${(i * 37) % 100}%`, '--delay': `${(i * 83) % 700}ms`, '--turn': `${(i % 2 ? 1 : -1) * (180 + i * 25)}deg`, background: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'][i % 5] },
})));

/** Öffnet die Analyse. `actions` verbindet die Vorschläge mit den Formularen der App. */
export function openAnalysis({ state, month, today, monthLabel, categories, actions }) {
  const result = analyse(state, month, today);
  const fox = foxPicture();
  const stage = h('div', { class: 'fx-stage' });
  const bubble = h('div', { class: 'fx-bubble', role: 'status' });
  const dots = h('div', { class: 'fx-dots', 'aria-hidden': 'true' });
  const buttons = h('div', { class: 'fx-buttons' });
  const close = () => DIALOG.close();
  const button = (label, onclick, primary) => h('button', { class: primary ? 'btn primary' : 'btn', onclick }, label);

  const action = (label, onclick) => h('button', { class: 'btn action', onclick }, label);

  const say = (text, mood = '') => {
    stopTimers();
    const words = text.split(' ');
    bubble.replaceChildren(h('span', { class: 'sr' }, text),
      h('span', { 'aria-hidden': 'true' }, words.flatMap((w, i) => [h('span', { class: 'word', style: { '--delay': `${i * 55}ms` } }, w), ' '])));
    bubble.classList.remove('pop');
    void bubble.offsetWidth; // Animation neu starten
    bubble.classList.add('pop');
    fox.setAttribute('class', `fox talk ${mood}`);
    later(() => fox.classList.remove('talk'), words.length * 55 + 250);
  };
  const show = (content, cls = '') => stage.replaceChildren(h('div', { class: `fx-card ${cls}` }, content));

  const pages = result.tips.map((t) => () => {
    show(visuals[t.kind](t));
    say(t.text, t.kind === 'less' ? 'happy' : t.kind === 'budget' ? 'worried' : '');
    return (t.kind === 'more') && !state.budgets[t.cat]
      ? action('Budget setzen', () => { close(); actions.budget(t.cat, Math.max(100, Math.round(t.usual / 100) * 100)); }) : null;
  });
  pages.push(() => {
    if (!result.enough) {
      show([h('div', { class: 'fx-tokens' }, ['🧾', '🔍', '🧾'].map((e, i) => h('span', { class: 'token', style: delay(i) }, e)))]);
      say('Hm, hier riecht es noch nach zu wenig! Trag ein paar Ausgaben mit Namen ein, zum Beispiel „döner -7“. Ab fünf Stück kann ich dir richtige Tipps geben.');
      return null;
    }
    const saving = result.tips.filter((t) => t.saving >= 100);
    if (!saving.length) {
      show([h('span', { class: 'muted' }, 'Ergebnis'), h('strong', { class: 'big' }, 'Alles im Griff!'), confetti()]);
      say('Ich hab wirklich überall geschnüffelt und nichts Auffälliges gefunden. Du machst das richtig gut, weiter so!', 'happy');
      return null;
    }
    show([h('span', { class: 'muted' }, 'So viel könntest du im Monat sparen'), counter(result.potential, (n) => `rund ${roundEuro(n)}`),
      h('div', { class: 'fx-list' }, saving.map((t, i) => h('div', { class: 'fx-item', style: delay(i, 200) },
        h('span', {}, `${t.emoji} ${t.title}`), h('span', { class: 'num' }, `rund ${roundEuro(t.saving)}`)))), confetti()]);
    say(`Mein Fazit: Da ist einiges drin! Klappt das jeden Monat, sind das im Jahr rund ${roundEuro(result.potential * 12)}. Wofür sparen wir?`, 'happy');
    return action('Sparziel anlegen', () => { close(); actions.goal(Math.ceil((result.potential * 12) / 1000) * 1000); });
  });

  let page = 0;
  const go = (i) => {
    page = i;
    const last = i === pages.length - 1;
    const extra = pages[i]();
    dots.replaceChildren(...pages.map((_, k) => h('i', { class: k === i && 'on' })));
    buttons.replaceChildren(...[extra, i > 0 && button('Zurück', () => go(page - 1)), button(last ? 'Fertig' : 'Weiter', last ? close : () => go(page + 1), true)].filter(Boolean));
  };

  DIALOG.replaceChildren(
    h('div', { class: 'fx-head' }, h('h2', { id: 'analysis-title' }, `Finos Analyse · ${monthLabel}`),
      h('button', { class: 'icon', 'aria-label': 'Schließen', onclick: close }, '×')),
    stage, h('div', { class: 'fx-talk' }, h('div', { class: 'fx-fox' }, fox), bubble), h('div', { class: 'fx-foot' }, dots, buttons));
  DIALOG.showModal();

  if (!result.enough) { go(0); return; }
  // Kurze Schnüffel-Szene, dann der erste Fund.
  const emojis = [...new Set(state.entries.filter((e) => e.type === 'out').map((e) => categories.find((c) => c.id === e.cat).emoji))].slice(0, 8);
  show([h('div', { class: 'fx-scan', 'aria-hidden': 'true' }, h('div', { class: 'fx-ring' }),
    emojis.map((e, i) => h('span', { style: { '--angle': `${(i / emojis.length) * 360}deg` } }, h('b', {}, e))),
    h('div', { class: 'fx-count' }, counter(result.count, String), h('span', { class: 'muted' }, 'Ausgaben')))], 'plain');
  say('Schnüffel, schnüffel … Ich schau mir mal an, wo dein Geld so hinläuft.');
  fox.classList.add('scan');
  buttons.replaceChildren(button('Überspringen', () => go(0)));
  later(() => go(0), calm.matches ? 1200 : 3200);
}
