import { Op } from 'sequelize';
import { AppError } from '../../errors/AppError.js';
import { sequelize, Level, Course, UserLevel } from '../../models/index.js';
import { buildLevelPositions } from './level.positions.js';

// Error propio del módulo: hereda de AppError, así el errorHandler responde con su código
export class LevelError extends AppError {
    constructor(message: string, statusCode: number = 400) {
        super(message, statusCode);
        this.name = 'LevelError';
    }
}

/**
 * SERVICE DE NIVELES
 *
 * Capa de lógica de negocio: valida las reglas y usa los modelos para leer y guardar en la base.
 * No usa req ni res: si algo no se puede hacer, lanza un error con su código HTTP.
 *
 * Los niveles (A1 a C2) se crean inicialmente al arrancar el backend (ver app.ts).
 * El orden de progresión lo define la cadena next_level_code (cada nivel apunta al siguiente).
 * Para que la cadena nunca quede rota:
 *   - Al CREAR se elige el nivel anterior y/o el siguiente, y el sistema hace las dos asignaciones
 *     (el nuevo apunta al siguiente y el anterior pasa a apuntar al nuevo) en una transacción.
 *   - Al EDITAR solo se cambia el nombre. Para mover un nivel se elimina y se vuelve a crear.
 *   - Al ELIMINAR, el nivel anterior pasa a apuntar al siguiente del eliminado.
 */
export class LevelService {
    // El nombre es obligatorio, de hasta 100 caracteres, y no se puede repetir
    private async assertNameAvailable(name: any, excludeCode?: number): Promise<string> {
        const cleanName = String(name ?? '').trim();
        if (!cleanName) {
            throw new LevelError('El nombre del nivel es obligatorio', 400);
        }
        if (cleanName.length > 100) {
            throw new LevelError('El nombre del nivel no puede superar los 100 caracteres', 400);
        }

        const where: any = { name: cleanName };
        if (excludeCode !== undefined) {
            where.level_code = { [Op.ne]: excludeCode };
        }

        const duplicate = await Level.findOne({ where });
        if (duplicate) {
            throw new LevelError(`Ya existe un nivel con el nombre "${cleanName}"`, 409);
        }

        return cleanName;
    }

    // Convierte el código de nivel recibido (anterior o siguiente) en número; vacío = null
    private parseOptionalCode(value: any, label: string): number | null {
        if (value === undefined || value === null || value === '') return null;
        const code = Number(value);
        if (!Number.isInteger(code) || code <= 0) {
            throw new LevelError(`El nivel ${label} seleccionado no es válido`, 400);
        }
        return code;
    }

    // ─── CRUD ───

    // Lista los niveles en orden de progresión (siguiendo la cadena), con el nombre de su siguiente
    async findAll() {
        const levels: any[] = await Level.findAll({
            include: [{ model: Level, as: 'NextLevel', attributes: ['level_code', 'name'] }]
        });
        const positions = buildLevelPositions(levels);
        return levels.sort((a, b) =>
            (positions.get(Number(a.level_code)) ?? 0) - (positions.get(Number(b.level_code)) ?? 0)
        );
    }

    async findById(id: number) {
        const level = await Level.findByPk(id, {
            include: [{ model: Level, as: 'NextLevel', attributes: ['level_code', 'name'] }]
        });
        if (!level) {
            throw new LevelError('Nivel no encontrado', 404);
        }
        return level;
    }

