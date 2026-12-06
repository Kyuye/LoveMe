(() => {
  const backupLimit = 4 * 1024 * 1024;
  const status = (message) => { $('backupStatus').textContent = message; };
  const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
  const text = (value) => typeof value === 'string' && value.length > 0;
  const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(midnight(value));
  let client;
  let account;
  let busy = false;

  function snapshot() {
    return { version: 1, records: state };
  }

  function validSnapshot(value) {
    if (value?.version !== 1 || !record(value.records)) return false;
    const { projects, tasks, events, energy, habits, budget, wake } = value.records;
    if (!Array.isArray(projects) || !Array.isArray(tasks) || !Array.isArray(events)) return false;
    if (!projects.every((p) => record(p) && text(p.id) && text(p.title) && date(p.week) && ['lab', 'personal'].includes(p.category))) return false;
    const ids = new Set(projects.map((p) => p.id));
    return ids.size === projects.length &&
      tasks.every((t) => record(t) && text(t.id) && text(t.title) && date(t.day) && ids.has(t.projectId) && Number.isFinite(t.minutes) && t.minutes > 0) &&
      events.every((e) => record(e) && ['work', 'break', 'rest', 'sleep'].includes(e.mode) && Number.isFinite(e.time)) &&
      record(energy) && Object.entries(energy).every(([day, e]) => date(day) && record(e) && (e.value === null || Number.isFinite(e.value))) &&
      record(habits) && Object.entries(habits).every(([day, h]) => date(day) && record(h)) &&
      Number.isFinite(budget) && budget > 0 && typeof wake === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(wake);
  }

  function restore(value) {
    if (!validSnapshot(value)) throw new Error('버니랩 백업 파일 형식이 맞지 않아요.');
    if (!window.confirm('이 브라우저의 현재 기록과 주간 계획이 백업으로 교체돼요. 복원할까요?')) return;
    localStorage.setItem(storageKey, JSON.stringify(value.records));
    window.location.reload();
  }

  $('downloadBackup').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(snapshot())], { type: 'application/json' });
    const address = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = address;
    link.download = 'bunnylab-' + dayKey() + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 1000);
    status('백업 파일 다운로드를 요청했어요. 개인 기록이 들어 있으니 직접 보관해 주세요.');
  });

  $('openBackup').addEventListener('click', () => $('backupFile').click());
  $('backupFile').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > backupLimit) {
      status('백업 파일이 4MB를 넘어요.');
      return;
    }
    try {
      restore(JSON.parse(await file.text()));
    } catch {
      status('백업을 불러오지 못했어요. 버니랩에서 저장한 파일인지, 브라우저 저장이 허용됐는지 확인해 주세요.');
    }
  });

  function showAccount(session) {
    account = session?.user;
    $('backupLogin').hidden = Boolean(account);
    $('backupAccount').hidden = !account;
    $('backupIdentity').textContent = account?.email ?? '';
    status(account ? '현재 기록을 계정에 백업하거나 이전 백업을 복원할 수 있어요.' : '이메일로 로그인하면 계정에 기록을 백업할 수 있어요.');
  }

  async function perform(operation, failureMessage) {
    if (busy) return;
    busy = true;
    try {
      await operation();
    } catch {
      status(failureMessage);
    } finally {
      busy = false;
    }
  }

  async function lookup(userId) {
    const { data, error } = await client.from('bunnylab_backups')
      .select('revision,updated_at').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    return data;
  }

  $('backupLogin').addEventListener('submit', (event) => {
    event.preventDefault();
    perform(async () => {
      const redirect = new URL('./', window.location.href);
      const { error } = await client.auth.signInWithOtp({
        email: $('backupEmail').value,
        options: { emailRedirectTo: redirect.href },
      });
      if (error) throw error;
      status('이메일로 로그인 링크를 보냈어요.');
    }, '로그인 링크를 보내지 못했어요. 이메일 주소와 서버 설정을 확인해 주세요.');
  });

  $('saveCloud').addEventListener('click', () => perform(async () => {
    if (!account) return;
    const userId = account.id;
    const previous = await lookup(userId);
    if (account?.id !== userId) return;
    const message = previous ? '이 계정의 기존 백업을 현재 브라우저 기록으로 교체할까요?' : '이 브라우저의 기록과 주간 계획을 로그인한 계정에 백업할까요?';
    if (!window.confirm(message)) return;
    const payload = snapshot();
    if (new Blob([JSON.stringify(payload)]).size > backupLimit) {
      status('기록이 4MB를 넘어 계정에 저장하지 못했어요.');
      return;
    }
    const table = client.from('bunnylab_backups');
    const operation = previous
      ? table.update({ snapshot: payload, revision: previous.revision + 1, updated_at: new Date().toISOString() })
        .eq('user_id', userId).eq('revision', previous.revision)
      : table.insert({ user_id: userId, snapshot: payload });
    const { data, error } = await operation.select('revision');
    if (error || data.length !== 1) throw error ?? new Error('Backup changed');
    status('계정에 백업했어요. 사이트 데이터를 지운 뒤에도 다시 로그인해 복원할 수 있어요.');
  }, '계정에 백업하지 못했어요. 다른 창에서 백업을 변경했거나 서버에 연결할 수 없어요.'));

  $('restoreCloud').addEventListener('click', () => perform(async () => {
    if (!account) return;
    const userId = account.id;
    const { data, error } = await client.from('bunnylab_backups').select('snapshot').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    if (account?.id !== userId) return;
    if (!data) {
      status('이 계정에 저장된 백업이 없어요.');
      return;
    }
    restore(data.snapshot);
  }, '계정에서 복원하지 못했어요. 브라우저 저장 권한과 서버 연결을 확인해 주세요.'));

  $('backupSignOut').addEventListener('click', () => perform(async () => {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }, '로그아웃하지 못했어요. 다시 시도해 주세요.'));

  async function connect() {
    const response = await fetch('cloud-config.json', { cache: 'no-store' });
    if (!response.ok) return;
    const config = await response.json();
    if (!config.url || !config.key?.startsWith('sb_publishable_')) return;
    const url = new URL(config.url);
    if (url.protocol !== 'https:') return;
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'supabase.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    client = window.supabase.createClient(url.origin, config.key, { auth: { flowType: 'pkce' } });
    $('cloudBackup').hidden = false;
    client.auth.onAuthStateChange((_event, session) => showAccount(session));
  }

  connect().catch(() => status('계정 백업에 연결하지 못했어요. 백업 파일은 저장할 수 있어요.'));
})();
