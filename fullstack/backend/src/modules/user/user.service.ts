import { AppError } from '../../errors/AppError.js';
import { Op } from 'sequelize';
import bcrypt from 'bcryptjs';
import { User } from '../../models/user.js';
import { sequelize, Level, UserLevel, Enrollment, Section, Course, AcademicYear } from '../../models/index.js';
import { getLevelPositions, pickCurrentLevel } from '../level/level.positions.js';
import { ENROLLMENT_STATUS } from '../../constants.js';
import { todayLocalDate } from '../../utils/date.js';
import { signToken } from '../../utils/jwt.js';

/**
 * SERVICE DE USUARIOS / ALUMNOS
 *
 * Capa de lógica de negocio: valida las reglas y usa los modelos para leer y guardar en la base.
 * No usa req ni res: si algo no se puede hacer, lanza un UserError con su código.
 *
 * Maneja el login y el CRUD de alumnos. Algunas funciones (normalizeEmail, assertValidDniAndEmail,
 * assertUniqueUserFields) se exportan porque también las usa el service de docentes:
 * alumnos y docentes están en la misma tabla user.
 *
 * Bajas: son lógicas. Al DNI, email y username se les agrega "_deleted_<fecha>" para liberarlos;
 * si se vuelve a cargar el mismo DNI, se reactiva el registro original (y se conserva su historial).
 */

// Error propio del módulo: hereda de AppError, así el errorHandler responde con su código
export class UserError extends AppError {
  constructor(message: string, statusCode: number = 400) {
    super(message, statusCode);
    this.name = 'UserError';
  }
}

// DTOs: forma de los datos que llegan del front para crear y para editar un alumno
export interface CreateUserDto {
  dni: string;
  first_name: string;
  last_name: string;
  phone?: string;
  birth_date?: string;
  email?: string;
  level_code?: number | string;
}

export interface UpdateUserDto {
  dni?: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  birth_date?: string;
  email?: string;
  username?: string;
  password?: string;
  level_code?: number | string;
}

// ─── HELPERS (también los usa el service de docentes) ───

// Roles que pueden iniciar sesión
export const LOGIN_ROLES = ['ADMIN', 'STUDENT'];

// Un email vacío se guarda como NULL: la columna es UNIQUE y MySQL acepta varios NULL, pero no varios ''
export function normalizeEmail(email: any): string | null {
  const clean = typeof email === 'string' ? email.trim() : '';
  return clean === '' ? null : clean;
}

// Escapa los comodines de SQL LIKE (% _ \) para que el texto ingresado por el usuario se busque literal
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

// Formato de DNI (7 u 8 números, sin puntos) y de email (texto@texto.dominio). Solo valida lo que se envía.
export function assertValidDniAndEmail(dni?: any, email?: string | null) {
  if (dni !== undefined && !/^\d{7,8}$/.test(String(dni))) {
    throw new UserError('El DNI debe tener 7 u 8 números, sin puntos ni espacios', 400);
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new UserError('El email no tiene un formato válido (ej. nombre@email.com)', 400);
  }
}

// Genera un username libre a partir del nombre: "juan", "juan2", "juan3"...
export async function generateUniqueUsername(base: string, excludeId?: number | string): Promise<string> {
  const cleanBase = base.toLowerCase().trim() || 'usuario';
  let candidate = cleanBase;
  let suffix = 2;
  while (true) {
    const where: any = { username: candidate };
    if (excludeId !== undefined) where.id = { [Op.ne]: excludeId };
    const taken = await User.findOne({ where });
    if (!taken) return candidate;
    candidate = `${cleanBase}${suffix++}`;
  }
}

