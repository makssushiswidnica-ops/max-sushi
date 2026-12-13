'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Star, Ban } from 'lucide-react';
import { StoreCalendarConfig } from '@/types';
import { cn } from '@/lib/utils';
import {
  getCalendarDayStatus,
  getWarsawDateParts,
  getWorkingWeekEndDateKey,
  isCalendarDaySelectable,
  normalizeStoreCalendar,
  toDateKeyLocal,
  formatScheduledDateLabel,
} from '@/lib/storeCalendar';

const MONTH_NAMES_PL = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień',
];
const MONTH_NAMES_UK = [
  'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
  'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень',
];

const WEEKDAYS_PL = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb', 'Nd'];
const WEEKDAYS_UK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

export type AdminCalendarBrush = 'closed' | 'preorder';

interface CustomerCalendarProps {
  mode: 'customer';
  locale: 'pl' | 'uk';
  config: StoreCalendarConfig;
  selectedDateKey: string; // YYYY-MM-DD
  onSelectDate: (dateKey: string) => void;
  isTodayCutoffPassed?: boolean;
  isTodayPaused?: boolean;
  isStoreClosed?: boolean;
}

interface AdminCalendarProps {
  mode: 'admin';
  locale?: 'pl' | 'uk';
  config: StoreCalendarConfig;
  onChangeConfig: (next: StoreCalendarConfig) => void;
}

type StoreCalendarPickerProps = CustomerCalendarProps | AdminCalendarProps;

function buildMonthGrid(year: number, month0Based: number): Array<{ dateKey: string; day: number } | null> {
  const firstDay = new Date(Date.UTC(year, month0Based, 1, 12, 0, 0));
  const daysInMonth = new Date(Date.UTC(year, month0Based + 1, 0, 12, 0, 0)).getUTCDate();
  // Понеділок = 0, Неділя = 6
  const startOffset = (firstDay.getUTCDay() + 6) % 7;

  const cells: Array<{ dateKey: string; day: number } | null> = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      dateKey: toDateKeyLocal(year, month0Based + 1, d),
      day: d,
    });
  }
  return cells;
}

