import { Router } from 'express';
import {
    getAllLevels,
    getLevelById,
    createLevel,
    updateLevel,
    deleteLevel
} from './level.controller.js';

/**
 * ROUTER DE NIVELES  (montado en /api/levels, ver app.ts)
 *
 * Solo conecta cada método HTTP + URL con su función del controller; no tiene lógica.
 * En las rutas con ":id" ese tramo de la URL llega en req.params.id (ej. PUT .../5 → req.params.id = "5").
 */
const router = Router();

router.get('/', getAllLevels);  // listar niveles
router.get('/:id', getLevelById);  // detalle de un nivel
router.post('/', createLevel);  // crear nivel
router.put('/:id', updateLevel);  // editar nivel
router.delete('/:id', deleteLevel);  // eliminar nivel (si no está en uso)

export default router;
