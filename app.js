'use strict';

const STORAGE_KEY = 'habitudes-v1';
// Couleurs 4p3 : jaune, violet, vert (+ variantes pour les activités ajoutées)
const PALETTE = ['#facc15', '#a78bfa', '#84cc16', '#c4b5fd', '#fde047', '#4ade80', '#8b5cf6'];
const OLD_PALETTE = ['#ff6b4a', '#8b5cf6', '#14b8a6', '#f59e0b', '#3b82f6', '#ec4899', '#22c55e'];
const QUICK_MINUTES = [10, 20, 30, 45, 60];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // lundi → dimanche

const DEFAULT_STATE = {
  version: 1,
  activities: [
    { id: 'course', name: 'Course', emoji: '🏃', color: PALETTE[0], goal: 90 },
    { id: 'yoga', name: 'Yoga flow', emoji: '🧘', color: PALETTE[1], goal: 120 },
    { id: 'meditation', name: 'Méditation', emoji: '🌿', color: PALETTE[2], goal: 70 },
  ],
  log: {},
  reminders: {
    enabled: true,
    times: ['08:00', '20:00'],
    days: [0, 1, 2, 3, 4, 5, 6],
    weekly: { enabled: true, day: 0, time: '19:00' },
  },
  recapSeen: null,
};

let state = load();
const ui = { view: 'today', date: today(), weekOffset: 0 };

function today() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function sameDay(a, b) { return dayKey(a) === dayKey(b); }
function fmt(d, opts) { return d.toLocaleDateString('fr-FR', opts); }

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (s && s.activities) {
      // Ancien thème : on bascule les couleurs vers la palette 4p3
      s.activities.forEach(a => { const i = OLD_PALETTE.indexOf(a.color); if (i >= 0) a.color = PALETTE[i]; });
      const base = clone(DEFAULT_STATE);
      return { ...base, ...s, reminders: { ...base.reminders, ...s.reminders, weekly: { ...base.reminders.weekly, ...(s.reminders || {}).weekly } } };
    }
  } catch (e) { /* données illisibles : on repart des valeurs par défaut */ }
  return clone(DEFAULT_STATE);
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  writeJSON(STATE_URL, state); // copie lisible par le service worker pour les rappels en arrière-plan
}

function getEntry(key, id) {
  return (state.log[key] && state.log[key][id]) || { done: false, min: 0 };
}

function setEntry(key, id, patch) {
  const e = { ...getEntry(key, id), ...patch };
  state.log[key] = state.log[key] || {};
  if (!e.done && !e.min) delete state.log[key][id];
  else state.log[key][id] = e;
  if (!Object.keys(state.log[key]).length) delete state.log[key];
  save();
}

