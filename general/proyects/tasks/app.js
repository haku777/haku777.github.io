/* ============ Datos: festivos Colombia 2026 ============ */
const HOLIDAYS = {
  "2026-01-01": "Año Nuevo",
  "2026-01-12": "Reyes Magos",
  "2026-03-23": "San José",
  "2026-04-02": "Jueves Santo",
  "2026-04-03": "Viernes Santo",
  "2026-05-01": "Día del Trabajo",
  "2026-05-18": "Ascensión del Señor",
  "2026-06-08": "Corpus Christi",
  "2026-06-15": "Sagrado Corazón de Jesús",
  "2026-06-29": "San Pedro y San Pablo",
  "2026-07-13": "Virgen de Chiquinquirá",
  "2026-07-20": "Día de la Independencia",
  "2026-08-07": "Batalla de Boyacá",
  "2026-08-17": "Asunción de la Virgen",
  "2026-10-12": "Día de la Raza",
  "2026-11-02": "Todos los Santos",
  "2026-12-08": "Inmaculada Concepción",
  "2026-12-25": "Navidad"
};

const STORAGE_KEY = "agenda_tasks_v1";
const THEME_KEY = "agenda_theme";

/* ============ Utilidades de fecha ============ */
function pad(n){ return String(n).padStart(2, "0"); }
function toKey(d){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function addDays(d, n){ const r = new Date(d); r.setDate(r.getDate()+n); return r; }
function startOfDay(d){ const r = new Date(d); r.setHours(0,0,0,0); return r; }
function isWeekend(d){ const day = d.getDay(); return day === 0 || day === 6; }
function isHoliday(d){ return !!HOLIDAYS[toKey(d)]; }
const WEEKDAY_LABELS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const MONTH_LABELS = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
function longLabel(d){ return `${WEEKDAY_LABELS[d.getDay()]} ${d.getDate()} de ${MONTH_LABELS[d.getMonth()]}`; }
function shortLabel(d){ return `${WEEKDAY_LABELS[d.getDay()].slice(0,3)} ${pad(d.getDate())}/${pad(d.getMonth()+1)}`; }

/* ============ Tema claro/oscuro ============ */
function applyTheme(theme){
  document.documentElement.setAttribute("data-theme", theme);
  document.getElementById("btn-theme").textContent = theme === "light" ? "☀️" : "🌙";
  localStorage.setItem(THEME_KEY, theme);
}
(function initTheme(){
  const saved = localStorage.getItem(THEME_KEY);
  const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
  applyTheme(saved || (prefersLight ? "light" : "dark"));
})();
document.getElementById("btn-theme").addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "light" ? "dark" : "light");
});

/* ============ Persistencia ============ */
function loadTasks(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  }catch(e){
    console.error("Error leyendo localStorage", e);
    return [];
  }
}
function saveTasks(tasks){
  try{
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }catch(e){
    console.error("Error guardando en localStorage", e);
    alert("No se pudo guardar. El almacenamiento local podría estar lleno o bloqueado.");
  }
}

let tasks = loadTasks();
// Normalizar tareas antiguas (sin campos nuevos)
tasks.forEach(t => {
  if(t.postponed === undefined) t.postponed = false;
  if(t.recurring === undefined) t.recurring = false;
  if(t.completedDates === undefined) t.completedDates = [];
});

/* ============ Migración: arrastrar tareas pendientes de días pasados a hoy ============ */
function migrateOverdueDays(){
  const todayKey = toKey(startOfDay(new Date()));
  let changed = false;
  tasks.forEach(t => {
    if(t.recurring) return;
    if(!t.completed && !t.postponed && t.date < todayKey){
      t.date = todayKey;
      changed = true;
    }
  });
  if(changed) saveTasks(tasks);
}

