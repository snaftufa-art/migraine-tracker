'use strict';

/* ---------- Daten ---------- */
// Jeder Eintrag hat id + updatedAt; gelöschte Einträge bekommen deleted:true.
// So lassen sich später Geräte über Nextcloud zusammenführen (Sync).
const STORAGE_KEY = 'migraene-data-v1';
const PREFS_KEY = 'migraene-prefs-v1';

const emptyData = () => ({ version: 1, attacks: [], doses: [], meds: [] });
let data = load();
let prefs = loadPrefs();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    return { ...emptyData(), ...JSON.parse(raw) };
  } catch (e) {
    console.error(e);
    return emptyData();
  }
}
function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}
function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; }
}
function savePrefs() { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }

const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2));
const live = list => list.filter(x => !x.deleted);

function upsert(listName, record) {
  const list = data[listName];
  record.updatedAt = new Date().toISOString();
  const i = list.findIndex(x => x.id === record.id);
  if (i >= 0) list[i] = { ...list[i], ...record };
  else list.push({ id: uid(), ...record });
  save();
}
function remove(listName, id) {
  const item = data[listName].find(x => x.id === id);
  if (item) { item.deleted = true; item.updatedAt = new Date().toISOString(); save(); }
}

/* ---------- Helfer ---------- */
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const todayIso = () => isoDate(new Date());
const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDay = s => parseIso(s).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const level = i => (i >= 7 ? 3 : i >= 4 ? 2 : 1);
const medName = dose => {
  const m = data.meds.find(x => x.id === dose.medId);
  return m ? m.name : (dose.medName || '?');
};

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- Navigation ---------- */
let currentView = 'today';
document.querySelectorAll('.tabs button').forEach(btn => {
  btn.addEventListener('click', () => showView(btn.dataset.view));
});
function showView(name) {
  currentView = name;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  render();
  window.scrollTo(0, 0);
}

/* ---------- Gedimmter Modus ---------- */
function applyDim() { document.body.classList.toggle('dimmed', !!prefs.dimmed); }
$('#dimToggle').addEventListener('click', () => { prefs.dimmed = !prefs.dimmed; savePrefs(); applyDim(); });
applyDim();

/* ---------- Einträge rendern ---------- */
function entriesForDay(day) {
  const attacks = live(data.attacks).filter(a => a.date === day)
    .map(a => ({ kind: 'attack', time: a.start || '', item: a }));
  const doses = live(data.doses).filter(d => d.date === day)
    .map(d => ({ kind: 'dose', time: d.time || '', item: d }));
  return [...attacks, ...doses].sort((x, y) => x.time.localeCompare(y.time));
}

function entryHtml(e) {
  if (e.kind === 'attack') {
    const a = e.item;
    const time = a.start ? (a.end ? `${a.start}–${a.end}` : `ab ${a.start}`) : 'ganztags';
    return `<button class="entry attack" data-kind="attack" data-id="${a.id}">
      <span class="ico">⚡</span>
      <span class="main">Migräne · ${time}${a.notes ? `<div class="sub">${esc(a.notes)}</div>` : ''}</span>
      <span class="badge lv${level(a.intensity)}">${a.intensity}/10</span>
    </button>`;
  }
  const d = e.item;
  const amount = d.amount ? `${d.amount} ${esc(d.unit || '')}` : '';
  const helped = d.helped ? ` · geholfen: ${esc(d.helped)}` : '';
  return `<button class="entry dose" data-kind="dose" data-id="${d.id}">
    <span class="ico">💊</span>
    <span class="main">${esc(medName(d))} ${amount}<div class="sub">${d.time || ''}${helped}</div></span>
  </button>`;
}

function bindEntryClicks(container) {
  container.querySelectorAll('.entry[data-kind]').forEach(el => {
    el.addEventListener('click', () => {
      if (el.dataset.kind === 'attack') openAttack(data.attacks.find(x => x.id === el.dataset.id));
      if (el.dataset.kind === 'dose') openDose(data.doses.find(x => x.id === el.dataset.id));
      if (el.dataset.kind === 'med') openMed(data.meds.find(x => x.id === el.dataset.id));
    });
  });
}

