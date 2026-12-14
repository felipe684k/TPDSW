import { describe, it, expect, afterAll } from 'vitest';
import {
  ALL_MONTHS,
  getInstallmentDueDate,
  getRegistrationFee,
  isRegistrationInstallment,
  matchesMonth,
  PaymentService,
} from '../src/modules/payment/payment.service.js';
import { sequelize, User } from '../src/models/index.js';

/**
 * TEST DE MÓDULO DE PAGOS (CUU 4): Reglas de cuotas, matrícula y consulta real de estado de cuenta
 *
 * Cubre las reglas de vencimiento del instituto (día 10 de cada mes o día de inscripción)
 * y ejecuta getStudentAccountStatus contra la base MySQL real.
 */
describe('Módulo de Pagos (CUU 4) - Reglas de negocio y estado de cuenta', () => {
  const paymentService = new PaymentService();

  afterAll(async () => {
    await sequelize.close();
  });

  it('getInstallmentDueDate asigna vencimiento el día 10 y lo ajusta si el alumno se inscribió después', () => {
    expect(getInstallmentDueDate(2026, 4)).toBe('2026-04-10');
    expect(getInstallmentDueDate(2026, 4, '2026-04-05')).toBe('2026-04-10');
    expect(getInstallmentDueDate(2026, 4, '2026-04-18')).toBe('2026-04-18');
  });

  it('isRegistrationInstallment reconoce variantes de Matrícula ignorando tildes y mayúsculas', () => {
    expect(isRegistrationInstallment('Matrícula')).toBe(true);
    expect(isRegistrationInstallment('matricula')).toBe(true);
    expect(isRegistrationInstallment('  MATRÍCULA  ')).toBe(true);
    expect(isRegistrationInstallment('Marzo')).toBe(false);
    expect(isRegistrationInstallment(undefined)).toBe(false);
  });

  it('matchesMonth empareja meses tanto en español como en inglés', () => {
    const march = ALL_MONTHS.find(m => m.monthNum === 3)!;
    expect(matchesMonth('Marzo', march)).toBe(true);
    expect(matchesMonth('march', march)).toBe(true);
    expect(matchesMonth('Abril', march)).toBe(false);
  });

  it('getRegistrationFee devuelve el monto numérico válido o 0 si no aplica', () => {
    expect(getRegistrationFee({ registration_fee: '15000.50' })).toBe(15000.5);
    expect(getRegistrationFee({ registration_fee: -500 })).toBe(0);
    expect(getRegistrationFee(null)).toBe(0);
  });

  it('getStudentAccountStatus consulta el estado de cuenta real de un alumno en MySQL', async () => {
    const student: any = await User.findOne({ where: { username: 'user', role: 'STUDENT', active: true } });
    expect(student).not.toBeNull();

    const account = await paymentService.getStudentAccountStatus(Number(student.id));
    expect(Array.isArray(account.enrollments)).toBe(true);
    expect(Array.isArray(account.installments)).toBe(true);
  });
});
