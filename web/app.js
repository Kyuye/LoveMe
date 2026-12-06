const $ = (id) => document.getElementById(id);
const storageKey = 'bunny-lab-v1';
const characterKey = 'bunny-lab-character';
const minute = 60_000;
const seoulOffset = 9 * 60 * minute;
const dateLabel = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short',
});
const modeLabels = { work: '실험실에서 일하는 중', break: '실험복 차림으로 잠깐 휴식 중', rest: '편한 옷으로 쉬는 중', sleep: '잠옷으로 갈아입고 수면 중' };
const fresh = { tasks: [], events: [], energy: {}, habits: {}, budget: 32, wake: '07:00', briefingSeen: null };
const savedState = loadSavedState();
const state = { ...fresh, ...savedState };
let observedDay = dayKey();
let selectedWeek = monday(observedDay);
let editing = null;
let toastTimer;

function showStorageWarning(message) {
  $('storageWarning').textContent = message;
  $('storageWarning').hidden = false;
}

function loadSavedState() {
  let saved;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    showStorageWarning('브라우저 저장소에 접근할 수 없어요. 기록은 이 화면을 열어둔 동안에만 유지됩니다.');
    return {};
  }
  if (saved === null) return {};
  try {
    return JSON.parse(saved);
  } catch {
    showStorageWarning('이전 기록을 읽을 수 없어요. 새 기록은 이 화면을 열어둔 동안에만 유지됩니다.');
    return null;
  }
}

function save() {
  if (savedState === null) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    showStorageWarning('브라우저에 기록을 저장할 수 없어요. 기록은 이 화면을 열어둔 동안에만 유지됩니다.');
  }
}

function dayKey(time = Date.now()) {
  return new Date(time + seoulOffset).toISOString().slice(0, 10);
}

function midnight(day) {
  return Date.parse(day + 'T00:00:00+09:00');
}

function shiftDay(day, days) {
  return dayKey(midnight(day) + days * 86_400_000);
}

function weekday(day) {
  return new Date(day + 'T00:00:00Z').getUTCDay();
}

function monday(day) {
  return shiftDay(day, -((weekday(day) + 6) % 7));
}

function duration(milliseconds) {
  const minutes = Math.floor(milliseconds / minute);
  const hours = Math.floor(minutes / 60);
  return hours ? hours + '시간 ' + minutes % 60 + '분' : minutes + '분';
}

function notify(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6500);
}

function make(tag, label, className) {
  const element = document.createElement(tag);
  if (label != null) element.textContent = label;
  if (className) element.className = className;
  return element;
}

function currentEvent() {
  return state.events.at(-1);
}

function renderRoutine() {
  const event = currentEvent();
  const mode = event?.mode ?? 'rest';
  $('scene').dataset.mode = mode === 'break' ? 'work' : mode;
  const photoLabels = { work: '실험실에서 일하는 중', break: '잠깐 휴식 중', rest: '쉬는 중', sleep: '수면 중' };
  $('mode').textContent = $('characterImage').hidden
    ? (event ? modeLabels[mode] : '편한 옷 · 출근 준비')
    : (event ? photoLabels[mode] : '출근 준비');
  $('elapsed').textContent = event ? duration(Date.now() - event.time) + ' 경과' : '오늘 첫 기록을 시작해요';
  $('routineHint').textContent = {
    work: '업무 중에는 잠깐 쉬거나 퇴근할 수 있어요.',
    break: '휴식 중에는 업무를 재개하거나 퇴근할 수 있어요.',
    rest: '출근하거나 취침할 때 버튼을 눌러 기록을 시작해요.',
    sleep: '잠에서 깨면 기상 버튼으로 수면 기록을 마쳐요.',
  }[mode];
  for (const button of $('actions').querySelectorAll('button')) {
    const action = button.dataset.mode;
    button.disabled = {
      work: mode !== 'rest',
      break: mode !== 'work',
      rest: mode !== 'work' && mode !== 'break',
      sleep: mode !== 'rest',
      awake: mode !== 'sleep',
    }[action];
    if (action === 'work' && mode === 'break') button.disabled = false;
    if (action === 'work') button.textContent = mode === 'break' ? '업무 재개' : '출근';
  }
}

