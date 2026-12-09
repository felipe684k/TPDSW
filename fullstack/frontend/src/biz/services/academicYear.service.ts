import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface AcademicYear {
  id_academic_year?: number;
  name: string;
  start_date: string;
  end_date: string;
}

const API_URL = `${API_BASE_URL}/academic-years`;

export const academicYearService = {
  getAcademicYears: async (): Promise<AcademicYear[]> => {
    const data = await apiFetch<AcademicYear[]>(API_URL, {}, 'Error al obtener los ciclos lectivos');
    return Array.isArray(data) ? data : [];
  },

  createAcademicYear: async (academicYear: AcademicYear): Promise<AcademicYear> => {
    return await apiFetch<AcademicYear>(
      API_URL,
      { method: 'POST', body: JSON.stringify(academicYear) },
      'Error al crear el ciclo lectivo'
    );
  },

  updateAcademicYear: async (id: number, academicYear: Partial<AcademicYear>): Promise<AcademicYear> => {
    return await apiFetch<AcademicYear>(
      `${API_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(academicYear) },
      'Error al actualizar el ciclo lectivo'
    );
  },

  deleteAcademicYear: async (id: number): Promise<void> => {
    await apiFetch<null>(
      `${API_URL}/${id}`,
      { method: 'DELETE' },
      'Error al eliminar el ciclo lectivo'
    );
  }
};