// Verifica que DNI, email y username no estén usados por otro usuario (409 si ya existen).
// excludeId: al editar, se excluye al propio usuario (Op.ne = "distinto de") para que no choque consigo mismo.
export async function assertUniqueUserFields(
  fields: { dni?: string; email?: string | null; username?: string },
  excludeId?: number | string
) {
  const notMe = excludeId !== undefined ? { id: { [Op.ne]: excludeId } } : {};

  if (fields.username) {
    const usernameTaken = await User.findOne({ where: { username: fields.username, ...notMe } });
    if (usernameTaken) throw new UserError('Ya existe un usuario con el nombre de usuario: ' + fields.username, 409);
  }

  if (fields.dni) {
    const dniTaken = await User.findOne({ where: { dni: fields.dni, ...notMe } });
    if (dniTaken) throw new UserError('Ya existe un usuario activo con el DNI: ' + fields.dni, 409);
  }
  if (fields.email) {
    const emailTaken = await User.findOne({ where: { email: fields.email, ...notMe } });
    if (emailTaken) throw new UserError('Ya existe un usuario con el email: ' + fields.email, 409);
  }
}

export class UserService {
  // ─── CONSULTAS ───

  // Listado de alumnos activos, con búsqueda por DNI, nombre o apellido (LIKE = "contiene")
  // y filtro por nivel actual. A cada alumno se le agrega su nivel actual (current_level).
  async findAll(filters: { search?: any; level?: any } = {}) {
    const { search, level } = filters;

    let searchConditions: any = {
      role: 'STUDENT',
      active: true
    };

    if (typeof search === 'string' && search.trim() !== '') {
      const pattern = `%${escapeLike(search.trim())}%`;
      searchConditions = {
        ...searchConditions,
        [Op.or]: [
          { dni: { [Op.like]: pattern } },
          { first_name: { [Op.like]: pattern } },
          { last_name: { [Op.like]: pattern } }
        ]
      };
    }

    // Filtro por nivel ACTUAL (opcional): se valida acá y se aplica después de calcular el nivel de cada alumno
    let levelFilter: number | null = null;
    if (level !== undefined && level !== '' && level !== 'all') {
      levelFilter = Number(level);
      if (!Number.isInteger(levelFilter) || levelFilter <= 0) {
        throw new UserError('El nivel indicado para filtrar no es válido', 400);
      }
    }

    const users = await User.findAll({
      where: searchConditions,
      include: [{
        model: Level,
        as: 'levels',
      }]
    });

    // Nivel actual de cada alumno: el de mayor posición en la cadena de niveles (no el de mayor ID)
    const positions = await getLevelPositions();
    const result = users.map(u => {
      const data = u.toJSON();
      const lastLevel: any = pickCurrentLevel(data.levels, positions);

      return {
        ...data,
        current_level: lastLevel ? lastLevel.name : 'Sin nivel asignado',
        level_code: lastLevel ? String(lastLevel.level_code) : '',
        levels: undefined
      };
    });

    return levelFilter === null ? result : result.filter(u => Number(u.level_code) === levelFilter);
  }

  // Busca un alumno por DNI: primero entre los activos y, si no está, entre los dados de baja.
  // El front lo usa al cargar un alumno nuevo para ofrecer reactivar uno dado de baja.
  async checkStudentDni(dni: any) {
    const cleanDni = typeof dni === 'string' ? dni.trim() : '';
    if (!cleanDni) {
      throw new UserError('DNI es obligatorio', 400);
    }
    assertValidDniAndEmail(cleanDni);

    const positions = await getLevelPositions();

    // 1. Buscar alumno activo
    let student: any = await User.findOne({
      where: { dni: cleanDni, role: 'STUDENT', active: true },
      include: [{ model: Level, as: 'levels' }]
    });

    if (student) {
      const data = student.toJSON();
      const lastLevel: any = pickCurrentLevel(data.levels, positions);
      return {
        ...data,
        level_code: lastLevel ? String(lastLevel.level_code) : '',
        current_level: lastLevel ? lastLevel.name : 'Sin nivel asignado',
      };
    }

    // 2. Buscar alumno dado de baja (su DNI quedó guardado como "<dni>_deleted_<fecha>")
    student = await User.findOne({
      where: {
        dni: { [Op.like]: `${escapeLike(cleanDni)}_deleted_%` },
        role: 'STUDENT',
        active: false
      },
      include: [{ model: Level, as: 'levels' }]
    });

    if (student) {
      const data = student.toJSON();
      const lastLevel: any = pickCurrentLevel(data.levels, positions);
      return {
        ...data,
        level_code: lastLevel ? String(lastLevel.level_code) : '',
        current_level: lastLevel ? lastLevel.name : 'Sin nivel asignado',
      };
    }

    return null;
  }

