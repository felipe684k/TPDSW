import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface Enrollment {
    id_enrollment: number;
    enrollment_date: string;
    status: string;
    final_grade?: number;
    attendance_percentage?: number;
    id_user: number;
    id_section: number;
    user?: {
        id?: number;
        first_name: string;
        last_name: string;
        dni: string;
        email?: string;
        phone?: string;
        birth_date?: string;
        current_level?: {
            level_code: number;
            name: string;
        } | null;
        levels?: Array<{
            level_code: number;
            name: string;
        }>;
        enrollments?: Array<{
            id_enrollment: number;
            enrollment_date: string;
            status: string;
            final_grade?: number | null;
            attendance_percentage?: number | null;
            id_section: number;
            section?: {
                id_section?: number;
                name: string;
                academic_year?: {
                    id_academic_year?: number;
                    name: string;
                };
                course?: {
                    id_course?: number;
                    course_name?: string;
                    level_code: string | number;
                    level?: {
                        name: string;
                    };
                };
            };
        }>;
    };
    section?: {
        id_section?: number;
        name: string;
        academic_year?: {
            id_academic_year?: number;
            name: string;
        };
        course?: {
            id_course?: number;
            course_name?: string;
            level_code: string;
            level?: {
                name: string;
            };
        };
    };
}

const API_URL = `${API_BASE_URL}/enrollments`;

export const enrollmentService = {
    getEnrollments: async (id_section?: number | string): Promise<Enrollment[]> => {
        const url = (id_section !== undefined && id_section !== '' && id_section !== 'all')
            ? `${API_URL}?id_section=${encodeURIComponent(id_section)}`
            : API_URL;
        return (await apiFetch<Enrollment[]>(url, {}, 'Error al obtener las inscripciones')) || [];
    },

    createEnrollment: async (enrollmentData: any): Promise<Enrollment> => {
        return await apiFetch<Enrollment>(
            API_URL,
            { method: 'POST', body: JSON.stringify(enrollmentData) },
            'Error al crear la inscripción'
        );
    },

    updateEnrollment: async (id: number, enrollmentData: any): Promise<Enrollment> => {
        return await apiFetch<Enrollment>(
            `${API_URL}/${id}`,
            { method: 'PUT', body: JSON.stringify(enrollmentData) },
            'Error al actualizar la inscripción'
        );
    },

    deleteEnrollment: async (id: number): Promise<void> => {
        await apiFetch<null>(
            `${API_URL}/${id}`,
            { method: 'DELETE' },
            'Error al desactivar la inscripción'
        );
    }
};