function setMode(action) {
  const mode = action === 'awake' ? 'rest' : action;
  state.events.push({ mode, time: Date.now() });
  save();
  renderRoutine();
  renderHabits();
  renderReport();
}

function renderEnergy(value = state.energy[dayKey()]?.value) {
  $('energyValue').textContent = value == null ? '—' : value + '%';
  $('available').textContent = value == null ? '' : '20%를 남기면 쓸 수 있는 여유 ' + Math.max(0, value - 20) + '%';
  $('energyMessage').textContent = value == null
    ? '집중이 흐려졌나요? 같은 내용을 반복해서 읽거나 몸이 평소보다 힘든지도 살펴보세요.'
    : value <= 20
      ? '남겨두기로 한 에너지에 도달했어요. 새 일은 줄이거나 내일로 옮겨보세요.'
      : '새 일을 시작하기 전에 이 여유 안에서 끝낼 수 있을지 확인해요.';
}

function saveEnergy(value) {
  state.energy[dayKey()] = { value, time: Date.now() };
  save();
  renderEnergy(value);
  renderReport();
  notify(value != null && value <= 20 ? '에너지 20%에 도달했어요. 오늘의 업무 범위를 확인해요.' : '현재 에너지 상태를 기록했어요.');
}

function renderHabits() {
  const habits = state.habits[dayKey()] ?? {};
  for (const name of ['back', 'cardio']) $(name).checked = Boolean(habits[name]);
  $('wakeTime').value = state.wake;
  const [hour, minutes] = state.wake.split(':').map(Number);
  const target = (hour * 60 + minutes + 24 * 60 - 8 * 60) % (24 * 60);
  const bedtime = target < 12 * 60 ? 23 * 60 + 59 : target;
  const format = (part) => String(part).padStart(2, '0');
  $('sleepGoal').textContent = '8시간 수면 목표 · ' + format(Math.floor(bedtime / 60)) + ':' + format(bedtime % 60) + '까지 잠들기';
  const sleepIndex = state.events.findLastIndex((event, index) => event.mode === 'sleep' && state.events[index + 1]);
  $('lastSleep').hidden = sleepIndex === -1;
  if (sleepIndex >= 0) {
    const sleep = state.events[sleepIndex + 1].time - state.events[sleepIndex].time;
    $('lastSleep').textContent = '최근 수면 ' + duration(sleep) + (sleep >= 480 * minute ? ' · 8시간 목표 달성' : '');
  }
}

function tasksFor(week, tasks = state.tasks) {
  return tasks.filter((task) => monday(task.day) === week);
}

function labProjects(tasks) {
  return new Set(tasks.filter((task) => task.lab).map((task) => task.project.toLocaleLowerCase('ko-KR')));
}

function plannedMinutes(tasks) {
  return tasks.reduce((total, task) => total + task.minutes, 0);
}

function warnings(tasks) {
  const alerts = [];
  if (plannedMinutes(tasks) > state.budget * 60) alerts.push('주간 예상 업무가 설정한 한도를 넘었어요.');
  const days = [...new Set(tasks.map((task) => task.day))];
  const overloaded = days.filter((day) => plannedMinutes(tasks.filter((task) => task.day === day)) > state.budget * 60 / 5);
  if (overloaded.length) alerts.push(overloaded.sort().map((day) => dateLabel.format(midnight(day))).join(', ') + ' 일정이 하루 권장 한도(주간 한도 ÷ 5)를 넘었어요.');
  return alerts.join(' ');
}

function renderPlanner() {
  const tasks = tasksFor(selectedWeek);
  $('week').textContent = dateLabel.format(midnight(selectedWeek)) + ' – ' + dateLabel.format(midnight(shiftDay(selectedWeek, 6)));
  $('projects').textContent = '실험실 프로젝트 ' + labProjects(tasks).size + ' / 2개';
  $('load').textContent = '예상 업무 ' + duration(plannedMinutes(tasks) * minute) + ' / ' + state.budget + '시간';
  const warning = warnings(tasks);
  $('warning').textContent = warning;
  $('warning').hidden = !warning;
  const columns = [];
  for (let index = 0; index < 7; index++) {
    const day = shiftDay(selectedWeek, index);
    const heading = dateLabel.format(midnight(day));
    const column = make('article', null, 'day' + (day === dayKey() ? ' today' : ''));
    const head = make('div', null, 'day-head');
    const add = make('button', '+', 'quiet');
    add.setAttribute('aria-label', heading + ' 할 일 추가');
    add.addEventListener('click', () => openTask(day));
    head.append(make('strong', heading), add);
    column.append(head);
    for (const task of tasks.filter((item) => item.day === day)) {
      const button = make('button', task.title, 'task');
      button.append(make('small', task.project + ' · ' + task.minutes + '분'));
      button.addEventListener('click', () => openTask(day, task));
      column.append(button);
    }
    columns.push(column);
  }
  $('calendar').replaceChildren(...columns);
}

