import { initializeMockCompanies } from '../../services/company.service';
import { initializeMockAccounts, login } from '../../services/auth.service';

void initializeMockAccounts().catch((error) => console.error('Unable to initialize OJTFlow demo accounts:', error));
void initializeMockCompanies().catch((error) => console.error('Unable to initialize OJTFlow demo companies:', error));

const form = document.querySelector<HTMLFormElement>('#sup-login-form');
const message = document.querySelector<HTMLElement>('#sup-auth-message');
const passwordInput = document.querySelector<HTMLInputElement>('#sup-password');
const togglePassword = document.querySelector<HTMLButtonElement>('[data-js-toggle-password]');
const rememberInput = form?.querySelector<HTMLInputElement>('input[name="remember"]');
const emailInput = form?.querySelector<HTMLInputElement>('input[name="email"]');

// Clear application values on entry and request that browsers do not autofill.
form?.setAttribute('autocomplete', 'off');
if (emailInput) { emailInput.value = ''; emailInput.setAttribute('autocomplete', 'off'); }
emailInput?.setAttribute('autocapitalize', 'none');
emailInput?.setAttribute('spellcheck', 'false');
if (passwordInput) { passwordInput.value = ''; passwordInput.setAttribute('autocomplete', 'new-password'); }

togglePassword?.addEventListener('click', () => {
  if (!passwordInput) return;
  const show = passwordInput.type === 'password';
  passwordInput.type = show ? 'text' : 'password';
  togglePassword.textContent = show ? 'Hide' : 'Show';
  togglePassword.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  togglePassword.setAttribute('aria-pressed', String(show));
});

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;

  const data = new FormData(form);
  const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (message) message.textContent = 'Signing in...';
  if (submitButton) { submitButton.disabled = true; submitButton.setAttribute('aria-busy', 'true'); }

  try {
    await login({
      email: String(data.get('email') || '').trim(),
      password: String(data.get('password') || ''),
      portal: 'supervisor',
      rememberMe: rememberInput?.checked ?? false,
    });
    window.location.replace('/pages/supervisor/dashboard.html');
  } catch (error) {
    if (message) message.textContent = error instanceof Error ? error.message : 'Unable to sign in.';
  } finally {
    if (submitButton) { submitButton.disabled = false; submitButton.removeAttribute('aria-busy'); }
  }
});
