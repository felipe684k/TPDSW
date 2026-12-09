import { User, Enrollment, Section, Course, Level } from '../../models/index.js';

/**
 * SERVICE DE DASHBOARD
 *
 * Devuelve los contadores principales (usando COUNT(*) en MySQL) y las últimas 5 inscripciones
 * sin descargar las tablas completas de alumnos, comisiones ni inscripciones.
 */
export class DashboardService {
  async getSummary() {
    const [studentsCount, enrollmentsCount, sectionsCount, recentEnrollments] = await Promise.all([
      User.count({ where: { role: 'STUDENT', active: true } }),
      Enrollment.count(),
      Section.count(),
      Enrollment.findAll({
        limit: 5,
        order: [
          ['enrollment_date', 'DESC'],
          ['id_enrollment', 'DESC']
        ],
        include: [
          {
            model: User,
            as: 'user',
            attributes: ['id', 'first_name', 'last_name']
          },
          {
            model: Section,
            as: 'section',
            attributes: ['id_section', 'name'],
            include: [
              {
                model: Course,
                as: 'course',
                attributes: ['id_course'],
                include: [{ model: Level, as: 'level', attributes: ['level_code', 'name'] }]
              }
            ]
          }
        ]
      })
    ]);

    return {
      studentsCount,
      enrollmentsCount,
      sectionsCount,
      recentEnrollments
    };
  }
}