/* ============ Construcción de las secciones a mostrar ============ */
function computeSections(){
  const today = startOfDay(new Date());
  const dayDates = [];
  const skippedHolidays = [];
  let cursor = new Date(today);
  let guard = 0;

  while(dayDates.length < 3 && guard < 30){
    guard++;
    if(isWeekend(cursor)){ cursor = addDays(cursor, 1); continue; }
    if(isHoliday(cursor)){
      skippedHolidays.push({ date: new Date(cursor), name: HOLIDAYS[toKey(cursor)] });
      cursor = addDays(cursor, 1);
      continue;
    }
    dayDates.push(new Date(cursor));
    cursor = addDays(cursor, 1);
  }

  let sat = new Date(today);
  while(sat.getDay() !== 6) sat = addDays(sat, 1);
  const sun = addDays(sat, 1);

  const lastRelevant = dayDates.length ? dayDates[dayDates.length-1] : today;
  const rangeEnd = sun > lastRelevant ? sun : lastRelevant;
  const holidaysInRange = [];
  const seen = new Set([toKey(sat), toKey(sun)]);
  let c2 = new Date(today);
  while(c2 <= rangeEnd){
    if(isHoliday(c2) && !seen.has(toKey(c2))){
      holidaysInRange.push({ date: new Date(c2), name: HOLIDAYS[toKey(c2)] });
      seen.add(toKey(c2));
    }
    c2 = addDays(c2, 1);
  }
  skippedHolidays.forEach(h => {
    if(!seen.has(toKey(h.date))){ holidaysInRange.push(h); seen.add(toKey(h.date)); }
  });

  return { today, dayDates, weekend: { dates: [sat, sun], holidays: holidaysInRange } };
}

/* ============ Render ============ */
const colToday = document.getElementById("col-today");
const colOther = document.getElementById("col-other");
const doneList = document.getElementById("done-list");
const doneCount = document.getElementById("done-count");

function priorityLabel(p){ return { baja: "Baja", media: "Media", alta: "Alta" }[p] || p; }

function timeToMinutes(str){
  const [h, m] = str.split(":").map(Number);
  return h * 60 + m;
}
function nowMinutes(){
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
}

function isOverdue(task){
  if(task.completed || task.postponed || task.recurring) return false;
  const todayKey = toKey(startOfDay(new Date()));
  if(task.date !== todayKey) return false;
  const refMin = timeToMinutes(task.end || task.start);
  return nowMinutes() > refMin;
}

// Tarea "en curso ahora": la hora actual está entre inicio y fin (o justo en el inicio si no hay fin)
function isActiveNow(task, dateKeyForRecurring){
  if(task.completed || task.postponed) return false;
  const todayKey = toKey(startOfDay(new Date()));
  const relevantDate = task.recurring ? todayKey : task.date;
  if(relevantDate !== todayKey) return false;
  const nm = nowMinutes();
  const startMin = timeToMinutes(task.start);
  const endMin = task.end ? timeToMinutes(task.end) : startMin;
  return nm >= startMin && nm <= endMin;
}

function isRecurringDoneToday(task){
  const todayKey = toKey(startOfDay(new Date()));
  return task.completedDates.includes(todayKey);
}

function taskCardHTML(task){
  const recurDone = task.recurring && isRecurringDoneToday(task);
  const completedState = task.recurring ? recurDone : task.completed;
  const overdue = isOverdue(task);
  const active = !overdue && isActiveNow(task);
  const prClass = overdue ? "priority-maxima" : `priority-${task.priority}`;
  const prText = overdue ? "Máxima" : priorityLabel(task.priority);
  const timeRange = task.end ? `${task.start}<small>hasta ${task.end}</small>` : `${task.start}`;

  const postponeBtn = task.postponed
    ? `<button class="task-icon-btn" data-action="unpostpone" title="Volver a agenda">↩</button>`
    : (task.recurring ? "" : `<button class="task-icon-btn" data-action="postpone" title="Postergar / hacer después">⏭</button>`);

  return `
    <li class="task-card ${overdue ? "overdue" : ""} ${active ? "active-now" : ""}" data-id="${task.id}">
      <button class="task-check" data-action="toggle" aria-label="Marcar como finalizada">${completedState ? "✓" : ""}</button>
      <span class="task-time">${timeRange}</span>
      <span class="task-body">
        <p class="task-title">${escapeHTML(task.title)}</p>
        ${task.recurring ? `<p class="task-meta">Repetitiva diaria</p>` : ""}
      </span>
      <span class="task-priority ${prClass}">${prText}</span>
      <span class="task-actions">
        <button class="task-icon-btn" data-action="edit" title="Editar">✎</button>
        ${postponeBtn}
        <button class="task-icon-btn task-delete" data-action="delete" title="Eliminar">×</button>
      </span>
    </li>`;
}