// ================= Vue « Aujourd'hui » =================
function renderToday() {
  const t = today();
  const d = ui.date;
  const key = dayKey(d);
  const isToday = sameDay(d, t);
  const doneCount = state.activities.filter(a => getEntry(key, a.id).done).length;
  const minutes = state.activities.reduce((s, a) => s + (getEntry(key, a.id).done ? Number(getEntry(key, a.id).min) || 0 : 0), 0);
  const pct = state.activities.length ? Math.round(doneCount / state.activities.length * 100) : 0;

  const title = isToday ? "Aujourd'hui" : sameDay(d, addDays(t, -1)) ? 'Hier' : cap(fmt(d, { weekday: 'long' }));
  const sub = fmt(d, { weekday: isToday ? 'long' : undefined, day: 'numeric', month: 'long' });

  let banner = '';
  const lastMonday = dayKey(addDays(weekStart(t), -7));
  if (isToday && state.recapSeen !== lastMonday && weekSummary(state, parseKey(lastMonday)).sessions > 0) {
    banner = `<div class="banner"><p>📊 Ton bilan de la semaine dernière est prêt !</p>
      <button class="btn" data-act="see-recap">Voir</button></div>`;
  }

  const cards = state.activities.map(a => {
    const e = getEntry(key, a.id);
    const st = streak(state, a.id, t);
    return `
    <article class="card ${e.done ? 'done' : ''}" style="--c:${a.color}">
      <button class="check" data-act="toggle" data-id="${a.id}" aria-pressed="${e.done}" aria-label="${e.done ? 'Décocher' : 'Cocher'} ${esc(a.name)}">${e.done ? '✓' : ''}</button>
      <div class="card-body">
        <div class="card-head">
          <span class="emoji" aria-hidden="true">${esc(a.emoji)}</span>
          <h3>${esc(a.name)}</h3>
          ${st > 1 ? `<span class="streak" title="Jours d'affilée">🔥 ${st} j</span>` : ''}
        </div>
        <div class="time-row">
          <label><input type="number" min="0" max="600" inputmode="numeric" placeholder="0"
            data-act="minutes" data-id="${a.id}" value="${e.min || ''}" aria-label="Minutes de ${esc(a.name)}"> min</label>
          <div class="chips">${QUICK_MINUTES.map(m =>
            `<button class="chip ${Number(e.min) === m ? 'on' : ''}" data-act="chip" data-id="${a.id}" data-min="${m}">${m}</button>`).join('')}
          </div>
        </div>
      </div>
    </article>`;
  }).join('');

  const mon = weekStart(d);
  const mini = [...Array(7)].map((_, i) => {
    const day = addDays(mon, i);
    const k = dayKey(day);
    const future = day > t;
    const dots = state.activities.map(a => `<i style="${getEntry(k, a.id).done ? `background:${a.color}` : ''}"></i>`).join('');
    return `<button data-act="goto" data-key="${k}" class="${sameDay(day, d) ? 'sel' : ''} ${future ? 'future' : ''}" ${future ? 'disabled' : ''}>
      <small>${DAY_LETTERS[day.getDay()]}</small><b>${day.getDate()}</b><span class="dots">${dots}</span></button>`;
  }).join('');

  return `
    <header class="topbar">
      <button class="nav-btn" data-act="prev-day" aria-label="Jour précédent">‹</button>
      <div><h1>${title}</h1><p>${sub}${isToday ? '' : ` · <button data-act="goto" data-key="${dayKey(t)}">Revenir à aujourd'hui</button>`}</p></div>
      <button class="nav-btn" data-act="next-day" aria-label="Jour suivant" ${isToday ? 'disabled' : ''}>›</button>
    </header>
    ${coach(key, d, isToday, doneCount)}
    ${banner}
    <div class="daybar"><span><b>${doneCount}/${state.activities.length}</b> fait${doneCount > 1 ? 's' : ''}</span>
      <span class="bar"><i style="width:${pct}%"></i></span><span><b>${formatMinutes(minutes)}</b></span></div>
    ${cards || '<p class="hint">Aucune activité. Ajoute-en dans l’onglet Rappels.</p>'}
    ${doneCount === state.activities.length && doneCount > 0 ? '<p class="hint" style="text-align:center">🎉 Tout est fait, bravo !</p>' : ''}
    <h2 class="section">Cette semaine</h2>
    <div class="mini-week">${mini}</div>`;
}

// Petit message de 4p3 selon où tu en es
function coach(key, d, isToday, doneCount) {
  const total = state.activities.length;
  const todo = state.activities.filter(a => !getEntry(key, a.id).done).map(a => `${a.emoji} ${esc(a.name)}`);
  const pick = list => list[d.getDate() % list.length];
  const h = new Date().getHours();
  let msg;
  if (!total) msg = 'Ajoute tes activités dans l’onglet Rappels et c’est parti.';
  else if (!isToday) msg = doneCount === total ? 'Journée complète, propre 👌' : `Tu complètes ${fmt(d, { weekday: 'long' })} ? Il manque : ${todo.join(', ')}.`;
  else if (doneCount === total) msg = pick(['Tout est fait. Respect 🙌', 'Journée validée, le gars est fier de toi 💜', 'Full combo aujourd’hui 🔥 Repos mérité.']);
  else if (doneCount === 0) msg = h < 12 ? pick(['Yo ! On commence la journée en bougeant ? 💪', 'Debout champion, une petite séance et c’est lancé ⚡'])
    : h < 18 ? pick(['Pas encore bougé aujourd’hui… on y va ? 👀', 'Même 10 minutes, ça compte. Allez !'])
    : pick(['Il est encore temps ! Même 10 minutes de méditation 🌿', 'Petite séance avant de dormir ? Je te regarde 👀']);
  else msg = pick([`Bien joué ! Encore ${todo.join(', ')} et c’est plié.`, `${doneCount}/${total}, ça avance 💪 Reste : ${todo.join(', ')}.`]);
  return `<section class="coach"><img class="avatar" src="assets/4p3-avatar.jpg" alt="4p3" width="64" height="64">
    <div class="bubble"><b>4P3</b><p>${msg}</p></div></section>`;
}

// ================= Vue « Semaine » =================
function renderWeek() {
  const t = today();
  const mon = addDays(weekStart(t), ui.weekOffset * 7);
  const sun = addDays(mon, 6);
  const s = weekSummary(state, mon);
  const prev = weekSummary(state, addDays(mon, -7));
  const isCurrent = ui.weekOffset === 0;

  const delta = s.total - prev.total;
  const deltaHtml = prev.total === 0 && s.total === 0 ? '' :
    `<small class="${delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}">${delta > 0 ? '▲ +' : delta < 0 ? '▼ −' : '= '}${formatMinutes(Math.abs(delta))} vs sem. préc.</small>`;

  const goals = s.perActivity.map(a => {
    const pct = a.goal ? Math.min(100, Math.round(a.minutes / a.goal * 100)) : 0;
    const p = prev.perActivity.find(x => x.id === a.id);
    return `<div class="goal" style="--c:${a.color}">
      <div class="goal-head"><span class="emoji">${esc(a.emoji)}</span><h3>${esc(a.name)}</h3>
        <span>${a.sessions}× · <b>${formatMinutes(a.minutes)}</b>${a.goal ? ` / ${formatMinutes(a.goal)}` : ''}</span></div>
      ${a.goal ? `<div class="track"><i style="width:${pct}%"></i></div>` : ''}
      <p>${a.goal ? (pct >= 100 ? '✅ Objectif atteint' : `${pct} % de l'objectif`) : 'Pas d’objectif'}${p ? ` · semaine précédente : ${p.sessions}×, ${formatMinutes(p.minutes)}` : ''}</p>
    </div>`;
  }).join('');

  const head = s.days.map(k => `<th>${DAY_LETTERS[parseKey(k).getDay()]}</th>`).join('');
  const rows = state.activities.map(a => `<tr style="--c:${a.color}"><th title="${esc(a.name)}">${esc(a.emoji)}</th>${s.days.map(k => {
    const e = getEntry(k, a.id);
    const future = parseKey(k) > t;
    return `<td class="cell ${e.done ? 'on' : ''} ${future ? 'future' : ''}">${e.done ? (e.min || '✓') : ''}</td>`;
  }).join('')}</tr>`).join('');
  const foot = s.perDay.map(d => `<td>${d.minutes ? d.minutes : ''}</td>`).join('');

  return `
    <header class="topbar">
      <button class="nav-btn" data-act="prev-week" aria-label="Semaine précédente">‹</button>
      <div><h1>${isCurrent ? 'Cette semaine' : ui.weekOffset === -1 ? 'Semaine dernière' : 'Bilan'}</h1>
        <p>du ${fmt(mon, { day: 'numeric', month: 'short' })} au ${fmt(sun, { day: 'numeric', month: 'short' })}</p></div>
      <button class="nav-btn" data-act="next-week" aria-label="Semaine suivante" ${isCurrent ? 'disabled' : ''}>›</button>
    </header>
    <section class="stats">
      <div class="stat"><b>${formatMinutes(s.total)}</b><span>au total</span>${deltaHtml}</div>
      <div class="stat"><b>${s.sessions}</b><span>séances</span></div>
      <div class="stat"><b>${s.activeDays}/7</b><span>jours actifs</span></div>
    </section>
    <h2 class="section">Objectifs de la semaine</h2>
    ${goals}
    <h2 class="section">Jour par jour (minutes)</h2>
    <div class="grid-wrap"><table class="grid">
      <thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><td></td>${foot}</tr></tfoot></table></div>
    <h2 class="section">Le mot de 4p3</h2>
    <div class="insight word"><img src="assets/4p3.jpg" alt="4p3" loading="lazy">
      <div>${insights(s, prev, isCurrent)}</div></div>
    <button class="btn block" data-act="share" data-mon="${dayKey(mon)}">Partager mon bilan</button>`;
}

function insights(s, prev, isCurrent) {
  const out = [];
  if (s.sessions === 0) return `<p>${isCurrent ? 'Rien de noté pour l’instant cette semaine. C’est le bon moment pour commencer 🌱' : 'Aucune activité notée cette semaine-là.'}</p>`;
  const best = s.perDay.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  if (best.minutes) out.push(`🏆 Meilleur jour : ${fmt(parseKey(best.key), { weekday: 'long' })} (${formatMinutes(best.minutes)})`);
  const top = [...s.perActivity].sort((a, b) => b.minutes - a.minutes)[0];
  if (top.minutes) out.push(`${top.emoji} Activité la plus pratiquée : ${esc(top.name)}`);
  const reached = s.perActivity.filter(a => a.goal && a.minutes >= a.goal);
  if (reached.length) out.push(`✅ Objectif${reached.length > 1 ? 's' : ''} atteint${reached.length > 1 ? 's' : ''} : ${reached.map(a => esc(a.name)).join(', ')}`);
  const missing = s.perActivity.filter(a => a.sessions === 0);
  if (missing.length) out.push(`👀 Pas encore fait${isCurrent ? '' : ' cette semaine-là'} : ${missing.map(a => esc(a.name)).join(', ')}`);
  if (prev.total) {
    const d = s.total - prev.total;
    out.push(d > 0 ? `📈 ${formatMinutes(d)} de plus que la semaine précédente, bravo !` : d < 0 ? `📉 ${formatMinutes(-d)} de moins que la semaine précédente${isCurrent ? ', il reste du temps pour rattraper' : ''}.` : '➡️ Exactement comme la semaine précédente.');
  }
  return out.map(l => `<p>${l}</p>`).join('');
}

// ================= Vue « Rappels & réglages » =================
function renderSettings() {
  const r = state.reminders;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const permRow = perm === 'granted'
    ? `<div class="row"><div class="grow"><p>🔔 Notifications activées</p><small>Sur cet appareil</small></div><button class="btn ghost" data-act="test-notif">Tester</button></div>`
    : perm === 'denied'
      ? `<div class="row"><div class="grow"><p>🔕 Notifications bloquées</p><small>Autorise-les dans les réglages du navigateur pour ce site, ou utilise l’agenda ci-dessous.</small></div></div>`
      : perm === 'unsupported'
        ? `<div class="row"><div class="grow"><p>Notifications indisponibles ici</p><small>Sur iPhone : ajoute d’abord l’app à l’écran d’accueil (Partager → Sur l’écran d’accueil). Sinon, utilise l’agenda ci-dessous.</small></div></div>`
        : `<div class="row"><div class="grow"><p>Notifications</p><small>Pour recevoir les rappels sur cet appareil</small></div><button class="btn" data-act="ask-notif">Activer</button></div>`;

  const times = r.times.map((t, i) => `<div class="row"><div class="grow"><p>${i === 0 ? 'Rappel' : 'Relance'} ${i + 1}</p>
      <small>${i === 0 ? 'Seulement si tout n’est pas encore coché' : 'Envoyée seulement s’il reste quelque chose à faire'}</small></div>
      <input type="time" value="${t}" data-act="rtime" data-i="${i}" aria-label="Heure du rappel ${i + 1}">
      <button class="icon-btn" data-act="rtime-del" data-i="${i}" aria-label="Supprimer ce rappel">✕</button></div>`).join('');

  const days = WEEK_ORDER.map(d => `<button class="${r.days.includes(d) ? 'on' : ''}" data-act="rday" data-d="${d}" aria-pressed="${r.days.includes(d)}" aria-label="${DAY_NAMES[d]}">${DAY_LETTERS[d]}</button>`).join('');

  const acts = state.activities.map((a, i) => `<div class="row">
      <input type="text" class="emoji-in" value="${esc(a.emoji)}" maxlength="4" data-act="a-emoji" data-i="${i}" aria-label="Emoji">
      <input type="text" class="name-in" value="${esc(a.name)}" maxlength="30" data-act="a-name" data-i="${i}" aria-label="Nom">
      <input type="number" class="goal-in" value="${a.goal || ''}" min="0" step="5" inputmode="numeric" data-act="a-goal" data-i="${i}" aria-label="Objectif en minutes par semaine" placeholder="—">
      <button class="icon-btn" data-act="a-del" data-i="${i}" aria-label="Supprimer ${esc(a.name)}">✕</button></div>`).join('');

  return `
    <header class="topbar hero"><img src="assets/4p3-avatar.jpg" alt="4p3"><div style="text-align:left"><h1>Rappels</h1><p>4p3 te tient au courant, pas d’excuse 😤</p></div></header>
    <div class="panel">${permRow}</div>

    <h2 class="section">Rappels quotidiens</h2>
    <div class="panel">
      <div class="row"><div class="grow"><p>Activer les rappels</p></div>
        <label class="switch"><input type="checkbox" data-act="r-enabled" ${r.enabled ? 'checked' : ''}><span></span></label></div>
      ${times}
      <div class="row"><button class="btn ghost" data-act="rtime-add" ${r.times.length >= 4 ? 'disabled' : ''}>+ Ajouter un rappel</button></div>
      <div class="row"><div class="grow"><p>Jours</p><div class="daypick" style="margin-top:8px">${days}</div></div></div>
    </div>

    <h2 class="section">Bilan hebdomadaire</h2>
    <div class="panel">
      <div class="row"><div class="grow"><p>M’envoyer mon bilan</p></div>
        <label class="switch"><input type="checkbox" data-act="w-enabled" ${r.weekly.enabled ? 'checked' : ''}><span></span></label></div>
      <div class="row"><div class="grow"><p>Le</p></div>
        <select data-act="w-day" aria-label="Jour du bilan">${WEEK_ORDER.map(d => `<option value="${d}" ${r.weekly.day === d ? 'selected' : ''}>${DAY_NAMES[d]}</option>`).join('')}</select>
        <input type="time" value="${r.weekly.time}" data-act="w-time" aria-label="Heure du bilan"></div>
    </div>

    <h2 class="section">Rappels garantis (agenda)</h2>
    <div class="panel"><div class="row"><div class="grow"><p>📅 Ajouter à mon agenda</p>
      <small>Crée des événements récurrents avec alarme dans ton agenda (iPhone, Google, Outlook) : les alertes sonnent même si l’app est fermée.</small></div>
      <button class="btn" data-act="ics">Télécharger</button></div></div>
    <p class="hint">Les notifications de l’app arrivent quand elle est ouverte, et en arrière-plan sur Android une fois l’app installée. Sur iPhone, l’agenda est le plus fiable.</p>

    <h2 class="section">Mes activités · objectif min/semaine</h2>
    <div class="panel">${acts}
      <div class="row"><button class="btn ghost" data-act="a-add">+ Ajouter une activité</button></div></div>

    <h2 class="section">Mes données</h2>
    <div class="panel">
      <div class="row"><div class="grow"><p>Sauvegarder</p><small>Tes données restent sur cet appareil. Exporte-les pour les garder ou les transférer.</small></div>
        <button class="btn ghost" data-act="export">Exporter</button></div>
      <div class="row"><div class="grow"><p>Restaurer une sauvegarde</p></div>
        <label class="btn ghost">Importer<input type="file" accept="application/json,.json" data-act="import" hidden></label></div>
      <div class="row"><div class="grow"><p>Tout effacer</p></div><button class="btn danger" data-act="reset">Effacer</button></div>
    </div>`;
}

// ================= Rendu & événements =================
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function render() {
  const app = document.getElementById('app');
  app.innerHTML = ui.view === 'week' ? renderWeek() : ui.view === 'settings' ? renderSettings() : renderToday();
  document.querySelectorAll('.tabs button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === ui.view);
    b.setAttribute('aria-current', b.dataset.tab === ui.view ? 'page' : 'false');
  });
}

function go(view) { ui.view = view; render(); window.scrollTo(0, 0); }

document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  if (b.dataset.tab === 'today') ui.date = today();
  if (b.dataset.tab === 'week') ui.weekOffset = 0;
  go(b.dataset.tab);
});

document.getElementById('app').addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  const { act, id } = el.dataset;
  const key = dayKey(ui.date);
  const r = state.reminders;
  switch (act) {
    case 'toggle': {
      const cur = getEntry(key, id);
      setEntry(key, id, { done: !cur.done });
      if (!cur.done && navigator.vibrate) navigator.vibrate(15);
      break;
    }
    case 'chip': {
      const m = Number(el.dataset.min);
      const cur = getEntry(key, id);
      setEntry(key, id, cur.done && Number(cur.min) === m ? { min: 0 } : { min: m, done: true });
      break;
    }
    case 'prev-day': ui.date = addDays(ui.date, -1); break;
    case 'next-day': if (ui.date < today()) ui.date = addDays(ui.date, 1); break;
    case 'goto': ui.date = parseKey(el.dataset.key); break;
    case 'see-recap':
      state.recapSeen = dayKey(addDays(weekStart(today()), -7)); save();
      ui.weekOffset = -1; return go('week');
    case 'prev-week': ui.weekOffset--; break;
    case 'next-week': if (ui.weekOffset < 0) ui.weekOffset++; break;
    case 'share': return shareRecap(parseKey(el.dataset.mon));
    case 'ask-notif': await askNotifications(); break;
    case 'test-notif':
      return notify({ tag: 'test', title: 'Mes Habitudes 👋', body: 'Les notifications fonctionnent !' }, true);
    case 'rtime-add': r.times.push('12:30'); save(); break;
    case 'rtime-del': r.times.splice(Number(el.dataset.i), 1); save(); break;
    case 'rday': {
      const d = Number(el.dataset.d);
      r.days = r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d];
      save(); break;
    }
    case 'ics': downloadICS(); return;
    case 'a-add': {
      const used = state.activities.map(a => a.color);
      state.activities.push({ id: 'a' + Date.now().toString(36), name: 'Nouvelle activité', emoji: '⭐', color: PALETTE.find(c => !used.includes(c)) || PALETTE[state.activities.length % PALETTE.length], goal: 60 });
      save(); break;
    }
    case 'a-del': {
      const a = state.activities[Number(el.dataset.i)];
      if (!confirm(`Supprimer « ${a.name} » ? L’historique de cette activité sera conservé mais masqué.`)) return;
      state.activities.splice(Number(el.dataset.i), 1); save(); break;
    }
    case 'export': return exportData();
    case 'reset':
      if (!confirm('Effacer toutes tes données et réglages ? Cette action est définitive.')) return;
      state = clone(DEFAULT_STATE); save(); toast('Données effacées'); break;
    default: return;
  }
  render();
});

document.getElementById('app').addEventListener('change', e => {
  const el = e.target;
  const { act, id } = el.dataset;
  const r = state.reminders;
  const i = Number(el.dataset.i);
  switch (act) {
    case 'minutes': {
      const m = Math.max(0, Math.min(600, Math.round(Number(el.value) || 0)));
      setEntry(dayKey(ui.date), id, m > 0 ? { min: m, done: true } : { min: 0 });
      break;
    }
    case 'rtime': if (el.value) { r.times[i] = el.value; r.times.sort(); } break;
    case 'r-enabled': r.enabled = el.checked; break;
    case 'w-enabled': r.weekly.enabled = el.checked; break;
    case 'w-day': r.weekly.day = Number(el.value); break;
    case 'w-time': if (el.value) r.weekly.time = el.value; break;
    case 'a-emoji': state.activities[i].emoji = el.value.trim() || '⭐'; break;
    case 'a-name': state.activities[i].name = el.value.trim() || 'Activité'; break;
    case 'a-goal': state.activities[i].goal = Math.max(0, Number(el.value) || 0); break;
    case 'import': return importData(el.files[0]);
    default: return;
  }
  save();
  render();
});

// ================= Notifications =================
let swReg = null;

function toast(html, ms = 3500) {
  const t = document.getElementById('toast');
  t.innerHTML = html;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

async function notify(n, forceSystem = false) {
  const canSystem = 'Notification' in window && Notification.permission === 'granted';
  if (canSystem && (forceSystem || document.visibilityState !== 'visible')) {
    const opts = { body: n.body, tag: n.tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
    if (swReg) return swReg.showNotification(n.title, opts);
    return new Notification(n.title, opts);
  }
  toast(`<b>${esc(n.title)}</b>${esc(n.body)}`, 8000);
}

async function askNotifications() {
  if (!('Notification' in window)) return;
  const p = await Notification.requestPermission();
  if (p === 'granted') {
    await registerPeriodicSync();
    toast('🔔 Rappels activés sur cet appareil');
  }
}

async function registerPeriodicSync() {
  try {
    if (!swReg || !('periodicSync' in swReg)) return;
    const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (status.state === 'granted') await swReg.periodicSync.register('reminders', { minInterval: 60 * 60 * 1000 });
  } catch (e) { /* non supporté : les rappels marchent quand l'app est ouverte + agenda */ }
}

function checkReminders() { runReminderCheck(n => notify(n), state); }

// ================= Agenda (.ics) =================
function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }

function downloadICS() {
  const r = state.reminders;
  const byday = d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const url = location.protocol.startsWith('http') ? location.href.split(/[?#]/)[0] : '';
  const names = state.activities.map(a => `${a.emoji} ${a.name}`).join(' · ');
  // Premier jour (à partir de demain) qui fait partie des jours choisis
  const start = (t, ds) => {
    let d = addDays(today(), 1);
    while (!ds.includes(d.getDay())) d = addDays(d, 1);
    return `${dayKey(d).replace(/-/g, '')}T${t.replace(':', '')}00`;
  };
  const event = (uid, t, ds, rrule, summary, desc) => [
    'BEGIN:VEVENT', `UID:${uid}@mes-habitudes`, `DTSTAMP:${stamp}`, `DTSTART:${start(t, ds)}`, 'DURATION:PT10M',
    `RRULE:${rrule}`, `SUMMARY:${icsEscape(summary)}`, `DESCRIPTION:${icsEscape(desc)}`, url ? `URL:${url}` : null,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(summary)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
  ].filter(Boolean);

  const days = WEEK_ORDER.filter(d => r.days.includes(d)).map(byday).join(',');
  let lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mes Habitudes//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Mes Habitudes'];
  if (days) r.times.forEach(t => {
    lines = lines.concat(event(`rappel-${t.replace(':', '')}`, t, r.days, `FREQ=WEEKLY;BYDAY=${days}`, `⏰ ${names}`,
      `As-tu fait ta séance aujourd'hui ? Ouvre Mes Habitudes pour cocher et noter ton temps.${url ? '\n' + url : ''}`));
  });
  if (r.weekly.enabled) {
    lines = lines.concat(event('bilan-hebdo', r.weekly.time, [r.weekly.day], `FREQ=WEEKLY;BYDAY=${byday(r.weekly.day)}`, '📊 Mon bilan de la semaine',
      `Ouvre Mes Habitudes, onglet Semaine, pour voir ton bilan.${url ? '\n' + url : ''}`));
  }
  lines.push('END:VCALENDAR');
  if (lines.length <= 6) return toast('Active au moins un rappel ou le bilan hebdo d’abord.');
  download(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' }), 'rappels-habitudes.ics');
  toast('📅 Ouvre le fichier pour ajouter les rappels à ton agenda');
}

