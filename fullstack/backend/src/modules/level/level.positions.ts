import type { Transaction } from 'sequelize';
import { Level } from '../../models/index.js';

/**
 * ORDEN DE LOS NIVELES
 *
 * El orden de progresión lo define SOLO la cadena next_level_code (A1 → A2 → ... → C2),
 * no el level_code (ID): un nivel creado después tiene un ID mayor aunque esté en el medio de la cadena.
 * Por eso, para saber qué nivel es "más alto", se usa la POSICIÓN que ocupa al recorrer la cadena.
 */

interface ChainLevel {
  level_code: number | string;
  next_level_code?: number | string | null;
}

/**
 * Recorre la cadena desde el primer nivel (el que no es "siguiente" de ningún otro) y devuelve
 * la posición de cada nivel: Map<level_code, posición>, empezando en 1.
 * Si hubiera niveles sueltos que no forman parte de la cadena, quedan al final.
 */
export function buildLevelPositions(levels: ChainLevel[]): Map<number, number> {
  const byCode = new Map(levels.map((l) => [Number(l.level_code), l]));
  const referenced = new Set(levels.map((l) => Number(l.next_level_code)).filter(Boolean));
  const heads = levels
    .filter((l) => !referenced.has(Number(l.level_code)))
    .map((l) => Number(l.level_code))
    .sort((a, b) => a - b);

  const positions = new Map<number, number>();
  let position = 1;
  let cursor: number | null = heads[0] ?? null;
  while (cursor !== null && byCode.has(cursor) && !positions.has(cursor)) {
    positions.set(cursor, position++);
    const next: number | string | null | undefined = byCode.get(cursor)?.next_level_code;
    cursor = next ? Number(next) : null;
  }

  // Niveles que no quedaron en la cadena principal (no debería pasar): al final, por ID
  for (const code of [...byCode.keys()].sort((a, b) => a - b)) {
    if (!positions.has(code)) positions.set(code, position++);
  }
  return positions;
}

/** Lee todos los niveles de la base y devuelve sus posiciones en la cadena. */
export async function getLevelPositions(transaction?: Transaction): Promise<Map<number, number>> {
  const levels: any[] = await Level.findAll({
    attributes: ['level_code', 'next_level_code'],
    ...(transaction ? { transaction } : {})
  });
  return buildLevelPositions(levels);
}

/**
 * Devuelve el nivel ACTUAL de un alumno a partir de su historial: el de mayor posición en la cadena.
 * Si hubiera dos con la misma posición (no debería pasar), gana el de fecha más reciente.
 */
export function pickCurrentLevel<T extends { level_code: number | string; UserLevel?: { start_date?: any } }>(
  levels: T[] | undefined | null,
  positions: Map<number, number>
): T | null {
  if (!Array.isArray(levels) || levels.length === 0) return null;
  const pos = (l: T) => positions.get(Number(l.level_code)) ?? 0;
  const date = (l: T) => (l.UserLevel?.start_date ? new Date(l.UserLevel.start_date).getTime() : 0);
  return [...levels].sort((a, b) => pos(b) - pos(a) || date(b) - date(a))[0] ?? null;
}
