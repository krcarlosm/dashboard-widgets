// Tempo útil de um card em "Em andamento": conta só dentro do expediente
// (dias e horário configuráveis), ignorando noites e fins de semana.
// Feriados não são descontados.

export interface WorkSchedule {
  /** Início do expediente, "HH:MM". */
  start: string;
  /** Fim do expediente, "HH:MM". */
  end: string;
  /** Dias úteis (0 = domingo … 6 = sábado). */
  days: number[];
}

export const DEFAULT_SCHEDULE: WorkSchedule = { start: '07:30', end: '17:10', days: [1, 2, 3, 4, 5] };

const DAY_MS = 86_400_000;

const toMinutes = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes <= 24 * 60 ? minutes : null;
};

/** Expediente válido: horários bem formados e início antes do fim. */
export function isValidSchedule(schedule: WorkSchedule): boolean {
  const start = toMinutes(schedule.start);
  const end = toMinutes(schedule.end);
  return start !== null && end !== null && start < end && Array.isArray(schedule.days);
}

/** Milissegundos de expediente entre `from` e `to` (horário local). */
export function businessMs(from: number, to: number, schedule: WorkSchedule = DEFAULT_SCHEDULE): number {
  if (!(to > from) || !isValidSchedule(schedule)) return 0;
  const startMin = toMinutes(schedule.start)!;
  const endMin = toMinutes(schedule.end)!;
  const days = new Set(schedule.days);

  let total = 0;
  const cursor = new Date(from);
  cursor.setHours(0, 0, 0, 0);
  // Limite de segurança: no máximo ~5 anos de dias percorridos.
  for (let guard = 0; cursor.getTime() <= to && guard < 2000; guard++) {
    if (days.has(cursor.getDay())) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const d = cursor.getDate();
      // Construídas pelo calendário local: funcionam mesmo em dias com horário de verão.
      const open = new Date(y, m, d, Math.floor(startMin / 60), startMin % 60).getTime();
      const close = new Date(y, m, d, Math.floor(endMin / 60), endMin % 60).getTime();
      const overlap = Math.min(close, to) - Math.max(open, from);
      if (overlap > 0) total += overlap;
    }
    cursor.setTime(cursor.getTime() + DAY_MS);
    cursor.setHours(0, 0, 0, 0);
  }
  return total;
}

/** "menos de 1 min", "45 min", "3h 20min", "27h". */
export function formatWorkDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours >= 24 || rest === 0) return `${hours}h`;
  return `${hours}h ${rest}min`;
}

export const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function describeSchedule(schedule: WorkSchedule): string {
  const days = [...schedule.days].sort((a, b) => a - b);
  const isWeekdays = days.join(',') === '1,2,3,4,5';
  const dayText = isWeekdays ? 'seg–sex' : days.map((day) => WEEKDAY_LABELS[day].toLowerCase()).join(', ') || 'nenhum dia';
  return `${schedule.start}–${schedule.end}, ${dayText}`;
}