  // ─── LOGIN ───

  /**
   * Inicio de sesión. Busca un usuario activo por username, DNI o email y compara la contraseña
   * con bcrypt.compare (la guardada está encriptada, por eso no se compara con ===).
   * Solo pueden entrar ADMIN y STUDENT; los docentes reciben un 403.
   * Devuelve los datos del usuario sin la contraseña.
   */
  async login(username?: string, password?: string) {
    if (!username || !password) {
      throw new UserError('Por favor ingresa usuario y contraseña', 400);
    }

    const cleanInput = username.trim();

    // scope('withPassword'): por defecto el modelo nunca trae la contraseña; acá se pide explícitamente
    const foundUser: any = await User.scope('withPassword').findOne({
      where: {
        [Op.or]: [
          { username: cleanInput },
          { dni: cleanInput },
          { email: cleanInput }
        ],
        active: true
      }
    });

    if (!foundUser) {
      throw new UserError('Usuario o contraseña incorrectos', 401);
    }

    const isPasswordValid = await bcrypt.compare(password, foundUser.password).catch(() => false);

    if (!isPasswordValid) {
      throw new UserError('Usuario o contraseña incorrectos', 401);
    }

    // Si el usuario es profesor, bloqueamos el ingreso con mensaje explícito de su rol (recién tras validar contraseña)
    if (foundUser.role === 'PROFESSOR') {
      throw new UserError('No podés ingresar al sistema porque sos profesor. El acceso está habilitado únicamente para Administración y Alumnos.', 403);
    }

    // Solo la secretaría (ADMIN) y los alumnos (STUDENT) tienen acceso al sistema
    if (!LOGIN_ROLES.includes(foundUser.role)) {
      throw new UserError('Tu usuario no tiene acceso al sistema', 403);
    }

    const userData = foundUser.toJSON();
    delete userData.password;

    const token = signToken({
      id: Number(foundUser.id),
      role: foundUser.role,
    });

    return { user: userData, token };
  }

  async getMe(id: number) {
    const foundUser: any = await User.findOne({
      where: { id, active: true }
    });
    if (!foundUser) {
      throw new UserError('Usuario no encontrado o inactivo', 404);
    }
    return foundUser.toJSON();
  }

  // Detalle de un alumno con su historial de niveles y sus cursadas (404 si no existe)
  async findById(id: number | string) {
    const foundUser: any = await User.findOne({
      where: {
        id: id,
        role: 'STUDENT'
      },
      include: [
        { model: Level, as: 'levels' },
        {
          model: Enrollment,
          as: 'enrollments',
          include: [
            {
              model: Section,
              as: 'section',
              include: [
                {
                  model: Course,
                  as: 'course',
                  include: [{ model: Level, as: 'level' }]
                },
                { model: AcademicYear, as: 'academic_year' }
              ]
            }
          ]
        }
      ]
    });

    if (!foundUser) {
      throw new UserError('No se encontró un alumno con ID: ' + id, 404);
    }

    // Nivel actual: el más avanzado del historial según la cadena de niveles (no según el ID)
    const plain = typeof foundUser.toJSON === 'function' ? foundUser.toJSON() : foundUser;
    const currentLevel: any = pickCurrentLevel(plain.levels, await getLevelPositions());
    if (currentLevel) {
      plain.current_level = currentLevel;
      plain.level_code = String(currentLevel.level_code);
    } else {
      plain.current_level = null;
      plain.level_code = '';
    }

    return plain;
  }

  // ─── ALTA, EDICIÓN Y BAJA ───

