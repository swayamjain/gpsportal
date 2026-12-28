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
const intouchToggleBtn = document.getElementById('intouch-toggle-btn') as HTMLButtonElement;
const intouchForm = document.getElementById('intouch-form') as HTMLFormElement;
const intouchUserInput = document.getElementById('intouch-user') as HTMLInputElement;
const intouchPassInput = document.getElementById('intouch-pass') as HTMLInputElement;

async function refresh() {
  msgBox.style.display = 'none';
  try {
    const [res, itCfg] = await Promise.all([
      sendMessage<{ signedIn: boolean; email: string | null }>({
        type: 'GET_AUTH_STATUS',
      }),
      sendMessage<{ username: string; hasPassword: boolean; isCustom: boolean }>({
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
