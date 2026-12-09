import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface Course {
  id_course?: number;
  course_name: string;
  registration_fee: number;
  level_code: number;
  weekly_hours?: number | string | null;
  active?: boolean;
  level?: {
    level_code: number;
    name: string;
  };
  tuition_fees?: Array<{
    id_tuition_fee: number;
    monthly_cost: string | number;
    start_date: string;
  }>;
}

const API_URL = `${API_BASE_URL}/courses`;

export const courseService = {
  getCourses: async (level?: number | string): Promise<Course[]> => {
    const url = (level !== undefined && level !== '' && level !== 'all')
      ? `${API_URL}?level=${encodeURIComponent(level)}`
      : API_URL;
    return (await apiFetch<Course[]>(url, {}, 'Error al obtener los cursos')) || [];
  },

  createCourse: async (courseData: any): Promise<Course> => {
    return await apiFetch<Course>(
      API_URL,
      { method: 'POST', body: JSON.stringify(courseData) },
      'Error al crear el curso'
    );
  },

  updateCourse: async (id: number, courseData: any): Promise<Course> => {
    return await apiFetch<Course>(
      `${API_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(courseData) },
      'Error al actualizar el curso'
    );
  },

  deleteCourse: async (id: number): Promise<void> => {
    await apiFetch<null>(
      `${API_URL}/${id}`,
      { method: 'DELETE' },
      'Error al desactivar el curso'
    );
  }
};
