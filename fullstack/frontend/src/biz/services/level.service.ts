import { API_BASE_URL } from '../config';
import { apiFetch } from '../apiClient';

export interface Level {
  level_code?: number;
  name: string;
  next_level_code?: number | null;
  NextLevel?: {
    level_code: number;
    name: string;
  } | null;
}

const API_URL = `${API_BASE_URL}/levels`;

/**
 * Ordena los niveles en orden de progresión (A1 → A2 → ... → C2) siguiendo la cadena next_level_code:
 * empieza por el nivel que no es "siguiente" de ningún otro y avanza de a uno.
 * Los niveles que no forman parte de la cadena se agregan al final.
 */
export function sortLevelsByProgression(levels: Level[]): Level[] {
  const nextCodes = new Set(levels.map(l => l.next_level_code).filter(Boolean));
  let current = levels.find(l => !nextCodes.has(l.level_code)) ?? levels[0];

  const sorted: Level[] = [];
  while (current) {
    sorted.push(current);
    const next = levels.find(l => l.level_code === current?.next_level_code);
    if (!next || sorted.some(l => l.level_code === next.level_code)) break;
    current = next;
  }

  const sortedCodes = new Set(sorted.map(l => l.level_code));
  return [...sorted, ...levels.filter(l => !sortedCodes.has(l.level_code))];
}

export const levelService = {
  getLevels: async (): Promise<Level[]> => {
    return (await apiFetch<Level[]>(API_URL, {}, 'Error al obtener los niveles')) || [];
  },

  // Crea un nivel y lo inserta en la cadena: después de previous_level_code y antes de next_level_code
  createLevel: async (level: { name: string; previous_level_code?: number | null; next_level_code?: number | null }): Promise<Level> => {
    return await apiFetch<Level>(
      API_URL,
      { method: 'POST', body: JSON.stringify(level) },
      'Error al crear el nivel'
    );
  },

  // Solo edita el nombre: el orden de la cadena no se cambia a mano
  updateLevel: async (id: number, level: { name: string }): Promise<Level> => {
    return await apiFetch<Level>(
      `${API_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(level) },
      'Error al actualizar el nivel'
    );
  },

  deleteLevel: async (id: number): Promise<void> => {
    await apiFetch<null>(
      `${API_URL}/${id}`,
      { method: 'DELETE' },
      'Error al eliminar el nivel'
    );
  }
};
