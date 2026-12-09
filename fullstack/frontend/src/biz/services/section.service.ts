import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';
import type { Course } from './course.service';
import type { Professor as User } from './professor.service';

const API_URL = `${API_BASE_URL}/sections`;

export interface Schedule {
  id_schedule?: number;
  day: 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY';
  start_time: string;
  end_time: string;
}

export interface Classroom {
  id?: number;
  name: string;
  capacity: number;
}

export interface SectionEnrollment {
  id_enrollment: number;
  enrollment_date: string;
  status: string;
  final_grade?: number | null;
  attendance_percentage?: number | null;
  user?: {
    id: number;
    dni: string;
    first_name: string;
    last_name: string;
    email?: string;
    phone?: string;
  };
}

export interface Section {
  id_section?: number;
  name?: string;
  id_course: number;
  id_classroom: number;
  id_academic_year: number;
  course?: Course;
  classroom?: Classroom;
  academic_year?: any;
  schedules?: Schedule[];
  professors?: User[];
  enrolled_count?: number;
  available_spots?: number;
  enrollments?: SectionEnrollment[];
}

export interface SectionFilters {
  id_academic_year?: number | string;
  level?: number | string;
  id_course?: number | string;
}

export const sectionService = {
  getSections: async (params?: number | SectionFilters): Promise<Section[]> => {
    const query = new URLSearchParams();
    if (typeof params === 'number') {
      query.set('id_academic_year', String(params));
    } else if (params && typeof params === 'object') {
      if (params.id_academic_year !== undefined && params.id_academic_year !== '' && params.id_academic_year !== 'all') {
        query.set('id_academic_year', String(params.id_academic_year));
      }
      if (params.level !== undefined && params.level !== '' && params.level !== 'all') {
        query.set('level', String(params.level));
      }
      if (params.id_course !== undefined && params.id_course !== '' && params.id_course !== 'all') {
        query.set('id_course', String(params.id_course));
      }
    }
    const qs = query.toString();
    const url = qs ? `${API_URL}?${qs}` : API_URL;
    return (await apiFetch<Section[]>(url, {}, 'Error al obtener las comisiones')) || [];
  },

  getSectionById: async (id: number): Promise<Section> => {
    return await apiFetch<Section>(
      `${API_URL}/${id}`,
      {},
      'Error al obtener el detalle de la comisión'
    );
  },

  createSection: async (sectionData: any): Promise<Section> => {
    return await apiFetch<Section>(
      API_URL,
      { method: 'POST', body: JSON.stringify(sectionData) },
      'Error desconocido al crear la comisión'
    );
  },

  updateSection: async (id: number, sectionData: any): Promise<Section> => {
    return await apiFetch<Section>(
      `${API_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(sectionData) },
      'Error desconocido al actualizar la comisión'
    );
  },

  deleteSection: async (id: number): Promise<void> => {
    await apiFetch<null>(
      `${API_URL}/${id}`,
      { method: 'DELETE' },
      'Error al eliminar la comisión'
    );
  }
};
