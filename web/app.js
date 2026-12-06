const $ = (id) => document.getElementById(id);
const storageKey = 'bunny-lab-v1';
const characterKey = 'bunny-lab-character';
const costumePointKey = 'bunny-lab-costume-point';
const minute = 60_000;
const seoulOffset = 9 * 60 * minute;
const dateLabel = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short',
});
const modeLabels = { work: '실험실에서 일하는 중', break: '실험복 차림으로 잠깐 휴식 중', rest: '편한 옷으로 쉬는 중', sleep: '잠옷으로 갈아입고 수면 중' };
const fresh = { projects: [], tasks: [], events: [], energy: {}, habits: {}, budget: 32, wake: '07:00', briefingSeen: null };
const savedState = loadSavedState();
const state = { ...fresh, ...savedState };
let observedDay = dayKey();
let selectedWeek = monday(observedDay);
let editing = null;
let projectTaskDay = null;
let toastTimer;
let costumeMask;
let characterPixels;
let paintedMode;
let photoRequest = 0;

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
  const outfit = mode === 'break' ? 'work' : mode;
  $('scene').dataset.mode = outfit;
  paintCostume(outfit);
  const plainLabels = { work: '실험실에서 일하는 중', break: '잠깐 휴식 중', rest: '쉬는 중', sleep: '수면 중' };
  const hasUnmatchedPhoto = !$('photoCharacter').hidden && !costumeMask;
  $('mode').textContent = event
    ? (hasUnmatchedPhoto ? plainLabels : modeLabels)[mode]
    : hasUnmatchedPhoto ? '출근 준비' : '편한 옷 · 출근 준비';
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

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random();
}

function migrateProjects() {
  for (const task of state.tasks) {
    if (task.projectId) continue;
    const week = monday(task.day);
    const category = task.lab ? 'lab' : 'personal';
    let project = state.projects.find((item) => item.week === week && item.category === category &&
      item.title.toLocaleLowerCase('ko-KR') === task.project.toLocaleLowerCase('ko-KR'));
    if (!project) {
      project = { id: newId(), week, category, title: task.project };
      state.projects.push(project);
    }
    task.projectId = project.id;
    delete task.project;
    delete task.lab;
  }
}

function button(label, handler, className = 'quiet') {
  const element = make('button', label, className);
  element.type = 'button';
  element.addEventListener('click', handler);
  return element;
}

function openProject(day = null) {
  projectTaskDay = day;
  $('projectForm').reset();
  $('projectError').hidden = true;
  $('projectDialog').showModal();
}

function submitProject(event) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const title = fields.get('title').trim().replace(/\s+/g, ' ').normalize();
  const category = fields.get('category');
  const projects = state.projects.filter((project) => project.week === selectedWeek);
  let error = '';
  if (!title) error = '프로젝트 이름을 입력해 주세요.';
  else if (projects.some((project) => project.category === category &&
    project.title.toLocaleLowerCase('ko-KR') === title.toLocaleLowerCase('ko-KR'))) error = '같은 이름의 프로젝트가 이미 있어요.';
  else if (category === 'lab' && projects.filter((project) => project.category === 'lab').length >= 2) {
    error = '한 주에 실험실 프로젝트는 최대 2개예요.';
  }
  if (error) {
    $('projectError').textContent = error;
    $('projectError').hidden = false;
    return;
  }
  const project = { id: newId(), title, category, week: selectedWeek };
  state.projects.push(project);
  $(category === 'lab' ? 'showLab' : 'showPersonal').checked = true;
  save();
  $('projectDialog').close();
  renderPlanner();
  if (projectTaskDay) openTask(projectTaskDay, null, project.id);
}

function deleteProject(project, tasks) {
  if (!window.confirm('‘' + project.title + '’ 프로젝트와 할 일 ' + tasks.length + '개를 삭제할까요?')) return;
  state.projects = state.projects.filter((item) => item.id !== project.id);
  state.tasks = state.tasks.filter((task) => task.projectId !== project.id);
  save();
  renderPlanner();
}

