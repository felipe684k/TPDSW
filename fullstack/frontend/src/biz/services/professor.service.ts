import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface Professor {
  id?: number;
  dni: string;
  first_name: string;
  last_name: string;
  phone?: string;
  birth_date?: string;
  email?: string;
  role: 'PROFESSOR';
  active?: boolean;
}

const API_URL = `${API_BASE_URL}/professors`;

export const professorService = {
  getProfessors: async (search?: string, status?: string): Promise<Professor[]> => {
    const url = new URL(API_URL);
    if (search) url.searchParams.append('search', search);
    if (status) url.searchParams.append('status', status);

    return (await apiFetch<Professor[]>(url.toString(), {}, 'Error al obtener los profesores')) || [];
  },

  checkDni: async (dni: string): Promise<Professor | null> => {
    try {
      return await apiFetch<Professor | null>(
        `${API_URL}/check-dni/${encodeURIComponent(dni)}`,
        {},
        'Error al verificar DNI'
      );
    } catch (error) {
      console.error(error);
      return null;
    }
  },

  createProfessor: async (professor: Partial<Professor>): Promise<Professor> => {
    return await apiFetch<Professor>(
      API_URL,
      { method: 'POST', body: JSON.stringify(professor) },
      'Error al registrar el profesor'
    );
  },

  updateProfessor: async (id: number, professor: Partial<Professor>): Promise<Professor> => {
    return await apiFetch<Professor>(
      `${API_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(professor) },
      'Error al actualizar el profesor'
    );
  },

  deleteProfessor: async (id: number): Promise<void> => {
    await apiFetch<null>(
      `${API_URL}/${id}`,
      { method: 'DELETE' },
      'Error al desactivar el profesor'
    );
  }
};