    /**
     * Crea un nivel y lo inserta en la cadena según lo elegido:
     *   - anterior + siguiente → entre los dos (tienen que ser consecutivos).
     *   - solo anterior        → después de ese nivel (toma como siguiente al que ese nivel tenía).
     *   - solo siguiente       → antes de ese nivel (si era el primero, el nuevo pasa a ser el primero).
     *   - ninguno              → al final de la cadena.
     * Crear el nivel y reencadenar al anterior se hace en una transacción: o se hacen las dos cosas o ninguna.
     */
    async create(data: {
        name: string;
        previous_level_code?: number | string | null;
        next_level_code?: number | string | null;
    }) {
        const name = await this.assertNameAvailable(data.name);
        const previousCode = this.parseOptionalCode(data.previous_level_code, 'anterior');
        const nextCode = this.parseOptionalCode(data.next_level_code, 'siguiente');

        if (previousCode !== null && previousCode === nextCode) {
            throw new LevelError('El nivel anterior y el siguiente no pueden ser el mismo', 400);
        }

        const t = await sequelize.transaction();
        try {
            const allLevels: any[] = await Level.findAll({ transaction: t });
            const byCode = new Map(allLevels.map((l) => [Number(l.level_code), l]));

            if (previousCode !== null && !byCode.has(previousCode)) {
                throw new LevelError('El nivel anterior seleccionado no existe', 404);
            }
            if (nextCode !== null && !byCode.has(nextCode)) {
                throw new LevelError('El nivel siguiente seleccionado no existe', 404);
            }

            let newNextCode: number | null;           // a qué nivel va a apuntar el nuevo
            let previousToRelink: number | null;      // qué nivel pasa a apuntar al nuevo

            if (previousCode !== null) {
                // Va después del anterior: hereda el siguiente que tenía el anterior
                const previousNext = byCode.get(previousCode).next_level_code
                    ? Number(byCode.get(previousCode).next_level_code)
                    : null;
                if (nextCode !== null && nextCode !== previousNext) {
                    const expected = previousNext ? byCode.get(previousNext)?.name : 'ninguno (es el último)';
                    throw new LevelError(
                        `El nivel anterior y el siguiente tienen que ser consecutivos: después de "${byCode.get(previousCode).name}" viene ${previousNext ? `"${expected}"` : expected}.`,
                        400
                    );
                }
                newNextCode = previousNext;
                previousToRelink = previousCode;
            } else if (nextCode !== null) {
                // Va antes del siguiente: el que hoy apunta al siguiente pasa a apuntar al nuevo
                const currentPrevious = allLevels.find((l) => Number(l.next_level_code) === nextCode);
                newNextCode = nextCode;
                previousToRelink = currentPrevious ? Number(currentPrevious.level_code) : null;
            } else {
                // Sin anterior ni siguiente: va al final, después del último nivel de la cadena
                newNextCode = null;
                if (allLevels.length === 0) {
                    previousToRelink = null;
                } else {
                    const positions = buildLevelPositions(allLevels);
                    const [lastCode] = [...positions.entries()].sort((a, b) => b[1] - a[1])[0]!;
                    previousToRelink = lastCode;
                }
            }

            const created: any = await Level.create({ name, next_level_code: newNextCode }, { transaction: t });

            if (previousToRelink !== null) {
                await Level.update(
                    { next_level_code: created.level_code },
                    { where: { level_code: previousToRelink }, transaction: t }
                );
            }

            await t.commit();
            return await this.findById(Number(created.level_code));
        } catch (error) {
            await t.rollback();
            throw error;
        }
    }

    // Edita solo el nombre. El orden no se edita a mano para que la cadena nunca quede rota.
    async update(id: number, data: { name?: string; next_level_code?: number | string | null }) {
        const level = await Level.findByPk(id);
        if (!level) {
            throw new LevelError('Nivel no encontrado', 404);
        }
        if (data.next_level_code !== undefined) {
            throw new LevelError(
                'El orden de los niveles no se edita: para moverlo, eliminalo y volvé a crearlo en el lugar correcto',
                400
            );
        }

        const updates: any = {};
        if (data.name !== undefined) {
            updates.name = await this.assertNameAvailable(data.name, id);
        }

        await level.update(updates);
        return await this.findById(id);
    }

    // Elimina un nivel si no tiene cursos ni alumnos que lo tengan en su historial, y reencadena la cadena
    async delete(id: number) {
        const level: any = await Level.findByPk(id);
        if (!level) {
            throw new LevelError('Nivel no encontrado', 404);
        }

        const [coursesCount, userLevelsCount] = await Promise.all([
            Course.count({ where: { level_code: id } }),
            UserLevel.count({ where: { level_code: id } })
        ]);

        if (coursesCount > 0) {
            throw new LevelError(
                'No se puede eliminar el nivel porque tiene cursos asociados',
                409
            );
        }

        if (userLevelsCount > 0) {
            throw new LevelError(
                'No se puede eliminar el nivel porque hay alumnos que lo registran en su historial',
                409
            );
        }

        const t = await sequelize.transaction();
        try {
            // Reencadena cualquier nivel que apuntaba al eliminado hacia el siguiente de este
            await Level.update(
                { next_level_code: level.next_level_code ?? null },
                { where: { next_level_code: id }, transaction: t }
            );
            await level.destroy({ transaction: t });
            await t.commit();
            return level;
        } catch (error) {
            await t.rollback();
            throw error;
        }
    }
}
