import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { signToken, verifyToken } from '../src/utils/jwt.js';
import { assertValidDniAndEmail, normalizeEmail } from '../src/modules/user/user.service.js';
import { AppError } from '../src/errors/AppError.js';

/**
 * TEST UNITARIO: Utilidad de Tokens JWT y Validaciones de Usuario
 *
 * Verifica la firma/verificación real de tokens JWT con la clave de entorno (.env)
 * y las reglas de validación de DNI y correo electrónico del módulo de usuarios.
 */
describe('Unitario - JWT y validaciones de usuario', () => {
  it('signToken y verifyToken firman y decodifican correctamente un token ADMIN y STUDENT', () => {
    const adminToken = signToken({ id: 1, role: 'ADMIN' });
    const studentToken = signToken({ id: 42, role: 'STUDENT' });

    expect(verifyToken(adminToken)).toEqual({ id: 1, role: 'ADMIN' });
    expect(verifyToken(studentToken)).toEqual({ id: 42, role: 'STUDENT' });
  });

  it('verifyToken rechaza con AppError 401 un token manipulado o firmado con otra clave', () => {
    expect(() => verifyToken('token.falso.invalido')).toThrow(AppError);

    const foreignToken = jwt.sign({ id: 1, role: 'ADMIN' }, 'otra_clave_incorrecta');
    try {
      verifyToken(foreignToken);
      expect.fail('Debía lanzar error por firma inválida');
    } catch (error: any) {
      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(401);
    }
  });

  it('verifyToken rechaza un payload con rol inválido o id no positivo', () => {
    const secret = process.env.JWT_SECRET!;
    const badRoleToken = jwt.sign({ id: 5, role: 'SUPERADMIN' }, secret);
    const badIdToken = jwt.sign({ id: 0, role: 'ADMIN' }, secret);

    expect(() => verifyToken(badRoleToken)).toThrow(AppError);
    expect(() => verifyToken(badIdToken)).toThrow(AppError);
  });

  it('assertValidDniAndEmail acepta DNI de 7 u 8 dígitos y emails válidos, y rechaza formatos inválidos', () => {
    expect(() => assertValidDniAndEmail('40123456', 'alumno@instituto.com')).not.toThrow();
    expect(() => assertValidDniAndEmail('9123456', null)).not.toThrow();

    expect(() => assertValidDniAndEmail('12345', 'alumno@instituto.com')).toThrow('DNI');
    expect(() => assertValidDniAndEmail('40.123.456', 'alumno@instituto.com')).toThrow('DNI');
    expect(() => assertValidDniAndEmail('40123456', 'correo-invalido')).toThrow('email');
  });

  it('normalizeEmail convierte cadenas vacías en null y recorta espacios', () => {
    expect(normalizeEmail('   ')).toBeNull();
    expect(normalizeEmail('')).toBeNull();
    expect(normalizeEmail('  hola@test.com  ')).toBe('hola@test.com');
  });
});
