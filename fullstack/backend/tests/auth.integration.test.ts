import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app.js';
import { sequelize, User } from '../src/models/index.js';

/**
 * TEST DE INTEGRACIÓN HTTP: Autenticación, Roles y Protección de Rutas
 *
 * Usa Supertest para enviar pedidos HTTP reales a la app de Express conectada a MySQL.
 * Verifica:
 *   1. Health check con base de datos activa.
 *   2. Login real con JWT y reCAPTCHA de prueba para ADMIN y STUDENT.
 *   3. Bloqueo explícito (403) para usuarios con rol PROFESSOR.
 *   4. Protección de rutas: 401 sin token, 403 con rol insuficiente, 200 con permisos válidos.
 */
describe('Integración HTTP - Autenticación y control de acceso por roles', () => {
  let adminToken = '';
  let studentToken = '';
  let studentId = 0;
  let adminId = 0;
  let tempProfessorId: number | null = null;
  const tempProfDni = String(Math.floor(80000000 + Math.random() * 9999999));

  beforeAll(async () => {
    await sequelize.authenticate();

    // Creamos un profesor temporal real en MySQL para probar que su login queda bloqueado (403)
    const passwordHash = await bcrypt.hash('prof12345', 10);
    const prof: any = await User.create({
      dni: tempProfDni,
      first_name: 'Docente',
      last_name: 'TestAuth',
      email: `prof_test_${tempProfDni}@instituto.com`,
      username: `prof_${tempProfDni}`,
      password: passwordHash,
      role: 'PROFESSOR',
      active: true,
    });
    tempProfessorId = Number(prof.id);
  });

  afterAll(async () => {
    if (tempProfessorId) {
      await User.destroy({ where: { id: tempProfessorId } });
    }
    await sequelize.close();
  });

  it('GET /api/health responde 200 confirmando conexión real con MySQL', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
  });

  it('POST /api/users/login rechaza con 400 si falta captchaToken', async () => {
    const res = await request(app)
      .post('/api/users/login')
      .send({ username: 'admin', password: '12345' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/users/login autentica al ADMIN real y devuelve JWT válido', async () => {
    const res = await request(app)
      .post('/api/users/login')
      .send({ username: 'admin', password: '12345', captchaToken: 'test-token' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTypeOf('string');
    expect(res.body.data.user.role).toBe('ADMIN');
    expect(res.body.data.user.password).toBeUndefined();

    adminToken = res.body.data.token;
    adminId = Number(res.body.data.user.id);
  });

  it('POST /api/users/login autentica al STUDENT real y devuelve JWT válido', async () => {
    const res = await request(app)
      .post('/api/users/login')
      .send({ username: 'user', password: '12345', captchaToken: 'test-token' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTypeOf('string');
    expect(res.body.data.user.role).toBe('STUDENT');

    studentToken = res.body.data.token;
    studentId = Number(res.body.data.user.id);
  });

  it('POST /api/users/login bloquea con 403 el ingreso a un usuario con rol PROFESSOR', async () => {
    const res = await request(app)
      .post('/api/users/login')
      .send({ username: `prof_${tempProfDni}`, password: 'prof12345', captchaToken: 'test-token' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('Protección de rutas: sin token devuelve 401, alumno en ruta admin devuelve 403 y admin devuelve 200', async () => {
    const noTokenRes = await request(app).get('/api/classrooms');
    expect(noTokenRes.status).toBe(401);

    const studentOnAdminRoute = await request(app)
      .get('/api/classrooms')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentOnAdminRoute.status).toBe(403);

    const adminOnAdminRoute = await request(app)
      .get('/api/classrooms')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminOnAdminRoute.status).toBe(200);
    expect(adminOnAdminRoute.body.success).toBe(true);
  });

  it('Un STUDENT puede consultar su propio /api/users/me y estado de cuenta, pero recibe 403 al consultar otro usuario', async () => {
    const meRes = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(meRes.status).toBe(200);
    expect(Number(meRes.body.data.id)).toBe(studentId);

    const ownPaymentsRes = await request(app)
      .get(`/api/payments/student/${studentId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(ownPaymentsRes.status).toBe(200);

    const otherUserRes = await request(app)
      .get(`/api/users/${adminId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(otherUserRes.status).toBe(403);
  });
});
