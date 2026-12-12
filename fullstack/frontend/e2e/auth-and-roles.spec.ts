import { test, expect, type Page } from '@playwright/test';

/**
 * Helper E2E: completa el formulario real de Login y resuelve el widget real de Google reCAPTCHA
 * (usando la site key oficial de testing configurada en .env).
 */
async function loginReal(page: Page, username: string, password: string) {
  await page.getByPlaceholder('ej. admin').fill(username);
  await page.getByPlaceholder('••••••••').fill(password);

  // Esperamos que cargue el iframe real de Google reCAPTCHA y tildamos "No soy un robot"
  const recaptchaFrame = page.frameLocator('iframe[title="reCAPTCHA"]');
  const checkbox = recaptchaFrame.getByRole('checkbox', { name: /no soy un robot|not a robot/i });
  await expect(checkbox).toBeVisible({ timeout: 20000 });
  await checkbox.click();
  await expect(checkbox).toHaveAttribute('aria-checked', 'true', { timeout: 15000 });

  await page.getByRole('button', { name: 'Ingresar al Sistema' }).click();
}

test.describe('E2E Real - Autenticación, Roles y CRUD en Frontend + Backend + MySQL', () => {
  test('flujo completo: login ADMIN, crear y eliminar aula real en MySQL, logout y verificación de rol STUDENT', async ({ page }) => {
    const classroomName = `Aula E2E ${Date.now()}`;

    // 1. Usuario no autenticado: debe ver el Login y NO los paneles protegidos
    await page.goto('/');
    await expect(page.getByText('Portal Educativo')).toBeVisible();
    await expect(page.getByText('Portal Administrativo')).not.toBeVisible();

    // 2. Login real como ADMIN contra Express + MySQL
    await loginReal(page, 'admin', '12345');
    await expect(page.getByText('Portal Administrativo')).toBeVisible({ timeout: 15000 });

    // 3. Navegación a Aulas y creación real en MySQL desde la UI
    await page.getByRole('button', { name: 'Aulas' }).click();
    await expect(page.getByText('Aulas y Espacios')).toBeVisible();

    await page.getByRole('button', { name: '+ Registrar Aula' }).click();
    await page.getByPlaceholder('ej. Aula 6').fill(classroomName);
    await page.getByPlaceholder('ej. 30').fill('25');
    await page.getByRole('button', { name: 'Guardar Aula' }).click();

    await expect(page.getByText('Aula creada con éxito')).toBeVisible();
    const createdRow = page.locator('tr', { hasText: classroomName });
    await expect(createdRow).toBeVisible();
    await expect(createdRow).toContainText('25 alumnos');

    // 4. Eliminación desde la UI para dejar la base de datos limpia
    await createdRow.getByRole('button', { name: /Eliminar/i }).click();
    await expect(page.getByText(`¿Eliminar ${classroomName}?`)).toBeVisible();
    await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
    await expect(page.getByText('Aula eliminada exitosamente')).toBeVisible();
    await expect(page.locator('tr', { hasText: classroomName })).toHaveCount(0);

    // 5. Cerrar sesión y validar que el rol STUDENT entra al Portal del Alumno (sin acceso admin)
    await page.getByTitle('Cerrar Sesion').click();
    await expect(page.getByText('Portal Educativo')).toBeVisible();

    await loginReal(page, 'user', '12345');
    await expect(page.getByText('Portal del Alumno')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Mis Cursos Actuales/i)).toBeVisible();
    await expect(page.getByText('Portal Administrativo')).not.toBeVisible();

    // 6. Cerrar sesión de alumno
    await page.getByRole('button', { name: 'Cerrar Sesión' }).click();
    await expect(page.getByText('Portal Educativo')).toBeVisible();
  });
});