function renderProjects(projects, tasks) {
  const cards = projects.map((project) => {
    const projectTasks = tasks.filter((task) => task.projectId === project.id).sort((a, b) => a.day.localeCompare(b.day));
    const card = make('article', null, 'project-card');
    card.dataset.category = project.category;
    const header = make('div', null, 'project-header');
    const title = make('div');
    title.append(make('strong', project.title), make('p',
      (project.category === 'lab' ? '실험실 프로젝트' : '개인 일정') +
      ' · ' + projectTasks.filter((task) => task.done).length + '/' + projectTasks.length + ' 완료', 'hint'));
    const actions = make('div', null, 'actions');
    actions.append(button('＋ 할 일', () => openTask(defaultTaskDay(), null, project.id)),
      button('프로젝트 삭제', () => deleteProject(project, projectTasks)));
    header.append(title, actions);
    card.append(header);
    for (const task of projectTasks) {
      const row = make('div', null, 'project-task');
      const label = make('label');
      const check = make('input');
      check.type = 'checkbox';
      check.checked = Boolean(task.done);
      check.addEventListener('change', () => {
        task.done = check.checked;
        save();
        renderPlanner();
        document.getElementById(check.id)?.focus();
      });
      check.id = 'done-' + task.id;
      label.append(check, ' ' + task.title);
      row.append(label, make('small', dateLabel.format(midnight(task.day)) + ' · ' + task.minutes + '분'),
        button('수정', () => openTask(task.day, task)),
        button('삭제', () => deleteTask(task.id)));
      card.append(row);
    }
    return card;
  });
  $('projectList').replaceChildren(...(cards.length ? cards : [make('p', '표시할 프로젝트가 없어요.', 'hint')]));
}

function defaultTaskDay() {
  const today = dayKey();
  return monday(today) === selectedWeek ? today : selectedWeek;
}

function plannedMinutes(tasks) {
  return tasks.reduce((total, task) => total + task.minutes, 0);
}

function warnings(tasks) {
  const alerts = [];
  if (plannedMinutes(tasks) > state.budget * 60) alerts.push('주간 예상 일정이 설정한 한도를 넘었어요.');
  const days = [...new Set(tasks.map((task) => task.day))];
  const overloaded = days.filter((day) => plannedMinutes(tasks.filter((task) => task.day === day)) > state.budget * 60 / 5);
  if (overloaded.length) alerts.push(overloaded.sort().map((day) => dateLabel.format(midnight(day))).join(', ') + ' 일정이 하루 권장 한도(주간 한도 ÷ 5)를 넘었어요.');
  return alerts.join(' ');
}

function renderPlanner() {
  const projects = state.projects.filter((project) => project.week === selectedWeek);
  const projectIds = new Set(projects.map((project) => project.id));
  const tasks = state.tasks.filter((task) => projectIds.has(task.projectId));
  const visible = projects.filter((project) => $(project.category === 'lab' ? 'showLab' : 'showPersonal').checked);
  const visibleById = new Map(visible.map((project) => [project.id, project]));
  $('week').textContent = dateLabel.format(midnight(selectedWeek)) + ' – ' + dateLabel.format(midnight(shiftDay(selectedWeek, 6)));
  $('projects').textContent = '실험실 프로젝트 ' + projects.filter((project) => project.category === 'lab').length + ' / 2개';
  $('load').textContent = '예상 일정 ' + duration(plannedMinutes(tasks) * minute) + ' / ' + state.budget + '시간';
  const warning = warnings(tasks);
  $('warning').textContent = warning;
  $('warning').hidden = !warning;
  renderProjects(visible, tasks);
  const columns = [];
  for (let index = 0; index < 7; index++) {
    const day = shiftDay(selectedWeek, index);
    const heading = dateLabel.format(midnight(day));
    const column = make('article', null, 'day' + (day === dayKey() ? ' today' : ''));
    const head = make('div', null, 'day-head');
    const add = button('+', () => openTask(day));
    add.setAttribute('aria-label', heading + ' 할 일 추가');
    head.append(make('strong', heading), add);
    column.append(head);
    for (const task of tasks.filter((item) => item.day === day && visibleById.has(item.projectId))) {
      const entry = button(task.title, () => openTask(day, task), task.done ? 'task done' : 'task');
      entry.append(make('small', visibleById.get(task.projectId).title + ' · ' + task.minutes + '분'));
      column.append(entry);
    }
    columns.push(column);
  }
  $('calendar').replaceChildren(...columns);
}

