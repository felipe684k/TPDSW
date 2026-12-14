import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from '../src/auth/Login';

describe('Login (Test unitario de componente)', () => {
  it('renderiza el formulario de acceso y las credenciales demo', () => {
    render(<Login onLogin={vi.fn()} />);

    expect(screen.getByText('Portal Educativo')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('ej. admin')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('••••••••')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ingresar al Sistema' })).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('user')).toBeInTheDocument();
  });

  it('muestra error de validación si se envía sin completar el reCAPTCHA', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    render(<Login onLogin={onLogin} />);

    await user.type(screen.getByPlaceholderText('ej. admin'), 'admin');
    await user.type(screen.getByPlaceholderText('••••••••'), '12345');
    await user.click(screen.getByRole('button', { name: 'Ingresar al Sistema' }));

    expect(
      screen.getByText('Por favor completá el captcha "No soy un robot".')
    ).toBeInTheDocument();
    expect(onLogin).not.toHaveBeenCalled();
  });
});
