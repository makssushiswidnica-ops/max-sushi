import { StoreCalendarConfig } from '@/types';

export const DEFAULT_STORE_CALENDAR: StoreCalendarConfig = {
  onlyTodayMode: false,
  closedDates: [],
  preorderDates: [],
};

export type CalendarDayStatus =
  | 'available'
  | 'preorder'
  | 'closed_admin'
  | 'closed_monday'
  | 'past'
  | 'locked_only_today'
  | 'out_of_window';

/**
 * Повертає поточну дату/час у часовому поясі Польщі (Europe/Warsaw — Świdnica),
 * щоб клієнт і сервер Vercel (UTC) завжди однаково визначали «сьогодні», день тижня та годину закриття.
 */
export function getWarsawDateParts(date: Date = new Date()): {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0=Sun, 1=Mon, ..., 6=Sat
  hours: number;
  minutes: number;
  dateKey: string; // YYYY-MM-DD
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Warsaw',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value || '';
    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const year = getNum('year');
    const month = getNum('month');
    const day = getNum('day');
    const hours = getNum('hour') % 24;
    const minutes = getNum('minute');
    const weekday = weekdayMap[weekdayStr] ?? date.getDay();
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { year, month, day, weekday, hours, minutes, dateKey };
  } catch {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    return {
      year,
      month,
      day,
      weekday: date.getDay(),
      hours: date.getHours(),
      minutes: date.getMinutes(),
      dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  }
}

