/**
 * UTILIDAD DE TOKENS JWT
 *
 * Centraliza la creación y verificación de tokens de sesión firmados con JWT_SECRET.
 *   - signToken: genera la "pulsera firmada" al iniciar sesión (con id y role).
 *   - verifyToken: comprueba la firma y expiración; si no es válido, lanza AppError 401.
 */
import 'dotenv/config';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { AppError } from '../errors/AppError.js';

export type UserRole = 'ADMIN' | 'STUDENT' | 'PROFESSOR';

export interface AuthTokenPayload {
  id: number;
  role: UserRole;
}

const VALID_ROLES: readonly UserRole[] = ['ADMIN', 'STUDENT', 'PROFESSOR'];

/** Obtiene la clave secreta obligatoria desde .env (nunca usa un valor por defecto). */
function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET no está configurado en las variables de entorno');
  }
  return secret;
}

/** Firma un token JWT con el ID y rol del usuario. */
export function signToken(payload: AuthTokenPayload): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '8h') as NonNullable<SignOptions['expiresIn']>;
  return jwt.sign(
    { id: payload.id, role: payload.role },
    getJwtSecret(),
    { expiresIn }
  );
}

/** Verifica la firma y vigencia del token y devuelve { id, role }. Lanza 401 si falla. */
export function verifyToken(token: string): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (typeof decoded !== 'object' || decoded === null) {
      throw new AppError('Token inválido o expirado', 401);
    }

    const id = Number((decoded as { id?: unknown }).id);
    const role = (decoded as { role?: unknown }).role;

    if (!Number.isInteger(id) || id <= 0 || typeof role !== 'string' || !VALID_ROLES.includes(role as UserRole)) {
      throw new AppError('Token inválido o expirado', 401);
    }

    return { id, role: role as UserRole };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('Token inválido o expirado', 401);
  }
}
