import { Router } from 'express';
import { getAllPayments, getStudentAccountStatus, registerPayment, getDebtors } from './payment.controller.js';
import { authenticate, requireAdmin } from '../../middlewares/auth.js';

/**
 * ROUTER DE PAGOS  (montado en /api/payments, ver app.ts)
 *
 * Solo conecta cada método HTTP + URL con su función del controller; no tiene lógica.
 * En las rutas con ":id" ese tramo de la URL llega en req.params.id (ej. PUT .../5 → req.params.id = "5").
 *
 * Caso de uso 4: registrar pagos de cuotas y reporte de deudores.
 */
const router = Router();

router.get('/', authenticate, requireAdmin, getAllPayments);  // listar todos los pagos (solo ADMIN)
router.get('/debtors', authenticate, requireAdmin, getDebtors);  // reporte de alumnos con deuda (solo ADMIN)
router.get('/student/:id_user', authenticate, getStudentAccountStatus);  // estado de cuenta (ADMIN o el propio alumno)
router.post('/', authenticate, requireAdmin, registerPayment);  // registrar un pago (solo ADMIN)

export default router;
