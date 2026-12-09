import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface RecentEnrollment {
  id_enrollment: number;
  enrollment_date: string;
  status: string;
  user?: {
    id?: number;
    first_name: string;
    last_name: string;
  };
  section?: {
    id_section?: number;
    name: string;
    course?: {
      id_course?: number;
      level?: {
        level_code?: number;
        name: string;
      };
    };
  };
}

export interface DashboardSummary {
  studentsCount: number;
  enrollmentsCount: number;
  sectionsCount: number;
  recentEnrollments: RecentEnrollment[];
}

const API_URL = `${API_BASE_URL}/dashboard`;

export const dashboardService = {
  getSummary: async (): Promise<DashboardSummary> => {
    return await apiFetch<DashboardSummary>(
      `${API_URL}/summary`,
      {},
      'Error al obtener el resumen del panel'
    );
  }
};