function openTask(day, task = null) {
  editing = task?.id ?? null;
  const form = $('taskForm');
  form.reset();
  for (const [name, value] of Object.entries({ day, project: task?.project ?? '', title: task?.title ?? '', minutes: task?.minutes ?? 30 })) {
    form.elements.namedItem(name).value = value;
  }
  form.elements.lab.checked = task?.lab ?? true;
  $('taskHeading').textContent = task ? '할 일 수정' : '할 일 추가';
  $('deleteTask').hidden = !task;
  $('taskError').hidden = true;
  const options = [...new Set(state.tasks.map((item) => item.project))].map((project) => make('option', project));
  $('projectNames').replaceChildren(...options);
  $('taskDialog').showModal();
}

function submitTask(event) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const task = {
    id: editing ?? (globalThis.crypto.randomUUID?.() ?? String(Date.now()) + Math.random()),
    day: fields.get('day'),
    project: fields.get('project').trim().replace(/\s+/g, ' ').normalize(),
    title: fields.get('title').trim(),
    minutes: Number(fields.get('minutes')),
    lab: fields.has('lab'),
  };
  const revised = [...state.tasks.filter((item) => item.id !== editing), task];
  const week = monday(task.day);
  const weekTasks = tasksFor(week, revised);
  const error = !task.title || !task.project ? '프로젝트와 할 일을 입력해 주세요.'
    : labProjects(weekTasks).size > 2 ? '한 주에 실험실 프로젝트는 최대 2개예요. 기존 프로젝트를 선택하거나 날짜를 옮겨주세요.' : '';
  if (error) {
    $('taskError').textContent = error;
    $('taskError').hidden = false;
    return;
  }
  state.tasks = revised;
  save();
  $('taskDialog').close();
  goToWeek(week);
  notify(warnings(weekTasks) || '주간 계획에 저장했어요.');
}

function dayTotals(day, now) {
  const start = midnight(day);
  const end = Math.min(midnight(shiftDay(day, 1)), now);
  const totals = { work: 0, rest: 0, sleep: 0 };
  for (const [index, event] of state.events.entries()) {
    const overlap = Math.min(end, state.events[index + 1]?.time ?? now) - Math.max(start, event.time);
    if (overlap > 0) totals[event.mode === 'break' ? 'rest' : event.mode] += overlap;
  }
  return totals;
}

function renderReport() {
  const now = Date.now();
  const today = dayKey(now);
  const days = Array.from({ length: 7 }, (_, index) => shiftDay(selectedWeek, index));
  const weekly = { work: 0, rest: 0, sleep: 0 };
  const rows = days.map((day) => {
    const totals = dayTotals(day, now);
    for (const mode of Object.keys(weekly)) weekly[mode] += totals[mode];
    const row = make('tr');
    const energy = state.energy[day];
    const cells = [
      dateLabel.format(midnight(day)),
      ...Object.values(totals).map((total) => total ? duration(total) : '—'),
      energy ? (energy.value == null ? '모르겠음' : energy.value + '%') : '—',
    ];
    row.append(...cells.map((value) => make('td', value)));
    return row;
  });
  $('daily').replaceChildren(...rows);
  $('totals').replaceChildren(...Object.entries({ work: '업무', rest: '휴식', sleep: '수면' }).map(([mode, label]) => {
    const card = make('div', label, 'total');
    card.append(make('strong', duration(weekly[mode])));
    return card;
  }));
  const sunday = days.at(-1);
  $('reportSubtitle').textContent = (today === sunday ? '일요일 브리핑 · ' : '') + $('week').textContent + ' · 한국 시간';
  const known = days.map((day) => state.energy[day]?.value).filter((value) => value != null);
  $('insight').textContent = known.length
    ? '마지막 에너지가 20% 아래였던 날 ' + known.filter((value) => value < 20).length + '일 / 수치 기록 ' + known.length + '일'
    : '기록은 출근·취침 등 버튼을 처음 누른 시점부터 집계됩니다.';
  if (weekday(today) === 0 && state.briefingSeen !== today) {
    state.briefingSeen = today;
    save();
    notify('일요일 브리핑을 확인해 보세요. 주간 업무·휴식·수면 시간이 모였어요.');
  }
}

