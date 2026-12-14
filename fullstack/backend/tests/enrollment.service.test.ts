import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import bcrypt from 'bcryptjs';
import { EnrollmentService, EnrollmentError } from '../src/modules/enrollment/enrollment.service.js';
import {
  sequelize,
  User,
  Level,
  UserLevel,
  Course,
  Classroom,
  AcademicYear,
  Section,
  Enrollment,
} from '../src/models/index.js';

/**
 * TEST DE INTEGRACIÓN CON BASE DE DATOS (CUU 2 y CUU 3):
 * Inscripción con correlatividad de niveles, control de cupo y promoción automática de nivel.
 *
 * Opera íntegramente sobre MySQL real creando registros aislados y limpiándolos en afterAll.
 */
describe('Inscripciones (CUU 2 y CUU 3) - Correlatividad, cupo y promoción real en MySQL', () => {
  const enrollmentService = new EnrollmentService();
  const suffix = Date.now();

  let student1Id = 0;
  let student2Id = 0;
  let levelA1Code = 0;
  let levelA2Code = 0;
  let courseA1Id = 0;
  let courseA2Id = 0;
  let classroomId = 0;
  let academicYearId = 0;
  let sectionA1Id = 0;
  let sectionA2Id = 0;
  const createdEnrollmentIds: number[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();

    // Aseguramos niveles A1 y A2 reales existentes en la tabla level
    const levels: any[] = await Level.findAll({ order: [['level_code', 'ASC']] });
    expect(levels.length).toBeGreaterThanOrEqual(2);
    levelA1Code = Number(levels[0].level_code);
    levelA2Code = Number(levels[0].next_level_code || levels[1].level_code);

    const pwd = await bcrypt.hash('test1234', 10);
    const s1: any = await User.create({
      dni: String(70000000 + (suffix % 9000000)),
      first_name: 'Test',
      last_name: `AlumnoUno_${suffix}`,
      email: `test_enroll_1_${suffix}@instituto.com`,
      username: `test_enroll_1_${suffix}`,
      password: pwd,
      role: 'STUDENT',
      active: true,
    });
    student1Id = Number(s1.id);

    const s2: any = await User.create({
      dni: String(71000000 + (suffix % 9000000)),
      first_name: 'Test',
      last_name: `AlumnoDos_${suffix}`,
      email: `test_enroll_2_${suffix}@instituto.com`,
      username: `test_enroll_2_${suffix}`,
      password: pwd,
      role: 'STUDENT',
      active: true,
    });
    student2Id = Number(s2.id);

    const c1: any = await Course.create({
      course_name: `Curso Test A1 ${suffix}`,
      registration_fee: 5000,
      level_code: levelA1Code,
      weekly_hours: 4,
      active: true,
    });
    courseA1Id = Number(c1.id_course);

    const c2: any = await Course.create({
      course_name: `Curso Test A2 ${suffix}`,
      registration_fee: 6000,
      level_code: levelA2Code,
      weekly_hours: 4,
      active: true,
    });
    courseA2Id = Number(c2.id_course);

    // Aula con capacidad = 1 para validar el límite exacto de cupo
    const classroom: any = await Classroom.create({
      name: `Aula Cupo1 ${suffix}`,
      capacity: 1,
    });
    classroomId = Number(classroom.id);

    const year: any = await AcademicYear.create({
      name: `Ciclo Test ${suffix}`,
      start_date: '2026-03-01',
      end_date: '2026-12-15',
    });
    academicYearId = Number(year.id_academic_year);

    const sec1: any = await Section.create({
      name: `Com A1 ${suffix}`,
      id_course: courseA1Id,
      id_classroom: classroomId,
      id_academic_year: academicYearId,
    });
    sectionA1Id = Number(sec1.id_section);

    const sec2: any = await Section.create({
      name: `Com A2 ${suffix}`,
      id_course: courseA2Id,
      id_classroom: classroomId,
      id_academic_year: academicYearId,
    });
    sectionA2Id = Number(sec2.id_section);
  });

  afterAll(async () => {
    if (createdEnrollmentIds.length > 0) {
      await Enrollment.destroy({ where: { id_enrollment: createdEnrollmentIds } });
    }
    if (student1Id || student2Id) {
      await UserLevel.destroy({ where: { id_user: [student1Id, student2Id].filter(Boolean) } });
    }
    if (sectionA1Id || sectionA2Id) {
      await Section.destroy({ where: { id_section: [sectionA1Id, sectionA2Id].filter(Boolean) } });
    }
    if (courseA1Id || courseA2Id) {
      await Course.destroy({ where: { id_course: [courseA1Id, courseA2Id].filter(Boolean) } });
    }
    if (classroomId) await Classroom.destroy({ where: { id: classroomId } });
    if (academicYearId) await AcademicYear.destroy({ where: { id_academic_year: academicYearId } });
    if (student1Id || student2Id) {
      await User.destroy({ where: { id: [student1Id, student2Id].filter(Boolean) } });
    }
    await sequelize.close();
  });

  it('Un alumno sin niveles previos solo puede inscribirse a A1 y es rechazado en A2 por correlatividad', async () => {
    const { currentLevel, allowedLevel } = await enrollmentService.getAllowedLevelForStudent(student1Id);
    expect(currentLevel).toBeNull();
    expect(Number(allowedLevel.level_code)).toBe(levelA1Code);

    await expect(
      enrollmentService.create({
        enrollment_date: '2026-03-10',
        final_grade: null,
        attendance_percentage: null,
        id_user: student1Id,
        id_section: sectionA2Id,
      })
    ).rejects.toThrow(EnrollmentError);
  });

  it('Inscribe al alumno 1 en A1 y bloquea al alumno 2 con 409 cuando el aula se queda sin cupo', async () => {
    const created: any = await enrollmentService.create({
      enrollment_date: '2026-03-10',
      final_grade: null,
      attendance_percentage: null,
      id_user: student1Id,
      id_section: sectionA1Id,
    });
    createdEnrollmentIds.push(Number(created.id_enrollment));
    expect(created.status).toBe('Activo');

    try {
      await enrollmentService.create({
        enrollment_date: '2026-03-10',
        final_grade: null,
        attendance_percentage: null,
        id_user: student2Id,
        id_section: sectionA1Id,
      });
      expect.fail('Debía rechazar por falta de cupo');
    } catch (error: any) {
      expect(error).toBeInstanceOf(EnrollmentError);
      expect(error.statusCode).toBe(409);
    }
  });

  it('CUU 3: al evaluar con nota >= 7, promueve automáticamente de nivel y habilita inscribirse a A2', async () => {
    const enrollmentId = createdEnrollmentIds[0]!;
    await enrollmentService.update(enrollmentId, {
      final_grade: 8,
      attendance_percentage: 90,
      status: 'Activo',
    });

    const { currentLevel, allowedLevel } = await enrollmentService.getAllowedLevelForStudent(student1Id);
    expect(Number(currentLevel.level_code)).toBe(levelA1Code);
    expect(Number(allowedLevel.level_code)).toBe(levelA2Code);

    const enrolledA2: any = await enrollmentService.create({
      enrollment_date: '2026-03-15',
      final_grade: null,
      attendance_percentage: null,
      id_user: student1Id,
      id_section: sectionA2Id,
    });
    createdEnrollmentIds.push(Number(enrolledA2.id_enrollment));
    expect(Number(enrolledA2.id_section)).toBe(sectionA2Id);
  });
});
