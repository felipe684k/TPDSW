import type { Request, Response, NextFunction } from 'express';
import { sendSuccess } from '../../utils/response.js';
import { DashboardService } from './dashboard.service.js';

const dashboardService = new DashboardService();

// GET /api/dashboard/summary → contadores principales y últimas 5 inscripciones
export const getDashboardSummary = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const summary = await dashboardService.getSummary();
    sendSuccess(res, summary, 'Resumen del panel obtenido exitosamente');
  } catch (error) {
    next(error);
  }
};
