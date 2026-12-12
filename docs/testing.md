# Tests Automatizados y Guía para Defensa Oral

Este documento resume las herramientas utilizadas, los archivos de prueba implementados en backend y frontend, los comandos para ejecutarlos y una guía paso a paso para explicar cada archivo en la defensa oral.

---

## 1. Tecnologías y Herramientas Utilizadas

| Capa | Herramienta | Propósito |
| :--- | :--- | :--- |
| **Backend (Unitario + Integración)** | **Vitest** + **Supertest** | Vitest ejecuta los tests con soporte nativo para TypeScript y módulos ESM (`"type": "module"`). Supertest permite enviar pedidos HTTP reales (`GET`, `POST`) a la instancia de Express (`app`) sin mocks y verificar códigos de estado y respuestas JSON contra MySQL real. |
| **Frontend (Unitario de componente)** | **Vitest** + **React Testing Library** + **jsdom** + **@testing-library/user-event** | Renderiza componentes React aislados en un DOM simulado (`jsdom`), busca elementos como lo haría un usuario (por texto, rol o placeholder) y simula clics o escritura para verificar cómo reaccionan. |
| **Frontend (End-to-End / E2E)** | **Playwright** (Chromium) | Levanta un navegador real (Chromium), inicia automáticamente el backend (`localhost:3000`) y el frontend (`localhost:5173`) y ejecuta un flujo completo de usuario real contra la base de datos MySQL. |

Todas las dependencias están registradas en `devDependencies` de `fullstack/backend/package.json` y `fullstack/frontend/package.json`, por lo que se instalan automáticamente con `npm install`.

---

## 2. Cómo Ejecutar los Tests

> **Requisito previo:** Tener MySQL corriendo en local (`127.0.0.1:3306`) con la base de datos configurada en `fullstack/backend/.env`.

### Backend (5 archivos — 23 tests)
```bash
cd fullstack/backend
npm test
```

### Frontend Unitarios (2 archivos — 4 tests)
```bash
cd fullstack/frontend
npm test
```

### Frontend End-to-End (Playwright)
```bash
cd fullstack/frontend
npm run test:e2e
```
*(Playwright inicia automáticamente el backend y el frontend si no están corriendo, abre Chromium y ejecuta la prueba completa).*

Para ver el reporte HTML generado por Playwright:
```bash
cd fullstack/frontend
npx playwright show-report
```

---

## 3. Detalle de Tests por Integrante (Backend)

Cada uno de los 5 integrantes del grupo cuenta con 1 archivo de test automatizado en `fullstack/backend`:

1. **`src/modules/user/auth.integration.test.ts` — Integración HTTP: Login, JWT y Roles**
   - **Qué hace:** Usa `supertest(app)` para enviar requests HTTP reales a Express + MySQL.
   - **Qué verifica:**
     - `GET /api/health` confirma conexión activa con MySQL (`200`).
     - `POST /api/users/login` rechaza con `400` si falta `captchaToken`.
     - Login real con `admin` / `12345` y `user` / `12345` devuelve `200` y un JWT válido sin exponer `password`.
     - Login con un usuario `PROFESSOR` devuelve `403` (acceso restringido).
     - Protección de rutas: sin token responde `401`, un `STUDENT` en ruta de admin (`/api/classrooms`) recibe `403`, y el `ADMIN` recibe `200`. Un `STUDENT` puede ver su `/api/users/me` y su propio `/api/payments/student/:id` (`200`), pero recibe `403` si intenta ver los datos de otro usuario.

2. **`src/utils/jwt.test.ts` — Unitario: Tokens JWT y Validaciones de Usuario**
   - **Qué hace:** Prueba las funciones reales `signToken` y `verifyToken` (`src/utils/jwt.ts`) junto con `assertValidDniAndEmail` y `normalizeEmail` (`src/modules/user/user.service.ts`).
   - **Qué verifica:** Firma y decodificación correcta de payloads `{ id, role }`, rechazo con `AppError` `401` para tokens alterados, firmados con otra clave o con rol inválido, validación de DNI (7 u 8 dígitos sin puntos) y formato de email.

3. **`src/modules/payment/payment.service.test.ts` — Módulo de Pagos (CUU 4)**
   - **Qué hace:** Prueba las reglas de negocio exportadas de `PaymentService` y consulta el estado de cuenta real en MySQL.
   - **Qué verifica:** Regla de vencimiento el día 10 de cada mes (o día de inscripción si es posterior al 10), reconocimiento de `"Matrícula"` sin distinguir tildes/mayúsculas, coincidencia de meses en español/inglés, cálculo de matrícula y lectura real de `getStudentAccountStatus` en MySQL.

