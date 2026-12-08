import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError.js';
import { verifyToken, type AuthTokenPayload } from '../utils/jwt.js';
import { User } from '../models/index.js';

// Esto solo le avisa a TypeScript que "req" ahora puede guardar "req.user"
declare global {
    namespace Express {
        interface Request {
            user?: AuthTokenPayload;
        }
    }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
        // 1. Buscamos el header "Authorization: Bearer <token>"
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return next(new AppError('No se proporcionó un token de autenticación', 401));
        }

        // 2. Sacamos los 7 caracteres de "Bearer " para quedarnos solo con el token
        const token = authHeader.slice(7).trim();
        if (!token) {
            return next(new AppError('No se proporcionó un token de autenticación', 401));
        }

        // 3. Verificamos firma y vencimiento (nos devuelve { id, role })
        const payload = verifyToken(token);

        // 4. Chequeamos en MySQL que el usuario siga activo (por si lo dieron de baja)
        const user: any = await User.findOne({
            where: { id: payload.id, active: true },
            attributes: ['id', 'role'],
        });

        if (!user) {
            return next(new AppError('Sesión inválida o usuario inactivo', 401));
        }

        // 5. Guardamos quién es el usuario en req.user y dejamos pasar el pedido
        req.user = { id: Number(user.id), role: user.role };
        next();
    } catch (error) {
        next(error);
    }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
    if (!req.user) {
        return next(new AppError('No autenticado', 401));
    }
    if (req.user.role !== 'ADMIN') {
        return next(new AppError('No tenés permisos para realizar esta acción', 403));
    }
    next();
}