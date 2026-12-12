import { AppError } from '../../errors/AppError.js';
import { Op, type Transaction } from 'sequelize';
import { sequelize } from '../../config/database.js';
import { Enrollment, User, Section, Course, Level, UserLevel, Classroom, AcademicYear, Schedule, CURRENT_LEVEL_ORDER } from '../../models/index.js';
import { ENROLLMENT_STATUS } from '../../constants.js';
import { todayLocalDate, toArgentinaDateString } from '../../utils/date.js';
import { sendEnrollmentConfirmationEmail } from '../../utils/email.js';


/**
 * SERVICE DE INSCRIPCIONES
 *
 * Capa de lógica de negocio: valida las reglas y usa los modelos para leer y guardar en la base.
 * No usa req ni res: si algo no se puede hacer, lanza un EnrollmentError con su código.
 *
 * CASO DE USO 2: inscribir un alumno a una comisión, validando el nivel que le corresponde
 *                (correlatividad) y que haya cupo en el aula.
 * CASO DE USO 3: evaluar la cursada (nota y asistencia) y, si aprueba con 7 o más,
 *                promoverlo automáticamente al nivel del curso.
 * Los dos casos están relacionados: el nivel que agrega el CUU 3 es el que usa el CUU 2
 * para decidir a qué curso se puede inscribir el alumno después.
 */

// Error propio del módulo: hereda de AppError, así el errorHandler responde con su código
export class EnrollmentError extends AppError {
  constructor(message: string, statusCode: number = 400) {
    super(message, statusCode);
    this.name = 'EnrollmentError';
  }
}

export class EnrollmentService {
  // ─── CONSULTAS ───

  // Listado de inscripciones (filtro opcional por comisión). Incluye al alumno con su historial
  // de niveles y cursadas (para el detalle) y la comisión con su curso y ciclo lectivo.
  async findAll(filters: { id_section?: any } = {}) {
    const where: any = {};

    if (filters.id_section !== undefined && filters.id_section !== '' && filters.id_section !== 'all') {
      const sectionId = Number(filters.id_section);
      if (!Number.isInteger(sectionId) || sectionId <= 0) {
        throw new EnrollmentError('La comisión indicada para filtrar no es válida', 400);
      }
      where.id_section = sectionId;
    }

    const enrollments = await Enrollment.findAll({
      where,
      include: [
        {
          model: User,
          as: 'user',
          include: [
            { model: Level, as: 'levels' }
          ]
        },
        {
          model: Section,
          as: 'section',
          include: [
            {
              model: Course,
              as: 'course',
              include: [{ model: Level, as: 'level' }]
            },
            { model: AcademicYear, as: 'academic_year' }
          ]
        }
      ]
    });

    // A cada alumno se le agrega current_level: su nivel actual, que es el más avanzado del
    // historial (level_code DESC), usando fecha como desempate
    return enrollments.map((e: any) => {
      const plain = typeof e.toJSON === 'function' ? e.toJSON() : e;
      if (plain.user && Array.isArray(plain.user.levels) && plain.user.levels.length > 0) {
        const sortedLevels = [...plain.user.levels].sort((a: any, b: any) => {
          const levelDiff = Number(b.level_code) - Number(a.level_code);
          if (levelDiff !== 0) return levelDiff;
          const dateA = a.UserLevel?.start_date ? new Date(a.UserLevel.start_date).getTime() : 0;
          const dateB = b.UserLevel?.start_date ? new Date(b.UserLevel.start_date).getTime() : 0;
          return dateB - dateA;
        });
        plain.user.current_level = sortedLevels[0];
      } else if (plain.user) {
        plain.user.current_level = null;
      }
      return plain;
    });
  }

  // ─── CASO DE USO 2: INSCRIBIR ALUMNO ───