4. **`src/modules/enrollment/enrollment.service.test.ts` — Integración con MySQL: Inscripción y Promoción (CUU 2 y CUU 3)**
   - **Qué hace:** Crea datos aislados reales en MySQL (`beforeAll`), prueba el flujo completo de `EnrollmentService` y borra los registros creados en `afterAll`.
   - **Qué verifica:**
     - Un alumno sin niveles previos solo puede inscribirse a `A1` y es rechazado al intentar anotarse en `A2` (correlatividad).
     - Inscribe al primer alumno en un aula de capacidad `1` y rechaza con `409` al segundo alumno por falta de cupo.
     - Al evaluar con nota `>= 7` (`enrollmentService.update`), promueve automáticamente al alumno a `A1` en `user_level` y lo habilita para inscribirse en `A2`.

5. **`src/modules/section/section.integration.test.ts` — Integración HTTP: Comisiones y Superposición Horaria (CUU 1)**
   - **Qué hace:** Se autentica por HTTP como `ADMIN`, crea recursos temporales en MySQL (`beforeAll`) y prueba `/api/sections` vía Supertest, limpiando todo en `afterAll`.
   - **Qué verifica:**
     - `POST /api/sections` crea una comisión real con aula, docente y horario (`201`).
     - `POST /api/sections` rechaza con `409` si se intenta crear otra comisión en la misma aula y franja horaria superpuesta.
     - `GET /api/sections` devuelve la comisión con `enrolled_count` y `available_spots` calculados.

---

## 4. Detalle de Tests de Frontend (Unitarios + E2E)

### Tests Unitarios de Componentes
- **`fullstack/frontend/src/shared/ConfirmDeleteModal.test.tsx`**:
  - Verifica que el modal no se renderiza cuando `isOpen={false}`, que muestra el nombre del ítem cuando `isOpen={true}` y que dispara los callbacks `onClose` y `onConfirm` al hacer clic en los botones *"Cancelar"* y *"Sí, desactivar"*.
- **`fullstack/frontend/src/auth/Login.test.tsx`**:
  - Verifica que el formulario de acceso renderiza los campos de usuario/contraseña, el botón *"Ingresar al Sistema"* y las credenciales demo, y que muestra el mensaje de error si se intenta enviar sin completar el captcha.

### Test End-to-End (E2E) — `fullstack/frontend/e2e/auth-and-roles.spec.ts`
**Qué explicar en el oral sobre este test:**
1. A diferencia de un test unitario (que prueba un componente aislado en memoria), este test **abre un navegador Chromium real** con **Playwright** contra el frontend Vite y el backend Express conectados a MySQL.
2. Verifica que un usuario sin sesión ve el Login (*"Portal Educativo"*) y no puede ver el panel administrativo.
3. Completa el formulario de login con `admin` / `12345`, interactúa con el `iframe` real del widget Google reCAPTCHA (clave de testing oficial de Google) y envía el formulario.
4. Verifica que ingresa al **Portal Administrativo**, navega a la pestaña **Aulas**, crea un aula real desde el modal y comprueba que aparece en la tabla (persistida en MySQL).
5. Elimina esa aula desde la interfaz para dejar la base limpia.
6. Cierra sesión (`Cerrar Sesion`), inicia sesión como alumno (`user` / `12345`), comprueba que accede al **Portal del Alumno** (*"Mis Cursos Actuales"*) y **no** tiene acceso al **Portal Administrativo**, validando la protección por roles de punta a punta.

---

## 5. Evidencia de Ejecución (Resultados Observados)

### Backend (`npm test` en `fullstack/backend`)
- `src/modules/payment/payment.service.test.ts` — **5 passed**
- `src/modules/user/auth.integration.test.ts` — **7 passed**
- `src/modules/section/section.integration.test.ts` — **3 passed**
- `src/modules/enrollment/enrollment.service.test.ts` — **3 passed**
- `src/utils/jwt.test.ts` — **5 passed**
- **Total:** `Test Files 5 passed (5)` | `Tests 23 passed (23)`

### Frontend Unitarios (`npm test` en `fullstack/frontend`)
- `src/shared/ConfirmDeleteModal.test.tsx` — **2 passed**
- `src/auth/Login.test.tsx` — **2 passed**
- **Total:** `Test Files 2 passed (2)` | `Tests 4 passed (4)`

### Frontend E2E (`npm run test:e2e` en `fullstack/frontend`)
- `e2e/auth-and-roles.spec.ts` (`[chromium]`) — **1 passed** (flujo completo real contra Express + MySQL en 11.5s).
