import { registerSupervisor } from '../../services/auth.service';

const form = document.querySelector<HTMLFormElement>('#sup-register-form');
const message = document.querySelector<HTMLElement>('#sup-auth-message');

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;

  const data = new FormData(form);
  const password = String(data.get('password') || '');
  const confirmPassword = String(data.get('confirmPassword') || '');
  const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]');

  if (password !== confirmPassword) {
    if (message) message.textContent = 'Passwords do not match. Please try again.';
    form.querySelector<HTMLInputElement>('input[name="confirmPassword"]')?.focus();
    return;
  }

  if (message) message.textContent = 'Creating your account...';
  if (submitButton) { submitButton.disabled = true; submitButton.setAttribute('aria-busy', 'true'); }

  try {
    await registerSupervisor({
      name: String(data.get('name') || '').trim(),
      email: String(data.get('email') || '').trim(),
      password,
    });
    if (message) message.textContent = 'Account created. Redirecting to login...';
    window.location.replace('/pages/auth/supervisor-login.html');
  } catch (error) {
    if (message) message.textContent = error instanceof Error ? error.message : 'Unable to create account.';
  } finally {
    if (submitButton) { submitButton.disabled = false; submitButton.removeAttribute('aria-busy'); }
  }
});