export function StoreCalendarPicker(props: StoreCalendarPickerProps) {
  const locale = props.locale || 'uk';
  const normalized = useMemo(() => normalizeStoreCalendar(props.config), [props.config]);
  const warsawNow = useMemo(() => getWarsawDateParts(), []);
  const todayKey = warsawNow.dateKey;

  // Стартовий місяць: для клієнта — місяць обраної дати (або поточний), для адміна — поточний
  const initialMonthOffset = useMemo(() => {
    if (props.mode === 'customer' && props.selectedDateKey) {
      const [sy, sm] = props.selectedDateKey.split('-').map(Number);
      if (sy && sm) {
        const diff = (sy - warsawNow.year) * 12 + (sm - warsawNow.month);
        if (diff >= 0 && diff <= 6) return diff;
      }
    }
    return 0;
  }, []);

  const [monthOffset, setMonthOffset] = useState(initialMonthOffset);
  const [adminBrush, setAdminBrush] = useState<AdminCalendarBrush>('closed');

  // Визначаємо максимально доступний місяць для навігації
  const maxMonthOffset = useMemo(() => {
    if (props.mode === 'admin') return 6;
    const weekEnd = getWorkingWeekEndDateKey();
    const candidateDates = [
      weekEnd,
      ...normalized.preorderDates.filter((d) => d >= todayKey && !normalized.closedDates.includes(d)),
    ];
    let maxDiff = 0;
    for (const d of candidateDates) {
      const [y, m] = d.split('-').map(Number);
      if (y && m) {
        const diff = (y - warsawNow.year) * 12 + (m - warsawNow.month);
        if (diff > maxDiff) maxDiff = diff;
      }
    }
    return Math.min(6, Math.max(0, maxDiff));
  }, [props.mode, normalized.preorderDates, normalized.closedDates, todayKey, warsawNow.year, warsawNow.month]);

  const viewDate = useMemo(() => {
    const dt = new Date(Date.UTC(warsawNow.year, warsawNow.month - 1 + monthOffset, 1, 12, 0, 0));
    return {
      year: dt.getUTCFullYear(),
      month0: dt.getUTCMonth(),
    };
  }, [warsawNow.year, warsawNow.month, monthOffset]);

  const cells = useMemo(
    () => buildMonthGrid(viewDate.year, viewDate.month0),
    [viewDate.year, viewDate.month0]
  );

  const monthNames = locale === 'pl' ? MONTH_NAMES_PL : MONTH_NAMES_UK;
  const weekdays = locale === 'pl' ? WEEKDAYS_PL : WEEKDAYS_UK;

  // Активні майбутні дати передзамовлень для швидкого кліку в клієнтському календарі (строго майбутні: d > todayKey)
  const futurePreorderDates = useMemo(() => {
    if (normalized.onlyTodayMode) return [];
    return normalized.preorderDates.filter(
      (d) => d > todayKey && !normalized.closedDates.includes(d)
    );
  }, [normalized.preorderDates, normalized.closedDates, normalized.onlyTodayMode, todayKey]);

  const handleAdminDayClick = (dateKey: string) => {
    if (props.mode !== 'admin') return;
    if (dateKey < todayKey) return;

    const closedSet = new Set(normalized.closedDates);
    const preorderSet = new Set(normalized.preorderDates);

    if (adminBrush === 'closed') {
      if (closedSet.has(dateKey)) {
        closedSet.delete(dateKey);
      } else {
        closedSet.add(dateKey);
        preorderSet.delete(dateKey);
      }
    } else if (adminBrush === 'preorder') {
      if (preorderSet.has(dateKey)) {
        preorderSet.delete(dateKey);
      } else {
        preorderSet.add(dateKey);
        closedSet.delete(dateKey);
      }
    } else {
      closedSet.delete(dateKey);
      preorderSet.delete(dateKey);
    }

    props.onChangeConfig({
      ...normalized,
      closedDates: Array.from(closedSet).sort(),
      preorderDates: Array.from(preorderSet).sort(),
    });
  };

  return (
    <div className="w-full space-y-2.5">
      {/* Панель інструментів адміна: вибір режиму кліку по даті (повторний клік знімає позначку) */}
      {props.mode === 'admin' && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={() => setAdminBrush('closed')}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer select-none',
              adminBrush === 'closed'
                ? 'bg-red-500/20 border-red-500 text-red-300 shadow-sm shadow-red-500/20'
                : 'bg-[#12121c] border-white/10 text-zinc-400 hover:text-white'
            )}
          >
            <Ban className="w-3.5 h-3.5 text-red-400" />
            <span>Закрити день</span>
          </button>

          <button
            type="button"
            onClick={() => setAdminBrush('preorder')}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer select-none',
              adminBrush === 'preorder'
                ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow-sm shadow-amber-500/20'
                : 'bg-[#12121c] border-white/10 text-zinc-400 hover:text-white'
            )}
          >
            <Star className="w-3.5 h-3.5 text-amber-400" />
            <span>Відкрити передзамовлення</span>
          </button>
        </div>
      )}

      {/* Швидкі чіпи святкових передзамовлень для клієнта (якщо увімкнені в адмінці) */}
      {props.mode === 'customer' && futurePreorderDates.length > 0 && !props.isStoreClosed && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-bold text-amber-300/90 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-amber-500/25 border border-amber-400/80 inline-block shrink-0" />
            {locale === 'pl' ? 'Z wyprzedzeniem:' : 'Передзамовлення:'}
          </span>
          {futurePreorderDates.slice(0, 6).map((dateKey) => {
            const isSel = props.selectedDateKey === dateKey;
            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => {
                  props.onSelectDate(dateKey);
                  const [y, m] = dateKey.split('-').map(Number);
                  if (y && m) {
                    const diff = (y - warsawNow.year) * 12 + (m - warsawNow.month);
                    if (diff >= 0 && diff <= maxMonthOffset) setMonthOffset(diff);
                  }
                }}
                className={cn(
                  'px-2 py-0.5 rounded-md text-[10.5px] font-black border transition-all cursor-pointer',
                  isSel
                    ? 'bg-emerald-500 text-black border-emerald-400 shadow-sm shadow-emerald-500/35'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                )}
              >
                {formatScheduledDateLabel(dateKey, locale)}
              </button>
            );
          })}
        </div>
      )}

      {/* Основна картка календаря */}
      <div className="p-2.5 sm:p-3 rounded-xl bg-[#0e0e16] border border-white/10 space-y-2">
        {/* Шапка місяця з перемикачем */}
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/8">
          <button
            type="button"
            disabled={monthOffset <= 0}
            onClick={() => setMonthOffset((m) => Math.max(0, m - 1))}
            aria-label="Previous month"
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-25 disabled:pointer-events-none text-zinc-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="text-xs sm:text-sm font-black text-white uppercase tracking-wider">
            {monthNames[viewDate.month0]} {viewDate.year}
          </span>

          <button
            type="button"
            disabled={monthOffset >= maxMonthOffset}
            onClick={() => setMonthOffset((m) => Math.min(maxMonthOffset, m + 1))}
            aria-label="Next month"
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-25 disabled:pointer-events-none text-zinc-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Заголовки днів тижня (Пн -> Нд) */}
        <div className="grid grid-cols-7 gap-1 text-center">
          {weekdays.map((wd, idx) => (
            <div
              key={wd}
              className={cn(
                'text-[10px] font-bold uppercase py-0.5 select-none',
                idx === 0 ? 'text-zinc-600' : 'text-zinc-400'
              )}
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Сітка днів місяця */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="h-8 sm:h-9" />;
            }

            const { dateKey, day } = cell;
            const isToday = dateKey === todayKey;
            const isPast = dateKey < todayKey;
            const isClosedAdmin = normalized.closedDates.includes(dateKey);
            const isPreorder = normalized.preorderDates.includes(dateKey);
            const isMonday = idx % 7 === 0;

            if (props.mode === 'admin') {
              return (
                <button
                  key={dateKey}
                  type="button"
                  disabled={isPast}
                  onClick={() => handleAdminDayClick(dateKey)}
                  title={
                    isClosedAdmin
                      ? `${dateKey} — Закрито для замовлень`
                      : isPreorder
                        ? `${dateKey} — Відкрито передзамовлення`
                        : isMonday
                          ? `${dateKey} — Понеділок (стандартний вихідний)`
                          : dateKey
                  }
                  className={cn(
                    'relative h-9 sm:h-11 rounded-lg text-xs sm:text-sm font-bold flex flex-col items-center justify-center border transition-all select-none',
                    isPast
                      ? 'bg-transparent border-transparent text-zinc-700 cursor-not-allowed'
                      : isClosedAdmin
                        ? 'bg-red-600/25 border-red-500/80 text-red-200 hover:bg-red-600/35 cursor-pointer'
                        : isPreorder
                          ? 'bg-amber-500/25 border-amber-400/80 text-amber-200 hover:bg-amber-500/35 cursor-pointer'
                          : isMonday
                            ? 'bg-red-950/20 border-red-500/35 text-red-300/60 hover:border-red-400/60 hover:text-red-200 cursor-pointer'
                            : 'bg-[#161624] border-white/10 text-zinc-200 hover:border-white/30 hover:bg-[#1e1e30] cursor-pointer',
                    isToday && !isPast && 'ring-1 ring-emerald-400/80'
                  )}
                >
                  <span>{day}</span>
                </button>
              );
            }

            // Режим клієнта (CheckoutModal)
            const status = getCalendarDayStatus(dateKey, normalized, {
              isTodayCutoffPassed: props.isTodayCutoffPassed,
              isTodayPaused: props.isTodayPaused,
              isStoreClosed: props.isStoreClosed,
            });
            const selectable = isCalendarDaySelectable(status);
            const isSelected = props.selectedDateKey === dateKey;
            const isClosedDay = status === 'closed_admin' || status === 'closed_monday';

            return (
              <button
                key={dateKey}
                type="button"
                disabled={!selectable}
                onClick={() => selectable && props.onSelectDate(dateKey)}
                title={
                  status === 'closed_admin'
                    ? (locale === 'pl' ? 'Zamknięte' : 'Зачинено')
                    : status === 'closed_monday'
                      ? (locale === 'pl' ? 'Poniedziałek — nieczynne' : 'Понеділок — вихідний')
                      : status === 'preorder'
                        ? (locale === 'pl' ? 'Zamówienia z wyprzedzeniem' : 'День передзамовлень')
                        : undefined
                }
                className={cn(
                  'relative h-8 sm:h-9 rounded-lg text-xs font-bold flex flex-col items-center justify-center border transition-all select-none',
                  isSelected
                    ? 'bg-emerald-500 border-emerald-400 text-black font-black shadow-md shadow-emerald-500/35 scale-[1.03] cursor-pointer'
                    : status === 'preorder'
                      ? 'bg-amber-500/20 border-amber-400/75 text-amber-200 hover:bg-amber-500/30 cursor-pointer'
                      : status === 'available'
                        ? 'bg-[#171726] border-white/15 text-white hover:border-emerald-400/70 hover:bg-[#1f1f33] cursor-pointer'
                        : isClosedDay
                          ? 'bg-red-950/30 border-red-500/45 text-red-300/75 cursor-not-allowed'
                          : 'bg-transparent border-transparent text-zinc-700 cursor-not-allowed',
                  isToday && !isSelected && selectable && 'ring-1 ring-emerald-400/70'
                )}
              >
                <span>{day}</span>
              </button>
            );
          })}
        </div>

        {/* Компактна легенда статусів (однакові заокруглені прямокутники під кожен колір) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/8 text-[10px] text-zinc-400">
          <div className="flex flex-wrap items-center gap-3">
            {props.mode === 'customer' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-[#171726] border border-white/25 inline-block" />
                  {locale === 'pl' ? 'Dostępne' : 'Доступно'}
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-300">
                  <span className="w-2.5 h-2.5 rounded bg-amber-500/25 border border-amber-400/80 inline-block" />
                  {locale === 'pl' ? 'Z wyprzedzeniem' : 'Передзамовлення'}
                </span>
                <span className="inline-flex items-center gap-1.5 text-red-300/85">
                  <span className="w-2.5 h-2.5 rounded bg-red-950/40 border border-red-500/55 inline-block" />
                  {locale === 'pl' ? 'Zamknięte' : 'Зачинено'}
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 text-red-300">
                  <span className="w-2.5 h-2.5 rounded bg-red-600/25 border border-red-500/70 inline-block" />
                  Закрито / Вихідний
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-300">
                  <span className="w-2.5 h-2.5 rounded bg-amber-500/25 border border-amber-400/80 inline-block" />
                  Передзамовлення
                </span>
                <span className="text-zinc-500">
                  Пн — вихідний за графіком (можна відкрити)
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
