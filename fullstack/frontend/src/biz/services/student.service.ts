import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface Student {
  id?: number;
  dni: string;
  first_name: string;
  last_name: string;
  phone?: string;
  birth_date?: string;
  email?: string;
  username?: string;
  password?: string;
  level_code?: string | number;
  current_level?: string;
  role: 'STUDENT' | 'PROFESSOR' | 'ADMIN';
}

const API_URL = `${API_BASE_URL}/users`;

export const studentService = {
  getStudents: async (): Promise<Student[]> => {
    return (await apiFetch<Student[]>(API_URL, {}, 'Error al obtener los alumnos')) || [];
  },

  getStudentById: async (id: number): Promise<any> => {
    return await apiFetch<any>(`${API_URL}/${id}`, {}, 'Error al obtener el detalle del alumno');
  },

  checkDni: async (dni: string): Promise<any> => {
    try {
      return await apiFetch<any>(
        `${API_URL}/check-dni/${encodeURIComponent(dni)}`,
        {},
        'Error al verificar DNI'
      );
    } catch (error) {
      console.error(error);
      return null;
    }
  },

  createStudent: async (student: Omit<Student, 'role'>): Promise<Student> => {
    return await apiFetch<Student>(
      API_URL,
      { method: 'POST', body: JSON.stringify({ ...student, role: 'STUDENT' }) },
      'Error al registrar el alumno'
    );
  },

  updateStudent: async (id: number, student: Partial<Student>): Promise<Student> => {
    return await apiFetch<Student>(
      `${API_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(student) },
      'Error al actualizar el alumno'
    );
  },

  deleteStudent: async (id: number): Promise<void> => {
    await apiFetch<null>(
      `${API_URL}/${id}`,
      { method: 'DELETE' },
      'Error al desactivar el alumno'
    );
  }
};
