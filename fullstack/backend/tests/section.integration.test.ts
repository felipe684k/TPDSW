import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app.js';
import {
  sequelize,
  User,
  Level,
  Course,
  Classroom,
  AcademicYear,
  Section,
  SectionSchedule,
  UserSection,
} from '../src/models/index.js';

/**
 * TEST DE INTEGRACIÓN HTTP (CUU 1): Creación de comisiones y validación de solapamiento horario
 *
 * Ejecuta pedidos HTTP reales contra /api/sections con Supertest y MySQL real.
 * Verifica que:
 *   - Un ADMIN puede crear una comisión con aula, docente y horario.
 *   - El sistema rechaza (409) crear otra comisión en la misma aula y franja horaria superpuesta.
 *   - El listado GET /api/sections devuelve la comisión con sus cupos calculados.
 */
describe('Integración HTTP (CUU 1) - Comisiones y superposición horaria', () => {
  const suffix = Date.now();
  let adminToken = '';
  let professorId = 0;
  let courseId = 0;
  let classroomId = 0;
  let academicYearId = 0;
  const createdSectionIds: number[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();

    // Login real como ADMIN para obtener JWT
    const loginRes = await request(app)
      .post('/api/users/login')
      .send({ username: 'admin', password: '12345', captchaToken: 'test-token' });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.data.token;

    const firstLevel: any = await Level.findOne({ order: [['level_code', 'ASC']] });
    expect(firstLevel).not.toBeNull();

    const pwd = await bcrypt.hash('prof1234', 10);
    const prof: any = await User.create({
      dni: String(75000000 + (suffix % 9000000)),
      first_name: 'Docente',
      last_name: `TestSec_${suffix}`,
      email: `prof_sec_${suffix}@instituto.com`,
      username: `prof_sec_${suffix}`,
      password: pwd,
      role: 'PROFESSOR',
      active: true,
    });
    professorId = Number(prof.id);

    const course: any = await Course.create({
      course_name: `Curso Comisiones ${suffix}`,
      registration_fee: 4000,
      level_code: Number(firstLevel.level_code),
      weekly_hours: 4,
      active: true,
    });
    courseId = Number(course.id_course);

    const classroom: any = await Classroom.create({
      name: `Aula Sec ${suffix}`,
      capacity: 15,
    });
    classroomId = Number(classroom.id);

    const year: any = await AcademicYear.create({
      name: `Ciclo Sec ${suffix}`,
      start_date: '2026-03-01',
      end_date: '2026-12-15',
    });
    academicYearId = Number(year.id_academic_year);
  });

  afterAll(async () => {
    if (createdSectionIds.length > 0) {
      await SectionSchedule.destroy({ where: { id_section: createdSectionIds } });
      await UserSection.destroy({ where: { id_section: createdSectionIds } });
      await Section.destroy({ where: { id_section: createdSectionIds } });
    }
    if (courseId) await Course.destroy({ where: { id_course: courseId } });
    if (classroomId) await Classroom.destroy({ where: { id: classroomId } });
    if (academicYearId) await AcademicYear.destroy({ where: { id_academic_year: academicYearId } });
    if (professorId) await User.destroy({ where: { id: professorId } });
    await sequelize.close();
  });

  it('POST /api/sections crea una comisión real con horario y docente asignados', async () => {
    const res = await request(app)
      .post('/api/sections')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Comisión Mañana ${suffix}`,
        id_course: courseId,
        id_classroom: classroomId,
        id_academic_year: academicYearId,
        id_professor: professorId,
        schedules: [{ day: 'MONDAY', start_time: '09:00', end_time: '11:00' }],
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id_section).toBeTypeOf('number');
    createdSectionIds.push(Number(res.body.data.id_section));
  });

  it('POST /api/sections rechaza con 409 si el aula ya está ocupada en un horario superpuesto', async () => {
    const res = await request(app)
      .post('/api/sections')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Comisión Superpuesta ${suffix}`,
        id_course: courseId,
        id_classroom: classroomId,
        id_academic_year: academicYearId,
        schedules: [{ day: 'MONDAY', start_time: '10:00', end_time: '12:00' }],
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('ocupada');
  });

  it('GET /api/sections lista la comisión creada con sus cupos disponibles calculados', async () => {
    const res = await request(app)
      .get(`/api/sections?id_academic_year=${academicYearId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    const created = res.body.data.find((s: any) => Number(s.id_section) === createdSectionIds[0]);
    expect(created).toBeDefined();
    expect(created.enrolled_count).toBe(0);
    expect(created.available_spots).toBe(15);
  });
});
