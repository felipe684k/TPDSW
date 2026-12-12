import { Op } from 'sequelize';
import { AppError } from '../../errors/AppError.js';
import { sequelize, Level, Course, UserLevel } from '../../models/index.js';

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
 * Los niveles (A1 a C2) se crean inicialmente al arrancar el backend (ver app.ts) y pueden
 * gestionarse desde el CRUD manteniendo la cadena de progresión (next_level_code).
 */
export class LevelService {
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

    private async parseNextLevelCode(nextLevelCode: any, selfLevelCode?: number): Promise<number | null> {
        if (nextLevelCode === undefined || nextLevelCode === null || nextLevelCode === '') {
            return null;
        }

        const nextId = Number(nextLevelCode);
        if (!Number.isInteger(nextId) || nextId <= 0) {
            throw new LevelError('El nivel siguiente seleccionado no es válido', 400);
        }

        if (selfLevelCode !== undefined && nextId === selfLevelCode) {
            throw new LevelError('Un nivel no puede apuntar a sí mismo como nivel siguiente', 400);
        }

        const targetLevel = await Level.findByPk(nextId);
        if (!targetLevel) {
            throw new LevelError('El nivel siguiente seleccionado no existe', 404);
        }

        if (selfLevelCode !== undefined) {
            // Recorre la cadena desde nextId para evitar ciclos (ej. A → B → A)
            const allLevels: any[] = await Level.findAll({ attributes: ['level_code', 'next_level_code'] });
            const nextByCode = new Map<number, number | null>(
                allLevels.map((l) => [Number(l.level_code), l.next_level_code ? Number(l.next_level_code) : null])
            );

            const visited = new Set<number>();
            let cursor: number | null = nextId;
            while (cursor !== null) {
                if (cursor === selfLevelCode) {
                    throw new LevelError(
                        'No se puede asignar ese nivel siguiente porque genera un ciclo en la progresión',
                        409
                    );
                }
                if (visited.has(cursor)) break;
                visited.add(cursor);
                cursor = nextByCode.get(cursor) ?? null;
            }
        }

        return nextId;
    }

    // ─── CRUD ───

    async findAll() {
        return await Level.findAll({
            include: [{ model: Level, as: 'NextLevel', attributes: ['level_code', 'name'] }],
            order: [['level_code', 'ASC']]
        });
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

    async create(data: { name: string; next_level_code?: number | string | null }) {
        const name = await this.assertNameAvailable(data.name);
        const next_level_code = await this.parseNextLevelCode(data.next_level_code);

        const created: any = await Level.create({ name, next_level_code });
        return await this.findById(Number(created.level_code));
    }

    async update(id: number, data: { name?: string; next_level_code?: number | string | null }) {
        const level = await Level.findByPk(id);
        if (!level) {
            throw new LevelError('Nivel no encontrado', 404);
        }

        const updates: any = {};
        if (data.name !== undefined) {
            updates.name = await this.assertNameAvailable(data.name, id);
        }
        if (data.next_level_code !== undefined) {
            updates.next_level_code = await this.parseNextLevelCode(data.next_level_code, id);
        }

        await level.update(updates);
        return await this.findById(id);
    }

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