function escapeHTML(str){
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function sortForDisplay(list){
  return [...list].sort((a, b) => {
    const aOver = isOverdue(a) ? 0 : 1;
    const bOver = isOverdue(b) ? 0 : 1;
    if(aOver !== bOver) return aOver - bOver;
    return a.start.localeCompare(b.start);
  });
}

function sectionBlock(className, title, dateLabel, items, extraHead = ""){
  const section = document.createElement("section");
  section.className = `day-section ${className}`;
  section.innerHTML = `
    <div class="section-head">
      <div>
        <h2 class="section-title">${title}</h2>
        <span class="section-date">${dateLabel}</span>
        ${extraHead}
      </div>
    </div>
    ${items.length
      ? `<ul class="task-list">${items.map(taskCardHTML).join("")}</ul>`
      : `<p class="section-empty">Sin tareas</p>`}
  `;
  return section;
}

function render(){
  migrateOverdueDays();
  const { today, dayDates, weekend } = computeSections();

  document.getElementById("today-label").textContent = longLabel(new Date());

  colToday.innerHTML = "";
  colOther.innerHTML = "";

  // --- HOY (columna izquierda) ---
  const todayKey = toKey(dayDates[0] || today);
  const todayPending = sortForDisplay(tasks.filter(t => !t.recurring && t.date === todayKey && !t.completed && !t.postponed));
  colToday.appendChild(sectionBlock("today-section", "Hoy", longLabel(dayDates[0] || today), todayPending));

  // --- Repetitivas diarias (siempre visibles, también en columna de hoy) ---
  const recurring = sortForDisplay(tasks.filter(t => t.recurring));
  colToday.appendChild(sectionBlock("recurring-section", "Tareas repetitivas", "Todos los días", recurring));

  // --- Mañana / Pasado mañana (columna derecha) ---
  dayDates.slice(1).forEach((d, idx) => {
    const key = toKey(d);
    const label = idx === 0 ? "Mañana" : "Pasado mañana";
    const pending = sortForDisplay(tasks.filter(t => !t.recurring && t.date === key && !t.completed && !t.postponed));
    colOther.appendChild(sectionBlock("", label, longLabel(d), pending));
  });

  // --- Fin de semana + festivos ---
  const [sat, sun] = weekend.dates;
  const weekendKeys = [toKey(sat), toKey(sun)];
  const holidayKeys = weekend.holidays.map(h => toKey(h.date));
  const weekendPending = sortForDisplay(tasks.filter(t => !t.recurring && weekendKeys.includes(t.date) && !t.completed && !t.postponed));
  const holidayPending = sortForDisplay(tasks.filter(t => !t.recurring && holidayKeys.includes(t.date) && !t.completed && !t.postponed));
  const holidayTagsHTML = weekend.holidays.length
    ? `<div class="section-date">Festivos: ${weekend.holidays.map(h => `${shortLabel(h.date)} · ${h.name}`).join(" — ")}</div>`
    : "";
  colOther.appendChild(sectionBlock(
    "weekend-section",
    "Fin de semana y festivos",
    `Sáb ${shortLabel(sat)} · Dom ${shortLabel(sun)}`,
    [...holidayPending, ...weekendPending],
    holidayTagsHTML
  ));

  // --- Postergadas (para después) ---
  const postponed = sortForDisplay(tasks.filter(t => !t.recurring && t.postponed && !t.completed));
  colOther.appendChild(sectionBlock("postponed-section", "Para después", "Sin fecha fija — las retomas cuando quieras", postponed));

  // --- completadas ---
  const doneRegular = tasks.filter(t => !t.recurring && t.completed);
  doneCount.textContent = doneRegular.length;
  doneList.innerHTML = sortForDisplay(doneRegular)
    .sort((a,b) => (b.completedAt || "").localeCompare(a.completedAt || ""))
    .map(taskCardHTML).join("");

  populateDateSelect(dayDates, weekend);
}

/* ============ Selector de día en el formulario ============ */
let currentSectionsCache = null;
function populateDateSelect(dayDates, weekend){
  currentSectionsCache = { dayDates, weekend };
  const select = document.getElementById("f-date");
  const prevValue = select.value;
  select.innerHTML = "";
  const opts = [];
  dayDates.forEach((d, idx) => {
    const label = idx === 0 ? "Hoy" : idx === 1 ? "Mañana" : "Pasado mañana";
    opts.push({ value: toKey(d), text: `${label} · ${shortLabel(d)}` });
  });
  const [sat, sun] = weekend.dates;
  opts.push({ value: toKey(sat), text: `Sábado · ${shortLabel(sat)}` });
  opts.push({ value: toKey(sun), text: `Domingo · ${shortLabel(sun)}` });
  weekend.holidays.forEach(h => {
    opts.push({ value: toKey(h.date), text: `Festivo · ${shortLabel(h.date)} (${h.name})` });
  });
  opts.forEach(o => {
    const el = document.createElement("option");
    el.value = o.value;
    el.textContent = o.text;
    select.appendChild(el);
  });
  if([...select.options].some(o => o.value === prevValue)) select.value = prevValue;
}

/* ============ Formulario: crear / editar ============ */
const dialog = document.getElementById("task-dialog");
const form = document.getElementById("task-form");
const fRecurring = document.getElementById("f-recurring");
const fDateWrap = document.getElementById("f-date-wrap");
let editingId = null;

function toggleDateVisibility(){
  fDateWrap.style.display = fRecurring.checked ? "none" : "flex";
  document.getElementById("f-date").required = !fRecurring.checked;
}
fRecurring.addEventListener("change", toggleDateVisibility);

function openCreateForm(){
  editingId = null;
  form.reset();
  document.getElementById("form-title").textContent = "Nueva tarea";
  document.getElementById("btn-save").textContent = "Guardar tarea";
  document.getElementById("f-error").hidden = true;
  toggleDateVisibility();
  dialog.showModal();
}

function openEditForm(task){
  editingId = task.id;
  document.getElementById("form-title").textContent = "Editar tarea";
  document.getElementById("btn-save").textContent = "Guardar cambios";
  document.getElementById("f-error").hidden = true;
  document.getElementById("f-title").value = task.title;
  fRecurring.checked = task.recurring;
  toggleDateVisibility();
  if(!task.recurring) document.getElementById("f-date").value = task.date;
  document.getElementById("f-start").value = task.start;
  document.getElementById("f-end").value = task.end || "";
  document.getElementById("f-priority").value = task.priority;
  dialog.showModal();
}

document.getElementById("btn-open-form").addEventListener("click", openCreateForm);
document.getElementById("btn-cancel").addEventListener("click", () => dialog.close());

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = document.getElementById("f-title").value.trim();
  const recurring = fRecurring.checked;
  const date = document.getElementById("f-date").value;
  const start = document.getElementById("f-start").value;
  const end = document.getElementById("f-end").value;
  const priority = document.getElementById("f-priority").value;
  const errorEl = document.getElementById("f-error");

  if(!title || (!recurring && !date) || !start){
    errorEl.textContent = "Completa título, día (si no es repetitiva) y hora de inicio.";
    errorEl.hidden = false;
    return;
  }
  if(end && end <= start){
    errorEl.textContent = "La hora de fin debe ser posterior a la hora de inicio.";
    errorEl.hidden = false;
    return;
  }

  if(editingId){
    const task = tasks.find(t => t.id === editingId);
    task.title = title;
    task.recurring = recurring;
    task.date = recurring ? task.date : date;
    task.start = start;
    task.end = end || null;
    task.priority = priority;
  }else{
    tasks.push({
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
      title, date: recurring ? null : date, start, end: end || null,
      priority, completed: false, completedAt: null,
      postponed: false, recurring, completedDates: [],
      createdAt: new Date().toISOString()
    });
  }
  saveTasks(tasks);
  dialog.close();
  render();
});