function goToWeek(week) {
  selectedWeek = week;
  renderPlanner();
  renderReport();
}

function renderDate() {
  $('date').textContent = dateLabel.format(midnight(observedDay)) + ' · 한국 시간';
  $('energy').value = state.energy[observedDay]?.value ?? 50;
  renderEnergy();
  renderHabits();
}

function tick() {
  const today = dayKey();
  if (today !== observedDay) {
    const followingCurrentWeek = selectedWeek === monday(observedDay);
    observedDay = today;
    renderDate();
    if (followingCurrentWeek) selectedWeek = monday(today);
    renderPlanner();
  }
  renderRoutine();
  renderReport();
}

$('actions').addEventListener('click', (event) => {
  const action = event.target.closest('[data-mode]')?.dataset.mode;
  if (action) setMode(action);
});
$('chooseCharacter').addEventListener('click', () => $('characterFile').click());
$('characterFile').addEventListener('change', (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => notify('사진을 읽을 수 없어요.');
  reader.onload = async () => {
    const picture = new Image();
    picture.src = reader.result;
    try {
      await picture.decode();
    } catch {
      notify('사진을 열 수 없어요. JPG, PNG 또는 WebP 파일을 선택해 주세요.');
      return;
    }
    $('characterImage').src = picture.src;
    $('characterImage').hidden = false;
    renderRoutine();
    try {
      localStorage.setItem(characterKey, picture.src);
      notify('캐릭터 사진을 바꿨어요.');
    } catch {
      notify('사진을 저장할 수 없어 이번 화면에서만 표시돼요.');
    }
  };
  reader.readAsDataURL(file);
});
try {
  const photo = localStorage.getItem(characterKey);
  if (photo) {
    $('characterImage').src = photo;
    $('characterImage').hidden = false;
  }
} catch {
  // The bundled character remains available when browser storage is blocked.
}
$('energy').addEventListener('input', (event) => renderEnergy(Number(event.target.value)));
$('saveEnergy').addEventListener('click', () => saveEnergy(Number($('energy').value)));
$('unknown').addEventListener('click', () => saveEnergy(null));
$('wakeTime').addEventListener('change', (event) => {
  if (!event.target.value) {
    renderHabits();
    return;
  }
  state.wake = event.target.value;
  save();
  renderHabits();
});
for (const name of ['back', 'cardio']) {
  $(name).addEventListener('change', (event) => {
    const today = dayKey();
    state.habits[today] ??= {};
    state.habits[today][name] = event.target.checked;
    save();
  });
}
$('budget').value = state.budget;
$('budget').addEventListener('change', (event) => {
  if (!event.target.validity.valid || !event.target.value) {
    event.target.value = state.budget;
    return;
  }
  state.budget = Number(event.target.value);
  save();
  renderPlanner();
});
$('prev').addEventListener('click', () => goToWeek(shiftDay(selectedWeek, -7)));
$('next').addEventListener('click', () => goToWeek(shiftDay(selectedWeek, 7)));
$('current').addEventListener('click', () => goToWeek(monday(dayKey())));
$('newTask').addEventListener('click', () => openTask(selectedWeek === monday(dayKey()) ? dayKey() : selectedWeek));
$('taskForm').addEventListener('submit', submitTask);
$('cancel').addEventListener('click', () => $('taskDialog').close());
$('deleteTask').addEventListener('click', () => {
  state.tasks = state.tasks.filter((task) => task.id !== editing);
  save();
  $('taskDialog').close();
  renderPlanner();
});
renderDate();
goToWeek(selectedWeek);
renderRoutine();
setInterval(tick, 15_000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) tick();
});