  /**
   * Sincroniza el nivel actual del alumno en user_level sin destruir su historial previo:
   * - Si level_code no fue enviado (undefined) o coincide con el nivel actual, no altera la tabla.
   * - Si se envía vacío/null ("Sin nivel asignado"), elimina los niveles registrados.
   * - Si se retrocede manualmente de nivel, elimina únicamente los niveles superiores al indicado.
   * - Si se avanza o asigna un nivel que no tenía, lo registra con findOrCreate conservando los anteriores.
   */
  private async syncStudentLevel(
    id_user: number,
    level_code: number | string | null | undefined,
    transaction: any
  ) {
    if (level_code === undefined) return;

    // Posiciones en la cadena: "superior" o "inferior" se decide por la posición, no por el ID
    const positions = await getLevelPositions(transaction);
    const pos = (code: number) => positions.get(code) ?? 0;

    const currentLevels: any[] = await UserLevel.findAll({
      where: { id_user },
      transaction
    });
    const current: any = pickCurrentLevel(
      currentLevels.map((ul: any) => ({ level_code: ul.level_code, UserLevel: { start_date: ul.start_date } })),
      positions
    );
    const currentLevelCode = current ? Number(current.level_code) : null;

    if (level_code === '' || level_code === null) {
      if (currentLevelCode !== null) {
        await UserLevel.destroy({ where: { id_user }, transaction });
      }
      return;
    }

    const targetCode = Number(level_code);
    if (!Number.isInteger(targetCode) || targetCode <= 0) {
      throw new UserError('El nivel indicado no es válido', 400);
    }

    // Si el nivel enviado coincide con el nivel actual del alumno, no se altera el historial ni las fechas
    if (targetCode === currentLevelCode) {
      return;
    }

    // Si se corrige manualmente a un nivel inferior, solo se borran los niveles superiores al elegido
    // (superiores = que están después en la cadena)
    if (currentLevelCode !== null && pos(targetCode) < pos(currentLevelCode)) {
      const higherCodes = currentLevels
        .map((ul: any) => Number(ul.level_code))
        .filter((code) => pos(code) > pos(targetCode));
      if (higherCodes.length > 0) {
        await UserLevel.destroy({
          where: {
            id_user,
            level_code: { [Op.in]: higherCodes }
          },
          transaction
        });
      }
    }

    // Se agrega el nivel si no lo tenía (conservando la fecha original si ya existía en su historial)
    await UserLevel.findOrCreate({
      where: { id_user, level_code: targetCode },
      defaults: { start_date: todayLocalDate() },
      transaction
    });
  }