function openTask(day, task = null, projectId = task?.projectId) {
  const projects = state.projects.filter((project) => project.week === selectedWeek);
  if (!projects.length) {
    openProject(day);
    return;
  }
  editing = task?.id ?? null;
  const form = $('taskForm');
  form.reset();
  const projectSelect = form.elements.namedItem('projectId');
  projectSelect.replaceChildren(...projects.map((project) => {
    const option = make('option', project.title + (project.category === 'lab' ? ' · 실험실' : ' · 개인'));
    option.value = project.id;
    return option;
  }));
  projectSelect.value = projectId ?? projects[0].id;
  const date = form.elements.namedItem('day');
  date.min = selectedWeek;
  date.max = shiftDay(selectedWeek, 6);
  date.value = day;
  form.elements.namedItem('title').value = task?.title ?? '';
  form.elements.namedItem('minutes').value = task?.minutes ?? 30;
  $('taskHeading').textContent = task ? '할 일 수정' : '할 일 추가';
  $('deleteTask').hidden = !task;
  $('taskError').hidden = true;
  $('taskDialog').showModal();
}

function submitTask(event) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const task = {
    id: editing ?? newId(),
    day: fields.get('day'),
    projectId: fields.get('projectId'),
    title: fields.get('title').trim(),
    minutes: Number(fields.get('minutes')),
    done: state.tasks.find((item) => item.id === editing)?.done ?? false,
  };
  const project = state.projects.find((item) => item.id === task.projectId);
  if (!task.title || project?.week !== selectedWeek || monday(task.day) !== selectedWeek) {
    $('taskError').textContent = '할 일과 이번 주 날짜, 프로젝트를 확인해 주세요.';
    $('taskError').hidden = false;
    return;
  }
  state.tasks = [...state.tasks.filter((item) => item.id !== editing), task];
  save();
  $('taskDialog').close();
  renderPlanner();
  notify($('warning').textContent || '주간 계획에 저장했어요.');
}