// ================= Données =================
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function exportData() {
  download(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), `habitudes-${dayKey(today())}.json`);
}

async function importData(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.activities) || typeof data.log !== 'object') throw new Error('format');
    if (!confirm('Remplacer tes données actuelles par cette sauvegarde ?')) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    state = load();
    save();
    toast('✅ Sauvegarde restaurée');
    render();
  } catch (e) {
    toast('❌ Fichier de sauvegarde invalide');
  }
}

async function shareRecap(mon) {
  const sun = addDays(mon, 6);
  const text = `Mon bilan du ${fmt(mon, { day: 'numeric', month: 'short' })} au ${fmt(sun, { day: 'numeric', month: 'short' })}\n${recapText(state, mon)}`;
  try {
    if (navigator.share) return await navigator.share({ title: 'Mon bilan de la semaine', text });
    await navigator.clipboard.writeText(text);
    toast('📋 Bilan copié');
  } catch (e) { /* partage annulé */ }
}

// ================= Démarrage =================
(function init() {
  const params = new URLSearchParams(location.search);
  if (params.has('week')) {
    const mon = parseKey(params.get('week'));
    ui.weekOffset = Math.min(0, Math.round((mon - weekStart(today())) / (7 * 864e5)));
    ui.view = 'week';
    history.replaceState(null, '', location.pathname);
  }
  render();
  save();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').then(async () => {
      swReg = await navigator.serviceWorker.ready;
      if ('Notification' in window && Notification.permission === 'granted') registerPeriodicSync();
    }).catch(() => {});
  }

  checkReminders();
  setInterval(checkReminders, 30 * 1000);

  // Changement de jour pendant que l'app est ouverte, ou retour sur l'app
  let lastDay = dayKey(today());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const now = dayKey(today());
    if (now !== lastDay) { lastDay = now; ui.date = today(); render(); }
    checkReminders();
  });
})();