/* ============ Acciones sobre cada tarjeta ============ */
function handleListClick(e){
  const btn = e.target.closest("button[data-action]");
  if(!btn) return;
  const card = btn.closest(".task-card");
  const id = card.dataset.id;
  const task = tasks.find(t => t.id === id);
  if(!task) return;
  const action = btn.dataset.action;

  if(action === "toggle"){
    if(task.recurring){
      const todayKey = toKey(startOfDay(new Date()));
      const idx = task.completedDates.indexOf(todayKey);
      if(idx >= 0) task.completedDates.splice(idx, 1);
      else task.completedDates.push(todayKey);
    }else{
      task.completed = !task.completed;
      task.completedAt = task.completed ? new Date().toISOString() : null;
    }
    saveTasks(tasks); render();
  }else if(action === "delete"){
    if(confirm(`¿Eliminar la tarea "${task.title}"?`)){
      tasks = tasks.filter(t => t.id !== id);
      saveTasks(tasks); render();
    }
  }else if(action === "postpone"){
    task.postponed = true;
    saveTasks(tasks); render();
  }else if(action === "unpostpone"){
    task.postponed = false;
    task.date = toKey(startOfDay(new Date()));
    saveTasks(tasks); render();
  }else if(action === "edit"){
    openEditForm(task);
  }
}
colToday.addEventListener("click", handleListClick);
colOther.addEventListener("click", handleListClick);
doneList.addEventListener("click", handleListClick);

document.getElementById("toggle-done").addEventListener("click", () => {
  const btn = document.getElementById("toggle-done");
  const expanded = btn.getAttribute("aria-expanded") === "true";
  btn.setAttribute("aria-expanded", String(!expanded));
  doneList.hidden = expanded;
});

/* ============ Refrescar automáticamente (vencidas / en curso) ============ */
setInterval(render, 20000);

render();
