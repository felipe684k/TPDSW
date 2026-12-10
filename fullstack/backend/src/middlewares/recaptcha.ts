import 'dotenv/config';
import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError.js';

interface GoogleRecaptchaResponse {
    success: boolean;
    'error-codes'?: string[];
}

export async function verifyRecaptcha(req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
        const captchaToken = req.body?.captchaToken;
        if (!captchaToken || typeof captchaToken !== 'string') {
            return next(new AppError('Por favor completá el captcha antes de ingresar', 400));
        }

        const secretKey = process.env.RECAPTCHA_SECRET_KEY?.trim();
        if (!secretKey) {
            return next(new AppError('RECAPTCHA_SECRET_KEY no está configurada en el servidor', 500));
        }

        const params = new URLSearchParams({
            secret: secretKey,
            response: captchaToken,
        });

        const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params.toString(),
        });

        const data = (await response.json()) as GoogleRecaptchaResponse;

        if (!data.success) {
            return next(new AppError('Verificación de captcha inválida o expirada. Intentá nuevamente.', 400));
        }

        next();
    } catch (error) {
        next(error);
    }
}