function sendMessage<T>(payload: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(payload, (resp: { ok: boolean; data?: T; error?: string }) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!resp?.ok) {
        reject(new Error(resp?.error || 'Request failed'));
        return;
      }
      resolve(resp.data as T);
    });
  });
}

const signedOutBox = document.getElementById('signed-out-box') as HTMLDivElement;
const signedInBox = document.getElementById('signed-in-box') as HTMLDivElement;
const signedInEmail = document.getElementById('signed-in-email') as HTMLDivElement;
const msgBox = document.getElementById('msg-box') as HTMLDivElement;
const loginForm = document.getElementById('login-form') as HTMLFormElement;
const emailInput = document.getElementById('email') as HTMLInputElement;
const passInput = document.getElementById('password') as HTMLInputElement;
const signOutBtn = document.getElementById('sign-out-btn') as HTMLButtonElement;

const intouchStatus = document.getElementById('intouch-status') as HTMLDivElement;
const intouchIndexInfo = document.getElementById('intouch-index-info') as HTMLDivElement;
const intouchSyncBtn = document.getElementById('intouch-sync-btn') as HTMLButtonElement;
const intouchToggleBtn = document.getElementById('intouch-toggle-btn') as HTMLButtonElement;
const intouchForm = document.getElementById('intouch-form') as HTMLFormElement;
const intouchUserInput = document.getElementById('intouch-user') as HTMLInputElement;
const intouchPassInput = document.getElementById('intouch-pass') as HTMLInputElement;

function formatDirectoryInfo(
  dir: { entityCount: number; deviceCount: number; updatedAt: number } | null | undefined
): string {
  if (!dir) return 'Local index: not synced yet (auto-warms on Trackolet).';
  const minsAgo = Math.max(0, Math.round((Date.now() - dir.updatedAt) / 60000));
  const ageLabel = minsAgo < 1 ? 'just now' : minsAgo < 60 ? `${minsAgo}m ago` : `${Math.round(minsAgo / 60)}h ago`;
  return `Local index: ${dir.entityCount.toLocaleString()} vehicles · ${dir.deviceCount.toLocaleString()} devices (${ageLabel})`;
}

async function refresh() {
  msgBox.style.display = 'none';
  try {
    const [res, itCfg] = await Promise.all([
      sendMessage<{ signedIn: boolean; email: string | null }>({
        type: 'GET_AUTH_STATUS',
      }),
      sendMessage<{
        username: string;
        hasPassword: boolean;
        isCustom: boolean;
        directory: { entityCount: number; deviceCount: number; updatedAt: number } | null;
      }>({
        type: 'GET_INTOUCH_CONFIG',
      }),
    ]);

    if (res.signedIn) {
      signedOutBox.style.display = 'none';
      signedInBox.style.display = 'flex';
      signedInEmail.textContent = `Connected: ${res.email || 'Operator'}`;
    } else {
      signedOutBox.style.display = 'flex';
      signedInBox.style.display = 'none';
    }

    if (itCfg.hasPassword && itCfg.username) {
      intouchStatus.className = 'status ok';
      intouchStatus.textContent = `Ready (headless): ${itCfg.username}`;
      intouchUserInput.value = itCfg.username;
    } else {
      intouchStatus.className = 'status err';
      intouchStatus.textContent = 'Not configured — click Change to sign in';
    }
    intouchIndexInfo.textContent = formatDirectoryInfo(itCfg.directory);
  } catch (err) {
    msgBox.textContent = err instanceof Error ? err.message : 'Status check failed';
    msgBox.style.display = 'block';
  }
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  msgBox.style.display = 'none';
  try {
    await sendMessage({
      type: 'SIGN_IN',
      email: emailInput.value.trim(),
      password: passInput.value,
    });
    await refresh();
  } catch (err) {
    msgBox.textContent = err instanceof Error ? err.message : 'Sign-in failed';
    msgBox.style.display = 'block';
  }
});

signOutBtn.addEventListener('click', async () => {
  await sendMessage({ type: 'SIGN_OUT' });
  await refresh();
});

intouchSyncBtn.addEventListener('click', async () => {
  intouchSyncBtn.disabled = true;
  intouchIndexInfo.textContent = 'Syncing vehicles & devices from InTouch...';
  try {
    const info = await sendMessage<{ entityCount: number; deviceCount: number; updatedAt: number }>({
      type: 'REFRESH_INTOUCH_INDEX',
    });
    intouchIndexInfo.textContent = formatDirectoryInfo(info);
  } catch (err) {
    intouchIndexInfo.textContent = err instanceof Error ? err.message : 'Index sync failed';
  } finally {
    intouchSyncBtn.disabled = false;
  }
});

intouchToggleBtn.addEventListener('click', () => {
  const open = intouchForm.style.display === 'flex';
  intouchForm.style.display = open ? 'none' : 'flex';
});

intouchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  msgBox.style.display = 'none';
  intouchStatus.className = 'status';
  intouchStatus.textContent = 'Verifying InTouch login...';
  try {
    const verified = await sendMessage<{ username: string; accountId: string }>({
      type: 'SAVE_INTOUCH_CONFIG',
      username: intouchUserInput.value.trim(),
      password: intouchPassInput.value,
    });
    intouchPassInput.value = '';
    intouchForm.style.display = 'none';
    intouchStatus.className = 'status ok';
    intouchStatus.textContent = `Verified: ${verified.username}`;
  } catch (err) {
    intouchStatus.className = 'status err';
    intouchStatus.textContent = err instanceof Error ? err.message : 'InTouch verification failed';
  }
});

void refresh();
