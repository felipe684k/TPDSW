export const SIDEBAR_TABS = {
  DASHBOARD: 'Panel Principal',
  COURSES: 'Cursos',
  LEVELS: 'Niveles',
  SECTIONS: 'Comisiones',
  CLASSROOMS: 'Aulas',
  ACADEMIC_YEARS: 'Ciclos Lectivos',
  ENROLLMENTS: 'Inscripciones',
  STUDENTS: 'Alumnos',
  PROFESSORS: 'Profesores',
} as const;

export type SidebarTab = typeof SIDEBAR_TABS[keyof typeof SIDEBAR_TABS];
