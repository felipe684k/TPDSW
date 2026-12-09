import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface TuitionFee {
  id_tuition_fee?: number;
  id_course: number;
  start_date: string;
  monthly_cost: number;
  course?: {
    course_name: string;
  };
}

const API_URL = `${API_BASE_URL}/tuition-fees`;

export const tuitionFeeService = {
  getTuitionFees: async (): Promise<TuitionFee[]> => {
    return (await apiFetch<TuitionFee[]>(API_URL, {}, 'Error al obtener las cuotas')) || [];
  },

  createTuitionFee: async (data: Partial<TuitionFee>): Promise<TuitionFee> => {
    return await apiFetch<TuitionFee>(
      API_URL,
      { method: 'POST', body: JSON.stringify(data) },
      'Error al crear la cuota'
    );
  }
};
