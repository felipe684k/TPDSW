import 'dotenv/config';
import { DAY_LABELS } from '../constants.js';

/**
 * UTILIDAD DE ENVÍO DE MAILS (API externa: Resend)
 *
 * Envía correos transaccionales usando fetch nativo contra la API HTTP de Resend
 * (https://api.resend.com/emails), sin necesidad de instalar librerías adicionales.
 *
 * Si RESEND_API_KEY no está configurada o la API falla, solo registra un aviso en consola
 * y devuelve false: nunca interrumpe ni revierte una inscripción ya guardada.
 */

const RESEND_API_URL = 'https://api.resend.com/emails';
const DEFAULT_FROM = 'Instituto de Inglés <onboarding@resend.dev>';

export interface EmailScheduleItem {
  day: string;
  start_time: string;
  end_time: string;
}

export interface EnrollmentConfirmationEmailDto {
  to: string;
  studentName: string;
  courseName: string;
  levelName?: string;
  sectionName: string;
  academicYearName?: string;
  classroomName?: string;
  schedules?: EmailScheduleItem[];
  enrollmentDate: string;
}

// Escapa caracteres especiales de HTML para evitar que un texto rompa la plantilla del mail
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Convierte la lista de horarios de la comisión en texto legible (ej. "Lunes 18:00 a 20:00")
function formatSchedulesHtml(schedules?: EmailScheduleItem[]): string {
  if (!schedules || schedules.length === 0) {
    return 'A confirmar';
  }
  return schedules
    .map((s) => {
      const dayLabel = DAY_LABELS[s.day] || s.day;
      const start = String(s.start_time || '').slice(0, 5);
      const end = String(s.end_time || '').slice(0, 5);
      return `${escapeHtml(dayLabel)} ${escapeHtml(start)} a ${escapeHtml(end)}`;
    })
    .join('<br/>');
}

// Arma el cuerpo HTML del correo de confirmación de inscripción con los datos de la cursada
function buildEnrollmentEmailHtml(data: EnrollmentConfirmationEmailDto): string {
  const levelRow = data.levelName
    ? `<tr><td style="padding:8px 0;color:#64748b;">Nivel</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(data.levelName)}</td></tr>`
    : '';
  const yearRow = data.academicYearName
    ? `<tr><td style="padding:8px 0;color:#64748b;">Ciclo lectivo</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(data.academicYearName)}</td></tr>`
    : '';
  const classroomRow = data.classroomName
    ? `<tr><td style="padding:8px 0;color:#64748b;">Aula</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(data.classroomName)}</td></tr>`
    : '';

  return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 8px;color:#4f46e5;">¡Inscripción confirmada!</h2>
        <p style="margin:0 0 16px;color:#334155;font-size:14px;">
          Hola <strong>${escapeHtml(data.studentName)}</strong>, tu inscripción fue registrada correctamente.
          Estos son los detalles de tu cursada:
        </p>

        <table style="width:100%;border-collapse:collapse;font-size:14px;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">
          <tr>
            <td style="padding:8px 0;color:#64748b;">Curso</td>
            <td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(data.courseName)}</td>
          </tr>
          ${levelRow}
          <tr>
            <td style="padding:8px 0;color:#64748b;">Comisión</td>
            <td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(data.sectionName)}</td>
          </tr>
          ${yearRow}
          ${classroomRow}
          <tr>
            <td style="padding:8px 0;color:#64748b;vertical-align:top;">Horarios</td>
            <td style="padding:8px 0;font-weight:600;color:#0f172a;">${formatSchedulesHtml(data.schedules)}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;">Fecha de inscripción</td>
            <td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(data.enrollmentDate)}</td>
          </tr>
        </table>

        <p style="margin:16px 0 0;color:#64748b;font-size:12px;">
          Podés consultar tus cursadas y tu estado de cuenta ingresando al Portal del Alumno.
        </p>
      </div>
    </div>
  `.trim();
}

// Envía un correo genérico mediante la API REST de Resend. Devuelve true si se envió bien, false si falló o no hay key.
export async function sendEmail(params: { to: string; subject: string; html: string }): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.warn('⚠️ RESEND_API_KEY no configurada: se omite el envío de mail.');
    return false;
  }

  const from = process.env.RESEND_FROM?.trim() || DEFAULT_FROM;

  try {
    const response = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(`❌ Error enviando mail con Resend (${response.status}):`, errorText);
      return false;
    }

    return true;
  } catch (error) {
    console.error('❌ Error de red al conectar con Resend:', error);
    return false;
  }
}

// Punto de entrada para inscripciones: valida que el alumno tenga email, arma el HTML y lo envía con Resend.
export async function sendEnrollmentConfirmationEmail(data: EnrollmentConfirmationEmailDto): Promise<boolean> {
  const cleanEmail = data.to?.trim();
  if (!cleanEmail) return false;

  const html = buildEnrollmentEmailHtml(data);
  const subject = `Confirmación de inscripción - ${data.courseName} (${data.sectionName})`;

  return await sendEmail({
    to: cleanEmail,
    subject,
    html,
  });
}
