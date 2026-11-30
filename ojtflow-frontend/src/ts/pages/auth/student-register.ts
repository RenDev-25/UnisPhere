import { registerStudent } from '../../services/auth.service';

const registrationForm =
  document.querySelector<HTMLFormElement>('#student-registration-form');

if (registrationForm) {
  const messageElement = document.createElement('p');
  messageElement.className = 'register-message';
  messageElement.setAttribute('role', 'alert');
  messageElement.setAttribute('aria-live', 'polite');
  registrationForm.append(messageElement);

  registrationForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (!registrationForm.reportValidity()) return;

    const formData = new FormData(registrationForm);
    const name = String(formData.get('name') ?? '').trim();
    const email = String(formData.get('email') ?? '').trim();
    const password = String(formData.get('password') ?? '');
    const confirmPassword = String(formData.get('confirmPassword') ?? '');
    const studentNumber = String(formData.get('studentNumber') ?? '').trim();
    const program = String(formData.get('program') ?? '');
    const submitButton = registrationForm.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    );

    messageElement.textContent = '';

    if (password !== confirmPassword) {
      messageElement.textContent = 'Passwords do not match. Please try again.';
      registrationForm.querySelector<HTMLInputElement>(
        '#confirm-password',
      )?.focus();
      return;
    }

    if (
      program !== 'BS Information Technology' &&
      program !== 'BS Computer Science'
    ) {
      messageElement.textContent =
        'Please select BS Information Technology or BS Computer Science.';
      registrationForm.querySelector<HTMLSelectElement>(
        '#student-program',
      )?.focus();
      return;
    }

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.setAttribute('aria-busy', 'true');
    }

    messageElement.textContent = 'Creating your account...';

    try {
      await registerStudent({
        name,
        email,
        password,
        studentNumber,
        program: program as 'BS Information Technology' | 'BS Computer Science',
      });

      messageElement.textContent =
        'Account successfully created. Redirecting to login...';
      registrationForm.reset();
      window.location.replace('/pages/auth/student-login.html');
    } catch (error) {
      messageElement.textContent = error instanceof Error
        ? error.message
        : 'Unable to create your account. Please try again.';
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.removeAttribute('aria-busy');
      }
    }
  });
}
