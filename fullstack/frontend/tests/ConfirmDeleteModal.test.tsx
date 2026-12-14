import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ConfirmDeleteModal from '../src/shared/ConfirmDeleteModal';

describe('ConfirmDeleteModal (Test unitario de componente)', () => {
  it('no renderiza contenido en el DOM cuando isOpen es false', () => {
    render(
      <ConfirmDeleteModal
        isOpen={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        itemName="Aula 101"
      />
    );

    expect(screen.queryByText(/Aula 101/)).not.toBeInTheDocument();
  });

  it('muestra el nombre del elemento y dispara onClose y onConfirm al hacer clic', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmDeleteModal
        isOpen={true}
        onClose={onClose}
        onConfirm={onConfirm}
        itemName="Aula 101"
      />
    );

    expect(screen.getByText('¿Desactivar a Aula 101?')).toBeInTheDocument();
    expect(
      screen.getByText('Esta acción desactivará el registro del sistema. ¿Deseas continuar?')
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Sí, desactivar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