  /**
   * Correlatividad de niveles: calcula a qué nivel puede inscribirse el alumno.
   *   - Sin niveles aprobados → al primero (A1).
   *   - Con nivel X aprobado → solo al siguiente de X (next_level_code).
   *   - Con el último nivel (C2) → a ninguno (allowedLevel = null).
   * Devuelve también el nivel actual, para armar el mensaje de error.
   */
  async getAllowedLevelForStudent(id_user: number, transaction?: Transaction) {
    const txOpt = transaction ? { transaction } : {};
    const allLevels: any[] = await Level.findAll(txOpt);
    if (allLevels.length === 0) return { currentLevel: null, allowedLevel: null };

    // Se trae al alumno con sus niveles ordenados: el primero de la lista es el nivel actual
    const userWithLevels: any = await User.findByPk(id_user, {
      include: [{ model: Level, as: 'levels' }],
      order: CURRENT_LEVEL_ORDER,
      ...txOpt
    });

    const currentLevel = userWithLevels?.levels?.length > 0 ? userWithLevels.levels[0] : null;

    if (!currentLevel) {
      // Sin nivel previo -> le corresponde el primer nivel (el que no es next_level_code de ningún otro)
      const referencedNextCodes = new Set(allLevels.map(l => l.next_level_code).filter(Boolean));
      const initialLevel = allLevels.find(l => !referencedNextCodes.has(l.level_code)) || allLevels[0];
      return { currentLevel: null, allowedLevel: initialLevel };
    }

    // Tiene nivel X -> le corresponde únicamente X.next_level_code
    if (!currentLevel.next_level_code) {
      return { currentLevel, allowedLevel: null };
    }

    const nextLevel = allLevels.find(l => l.level_code === currentLevel.next_level_code) || null;
    return { currentLevel, allowedLevel: nextLevel };
  }

