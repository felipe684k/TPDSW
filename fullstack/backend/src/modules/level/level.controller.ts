import { type Request, type Response, type NextFunction } from 'express';
import { parseId } from '../../errors/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { LevelService } from './level.service.js';

/**
 * CONTROLLER DE NIVELES  (/api/levels)
 *
 * Capa HTTP: cada función recibe el pedido (req), toma los datos que necesita
 * (req.body, req.params, req.query), llama al service y arma la respuesta (res).
 * No tiene reglas de negocio: esas están en el service.
 * Si algo falla, el catch deriva el error al middleware de errores con next(error).
 */
const levelService = new LevelService();

// GET /api/levels → lista los niveles
export const getAllLevels = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const levels = await levelService.findAll();
        sendSuccess(res, levels, 'Niveles obtenidos exitosamente');
    } catch (error) {
        next(error);
    }
};

// GET /api/levels/:id → obtiene un nivel por código
export const getLevelById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = parseId(req.params.id);
        const level = await levelService.findById(id);
        sendSuccess(res, level, 'Nivel obtenido exitosamente');
    } catch (error) {
        next(error);
    }
};

// POST /api/levels → crea un nivel y lo inserta en la cadena (después del anterior y/o antes del siguiente)
export const createLevel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const { name, previous_level_code, next_level_code } = req.body;
        const newLevel = await levelService.create({ name, previous_level_code, next_level_code });
        sendSuccess(res, newLevel, 'Nivel creado exitosamente', 201);
    } catch (error) {
        next(error);
    }
};

// PUT /api/levels/:id → edita el nombre de un nivel (el orden no se edita)
export const updateLevel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = parseId(req.params.id);
        const { name, next_level_code } = req.body;
        const updatedLevel = await levelService.update(id, { name, next_level_code });
        sendSuccess(res, updatedLevel, 'Nivel actualizado exitosamente');
    } catch (error) {
        next(error);
    }
};

// DELETE /api/levels/:id → elimina un nivel (si no tiene cursos ni alumnos asociados)
export const deleteLevel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = parseId(req.params.id);
        await levelService.delete(id);
        sendSuccess(res, null, 'Nivel eliminado exitosamente');
    } catch (error) {
        next(error);
    }
};
