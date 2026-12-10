import { API_BASE_URL } from '../config';
import { apiFetch, setToken, clearToken } from '../apiClient';

// Datos del usuario que devuelve el backend al iniciar sesión (sin la contraseña)
export interface LoggedUser {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  dni: string;
  email?: string | null;
  role: 'ADMIN' | 'STUDENT';
  [key: string]: any;
}

const API_URL = `${API_BASE_URL}/users`;

export const authService = {
  // 1. Login: manda usuario/clave, guarda el token y devuelve solo el user (Login.tsx no cambia)
  login: async (username: string, password: string, captchaToken: string): Promise<LoggedUser> => {
    const data = await apiFetch<{ user: LoggedUser; token: string }>(
      `${API_URL}/login`,
      {
        method: 'POST',
        body: JSON.stringify({ username, password, captchaToken }),
      },
      'Nombre de usuario o contraseña incorrectos.'
    );
    setToken(data.token);
    return data.user;
  },

  // 2. Me: le pregunta al backend quién es el dueño del token actual (para cuando apretás F5)
  me: async (): Promise<LoggedUser> => {
    return await apiFetch<LoggedUser>(`${API_URL}/me`, {}, 'Sesión inválida');
  },

  // 3. Logout: borra el token guardado
  logout: (): void => {
    clearToken();
  },
};