  /**
   * Crea un alumno. Si ya existía uno dado de baja con ese DNI, lo reactiva con los datos nuevos.
   * La contraseña inicial es su DNI (encriptada con bcrypt) y el username se genera con su nombre.
   * level_code: último nivel aprobado (opcional); si no tiene, empieza en A1.
   */
  async create(data: CreateUserDto) {
    const { dni, first_name, last_name, phone, birth_date, email, level_code } = data;

    if (!dni || !first_name || !last_name) {
      throw new UserError('Faltan campos obligatorios', 400);
    }

    const cleanEmail = normalizeEmail(email);
    assertValidDniAndEmail(dni, cleanEmail);
    const hashedPassword = await bcrypt.hash(dni.toString(), 10);

    const activeExistingUser: any = await User.findOne({ where: { dni } });
    if (activeExistingUser) {
      throw new UserError('Ya existe un usuario activo con el DNI: ' + dni, 409);
    }

    const inactiveUser: any = await User.findOne({
      where: {
        dni: { [Op.like]: `${dni}_deleted_%` },
        role: 'STUDENT',
        active: false
      }
    });

    // El alumno reactivado se excluye para no chocar consigo mismo
    await assertUniqueUserFields({ email: cleanEmail }, inactiveUser?.id);
    const username = await generateUniqueUsername(first_name, inactiveUser?.id);

    // Alumno y nivel se guardan juntos: si falla uno, no se guarda ninguno
    const t = await sequelize.transaction();
    try {
      if (inactiveUser) {
        await inactiveUser.update({
          first_name,
          last_name,
          phone,
          birth_date,
          email: cleanEmail,
          username,
          password: hashedPassword,
          dni,
          active: true
        }, { transaction: t });

        await this.syncStudentLevel(Number(inactiveUser.id), level_code, t);

        await t.commit();
        return { user: inactiveUser, reactivated: true };
      }

      const newUser = await User.create({
        dni,
        first_name,
        last_name,
        phone,
        birth_date,
        email: cleanEmail,
        username,
        password: hashedPassword,
        role: 'STUDENT',
        active: true
      }, { transaction: t });

      if (level_code !== undefined && level_code !== '' && level_code !== null) {
        await this.syncStudentLevel(Number(newUser.dataValues.id), level_code, t);
      }

      await t.commit();
      return { user: newUser, reactivated: false };
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  // Edita un alumno: solo se actualizan los campos que se enviaron. Si se envía level_code y cambió
  // respecto al nivel actual, se sincroniza sin destruir su historial previo.
  async update(id: number | string, data: UpdateUserDto) {
    const { dni, first_name, last_name, phone, birth_date, email, username, password, level_code } = data;

    const existingUser = await User.findOne({ where: { id: id, role: 'STUDENT', active: true } });
    if (!existingUser) {
      throw new UserError('No se encontró un alumno activo con ID ' + id, 404);
    }

    const dataToUpdate: any = {};
    if (dni !== undefined) dataToUpdate.dni = dni;
    if (first_name !== undefined) dataToUpdate.first_name = first_name;
    if (last_name !== undefined) dataToUpdate.last_name = last_name;
    if (phone !== undefined) dataToUpdate.phone = phone;
    if (birth_date !== undefined) dataToUpdate.birth_date = birth_date;
    if (email !== undefined) dataToUpdate.email = normalizeEmail(email);
    if (username !== undefined) dataToUpdate.username = username;
    if (password !== undefined && password.trim() !== '') {
      dataToUpdate.password = await bcrypt.hash(password, 10);
    }

    assertValidDniAndEmail(dataToUpdate.dni, dataToUpdate.email);
    await assertUniqueUserFields(
      { dni: dataToUpdate.dni, email: dataToUpdate.email, username: dataToUpdate.username },
      id
    );

    // Datos y nivel se guardan juntos en una misma transacción
    const t = await sequelize.transaction();
    try {
      await User.update(dataToUpdate, { where: { id: id, role: 'STUDENT', active: true }, transaction: t });
      await this.syncStudentLevel(Number(id), level_code, t);

      await t.commit();
    } catch (error) {
      await t.rollback();
      throw error;
    }

    return await this.findById(id);
  }

  // Baja lógica del alumno: se libera su DNI, email y username con el sufijo "_deleted_<fecha>"
  // y se dan de baja sus inscripciones activas, todo en una transacción
  async delete(id: number | string) {
    const student: any = await User.findOne({ where: { id: id, role: 'STUDENT', active: true } });
    if (!student) {
      throw new UserError('No se encontró un alumno activo con ID ' + id, 404);
    }

    const ts = Date.now();
    // Baja del alumno y de sus inscripciones juntas: si falla una, no se aplica ninguna
    const t = await sequelize.transaction();
    try {
      await User.update(
        {
          active: false,
          email: student.email ? `${student.email}_deleted_${ts}` : null,
          username: `${student.username}_deleted_${ts}`,
          dni: `${student.dni}_deleted_${ts}`
        },
        { where: { id: id, role: 'STUDENT', active: true }, transaction: t }
      );

      // Al dar de baja al alumno, también se dan de baja sus inscripciones vigentes
      await Enrollment.update(
        { status: ENROLLMENT_STATUS.DROPPED },
        { where: { id_user: id, status: { [Op.ne]: ENROLLMENT_STATUS.DROPPED } }, transaction: t }
      );

      await t.commit();
    } catch (error) {
      await t.rollback();
      throw error;
    }

    return true;
  }
}