function renderToday() {
  $('#todayDate').textContent = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const out = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const day = isoDate(d);
    const entries = entriesForDay(day);
    if (!entries.length) continue;
    const label = i === 0 ? 'heute' : i === 1 ? 'gestern' : fmtDay(day);
    out.push(`<div class="day-group"><h4>// ${label}</h4>${entries.map(entryHtml).join('')}</div>`);
  }
  const list = $('#recentList');
  list.innerHTML = out.join('') || `<p class="empty">Noch keine Einträge. Tippe oben auf „＋ Migräne“, wenn es losgeht. ♥</p>`;
  bindEntryClicks(list);
}

/* ---------- Kalender ---------- */
let calMonth = new Date(); calMonth.setDate(1);
let selectedDay = null;

$('#prevMonth').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() - 1); selectedDay = null; renderCalendar(); });
$('#nextMonth').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() + 1); selectedDay = null; renderCalendar(); });

function renderCalendar() {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  $('#monthTitle').textContent = calMonth.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  const prefix = `${y}-${pad(m + 1)}-`;

  const attackByDay = {};
  live(data.attacks).filter(a => a.date.startsWith(prefix)).forEach(a => {
    attackByDay[a.date] = Math.max(attackByDay[a.date] || 0, Number(a.intensity) || 1);
  });
  const doseDays = new Set(live(data.doses).filter(d => d.date.startsWith(prefix)).map(d => d.date));

  const migraineDays = Object.keys(attackByDay).length;
  const medDays = doseDays.size;
  const warn = medDays >= 10;
  $('#monthStats').innerHTML = `
    <div class="stat"><b>${migraineDays}</b><span>Migränetage</span></div>
    <div class="stat med ${warn ? 'warn' : ''}"><b>${medDays}</b><span>Tage mit Medikament</span>
      ${warn ? '<span class="warn-text">≥ 10 Tage: mit Ärztin/Arzt besprechen</span>' : ''}</div>`;

  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7; // Montag zuerst
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const today = todayIso();
  let html = '';
  for (let i = 0; i < offset; i++) html += `<span class="cal-day out"></span>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const day = prefix + pad(d);
    const cls = ['cal-day'];
    if (attackByDay[day]) cls.push('lv' + level(attackByDay[day]));
    if (day === today) cls.push('today');
    if (day === selectedDay) cls.push('selected');
    html += `<button class="${cls.join(' ')}" data-day="${day}">${d}${doseDays.has(day) ? '<span class="pill">💊</span>' : ''}</button>`;
  }
  const grid = $('#calGrid');
  grid.innerHTML = html;
  grid.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => {
    selectedDay = b.dataset.day; renderCalendar();
  }));

  const detail = $('#dayDetail');
  if (selectedDay) {
    const entries = entriesForDay(selectedDay);
    detail.innerHTML = `<h2>&gt; ${fmtDay(selectedDay)}</h2>
      ${entries.map(entryHtml).join('') || '<p class="empty">Keine Einträge.</p>'}
      <div class="row">
        <button class="btn pink" id="dayAddAttack">＋ Migräne</button>
        <button class="btn purple" id="dayAddDose">＋ Medikament</button>
      </div>`;
    bindEntryClicks(detail);
    $('#dayAddAttack').addEventListener('click', () => openAttack(null, selectedDay));
    $('#dayAddDose').addEventListener('click', () => openDose(null, selectedDay));
  } else {
    detail.innerHTML = '';
  }
}

/* ---------- Medikamente ---------- */
function renderMeds() {
  const meds = live(data.meds).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const list = $('#medList');
  list.innerHTML = meds.map(m => `<button class="entry dose" data-kind="med" data-id="${m.id}">
      <span class="ico">💊</span>
      <span class="main">${esc(m.name)}<div class="sub">${m.amount ? `${m.amount} ${esc(m.unit || '')}` : 'keine übliche Menge'}</div></span>
    </button>`).join('') || '<p class="empty">Noch keine Medikamente angelegt.</p>';
  bindEntryClicks(list);
}

/* ---------- Einstellungen ---------- */
async function renderSettings() {
  const info = $('#storageInfo');
  const n = live(data.attacks).length, k = live(data.doses).length;
  let txt = `${n} Migräne-Einträge, ${k} Medikamenten-Einträge gespeichert.`;
  if (navigator.storage && navigator.storage.persisted) {
    const p = await navigator.storage.persisted();
    txt += p ? ' Speicher ist dauerhaft geschützt.' : '';
  }
  info.textContent = txt;
}

function render() {
  if (currentView === 'today') renderToday();
  if (currentView === 'calendar') renderCalendar();
  if (currentView === 'meds') renderMeds();
  if (currentView === 'settings') renderSettings();
}

/* ---------- Dialoge ---------- */
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

// Migräne
const attackDialog = $('#attackDialog'), attackForm = $('#attackForm');
let editingAttack = null;
attackForm.intensity.addEventListener('input', () => { $('#intensityOut').textContent = attackForm.intensity.value; });

function openAttack(a, day) {
  editingAttack = a || null;
  $('#attackTitle').textContent = a ? 'Migräne bearbeiten' : 'Migräne eintragen';
  attackForm.date.value = a ? a.date : (day || todayIso());
  attackForm.start.value = a ? (a.start || '') : (day && day !== todayIso() ? '' : nowTime());
  attackForm.end.value = a ? (a.end || '') : '';
  attackForm.intensity.value = a ? a.intensity : 5;
  attackForm.notes.value = a ? (a.notes || '') : '';
  $('#intensityOut').textContent = attackForm.intensity.value;
  $('#attackDelete').hidden = !a;
  attackDialog.showModal();
}
attackForm.addEventListener('submit', e => {
  e.preventDefault();
  upsert('attacks', {
    ...(editingAttack ? { id: editingAttack.id } : {}),
    date: attackForm.date.value,
    start: attackForm.start.value,
    end: attackForm.end.value,
    intensity: Number(attackForm.intensity.value),
    notes: attackForm.notes.value.trim(),
  });
  attackDialog.close();
  toast('Gespeichert ♥');
  render();
});
$('#attackDelete').addEventListener('click', () => {
  if (editingAttack && confirmDelete()) { remove('attacks', editingAttack.id); attackDialog.close(); toast('Gelöscht'); render(); }
});

// Einnahme
const doseDialog = $('#doseDialog'), doseForm = $('#doseForm');
let editingDose = null;

function fillMedSelect(selectedId) {
  const meds = live(data.meds).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  doseForm.medId.innerHTML = meds.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')
    + `<option value="__new">＋ neues Medikament …</option>`;
  if (selectedId) doseForm.medId.value = selectedId;
  else if (prefs.lastMedId && meds.some(m => m.id === prefs.lastMedId)) doseForm.medId.value = prefs.lastMedId;
}
function applyMedDefaults() {
  const m = data.meds.find(x => x.id === doseForm.medId.value);
  if (m) { doseForm.amount.value = m.amount || ''; doseForm.unit.value = m.unit || ''; }
}
doseForm.medId.addEventListener('change', () => {
  if (doseForm.medId.value === '__new') {
    openMed(null, newId => { fillMedSelect(newId); applyMedDefaults(); });
    return;
  }
  applyMedDefaults();
});

function openDose(d, day) {
  editingDose = d || null;
  if (!d && !live(data.meds).length) {
    // Erst ein Medikament anlegen, dann direkt weiter zur Einnahme
    openMed(null, () => openDose(null, day));
    toast('Lege zuerst ein Medikament an');
    return;
  }
  $('#doseTitle').textContent = d ? 'Einnahme bearbeiten' : 'Medikament eintragen';
  fillMedSelect(d ? d.medId : null);
  doseForm.date.value = d ? d.date : (day || todayIso());
  doseForm.time.value = d ? (d.time || '') : (day && day !== todayIso() ? '' : nowTime());
  if (d) { doseForm.amount.value = d.amount || ''; doseForm.unit.value = d.unit || ''; }
  else applyMedDefaults();
  doseForm.querySelectorAll('[name=helped]').forEach(r => { r.checked = r.value === (d ? (d.helped || '') : ''); });
  $('#doseDelete').hidden = !d;
  doseDialog.showModal();
}
doseForm.addEventListener('submit', e => {
  e.preventDefault();
  const medId = doseForm.medId.value;
  if (medId === '__new') return;
  const med = data.meds.find(x => x.id === medId);
  upsert('doses', {
    ...(editingDose ? { id: editingDose.id } : {}),
    date: doseForm.date.value,
    time: doseForm.time.value,
    medId,
    medName: med ? med.name : '',
    amount: doseForm.amount.value ? Number(doseForm.amount.value) : null,
    unit: doseForm.unit.value.trim(),
    helped: doseForm.querySelector('[name=helped]:checked').value,
  });
  prefs.lastMedId = medId; savePrefs();
  doseDialog.close();
  toast('Gespeichert ♥');
  render();
});
$('#doseDelete').addEventListener('click', () => {
  if (editingDose && confirmDelete()) { remove('doses', editingDose.id); doseDialog.close(); toast('Gelöscht'); render(); }
});

// Medikament anlegen
const medDialog = $('#medDialog'), medForm = $('#medForm');
let editingMed = null, afterMedSave = null;

function openMed(m, callback) {
  editingMed = m || null;
  afterMedSave = callback || null;
  $('#medTitle').textContent = m ? 'Medikament bearbeiten' : 'Medikament anlegen';
  medForm.name.value = m ? m.name : '';
  medForm.amount.value = m ? (m.amount || '') : '';
  medForm.unit.value = m ? (m.unit || '') : 'mg';
  $('#medDelete').hidden = !m;
  medDialog.showModal();
}
medForm.addEventListener('submit', e => {
  e.preventDefault();
  const id = editingMed ? editingMed.id : uid();
  upsert('meds', {
    id,
    name: medForm.name.value.trim(),
    amount: medForm.amount.value ? Number(medForm.amount.value) : null,
    unit: medForm.unit.value.trim(),
  });
  medDialog.close();
  toast('Gespeichert ♥');
  const cb = afterMedSave; afterMedSave = null;
  if (cb) cb(id);
  render();
});
medDialog.addEventListener('close', () => {
  // Abgebrochen beim Anlegen aus dem Einnahme-Dialog: Auswahl zurücksetzen
  if (doseDialog.open && doseForm.medId.value === '__new') { fillMedSelect(); applyMedDefaults(); }
});
$('#medDelete').addEventListener('click', () => {
  if (editingMed && confirmDelete()) { remove('meds', editingMed.id); medDialog.close(); toast('Gelöscht'); render(); }
});

function confirmDelete() { return window.confirm('Wirklich löschen?'); }

/* ---------- Export / Backup ---------- */
function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const csvCell = v => {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

$('#btnExportCsv').addEventListener('click', () => {
  // Semikolon + BOM, damit Excel/LibreOffice auf Deutsch es direkt richtig öffnet
  const rows = [['Datum', 'Typ', 'Beginn/Uhrzeit', 'Ende', 'Stärke (1-10)', 'Medikament', 'Menge', 'Einheit', 'Geholfen', 'Notizen']];
  const all = [
    ...live(data.attacks).map(a => [a.date, 'Migräne', a.start, a.end, a.intensity, '', '', '', '', a.notes]),
    ...live(data.doses).map(d => [d.date, 'Medikament', d.time, '', '', medName(d), d.amount ?? '', d.unit, d.helped, '']),
  ].sort((x, y) => (x[0] + x[2]).localeCompare(y[0] + y[2]));
  const csv = '﻿' + [...rows, ...all].map(r => r.map(csvCell).join(';')).join('\r\n');
  download(`migraene-${todayIso()}.csv`, csv, 'text/csv;charset=utf-8');
});

$('#btnBackup').addEventListener('click', () => {
  download(`migraene-backup-${todayIso()}.json`, JSON.stringify(data, null, 2), 'application/json');
});

$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const incoming = JSON.parse(await file.text());
    if (!Array.isArray(incoming.attacks) || !Array.isArray(incoming.doses)) throw new Error('Format');
    data = merge(data, incoming);
    save();
    toast('Backup geladen ♥');
    render();
  } catch (err) {
    console.error(err);
    alert('Diese Datei sieht nicht wie ein Migräne-Backup aus.');
  }
});

// Zusammenführen: pro id gewinnt die neuere Version. (Wird auch für den Sync genutzt.)
function merge(a, b) {
  const out = emptyData();
  for (const key of ['attacks', 'doses', 'meds']) {
    const map = new Map();
    for (const item of [...(a[key] || []), ...(b[key] || [])]) {
      const prev = map.get(item.id);
      if (!prev || (item.updatedAt || '') > (prev.updatedAt || '')) map.set(item.id, item);
    }
    out[key] = [...map.values()];
  }
  return out;
}

/* ---------- Start ---------- */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

$('#btnAddAttack').addEventListener('click', () => openAttack());
$('#btnAddDose').addEventListener('click', () => openDose());
$('#btnAddMed').addEventListener('click', () => openMed());

render();