  /**
   * Inscribe un alumno a una comisión. Validaciones, en orden:
   *   1. La comisión y su curso existen (404).
   *   2. El alumno no está ya inscripto en esa comisión (409).
   *   3. Hay cupo: los inscriptos activos no llegan a la capacidad del aula (409).
   *   4. El nivel del curso es el que le corresponde al alumno (correlatividad, 400).
   * La inscripción se crea con estado "Activo". La matrícula queda como deuda en su estado de cuenta.
   */
  async create(data: {
    enrollment_date: any;
    final_grade: any;
    attendance_percentage: any;
    id_user: any;
    id_section: any;
  }) {
    if (!data.id_user || !data.id_section) {
      throw new EnrollmentError('Faltan campos obligatorios', 400);
    }

    // Transacción + bloqueo pesimista sobre la comisión para evitar exceso de cupo e inscripciones duplicadas
    const t = await sequelize.transaction();
    try {
      const section: any = await Section.findByPk(data.id_section, {
        transaction: t,
        lock: t.LOCK.UPDATE
      });

      if (!section) {
        throw new EnrollmentError('La comisión o el curso seleccionado no existe.', 404);
      }

      const [course, classroom]: any = await Promise.all([
        Course.findByPk(section.id_course, {
          include: [{ model: Level, as: 'level' }],
          transaction: t
        }),
        Classroom.findByPk(section.id_classroom, { transaction: t })
      ]);

      if (!course) {
        throw new EnrollmentError('La comisión o el curso seleccionado no existe.', 404);
      }

      if (!course.active) {
        throw new EnrollmentError('No se puede inscribir a una comisión cuyo curso se encuentra inactivo.', 400);
      }

      const student: any = await User.findOne({
        where: { id: data.id_user, role: 'STUDENT', active: true },
        transaction: t
      });
      if (!student) {
        throw new EnrollmentError('El alumno seleccionado no existe o no se encuentra activo.', 404);
      }

      // Un alumno no puede inscribirse dos veces en la misma comisión (salvo que se haya dado de baja)
      const alreadyEnrolled = await Enrollment.findOne({
        where: {
          id_user: data.id_user,
          id_section: data.id_section,
          status: { [Op.ne]: ENROLLMENT_STATUS.DROPPED }
        },
        transaction: t
      });
      if (alreadyEnrolled) {
        throw new EnrollmentError('El alumno ya está inscripto en esta comisión.', 409);
      }

      // Cupo: no puede haber más inscriptos vigentes que la capacidad del aula
      const capacity = Number(classroom?.capacity);
      if (capacity > 0) {
        const enrolledCount = await Enrollment.count({
          where: { id_section: data.id_section, status: { [Op.ne]: ENROLLMENT_STATUS.DROPPED } },
          transaction: t
        });
        if (enrolledCount >= capacity) {
          throw new EnrollmentError(`La comisión no tiene cupo disponible: el aula "${classroom.name}" tiene capacidad para ${capacity} alumnos.`, 409);
        }
      }

      // Correlatividad: el curso tiene que ser del nivel que le corresponde al alumno
      const { currentLevel, allowedLevel } = await this.getAllowedLevelForStudent(Number(data.id_user), t);

      if (!allowedLevel) {
        throw new EnrollmentError(
          `El alumno ya posee el nivel máximo (${currentLevel?.name || 'C2'}) y no tiene un nivel siguiente para cursar.`
        );
      }

      if (Number(course.level_code) !== Number(allowedLevel.level_code)) {
        const currentDesc = currentLevel ? `tiene aprobado ${currentLevel.name}` : 'no tiene nivel previo';
        throw new EnrollmentError(
          `El alumno ${currentDesc}, por lo que solo puede inscribirse a cursos de nivel "${allowedLevel.name}" (el curso "${course.course_name}" es de nivel "${course.level?.name || course.level_code}").`
        );
      }

      const newEnrollment: any = await Enrollment.create({
        enrollment_date: data.enrollment_date || new Date(),
        final_grade: null,
        attendance_percentage: null,
        id_user: data.id_user,
        id_section: data.id_section,
        status: ENROLLMENT_STATUS.ACTIVE
      }, { transaction: t });

      await t.commit();

      // Envío de mail de confirmación al alumno (si tiene email). No bloquea ni revierte la inscripción si falla.
      if (student.email) {
        try {
          const [academicYear, sectionWithSchedules]: any = await Promise.all([
            AcademicYear.findByPk(section.id_academic_year),
            Section.findByPk(section.id_section, {
              include: [{ model: Schedule, as: 'schedules' }]
            })
          ]);

          const enrollDateIso = typeof newEnrollment.enrollment_date === 'string'
            ? newEnrollment.enrollment_date.slice(0, 10)
            : toArgentinaDateString(new Date(newEnrollment.enrollment_date));
          const [y, m, d] = enrollDateIso.split('-');
          const enrollmentDateFormatted = y && m && d ? `${d}/${m}/${y}` : enrollDateIso;

          await sendEnrollmentConfirmationEmail({
            to: student.email,
            studentName: `${student.first_name} ${student.last_name}`.trim(),
            courseName: course.course_name,
            levelName: course.level?.name,
            sectionName: section.name,
            academicYearName: academicYear?.name,
            classroomName: classroom?.name,
            schedules: sectionWithSchedules?.schedules || [],
            enrollmentDate: enrollmentDateFormatted,
          });
        } catch (emailError) {
          console.error('⚠️ Inscripción guardada, pero falló el envío del mail de confirmación:', emailError);
        }
      }

      return newEnrollment;
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  // ─── CASO DE USO 3: EVALUAR CURSADA Y PROMOVER DE NIVEL ───

  /**
   * Guarda nota, asistencia y estado de la inscripción (restringiendo la edición solo a estos campos).
   * Si la nota final es 7 o más, agrega el nivel del curso al historial del alumno.
   * Si una nota previamente >= 7 se rectifica a < 7 (o vacía), revierte el nivel otorgado por esa cursada.
   */
  async update(id: any, data: {
    final_grade?: any;
    attendance_percentage?: any;
    status?: any;
  }) {
    // Nota (0 a 10), asistencia (0 a 100) y estado: se validan antes de abrir la transacción
    const isOutOfRange = (value: any, max: number) =>
      value !== undefined && value !== null && value !== '' &&
      (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > max);
    if (isOutOfRange(data.final_grade, 10)) {
      throw new EnrollmentError('La nota final debe ser un número entre 0 y 10', 400);
    }
    if (isOutOfRange(data.attendance_percentage, 100)) {
      throw new EnrollmentError('El porcentaje de asistencia debe ser un número entre 0 y 100', 400);
    }

    const validStatuses: string[] = Object.values(ENROLLMENT_STATUS);
    if (data.status !== undefined && !validStatuses.includes(String(data.status))) {
      throw new EnrollmentError('El estado de inscripción indicado no es válido', 400);
    }

    // Lectura bloqueada, actualización de nota/estado y sincronización de nivel en una misma transacción
    const t = await sequelize.transaction();
    try {
      const existingEnrollment: any = await Enrollment.findByPk(id, {
        transaction: t,
        lock: t.LOCK.UPDATE
      });
      if (!existingEnrollment) {
        throw new EnrollmentError('Inscripción no encontrada', 404);
      }

      // Nota previa y nota nueva como número (null si está vacía)
      const previousGrade = existingEnrollment.final_grade !== undefined && existingEnrollment.final_grade !== null && existingEnrollment.final_grade !== ''
        ? Number(existingEnrollment.final_grade)
        : null;
      const grade = data.final_grade !== undefined
        ? (data.final_grade !== null && data.final_grade !== '' ? Number(data.final_grade) : null)
        : previousGrade;
      const attendance = data.attendance_percentage !== undefined
        ? (data.attendance_percentage !== null && data.attendance_percentage !== '' ? Number(data.attendance_percentage) : null)
        : existingEnrollment.attendance_percentage;
      const nextStatus = data.status !== undefined ? data.status : existingEnrollment.status;

      const isDroppedNow = nextStatus === ENROLLMENT_STATUS.DROPPED;
      const isReactivating =
        existingEnrollment.status === ENROLLMENT_STATUS.DROPPED &&
        !isDroppedNow;

      // Si se reactiva una inscripción dada de baja, trabamos la comisión y revalidamos alumno, curso, duplicidad y cupo
      const section: any = await Section.findByPk(existingEnrollment.id_section, {
        transaction: t,
        ...(isReactivating ? { lock: t.LOCK.UPDATE } : {})
      });
      const course: any = section ? await Course.findByPk(section.id_course, { transaction: t }) : null;

      if (isReactivating) {
        if (!section) {
          throw new EnrollmentError('La comisión asociada no existe.', 404);
        }

        const [student, classroom]: any = await Promise.all([
          User.findOne({
            where: { id: existingEnrollment.id_user, role: 'STUDENT', active: true },
            transaction: t
          }),
          Classroom.findByPk(section.id_classroom, { transaction: t })
        ]);

        if (!student) {
          throw new EnrollmentError('No se puede reactivar la inscripción porque el alumno no se encuentra activo.', 400);
        }
        if (!course || !course.active) {
          throw new EnrollmentError('No se puede reactivar la inscripción porque el curso se encuentra inactivo.', 400);
        }

        const duplicateActive = await Enrollment.findOne({
          where: {
            id_user: existingEnrollment.id_user,
            id_section: existingEnrollment.id_section,
            id_enrollment: { [Op.ne]: id },
            status: { [Op.ne]: ENROLLMENT_STATUS.DROPPED }
          },
          transaction: t
        });
        if (duplicateActive) {
          throw new EnrollmentError('El alumno ya tiene otra inscripción vigente en esta comisión.', 409);
        }

        const capacity = Number(classroom?.capacity);
        if (capacity > 0) {
          const enrolledCount = await Enrollment.count({
            where: {
              id_section: existingEnrollment.id_section,
              status: { [Op.ne]: ENROLLMENT_STATUS.DROPPED }
            },
            transaction: t
          });
          if (enrolledCount >= capacity) {
            throw new EnrollmentError(
              `No se puede reactivar la inscripción: el aula "${classroom.name}" alcanzó su capacidad máxima de ${capacity} alumnos.`,
              409
            );
          }
        }
      }

      await existingEnrollment.update({
        final_grade: grade,
        attendance_percentage: attendance,
        status: nextStatus,
      }, { transaction: t });

      const courseLevelCode = course?.level_code;
      if (courseLevelCode) {
        const levelNum = Number(courseLevelCode);
        const isApprovedNow = !isDroppedNow && grade !== null && !isNaN(grade) && grade >= 7;

        if (isApprovedNow) {
          // Se agrega el nivel aprobado al historial del alumno sin borrar los anteriores.
          // Si ya lo tenía (por ejemplo, se volvió a cargar la nota), se deja la fecha original.
          await UserLevel.findOrCreate({
            where: { id_user: existingEnrollment.id_user, level_code: levelNum },
            defaults: { start_date: todayLocalDate() },
            transaction: t
          });
        } else if (previousGrade !== null && !isNaN(previousGrade) && previousGrade >= 7) {
          // Si antes tenía nota >= 7 y se rectificó a < 7 (o null o baja), verificamos si tiene otra cursada
          // vigente aprobada de ese mismo nivel; si no tiene ninguna, se revierte el nivel otorgado.
          const otherApprovedSameLevel = await Enrollment.count({
            where: {
              id_user: existingEnrollment.id_user,
              id_enrollment: { [Op.ne]: id },
              status: { [Op.ne]: ENROLLMENT_STATUS.DROPPED },
              final_grade: { [Op.gte]: 7 }
            },
            include: [
              {
                model: Section,
                as: 'section',
                required: true,
                include: [
                  {
                    model: Course,
                    as: 'course',
                    required: true,
                    where: { level_code: levelNum }
                  }
                ]
              }
            ],
            transaction: t
          });

          if (otherApprovedSameLevel === 0) {
            await UserLevel.destroy({
              where: { id_user: existingEnrollment.id_user, level_code: levelNum },
              transaction: t
            });
          }
        }
      }

      await t.commit();
      return existingEnrollment;
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  // ─── BAJA ───

  // Baja de la inscripción: no se borra, se cambia el estado a "Dado de Baja" (se conservan sus pagos)
  async delete(id: any) {
    const existingEnrollment = await Enrollment.findOne({ where: { id_enrollment: id } });
    if (!existingEnrollment) {
      throw new EnrollmentError('Inscripción no encontrada', 404);
    }

    await existingEnrollment.update({ status: ENROLLMENT_STATUS.DROPPED });

    return existingEnrollment;
  }
}