function deleteTask(id) {
  state.tasks = state.tasks.filter((task) => task.id !== id);
  save();
  if ($('taskDialog').open) $('taskDialog').close();
  renderPlanner();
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
function findCostumeMask({ data, width, height }, point) {
  const size = width * height;
  const marks = new Uint8Array(size);
  const queue = new Uint32Array(size);
  const seed = point ? Math.floor(point.y * height) * width + Math.floor(point.x * width) : -1;
  for (let pixel = 0; pixel < size; pixel++) {
    const offset = pixel * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const alpha = data[offset + 3];
    // Dark outline, skin tones, and nearly neutral colors are barriers.
    const minimumRed = point ? 75 : 90;
    const minimumContrast = point ? 14 : 22;
    if (alpha >= 245 && red >= minimumRed && red - green >= minimumContrast &&
        red - blue >= 8 && red - green >= 2.5 * (green - blue)) marks[pixel] = 1;
  }

  let best = new Uint32Array();
  let bestScore = 0;
  for (let start = point ? seed : 0; start < (point ? seed + 1 : size); start++) {
    if (marks[start] !== 1) continue;
    marks[start] = 2;
    queue[0] = start;
    let count = 1;
    let centerHits = 0;
    for (let head = 0; head < count; head++) {
      const pixel = queue[head];
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      if (x >= width * .25 && x < width * .75 && y >= height * .44 && y < height * .92) centerHits++;
      for (const next of [x > 0 ? pixel - 1 : -1, x + 1 < width ? pixel + 1 : -1, pixel - width, pixel + width]) {
        if (marks[next] !== 1) continue;
        marks[next] = 2;
        queue[count++] = next;
      }
    }
    if (point && count >= 20) return queue.slice(0, count);
    const score = centerHits * centerHits / count;
    if (centerHits >= size * .002 && score > bestScore) {
      best = queue.slice(0, count);
      bestScore = score;
    }
  }
  return best;
}

function drawLabCoat(ctx) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#587875';
  ctx.lineWidth = .014;

  // Lapels meet where the coat fastens.
  ctx.fillStyle = '#dcece7';
  ctx.beginPath();
  ctx.moveTo(.32, .00);
  ctx.lineTo(.38, .22);
  ctx.lineTo(.34, .26);
  ctx.lineTo(.50, .49);
  ctx.lineTo(.66, .26);
  ctx.lineTo(.62, .22);
  ctx.lineTo(.68, .00);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#8eb5ad';
  ctx.beginPath();
  ctx.moveTo(.41, .02);
  ctx.lineTo(.59, .02);
  ctx.lineTo(.50, .38);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(.50, .49);
  ctx.lineTo(.50, 1);
  ctx.stroke();
  ctx.fillStyle = '#4d6c6a';
  for (const y of [.56, .70, .84]) {
    ctx.beginPath();
    ctx.ellipse(.465, y, .012, .018, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#c1e0d8';
  ctx.beginPath();
  ctx.moveTo(.63, .50);
  ctx.lineTo(.77, .50);
  ctx.lineTo(.77, .65);
  ctx.quadraticCurveTo(.70, .73, .63, .65);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawPajamaPattern(ctx) {
  ctx.fillStyle = '#ffe6a5';
  ctx.beginPath();
  ctx.moveTo(.55, .30);
  ctx.bezierCurveTo(.42, .31, .41, .56, .50, .64);
  ctx.bezierCurveTo(.56, .69, .62, .56, .62, .52);
  ctx.bezierCurveTo(.55, .56, .50, .43, .55, .30);
  ctx.fill();

  for (const [x, y, size] of [[.29, .38, .037], [.68, .29, .031], [.74, .59, .049], [.33, .73, .043], [.58, .82, .033]]) {
    ctx.fillStyle = '#fff5da';
    ctx.beginPath();
    for (let vertex = 0; vertex < 10; vertex++) {
      const angle = vertex * Math.PI / 5 - Math.PI / 2;
      const radius = vertex % 2 === 0 ? size : size * .43;
      ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * 1.6);
    }
    ctx.closePath();
    ctx.fill();
  }
}

function paintCostume(mode) {
  const canvas = $('costumePixels');
  canvas.hidden = !costumeMask || mode === 'rest';
  if (canvas.hidden || paintedMode === mode) return;
  const { source, pixels } = costumeMask;
  const context = canvas.getContext('2d');
  const layer = context.createImageData(canvas.width, canvas.height);
  const palette = mode === 'work' ? [250, 247, 239] : [161, 137, 201];
  let left = canvas.width;
  let top = canvas.height;
  let right = 0;
  let bottom = 0;
  for (const pixel of pixels) {
    const x = pixel % canvas.width;
    const y = Math.floor(pixel / canvas.width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
    const offset = pixel * 4;
    const shade = (source[offset] - 205) * .43 + (source[offset + 1] - 65) * .12;
    layer.data[offset] = palette[0] + shade;
    layer.data[offset + 1] = palette[1] + shade;
    layer.data[offset + 2] = palette[2] + shade;
    layer.data[offset + 3] = 255;
  }
  context.putImageData(layer, 0, 0);
  const width = right - left + 1;
  const height = bottom - top + 1;
  context.save();
  context.beginPath();
  context.rect(left, top, width, height);
  context.clip();
  context.translate(left, top);
  context.scale(width, height);
  if (mode === 'work') drawLabCoat(context);
  else drawPajamaPattern(context);
  context.restore();

  // Keep every decorative pixel inside the original garment mask.
  const decorated = context.getImageData(left, top, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sourceAlpha = ((top + y) * canvas.width + left + x) * 4 + 3;
      decorated.data[(y * width + x) * 4 + 3] = layer.data[sourceAlpha];
    }
  }
  context.putImageData(decorated, left, top);
  paintedMode = mode;
}

function useCharacter(picture, point) {
  const canvas = $('costumePixels');
  const scale = Math.min(1, 1200 / Math.max(picture.naturalWidth, picture.naturalHeight));
  canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  characterPixels = context.getImageData(0, 0, canvas.width, canvas.height);
  let pixels = findCostumeMask(characterPixels, point);
  if (point && !pixels.length) pixels = findCostumeMask(characterPixels);
  context.clearRect(0, 0, canvas.width, canvas.height);
  costumeMask = pixels.length ? { source: characterPixels.data, pixels } : null;
  paintedMode = null;
  $('characterImage').src = picture.src;
  $('photoCharacter').hidden = false;
  $('chooseCostume').hidden = false;
  setCostumePicking(false);
  renderRoutine();
}

async function loadCharacter(source, request, point) {
  const picture = new Image();
  picture.src = source;
  await picture.decode();
  if (request === photoRequest) useCharacter(picture, point);
}

function setCostumePicking(active) {
  $('scene').toggleAttribute('data-picking-costume', active);
  $('chooseCostume').setAttribute('aria-pressed', String(active));
}

$('chooseCostume').addEventListener('click', () => {
  const active = !$('scene').hasAttribute('data-picking-costume');
  setCostumePicking(active);
  if (active) notify('사진에서 붉은 옷의 가운데를 눌러 주세요.');
});
$('characterImage').addEventListener('click', (event) => {
  if (!$('scene').hasAttribute('data-picking-costume') || !characterPixels) return;
  const image = event.currentTarget;
  const rect = image.getBoundingClientRect();
  const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const point = {
    x: (event.clientX - rect.left - (rect.width - width) / 2) / width,
    y: (event.clientY - rect.top - (rect.height - height) / 2) / height,
  };
  if (!validCostumePoint(point)) return;
  const pixels = findCostumeMask(characterPixels, point);
  if (!pixels.length) {
    notify('선이나 배경에서 조금 떨어진 붉은 옷 안쪽을 눌러 주세요.');
    return;
  }
  costumeMask = { source: characterPixels.data, pixels };
  paintedMode = null;
  setCostumePicking(false);
  renderRoutine();
  try {
    localStorage.setItem(costumePointKey, JSON.stringify(point));
    notify('옷 영역을 저장했어요. 출근 또는 취침을 누르면 색이 바뀌어요.');
  } catch {
    notify('옷 영역을 지정했어요. 브라우저 저장이 차단돼 이번 화면에서만 유지돼요.');
  }
});

function validCostumePoint(point) {
  return point && [point.x, point.y].every((value) => Number.isFinite(value) && value >= 0 && value < 1);
}

$('chooseCharacter').addEventListener('click', () => $('characterFile').click());
$('characterFile').addEventListener('change', (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const request = ++photoRequest;
  const reader = new FileReader();
  reader.onerror = () => notify('사진을 읽을 수 없어요.');
  reader.onload = async () => {
    try {
      await loadCharacter(reader.result, request);
    } catch {
      notify('사진을 열 수 없어요. JPG, PNG 또는 WebP 파일을 선택해 주세요.');
      return;
    }
    if (request !== photoRequest) return;
    try {
      localStorage.removeItem(costumePointKey);
      localStorage.setItem(characterKey, reader.result);
      notify(costumeMask ? '캐릭터 사진을 바꿨어요.' : '붉은 옷 영역을 찾지 못해 원본 사진을 표시해요.');
    } catch {
      notify('사진을 저장할 수 없어 이번 화면에서만 표시돼요.');
    }
  };
  reader.readAsDataURL(file);
});
try {
  const photo = localStorage.getItem(characterKey);
  let point;
  try {
    point = JSON.parse(localStorage.getItem(costumePointKey));
  } catch {
    // An unreadable selection can be recalculated from the photo.
  }
  if (photo) loadCharacter(photo, photoRequest, validCostumePoint(point) ? point : undefined).catch(() => {});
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
$('newProject').addEventListener('click', () => openProject());
$('projectForm').addEventListener('submit', submitProject);
$('cancelProject').addEventListener('click', () => $('projectDialog').close());
$('showLab').addEventListener('change', renderPlanner);
$('showPersonal').addEventListener('change', renderPlanner);
$('taskForm').addEventListener('submit', submitTask);
$('cancel').addEventListener('click', () => $('taskDialog').close());
$('deleteTask').addEventListener('click', () => deleteTask(editing));
$('resetRecords').addEventListener('click', () => {
  if (!window.confirm('이 브라우저의 업무·휴식·수면·에너지·운동 기록, 주간 계획, 기상 목표와 업무 한도를 초기화할까요? 캐릭터 사진과 옷 영역은 유지돼요. 삭제한 기록은 복구할 수 없어요.')) return;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    notify('브라우저 저장소에 접근할 수 없어 초기화하지 못했어요.');
    return;
  }
  window.location.reload();
});
window.addEventListener('storage', (event) => {
  if (event.key === storageKey && event.newValue === null) window.location.reload();
});
migrateProjects();
renderDate();
goToWeek(selectedWeek);
renderRoutine();
setInterval(tick, 15_000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) tick();
});
