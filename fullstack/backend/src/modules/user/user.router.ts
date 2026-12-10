import { Router } from 'express';
import {
  login,
  getMe,
  getAllUsers,
  checkStudentDni,
  getUserById,
  createUser,
  updateUser,
  deleteUser
} from './user.controller.js';
import { authenticate, requireAdmin } from '../../middlewares/auth.js';
import { verifyRecaptcha } from '../../middlewares/recaptcha.js';

/**
 * ROUTER DE USUARIOS / ALUMNOS  (montado en /api/users, ver app.ts)
 *
 * Solo conecta cada método HTTP + URL con su función del controller; no tiene lógica.
 * En las rutas con ":id" ese tramo de la URL llega en req.params.id (ej. PUT .../5 → req.params.id = "5").
 */
const router = Router();

router.post('/login', verifyRecaptcha, login); // pública (valida captcha antes de loguear)
router.get('/me', authenticate, getMe); // cualquier logueado (SIEMPRE arriba de '/:id')
router.get('/', authenticate, requireAdmin, getAllUsers);
router.get('/check-dni/:dni', authenticate, requireAdmin, checkStudentDni);
router.get('/:id', authenticate, getUserById); // el propio alumno o ADMIN (lo chequea el if del controller)
router.post('/', authenticate, requireAdmin, createUser);
router.put('/:id', authenticate, requireAdmin, updateUser);
router.delete('/:id', authenticate, requireAdmin, deleteUser);

export default router;