export function isDateKey(value?: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export function toDateKeyLocal(year: number, month1Based: number, day: number): string {
  return `${year}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateKeyUTC(dateKey: string): Date | null {
  if (!isDateKey(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const dt = parseDateKeyUTC(dateKey);
  if (!dt) return dateKey;
  dt.setUTCDate(dt.getUTCDate() + days);
  return toDateKeyLocal(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function getWeekdayFromDateKey(dateKey: string): number {
  const dt = parseDateKeyUTC(dateKey);
  return dt ? dt.getUTCDay() : 0; // 0=Sun, 1=Mon, ..., 6=Sat
}

export function normalizeStoreCalendar(raw?: Partial<StoreCalendarConfig> | null): StoreCalendarConfig {
  return {
    onlyTodayMode: Boolean(raw?.onlyTodayMode),
    closedDates: Array.isArray(raw?.closedDates)
      ? Array.from(new Set(raw.closedDates.filter((d) => isDateKey(d)))).sort()
      : [],
    preorderDates: Array.isArray(raw?.preorderDates)
      ? Array.from(new Set(raw.preorderDates.filter((d) => isDateKey(d)))).sort()
      : [],
  };
}

/**
 * Повертає дату кінця доступного робочого тижня (неділя YYYY-MM-DD):
 * - Вт–Сб: кінець поточного тижня (найближча неділя).
 * - Нд або Пн: автоматично відкриває НАСТУПНИЙ робочий тиждень (до наступної неділі включно),
 *   щоб клієнти у вихідний або ввечері неділі одразу могли замовити на вівторок–неділю!
 */
export function getWorkingWeekEndDateKey(now: Date = new Date()): string {
  const { dateKey: todayKey, weekday } = getWarsawDateParts(now);
  if (weekday === 0) {
    // Неділя -> відкриваємо наступний тиждень до наступної неділі (+7 днів)
    return addDaysToDateKey(todayKey, 7);
  }
  if (weekday === 1) {
    // Понеділок -> до неділі цього тижня (+6 днів)
    return addDaysToDateKey(todayKey, 6);
  }
  // Вівторок (2) .. Субота (6) -> до неділі поточного тижня (7 - weekday)
  return addDaysToDateKey(todayKey, 7 - weekday);
}

/**
 * Повертає годину закриття для конкретної дати (Пт, Сб -> 22:00, інші дні -> 21:00)
 */
export function getClosingHourForDateKey(dateKey: string): number {
  const weekday = getWeekdayFromDateKey(dateKey);
  return weekday === 5 || weekday === 6 ? 22 : 21;
}

/**
 * Визначає статус конкретного дня для календаря клієнта
 */
export function getCalendarDayStatus(
  dateKey: string,
  rawConfig?: Partial<StoreCalendarConfig> | null,
  options?: {
    now?: Date;
    isTodayCutoffPassed?: boolean;
    isTodayPaused?: boolean;
    isStoreClosed?: boolean;
  }
): CalendarDayStatus {
  const config = normalizeStoreCalendar(rawConfig);
  const now = options?.now || new Date();
  const { dateKey: todayKey } = getWarsawDateParts(now);

  if (dateKey < todayKey) return 'past';
  if (options?.isStoreClosed) return 'closed_admin';

  // Примусово закриті дні мають найвищий пріоритет
  if (config.closedDates.includes(dateKey)) {
    return 'closed_admin';
  }

  const isPreorder = config.preorderDates.includes(dateKey);
  const isMonday = getWeekdayFromDateKey(dateKey) === 1;

  if (dateKey === todayKey) {
    // У сам день передзамовлень (напр. 31.12) прийом нових онлайн-замовлень автоматично закрито —
    // на цей день замовлення приймалися лише заздалегідь (до 30.12 включно)
    if (isPreorder) {
      return 'closed_admin';
    }
    if (options?.isTodayPaused || options?.isTodayCutoffPassed) {
      return 'closed_admin';
    }
    if (isMonday) {
      return 'closed_monday';
    }
    return 'available';
  }

  // Майбутня дата (dateKey > todayKey)
  if (config.onlyTodayMode) {
    return 'locked_only_today';
  }

  if (isPreorder) {
    return 'preorder';
  }

  if (isMonday) {
    return 'closed_monday';
  }

  const weekEndKey = getWorkingWeekEndDateKey(now);
  if (dateKey <= weekEndKey) {
    return 'available';
  }

  return 'out_of_window';
}

export function isCalendarDaySelectable(status: CalendarDayStatus): boolean {
  return status === 'available' || status === 'preorder';
}

/**
 * Знаходить найближчу доступну майбутню дату (завтра, або найближчий відкритий день у тижні / день передзамовлення)
 */
export function getFirstAvailableFutureDateKey(
  rawConfig?: Partial<StoreCalendarConfig> | null,
  options?: { now?: Date; isStoreClosed?: boolean }
): string | null {
  const config = normalizeStoreCalendar(rawConfig);
  if (config.onlyTodayMode || options?.isStoreClosed) return null;

  const now = options?.now || new Date();
  const { dateKey: todayKey } = getWarsawDateParts(now);
  const weekEndKey = getWorkingWeekEndDateKey(now);

  // Перевіряємо дні від завтра до кінця доступного робочого тижня
  let cursor = addDaysToDateKey(todayKey, 1);
  for (let i = 0; i < 10; i++) {
    if (cursor > weekEndKey) break;
    const status = getCalendarDayStatus(cursor, config, { now, isStoreClosed: options?.isStoreClosed });
    if (isCalendarDaySelectable(status)) {
      return cursor;
    }
    cursor = addDaysToDateKey(cursor, 1);
  }

  // Якщо у поточному тижні вільних днів немає — шукаємо найближчий день передзамовлень
  const futurePreorder = config.preorderDates.find(
    (d) => d > todayKey && !config.closedDates.includes(d)
  );
  return futurePreorder || null;
}

/**
 * Перевіряє, чи сьогоднішній день примусово закритий через календар (closedDates) або вихідний Пн
 */
export function isTodayClosedByCalendar(
  rawConfig?: Partial<StoreCalendarConfig> | null,
  now: Date = new Date()
): { isAdminClosedToday: boolean; isPreorderDayToday: boolean; isMondayClosedToday: boolean; todayKey: string } {
  const config = normalizeStoreCalendar(rawConfig);
  const { dateKey: todayKey, weekday } = getWarsawDateParts(now);
  const isPreorderDayToday = config.preorderDates.includes(todayKey);
  const isAdminClosedToday = config.closedDates.includes(todayKey) || isPreorderDayToday;
  const isMondayClosedToday = weekday === 1 && !isAdminClosedToday;
  return { isAdminClosedToday, isPreorderDayToday, isMondayClosedToday, todayKey };
}

/**
 * Розраховує мінімальний та максимальний час замовлення для конкретної майбутньої дати (YYYY-MM-DD)
 */
export function getFutureDateTimeBounds(
  dateKey: string,
  prepWaitTimeMinutes: number,
  isPickup: boolean
): { minTime: string; maxTime: string; closingHour: number } {
  const closingHour = getClosingHourForDateKey(dateKey);
  const requiredWait = isPickup ? prepWaitTimeMinutes : prepWaitTimeMinutes + 15;
  let hour = 12;
  let mins = Math.ceil(requiredWait / 5) * 5;
  if (mins >= 60) {
    hour += Math.floor(mins / 60);
    mins = mins % 60;
  }
  const minTime = `${String(hour).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  const maxTime = `${String(closingHour).padStart(2, '0')}:00`;
  return { minTime, maxTime, closingHour };
}

/**
 * Нормалізує значення scheduledDate ('today' | 'tomorrow' | 'YYYY-MM-DD') у конкретний YYYY-MM-DD
 */
export function resolveScheduledDateKey(
  scheduledDate?: string | null,
  now: Date = new Date()
): string {
  const { dateKey: todayKey } = getWarsawDateParts(now);
  if (!scheduledDate || scheduledDate === 'today') return todayKey;
  if (scheduledDate === 'tomorrow') return addDaysToDateKey(todayKey, 1);
  if (isDateKey(scheduledDate)) return scheduledDate;
  return todayKey;
}

const SHORT_WEEKDAYS_PL = ['nd.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
const SHORT_WEEKDAYS_UK = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

/**
 * Форматує дату YYYY-MM-DD (або legacy 'today'/'tomorrow') для клієнта, чеку, адмінки і Telegram
 * Приклад: "24.12 (czw.)" / "24.12 (чт)" або "Jutro, 14.12" / "Завтра, 14.12"
 */
export function formatScheduledDateLabel(
  scheduledDate?: string | null,
  locale: 'pl' | 'uk' = 'pl',
  now: Date = new Date()
): string {
  const { dateKey: todayKey } = getWarsawDateParts(now);
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  const resolved = resolveScheduledDateKey(scheduledDate, now);

  if (resolved === todayKey) {
    return locale === 'pl' ? 'Dzisiaj' : 'Сьогодні';
  }

  const [, m, d] = resolved.split('-');
  const shortDate = `${d}.${m}`;
  const weekday = getWeekdayFromDateKey(resolved);
  const wdLabel = locale === 'pl' ? SHORT_WEEKDAYS_PL[weekday] : SHORT_WEEKDAYS_UK[weekday];

  if (resolved === tomorrowKey) {
    return locale === 'pl' ? `Jutro (${shortDate})` : `Завтра (${shortDate})`;
  }

  return `${shortDate} (${wdLabel})`;
}

/**
 * Перевіряє, чи заплановане замовлення на майбутній день (завтра або пізніше) —
 * підтримує як старі замовлення ('tomorrow'), так і нові ('YYYY-MM-DD')
 */
export function isFutureScheduledOrder(
  scheduledDate?: string | null,
  scheduledTime?: string | null,
  now: Date = new Date()
): boolean {
  const { dateKey: todayKey } = getWarsawDateParts(now);
  if (scheduledDate === 'tomorrow') return true;
  if (isDateKey(scheduledDate)) return scheduledDate > todayKey;
  if (scheduledTime && /завтра|jutro|tomorrow|\d{2}\.\d{2}/i.test(scheduledTime)) {
    return true;
  }
  return false;
}
