import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface Classroom {
  id?: number;
  name: string;
  capacity: number;
}

const API_URL = `${API_BASE_URL}/classrooms`;

export const classroomService = {
  getClassrooms: async (): Promise<Classroom[]> => {
    return (await apiFetch<Classroom[]>(API_URL, {}, 'Error al obtener las aulas')) || [];
  },

  createClassroom: async (classroom: Classroom): Promise<Classroom> => {
    return await apiFetch<Classroom>(
      API_URL,
      { method: 'POST', body: JSON.stringify(classroom) },
      'Error al crear el aula'
    );
  },

  updateClassroom: async (id: number, classroom: Classroom): Promise<Classroom> => {
    return await apiFetch<Classroom>(
      `${API_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(classroom) },
      'Error al actualizar el aula'
    );
  },

  deleteClassroom: async (id: number): Promise<void> => {
    await apiFetch<null>(
      `${API_URL}/${id}`,
      { method: 'DELETE' },
      'Error al eliminar el aula'
    );
  }
};
