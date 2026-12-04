// Logique partagée entre la page et le service worker (pas d'accès au DOM ici).

const STATE_CACHE = 'habitudes-data';
const STATE_URL = './__state.json';
const NOTIFIED_URL = './__notified.json';
const REMINDER_WINDOW_MIN = 180; // un rappel manqué depuis plus de 3 h n'est plus envoyé
const DAY_LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S']; // index = getDay()
const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

function pad(n) { return String(n).padStart(2, '0'); }

function dayKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function weekStart(d) {
  return addDays(d, -((d.getDay() + 6) % 7)); // lundi
}

function minutesOf(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function entryOf(state, key, id) {
  const e = state.log[key] && state.log[key][id];
  return e && e.done ? e : null;
}

function weekSummary(state, monday) {
  const days = [...Array(7)].map((_, i) => dayKey(addDays(monday, i)));
  const perActivity = state.activities.map(a => {
    let sessions = 0, minutes = 0;
    for (const k of days) {
      const e = entryOf(state, k, a.id);
      if (e) { sessions++; minutes += Number(e.min) || 0; }
    }
    return { ...a, sessions, minutes };
  });
  const perDay = days.map(k => {
    let minutes = 0, count = 0;
    for (const a of state.activities) {
      const e = entryOf(state, k, a.id);
      if (e) { count++; minutes += Number(e.min) || 0; }
    }
    return { key: k, minutes, count };
  });
  return {
    days,
    perActivity,
    perDay,
    total: perActivity.reduce((s, a) => s + a.minutes, 0),
    sessions: perActivity.reduce((s, a) => s + a.sessions, 0),
    activeDays: perDay.filter(d => d.count > 0).length,
  };
}

// Nombre de jours consécutifs pratiqués, jusqu'à aujourd'hui (ou hier si pas encore fait aujourd'hui).
function streak(state, id, today) {
  let d = entryOf(state, dayKey(today), id) ? today : addDays(today, -1);
  let n = 0;
  while (entryOf(state, dayKey(d), id)) { n++; d = addDays(d, -1); }
  return n;
}

function formatMinutes(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${pad(m)}` : `${h} h`;
}

function recapText(state, monday) {
  const s = weekSummary(state, monday);
  const lines = s.perActivity.map(a => `${a.emoji} ${a.name} : ${a.sessions}× · ${formatMinutes(a.minutes)}`);
  return `${formatMinutes(s.total)} au total, ${s.activeDays}/7 jours actifs\n${lines.join('\n')}`;
}

// Calcule les notifications à envoyer maintenant et marque les rappels traités dans `notified`.
function dueNotifications(state, notified, now) {
  const out = [];
  const r = state.reminders;
  if (!r) return out;
  const today = dayKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dow = now.getDay();

  if (r.enabled && r.days.includes(dow)) {
    const todo = state.activities.filter(a => !entryOf(state, today, a.id));
    for (const t of r.times) {
      const key = `${today}|${t}`;
      if (notified[key] || nowMin < minutesOf(t)) continue;
      notified[key] = 1;
      if (todo.length === 0 || nowMin - minutesOf(t) > REMINDER_WINDOW_MIN) continue;
      const all = todo.length === state.activities.length;
      out.push({
        tag: key,
        title: all ? '4p3 : c’est l’heure de bouger 💪' : '4p3 : encore un petit effort ⚡',
        body: `Pas encore fait aujourd'hui : ${todo.map(a => `${a.emoji} ${a.name}`).join(', ')}`,
      });
    }
  }

  const w = r.weekly;
  if (w && w.enabled && w.day === dow) {
    const key = `week|${today}`;
    if (!notified[key] && nowMin >= minutesOf(w.time)) {
      notified[key] = 1;
      if (nowMin - minutesOf(w.time) <= REMINDER_WINDOW_MIN) {
        const mon = weekStart(now);
        const elapsed = (dow + 6) % 7;
        const target = elapsed < 2 ? addDays(mon, -7) : mon; // lundi/mardi : bilan de la semaine passée
        out.push({ tag: key, title: '4p3 : ton bilan de la semaine 📊', body: recapText(state, target), recap: dayKey(target) });
      }
    }
  }

  // Nettoyage des marqueurs de plus de 8 jours
  const limit = dayKey(addDays(now, -8));
  for (const k of Object.keys(notified)) {
    const d = k.startsWith('week|') ? k.slice(5) : k.split('|')[0];
    if (d < limit) delete notified[k];
  }
  return out;
}

// --- Stockage partagé (Cache Storage, lisible par la page ET le service worker) ---
let memNotified = {};

async function readJSON(url, fallback) {
  try {
    const c = await caches.open(STATE_CACHE);
    const r = await c.match(url);
    return r ? await r.json() : fallback;
  } catch (e) {
    return fallback;
  }
}

async function writeJSON(url, data) {
  try {
    const c = await caches.open(STATE_CACHE);
    await c.put(url, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
    return true;
  } catch (e) {
    return false;
  }
}

async function runReminderCheck(show, state, now = new Date()) {
  state = state || await readJSON(STATE_URL, null);
  if (!state) return [];
  const notified = await readJSON(NOTIFIED_URL, memNotified);
  const list = dueNotifications(state, notified, now);
  if (!(await writeJSON(NOTIFIED_URL, notified))) memNotified = notified;
  for (const n of list) await show(n);
  return list;
}
