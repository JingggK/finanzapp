// Fino, der Sparfuchs: Vollbild-Analyse mit Sprechblase und Grafiken.
import { h } from './dom.js';
import { analyse, reviewOf, roundEuro } from './coach.js';
import { formatEuro } from './logic.js';

const DIALOG = document.getElementById('analysis');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const stopTimers = () => { timers.forEach(clearTimeout); timers = []; };
DIALOG.addEventListener('close', () => { stopTimers(); DIALOG.replaceChildren(); });

let wearing = null;
/** Zubehör aus dem Shop, das Fino überall trägt. */
export const dressFox = (id) => { wearing = id ?? null; };
export function foxPicture(wear = wearing) {
  const svg = document.getElementById('fox').content.firstElementChild.cloneNode(true);
  const item = wear && document.getElementById('wear').content.querySelector(`[data-wear="${wear}"]`);
  if (item) svg.querySelector('.fox-head').append(item.cloneNode(true));
  return svg;
}
/** Nur der Kopf, für den Knopf auf der Startseite. */
export function foxHead(wear = wearing) {
  const svg = foxPicture(wear);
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

/**
 * Bühne für Fino: erst eine kurze Schnüffel-Szene, dann Seite für Seite.
 * `makePages` bekommt { show, say, action } und liefert die Seiten als Funktionen.
 */
function play({ title, scan, makePages }) {
  const fox = foxPicture();
  const stage = h('div', { class: 'fx-stage' });
  const bubble = h('div', { class: 'fx-bubble', role: 'status' });
  const dots = h('div', { class: 'fx-dots', 'aria-hidden': 'true' });
  const buttons = h('div', { class: 'fx-buttons' });
  const close = () => DIALOG.close();
  const button = (label, onclick, primary) => h('button', { class: primary ? 'btn primary' : 'btn', onclick }, label);
  const action = (label, onclick) => h('button', { class: 'btn action', onclick: () => { close(); onclick(); } }, label);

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

  const pages = makePages({ show, say, action });
  let page = 0;
  const go = (i) => {
    page = i;
    const last = i === pages.length - 1;
    const extra = pages[i]();
    dots.replaceChildren(...pages.map((_, k) => h('i', { class: k === i && 'on' })));
    buttons.replaceChildren(...[extra, i > 0 && button('Zurück', () => go(page - 1)), button(last ? 'Fertig' : 'Weiter', last ? close : () => go(page + 1), true)].filter(Boolean));
  };

  DIALOG.replaceChildren(
    h('div', { class: 'fx-head' }, h('h2', { id: 'analysis-title' }, title),
      h('button', { class: 'icon', 'aria-label': 'Schließen', onclick: close }, '×')),
    stage, h('div', { class: 'fx-talk' }, h('div', { class: 'fx-fox' }, fox), bubble), h('div', { class: 'fx-foot' }, dots, buttons));
  DIALOG.showModal();

  if (!scan) { go(0); return; }
  show([h('div', { class: 'fx-scan', 'aria-hidden': 'true' }, h('div', { class: 'fx-ring' }),
    scan.emojis.map((e, i) => h('span', { style: { '--angle': `${(i / scan.emojis.length) * 360}deg` } }, h('b', {}, e))),
    h('div', { class: 'fx-count' }, counter(scan.count, String), h('span', { class: 'muted' }, scan.count === 1 ? 'Ausgabe' : 'Ausgaben')))], 'plain');
  say(scan.text);
  fox.classList.add('scan');
  buttons.replaceChildren(button('Überspringen', () => go(0)));
  later(() => go(0), calm.matches ? 1200 : 3200);
}

/** Öffnet die Monatsanalyse. `actions` verbindet die Vorschläge mit den Formularen der App. */
export function openAnalysis({ state, month, today, monthLabel, categories, actions }) {
  const result = analyse(state, month, today);
  const emojis = [...new Set(state.entries.filter((e) => e.type === 'out').map((e) => categories.find((c) => c.id === e.cat).emoji))].slice(0, 8);
  const makePages = ({ show, say, action }) => {
    const pages = result.tips.map((t) => () => {
      show(visuals[t.kind](t));
      say(t.text, t.kind === 'less' ? 'happy' : t.kind === 'budget' ? 'worried' : '');
      return (t.kind === 'more') && !state.budgets[t.cat]
        ? action('Budget setzen', () => { actions.budget(t.cat, Math.max(100, Math.round(t.usual / 100) * 100)); }) : null;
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
      return action('Sparziel anlegen', () => { actions.goal(Math.ceil((result.potential * 12) / 1000) * 1000); });
    });
    return pages;
  };
  play({
    title: `Finos Analyse · ${monthLabel}`, makePages,
    scan: result.enough && { count: result.count, emojis, text: 'Schnüffel, schnüffel … Ich schau mir mal an, wo dein Geld so hinläuft.' },
  });
}

export const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const short = (date) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}.`;
export const weekLabel = (r) => `${short(r.start)} – ${short(r.end)}`;

/** Öffnet den Wochenrückblick. `outlook`: { left, days } bis zum Monatsende. */
export function openWeek({ state, start, categories, outlook }) {
  const r = reviewOf(state, start);
  const cat = (id) => categories.find((c) => c.id === id);
  const makePages = ({ show, say }) => {
    const pages = [];
    if (!r.count) {
      pages.push(() => {
        show([h('span', { class: 'muted' }, 'Ausgaben in dieser Woche'), h('strong', { class: 'big' }, formatEuro(0)), confetti()]);
        say('Keine einzige Ausgabe in dieser Woche! Entweder bist du ein Sparmeister, oder du hast vergessen, etwas einzutragen.', 'happy');
      });
    } else {
      const max = Math.max(...r.days);
      const top = r.days.indexOf(max);
      const diff = r.before === null ? null : r.total - r.before;
      pages.push(() => {
        show([h('span', { class: 'muted' }, 'Ausgaben ohne Fixkosten'), counter(r.total, formatEuro),
          h('div', { class: 'fx-week' }, r.days.map((d, i) => h('div', { class: i === top ? 'on' : '', role: 'img', 'aria-label': `${LONG[i]}: ${formatEuro(d)}` },
            i === top && h('b', {}, roundEuro(d)), h('i', { style: { height: `${(d / max) * 100}px`, ...delay(i, 150) } }), h('span', {}, DAYS[i]))))]);
        const compare = diff === null ? '' : Math.abs(diff) < 100 ? ' Das ist ungefähr so viel wie in der Woche davor.'
          : ` Das sind ${formatEuro(Math.abs(diff))} ${diff < 0 ? 'weniger als in der Woche davor. Stark!' : 'mehr als in der Woche davor.'}`;
        say(`Deine Woche in Zahlen: ${formatEuro(r.total)} ausgegeben.${compare} Am teuersten war der ${LONG[top]}.`, diff !== null && diff <= -100 ? 'happy' : '');
      });
      pages.push(() => {
        const [id, cents] = r.ranked[0];
        show([h('span', { class: 'muted' }, 'Wofür dein Geld wegging'), h('div', { class: 'fx-gap' }),
          r.ranked.slice(0, 4).map(([c, n], i) => bar(`${cat(c).emoji} ${cat(c).name}`, n, cents, i, cat(c).color))]);
        const name = r.biggest.note ? `„${r.biggest.note}“` : cat(r.biggest.cat).name;
        say(`Am meisten ging für ${cat(id).name} drauf. ${r.count > 1 ? `Dein größter Brocken war ${name} mit ${formatEuro(r.biggest.cents)}.` : ''}${r.free >= 2 ? ` An ${r.free} Tagen hast du gar nichts ausgegeben, super!` : ''}`);
      });
    }
    pages.push(() => {
      const perDay = Math.floor(outlook.left / outlook.days);
      const pace = Math.round(r.total / 7);
      const rest = outlook.days === 1 ? 'heute ist der letzte Tag' : `noch ${outlook.days} Tage`;
      if (outlook.left <= 0) {
        show([h('span', { class: 'muted' }, 'Übrig bis Monatsende'), h('strong', { class: 'big' }, formatEuro(outlook.left))]);
        say('Uff, für diesen Monat ist nichts mehr übrig. Schau, was bis zum Monatsende warten kann. Nächsten Monat greifen wir wieder an!', 'worried');
        return;
      }
      const tight = pace > perDay;
      const most = Math.max(pace, perDay, 1);
      show([h('span', { class: 'muted' }, `Bis Monatsende, ${rest}`), counter(perDay, (n) => `${formatEuro(n)} pro Tag`),
        bar('Pro Tag möglich', perDay, most, 0, '#00a888'), bar('Pro Tag ausgegeben', pace, most, 2, tight ? 'var(--over)' : '#7d748c'), !tight && confetti()]);
      say(tight ? `Achtung, es wird knapp! Du gibst gerade ${formatEuro(pace)} am Tag aus, hast aber nur noch ${formatEuro(perDay)} pro Tag. Diese Woche lieber etwas ruhiger.`
        : `Sieht gut aus! Du kannst bis Monatsende ${formatEuro(perDay)} am Tag ausgeben. Zuletzt waren es ${formatEuro(pace)}. Weiter so!`, tight ? 'worried' : 'happy');
    });
    return pages;
  };
  play({
    title: `Deine Woche · ${weekLabel(r)}`, makePages,
    scan: r.count > 0 && { count: r.count, emojis: r.ranked.slice(0, 8).map(([id]) => cat(id).emoji), text: 'Zeit für den Wochenrückblick! Mal schnüffeln, wie deine Woche so war …' },
  });
}

/** Feiert neue Abzeichen und Level. */
export function openCelebration({ badges, coins, level, onAll }) {
  play({
    title: level ? 'Neues Level!' : badges.length > 1 ? 'Neue Abzeichen!' : 'Neues Abzeichen!',
    makePages: ({ show, say, action }) => [() => {
      show([h('span', { class: 'muted' }, level ? `Level ${level.number}` : 'Gerade verdient'),
        level && h('strong', { class: 'big' }, level.name),
        badges.length > 0 && h('div', { class: 'badges' }, badges.slice(0, 6).map((b, i) => h('div', { class: 'badge new', style: delay(i, 200) }, h('i', {}, b.emoji), h('b', {}, b.name)))),
        coins > 0 && h('p', {}, '🪙 ', counter(coins, (n) => `+${n} Münzen`, 'coins')), confetti()]);
      const text = level ? `Wow, du bist jetzt ${level.name}! Ich bin richtig stolz auf dich.`
        : badges.length === 1 ? `Juhu, das Abzeichen „${badges[0].name}“ gehört dir! ${badges[0].text}. Weiter so!` : `Juhu, gleich ${badges.length} Abzeichen auf einmal! Du hast das richtig gut drauf.`;
      say(text, 'happy');
      return action('Alle Belohnungen ansehen', onAll);
    }],
  });
}
