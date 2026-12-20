'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { createZodResolver } from '@/lib/zodResolver';
import * as z from 'zod';
import confetti from 'canvas-confetti';
import {
  Truck,
  Store,
  CreditCard,
  Banknote,
  Smartphone,
  CheckCircle2,
  Clock,
  MapPin,
  User,
  Phone,
  MessageSquare,
  Check,
  AlertCircle,
  Zap,
  Navigation,
  Loader2,
  Percent,
  Cake,
  UserPlus,
  LogIn,
  Calendar,
  ChevronDown,
} from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { useCartStore } from '@/store/useCartStore';
import {
  useCustomerStore,
  isBirthdayToday,
  checkPhoneUsedBirthdayThisYear,
  upsertGuestFromOrder,
} from '@/store/useCustomerStore';
import { useI18n } from '@/lib/i18nContext';
import { createOrder } from '@/lib/supabase';
import { StoreCalendarPicker } from '@/components/ui/StoreCalendarPicker';
import {
  formatScheduledDateLabel,
  getCalendarDayStatus,
  getFirstAvailableFutureDateKey,
  getFutureDateTimeBounds,
  getWarsawDateParts,
  isCalendarDaySelectable,
  isTodayClosedByCalendar,
  normalizeStoreCalendar,
} from '@/lib/storeCalendar';
import { brandTheme } from '@/config/theme';
import { formatPrice, getItemUnitPrice, isPromotionalProduct, cn } from '@/lib/utils';
import { DeliveryMethod, PaymentMethod, Order, OrderAddress, DeliveryZoneId } from '@/types';
import { useSettingsStore } from '@/store/useSettingsStore';
import {
  maskName,
  maskPhone,
  getRawPhoneDigits,
  maskCity,
  maskStreet,
  maskHouse,
  maskApartment,
  maskFloor,
  maskEntryCode,
  maskChangeFrom
} from '@/lib/inputMasks';

// Населені пункти Свідницького повіту для розумного автокомпліту та підказок
const NEARBY_TOWNS = [
  'Pszenno',
  'Witoszów Dolny',
  'Witoszów Górny',
  'Bystrzyca Dolna',
  'Bystrzyca Górna',
  'Bojanice',
  'Burkatów',
  'Boleścin',
  'Grodziszcze',
  'Krzczonów',
  'Krzyżowa',
  'Lubachów',
  'Lutomia Dolna',
  'Lutomia Górna',
  'Lutomia Mała',
  'Makowice',
  'Miłochów',
  'Modliszów',
  'Mokrzeszów',
  'Niegoszów',
  'Opoczka',
  'Panków',
  'Pogorzała',
  'Radziechów',
  'Słotwina',
  'Stachowice',
  'Stachowiczki',
  'Sulisławice',
  'Wieruszów',
  'Wilków',
  'Wiśniowa',
  'Zawiszów',
  'Komorów',
  'Gogołów',
  'Jakubów',
  'Bagieniec',
  'Bolesławice',
  'Czechy',
  'Milikowice',
  'Nowice',
  'Nowy Jaworów',
  'Pasieczna',
  'Pastuchów',
  'Piotrówek',
  'Stary Jaworów',
  'Tomkowa',
  'Witków',
  'Świebodzice',
  'Jaworzyna Śląska',
  'Żarów',
  'Strzegom',
  'Marcinowice',
  'Dobromierz',
  'Stanowice',
  'Dzierżoniów',
];

// Популярні вулиці Свідниці та околиць для розумного автокомпліту
const POPULAR_STREETS = [
  '1 Maja',
  '3 Maja',
  'Akacjowa',
  'Armii Krajowej',
  'Batalionów Chłopskich',
  'Biała',
  'Boczna',
  'Bohaterów Getta',
  'Bolesława Chrobrego',
  'Bolesława Krzywoustego',
  'Bratobójcza',
  'Brzozowa',
  'Bystrzycka',
  'Ceglana',
  'Chopina',
  'Cicha',
  'Czereśniowa',
  'Daleka',
  'Dębowa',
  'Długa',
  'Dmowskiego',
  'Dworcowa',
  'Esperantystów',
  'Fabryczna',
  'Fieldorfa',
  'Franciszkańska',
  'Galla Anonima',
  'Garncarska',
  'Gdyńska',
  'Głowackiego',
  'Główna',
  'Grodzka',
  'Hetmańska',
  'Husarska',
  'Inwalidów Wojennych',
  'Jagiellońska',
  'Jagodowa',
  'Jarzębinowa',
  'Jodłowa',
  'Kasztanowa',
  'Kazimierza Odnowiciela',
  'Kazimierza Wielkiego',
  'Kilińskiego',
  'Klonowa',
  'Kolejowa',
  'Kołłątaja',
  'Komunalna',
  'Komunardów',
  'Konopnickiej',
  'Kopernika',
  'Kościelna',
  'Kościuszki',
  'Kotlarska',
  'Kozara-Słobódzkiego',
  'Kraszowicka',
  'Krótka',
  'Kwiatowa',
  'Lelewela',
  'Leśna',
  'Lipowa',
  'Lwowska',
  'Łączna',
  'Łukasińskiego',
  'Marcinkowskiego',
  'Marii Konopnickiej',
  'Marii Kunic',
  'Mennicka',
  'Mieszka I',
  'Młynarska',
  'Muzealna',
  'Nadbrzeżna',
  'Niecała',
  'Niemiecka',
  'Noworudzka',
  'Ofiar Oświęcimskich',
  'Okulickiego',
  'Okrężna',
  'Paderewskiego',
  'Parkowa',
  'Partyzantów',
  'Piekarska',
  'Piękna',
  'Pionierów Ziemi Świdnickiej',
  'Piotra Skargi',
  'Plac Grunwaldzki',
  'Plac Jana Pawła II',
  'Plac Pokoju',
  'Plac Wolności',
  'Pocztowa',
  'Podchorążych',
  'Podmiejska',
  'Pogodna',
  'Polna Droga',
  'Prądzyńskiego',
  'Promenada',
  'Prosta',
  'Przemysłowa',
  'Przyjaźni',
  'Pułaskiego',
  'Reja',
  'Riedla',
  'Rolnicza',
  'Równa',
  'Różana',
  'Rycerska',
  'Rynek',
  'Rzeźbiarska',
  'Sadowa',
  'Saperów',
  'Serbska',
  'Sienkiewicza',
  'Sikorskiego',
  'Skłodowskiej-Curie',
  'Składowa',
  'Słoneczna',
  'Słowackiego',
  'Słowiańska',
  'Sobieskiego',
  'Solna',
  'Sosnowa',
  'Sowiogórska',
  'Spacerowa',
  'Sportowa',
  'Spółdzielcza',
  'Srebrna',
  'Stalowa',
  'Stary Rynek',
  'Staszica',
  'Strzelińska',
  'Strzegomska',
  'Sukiennicka',
  'Szarych Szeregów',
  'Szpitalna',
  'Szymanowskiego',
  'Ślężana',
  'Środkowa',
  'Świerkowa',
  'Świętokrzyska',
  'Teatralna',
  'Tołstoja',
  'Traugutta',
  'Ułańska',
  'Wałbrzyska',
  'Wałowa',
  'Warszawska',
  'Waryńskiego',
  'Wąska',
  'Wesoła',
  'Westerplatte',
  'Wewnętrzna',
  'Widokowa',
  'Wiejska',
  'Wierzbowa',
  'Wilcza',
  'Wiosenna',
  'Wiśniowa',
  'Wodna',
  'Wojska Polskiego',
  'Wrocławska',
  'Wróblewskiego',
  'Wschodnia',
  'Wybickiego',
  'Wyspiańskiego',
  'Wyszyńskiego',
  'Zacisze',
  'Zagłoby',
  'Zamenhofa',
  'Zamkowa',
  'Zawiszowska',
  'Zielona',
  'Zimowa',
  'Zwierzyniecka',
  'Zwycięstwa',
  'Żeromskiego',
  'Żwirki i Wigury',
];

// Схема валідації Zod з масками, підтримкою мов та захистом від некоректних символів
const createCheckoutSchema = (t: ReturnType<typeof useI18n>['t'], locale: string) =>
  z.object({
    name: z
      .string()
      .min(2, t.checkout.errors.nameRequired)
      .max(40, t.checkout.errors.nameRequired)
      .refine((v) => /^[\p{L}\s'-]{2,40}$/u.test(v.trim()), t.checkout.errors.nameRequired),
    phone: z
      .string()
      .refine((v) => getRawPhoneDigits(v).length === 9, t.checkout.errors.phoneRequired),
    deliveryMethod: z.enum(['delivery', 'pickup']),
    zone: z.string().default('city'),
    city: z.string().optional(),
    street: z.string().optional(),
    house: z.string().optional(),
    apartment: z.string().optional(),
    floor: z.string().optional(),
    entryCode: z.string().optional(),
    paymentMethod: z.enum(['blik_online', 'card_courier', 'cash']),
    changeFrom: z.string().optional(),
    timingType: z.enum(['asap', 'scheduled']).default('asap'),
    scheduledTime: z.string().optional(),
    comment: z.string().optional(),
  }).refine(
    (data) => {
      if (data.deliveryMethod === 'delivery' && data.zone === 'suburb') {
        return Boolean(data.city && data.city.trim().length >= 2);
      }
      return true;
    },
    {
      message: (t.checkout.errors as any).cityRequired || (locale === 'pl' ? 'Proszę podać miejscowość' : 'Вкажіть населений пункт'),
      path: ['city'],
    }
  ).refine(
    (data) => {
      if (data.deliveryMethod === 'delivery') {
        return Boolean(data.street && data.street.trim().length >= 2);
      }
      return true;
    },
    {
      message: t.checkout.errors.streetRequired,
      path: ['street'],
    }
  ).refine(
    (data) => {
      if (data.deliveryMethod === 'delivery') {
        return Boolean(data.house && data.house.trim().length > 0 && /\d/.test(data.house));
      }
      return true;
    },
    {
      message: t.checkout.errors.houseRequired,
      path: ['house'],
    }
  );

type CheckoutFormValues = z.infer<ReturnType<typeof createCheckoutSchema>>;

export function CheckoutModal() {
  const { locale, t } = useI18n();
  const isCheckoutOpen = useCartStore((s) => s.isCheckoutOpen);
  const setIsCheckoutOpen = useCartStore((s) => s.setIsCheckoutOpen);
  const items = useCartStore((s) => s.items);
  const clearCart = useCartStore((s) => s.clearCart);
  const personsCount = useCartStore((s) => s.personsCount);
  const prepWaitTimeMinutes = useCartStore((s) => s.prepWaitTimeMinutes) || 40;
  const customer = useCustomerStore((s) => s.customer);
  const updateProfile = useCustomerStore((s) => s.updateProfile);

  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('delivery');
  const [selectedZone, setSelectedZone] = useState<DeliveryZoneId>('city');
  const [isBirthdayChecked, setIsBirthdayChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [orderSubmitError, setOrderSubmitError] = useState<string | null>(null);
  // Тихий анти-бот захист: нейтральне приховане поле (Honeypot) та таймер відкриття форми (Time-trap)
  const [hpRef, setHpRef] = useState('');
  const formOpenedAtRef = React.useRef<number>(Date.now());

  React.useEffect(() => {
    if (isCheckoutOpen) {
      formOpenedAtRef.current = Date.now();
      setHpRef('');
      setOrderSubmitError(null);
    }
  }, [isCheckoutOpen]);

  // Тестовий перегляд вікна успіху гостя без створення реального замовлення в базі/Telegram
  React.useEffect(() => {
    const handlePreview = () => {
      useCustomerStore.setState({ customer: null });
      setCreatedOrder({
        id: 'TEST-777',
        name: 'Олександр (Гість)',
        phone: '+48 730 000 000',
        personsCount: 2,
        deliveryMethod: 'delivery',
        address: { city: 'Świdnica', street: 'Rynek', house: '1' },
        paymentMethod: 'card_courier',
        timingType: 'asap',
        items: [],
        subtotal: 135,
        deliveryFee: 0,
        total: 135,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      setIsCheckoutOpen(true);
    };

    (window as any).__showGuestSuccessPreview = handlePreview;
    window.addEventListener('preview-guest-success', handlePreview);

    // Автоматично відкриваємо, якщо в адресному рядку є параметр ?preview=guest-success
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('preview') === 'guest-success') {
        setTimeout(handlePreview, 300);
      }
    }

    return () => {
      delete (window as any).__showGuestSuccessPreview;
      window.removeEventListener('preview-guest-success', handlePreview);
    };
  }, [setIsCheckoutOpen]);

  const storeSettings = useSettingsStore();
  const storeCalendar = React.useMemo(
    () => normalizeStoreCalendar(storeSettings.storeCalendar),
    [storeSettings.storeCalendar]
  );
  const effectiveOrdersMode = storeSettings.ordersAcceptanceMode || (storeSettings.isOrdersPaused ? 'paused_today' : 'open');
  const isPickup = deliveryMethod === 'pickup';
  const subtotal = useCartStore((s) => s.getSubtotal)();
  const hasDiscountedItem = items.some(
    (item) => !item.isGift && isPromotionalProduct(item.product)
  );

  // Динамічний прорахунок кілометражу за місто через Nominatim + OSRM
  const [distanceData, setDistanceData] = useState<{
    distanceKm: number;
    deliveryPrice: number;
    isOutTown: boolean;
    isOutOfRange?: boolean;
    cityNotFound?: boolean;
    streetNotFoundOnMap?: boolean;
    maxDeliveryKm?: number;
    precisionLevel?: 'city' | 'street' | 'house';
    cityName?: string;
    streetName?: string;
    houseNumber?: string;
    formattedAddress?: string;
    isFallback?: boolean;
    message?: string;
  } | null>(null);
  const [isCalculatingDistance, setIsCalculatingDistance] = useState(false);

  const maxDeliveryKm = distanceData?.maxDeliveryKm ?? storeSettings.maxDeliveryKm ?? 12;

  const isDeliveryOutOfRange =
    !isPickup &&
    selectedZone === 'suburb' &&
    Boolean(
      distanceData?.cityNotFound ||
      distanceData?.isOutOfRange ||
      (distanceData?.distanceKm && distanceData.distanceKm > maxDeliveryKm)
    );

  const suburbExtraKm =
    distanceData && !distanceData.isFallback && typeof distanceData.distanceKm === 'number'
      ? Math.max(0, Math.ceil(distanceData.distanceKm - 4.5))
      : 0;

  const effectiveSuburbDeliveryPrice = distanceData
    ? storeSettings.suburb10kmFee + suburbExtraKm
    : storeSettings.suburb10kmFee;

  const customFee = (!isPickup && selectedZone === 'suburb')
    ? effectiveSuburbDeliveryPrice
    : undefined;

  const deliveryFee = useCartStore((s) => s.getDeliveryFee)(isPickup, selectedZone, customFee);
  const rawTotal = useCartStore((s) => s.getTotal)(isPickup, selectedZone, customFee);

  // Фактична економія від самовивозу (-5% тільки на звичайні позиції, не сумується з акціями та ДР)
  const pickupDiscountAmount = isPickup ? Math.max(0, subtotal - rawTotal) : 0;

  // Знижка на День народження (10% — не сумується із самовивозом -5% та акційними наборами/знижками, 1 раз на рік)
  const isBirthdayUsedThisYear = useCustomerStore((s) => s.isBirthdayUsedThisYear);
  const checkBirthdayUsedThisYear = useCustomerStore((s) => s.checkBirthdayUsedThisYear);
  const [phoneUsedBirthday, setPhoneUsedBirthday] = useState(false);
  const isBirthdayBlocked = Boolean(
    isBirthdayUsedThisYear ||
    phoneUsedBirthday ||
    customer?.birthdayUsedYear === new Date().getFullYear()
  );
  const birthdayPromo = storeSettings.birthdayPromo ?? { enabled: true, discountPercent: 10 };
  const isBirthdayApplied = Boolean(birthdayPromo.enabled && isBirthdayChecked && !isBirthdayBlocked);
  const birthdayDiscountRate = (birthdayPromo.discountPercent || 10) / 100;
  const birthdayEligibleSubtotal = items.reduce(
    (sum, item) =>
      item.isGift || isPromotionalProduct(item.product)
        ? sum
        : sum + getItemUnitPrice(item.product, item.selectedOptions) * item.quantity,
    0
  );
  const birthdayDiscount = isBirthdayApplied
    ? Math.round(birthdayEligibleSubtotal * birthdayDiscountRate)
    : 0;

  // Знижка на 1-ше замовлення (10%) для зареєстрованих клієнтів (тільки на неакційні позиції, не сумується з ДР)
  const isFirstOrderEligible = useCustomerStore((s) => s.isFirstOrderEligible);
  const firstOrderPromo = storeSettings.firstOrderPromo;
  const isFirstOrderApplied = Boolean(!isBirthdayApplied && customer && firstOrderPromo?.enabled && isFirstOrderEligible);
  const firstOrderDiscountRate = (firstOrderPromo?.discountPercent || 10) / 100;
  const firstOrderEligibleSubtotal = items.reduce(
    (sum, item) =>
      item.isGift || isPromotionalProduct(item.product)
        ? sum
        : sum + getItemUnitPrice(item.product, item.selectedOptions) * item.quantity,
    0
  );
  const firstOrderDiscount = isFirstOrderApplied ? Math.round(firstOrderEligibleSubtotal * firstOrderDiscountRate) : 0;

  // Якщо активована знижка на ДР, то при самовивозі знижка -5% не застосовується — діє тільки -10% за ДР
  const baseTotalBeforePromo = isBirthdayApplied ? subtotal + deliveryFee : rawTotal;
  const total = Math.max(0, baseTotalBeforePromo - birthdayDiscount - firstOrderDiscount);

  // Розрахунок обмежень для вибору часу:
  // - Понеділок: вихідний день (ресторан зачинено весь день).
  // - Якщо на годиннику більше ніж час закриття мінус час виконання (prepWaitTimeMinutes + 15 хв для доставки),
  //   прийом замовлень на сьогодні блокується та автоматично пропонується вибір на завтра.
  const getSchedulingBounds = () => {
    const requiredWait = isPickup ? prepWaitTimeMinutes : prepWaitTimeMinutes + 15;
    const now = new Date();
    const day = now.getDay(); // 0: Неділя, 1: Понеділок, 2: Вівторок...
    const isTodayClosed = day === 1; // Понеділок — завжди вихідний день!

    const todayClosingHour = (day === 5 || day === 6) ? 22 : 21; // Пт, Сб до 22:00, інші дні до 21:00

    // Час закриття закладу сьогодні в мілісекундах
    const todayClosingMs = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      todayClosingHour,
      0,
      0,
      0
    ).getTime();

    // Дедлайн прийому замовлень на сьогодні: вихідний, примусово закритий день у календарі або залишилось менше часу очікування
    const { isAdminClosedToday, isMondayClosedToday, todayKey } = isTodayClosedByCalendar(storeCalendar, now);
    const isTodayClosedBySchedule = isAdminClosedToday || isMondayClosedToday;
    const isTodayCutoffPassed =
      isTodayClosedBySchedule || (now.getTime() + requiredWait * 60000) >= todayClosingMs;

    // Розрахунок мінімального часу для замовлення на сьогодні:
    // якщо зараз раніше 12:00 (до відкриття ресторану) — рахуємо 12:00 + requiredWait
    let todayMinTimeString: string;
    if (now.getHours() < 12) {
      let openHour = 12;
      let openMins = Math.ceil(requiredWait / 5) * 5;
      if (openMins >= 60) {
        openHour += Math.floor(openMins / 60);
        openMins = openMins % 60;
      }
      todayMinTimeString = `${String(Math.min(todayClosingHour, openHour)).padStart(2, '0')}:${String(openMins).padStart(2, '0')}`;
    } else {
      const minDate = new Date(now.getTime() + requiredWait * 60000);
      let targetHour = Math.max(12, minDate.getHours());
      let roundedMins = Math.ceil(minDate.getMinutes() / 5) * 5;
      if (roundedMins >= 60) {
        roundedMins = 0;
        targetHour += 1;
      }
      todayMinTimeString = `${String(Math.min(todayClosingHour, targetHour)).padStart(2, '0')}:${String(roundedMins).padStart(2, '0')}`;
    }
    const todayMaxTimeString = `${String(todayClosingHour).padStart(2, '0')}:00`;

    // Найближча доступна майбутня дата (з урахуванням closedDates, onlyTodayMode та preorderDates)
    const firstFutureDateKey = getFirstAvailableFutureDateKey(storeCalendar, {
      now,
      isStoreClosed: effectiveOrdersMode === 'closed',
    });

    const fallbackFutureKey = firstFutureDateKey || todayKey;
    const futureBounds = getFutureDateTimeBounds(fallbackFutureKey, prepWaitTimeMinutes, isPickup);

    return {
      todayKey,
      requiredWait,
      todayClosingHour,
      isAdminClosedToday,
      isMondayClosedToday,
      isTodayClosed: isTodayClosedBySchedule,
      isTodayCutoffPassed,
      todayMinTimeString,
      todayMaxTimeString,
      firstFutureDateKey,
      tomorrowClosingHour: futureBounds.closingHour,
      tomorrowMinTimeString: futureBounds.minTime,
      tomorrowMaxTimeString: futureBounds.maxTime,
    };
  };

  const bounds = getSchedulingBounds();
  const isTodayUnavailable =
    bounds.isTodayClosed ||
    bounds.isTodayCutoffPassed ||
    effectiveOrdersMode === 'paused_today' ||
    effectiveOrdersMode === 'closed';

  const [scheduledDateKey, setScheduledDateKey] = useState<string>(() => {
    return isTodayUnavailable && bounds.firstFutureDateKey
      ? bounds.firstFutureDateKey
      : bounds.todayKey;
  });
  const [isCalendarExpanded, setIsCalendarExpanded] = useState<boolean>(() => isTodayUnavailable);

  const isFutureDateSelected = scheduledDateKey > bounds.todayKey;
  const activeTimeBounds = isFutureDateSelected
    ? getFutureDateTimeBounds(scheduledDateKey, prepWaitTimeMinutes, isPickup)
    : {
      minTime: bounds.todayMinTimeString,
      maxTime: bounds.todayMaxTimeString,
      closingHour: bounds.todayClosingHour,
    };
  const selectedDateStatus = getCalendarDayStatus(scheduledDateKey, storeCalendar, {
    isTodayCutoffPassed: bounds.isTodayCutoffPassed,
    isTodayPaused: effectiveOrdersMode === 'paused_today',
    isStoreClosed: effectiveOrdersMode === 'closed',
  });
  const isSelectedDateValid = isCalendarDaySelectable(selectedDateStatus);

  const checkoutSchema = React.useMemo(() => createCheckoutSchema(t, locale), [t, locale]);
  const schemaResolver = React.useMemo(() => createZodResolver(checkoutSchema), [checkoutSchema]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: schemaResolver,
    defaultValues: {
      name: '',
      phone: '',
      deliveryMethod: 'delivery',
      zone: 'city',
      city: '',
      street: '',
      house: '',
      apartment: '',
      floor: '',
      entryCode: '',
      paymentMethod: 'blik_online',
      changeFrom: '',
      timingType: 'asap',
      scheduledTime: '',
      comment: '',
    },
  });

  const selectedPayment = watch('paymentMethod');
  const selectedTiming = watch('timingType') || 'asap';
  const selectedScheduledTime = watch('scheduledTime') || '';
  const watchCity = watch('city');
  const watchStreet = watch('street');
  const watchHouse = watch('house');

  const resetAddressDetails = React.useCallback(() => {
    setValue('street', '', { shouldValidate: false });
    setValue('house', '', { shouldValidate: false });
    setValue('apartment', '', { shouldValidate: false });
    setValue('floor', '', { shouldValidate: false });
    setValue('entryCode', '', { shouldValidate: false });
  }, [setValue]);

  const calculateDistanceFee = React.useCallback(async (cityVal?: string, streetVal?: string, houseVal?: string) => {
    const currentCity = cityVal ?? watch('city');
    const currentStreet = streetVal ?? watch('street');
    const currentHouse = houseVal ?? watch('house');

    if (!currentCity || currentCity.trim().length < 2) {
      setDistanceData(null);
      return;
    }

    const latestSettings = useSettingsStore.getState();

    setIsCalculatingDistance(true);
    try {
      const res = await fetch('/api/delivery/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city: currentCity.trim(),
          street: (currentStreet || '').trim(),
          house: (currentHouse || '').trim(),
          baseSuburbFee: latestSettings.suburb10kmFee,
          cityFee: latestSettings.cityStandardFee,
          cityFreeThreshold: latestSettings.cityFreeThreshold,
          maxDeliveryKm: latestSettings.maxDeliveryKm ?? 12,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setDistanceData(data);
      }
    } catch (err) {
      console.warn('Failed to calculate distance:', err);
    } finally {
      setIsCalculatingDistance(false);
    }
  }, [watch, storeSettings.suburb10kmFee, storeSettings.cityStandardFee, storeSettings.cityFreeThreshold, storeSettings.maxDeliveryKm]);

  // Підказки та автокомпліт населених пунктів Свідницького повіту
  const [isCitySuggestionsOpen, setIsCitySuggestionsOpen] = useState(false);

  const filteredTowns = React.useMemo(() => {
    const query = (watchCity || '').trim().toLowerCase();
    if (!query) return [];
    return NEARBY_TOWNS.filter((town) =>
      town.toLowerCase().includes(query) && town.toLowerCase() !== query
    ).slice(0, 6);
  }, [watchCity]);

  const selectCitySuggestion = (town: string) => {
    setValue('city', town, { shouldValidate: true });
    setIsCitySuggestionsOpen(false);
    resetAddressDetails();
    calculateDistanceFee(town, '', '');
  };

  // Підказки та автокомпліт вулиць
  const [isStreetSuggestionsOpen, setIsStreetSuggestionsOpen] = useState(false);

  const filteredStreets = React.useMemo(() => {
    const query = (watchStreet || '').trim().toLowerCase();
    if (!query) return [];
    return POPULAR_STREETS.filter((st) =>
      st.toLowerCase().includes(query) && st.toLowerCase() !== query
    ).slice(0, 6);
  }, [watchStreet]);

  const selectStreetSuggestion = (st: string) => {
    setValue('street', st, { shouldValidate: true });
    setIsStreetSuggestionsOpen(false);
    if (selectedZone === 'suburb') {
      calculateDistanceFee(watchCity, st, watchHouse);
    }
  };

  React.useEffect(() => {
    if (selectedZone !== 'suburb' || deliveryMethod === 'pickup') {
      setDistanceData(null);
    }
  }, [selectedZone, deliveryMethod]);

  // Автоматичний прорахунок дистанції при вводі міста, вулиці або будинку (debounce 550ms)
  React.useEffect(() => {
    if (deliveryMethod === 'pickup' || selectedZone !== 'suburb') return;
    const trimmed = (watchCity || '').trim();
    if (trimmed.length < 3) return;
    const timer = setTimeout(() => {
      calculateDistanceFee(trimmed, watchStreet, watchHouse);
    }, 550);
    return () => clearTimeout(timer);
  }, [watchCity, watchStreet, watchHouse, deliveryMethod, selectedZone, calculateDistanceFee]);

  // При кожному відкритті вікна замовлення актуалізуємо стартову дату (щоб після опівночі сьогоднішній робочий день був доступний одразу!)
  React.useEffect(() => {
    if (!isCheckoutOpen) return;
    if (!isTodayUnavailable) {
      setScheduledDateKey(bounds.todayKey);
      setIsCalendarExpanded(false);
      setValue('timingType', 'asap');
      setValue('scheduledTime', '');
    } else if (bounds.firstFutureDateKey) {
      setScheduledDateKey(bounds.firstFutureDateKey);
      setIsCalendarExpanded(true);
      const fb = getFutureDateTimeBounds(bounds.firstFutureDateKey, prepWaitTimeMinutes, isPickup);
      setValue('timingType', 'scheduled');
      setValue('scheduledTime', fb.minTime, { shouldValidate: true });
    }
  }, [isCheckoutOpen]);

  // Автоматичне перемикання на найближчу відкриту дату, якщо на сьогодні прийом недоступний
  React.useEffect(() => {
    if (storeCalendar.onlyTodayMode && scheduledDateKey > bounds.todayKey) {
      setScheduledDateKey(bounds.todayKey);
      if (!isTodayUnavailable) {
        setValue('scheduledTime', bounds.todayMinTimeString);
      }
      return;
    }

    if (isTodayUnavailable && bounds.firstFutureDateKey) {
      if (scheduledDateKey === bounds.todayKey || !isSelectedDateValid) {
        setScheduledDateKey(bounds.firstFutureDateKey);
        setIsCalendarExpanded(true);
        const fb = getFutureDateTimeBounds(bounds.firstFutureDateKey, prepWaitTimeMinutes, isPickup);
        setValue('timingType', 'scheduled');
        setValue('scheduledTime', fb.minTime, { shouldValidate: true });
      } else if (selectedTiming === 'asap') {
        setValue('timingType', 'scheduled');
        setValue('scheduledTime', activeTimeBounds.minTime, { shouldValidate: true });
      }
    } else if (!isSelectedDateValid && bounds.firstFutureDateKey) {
      setScheduledDateKey(bounds.firstFutureDateKey);
      const fb = getFutureDateTimeBounds(bounds.firstFutureDateKey, prepWaitTimeMinutes, isPickup);
      setValue('scheduledTime', fb.minTime, { shouldValidate: true });
    }
  }, [
    isTodayUnavailable,
    isSelectedDateValid,
    storeCalendar.onlyTodayMode,
    bounds.firstFutureDateKey,
    bounds.todayKey,
    isPickup,
  ]);

  // Обробник швидкого перемикання на календар майбутньої дати (з CartDrawer або банера паузи)
  React.useEffect(() => {
    const handleSetTomorrow = () => {
      if (bounds.firstFutureDateKey) {
        setScheduledDateKey(bounds.firstFutureDateKey);
        setIsCalendarExpanded(true);
        const fb = getFutureDateTimeBounds(bounds.firstFutureDateKey, prepWaitTimeMinutes, isPickup);
        setValue('timingType', 'scheduled');
        setValue('scheduledTime', fb.minTime, { shouldValidate: true });
      }
    };
    window.addEventListener('set-checkout-order-tomorrow', handleSetTomorrow);
    return () => window.removeEventListener('set-checkout-order-tomorrow', handleSetTomorrow);
  }, [bounds.firstFutureDateKey, prepWaitTimeMinutes, isPickup, setValue]);

  // Корекція часу, якщо обрано значення поза межами роботи для обраної дати
  React.useEffect(() => {
    if (selectedScheduledTime && selectedScheduledTime < activeTimeBounds.minTime) {
      setValue('scheduledTime', activeTimeBounds.minTime);
    } else if (selectedScheduledTime && selectedScheduledTime > activeTimeBounds.maxTime) {
      setValue('scheduledTime', activeTimeBounds.maxTime);
    }
  }, [scheduledDateKey, activeTimeBounds.minTime, activeTimeBounds.maxTime, selectedScheduledTime, setValue]);

  // Автоматичне автозаповнення контактів та адреси зі збереженого профілю клієнта + автоактивація ДР
  React.useEffect(() => {
    if (isCheckoutOpen) {
      setPhoneUsedBirthday(false);
      if (customer) {
        if (customer.name) setValue('name', maskName(customer.name));
        if (customer.phone) setValue('phone', maskPhone(customer.phone));

        const currentYear = new Date().getFullYear();
        const usedInProfile = customer.birthdayUsedYear === currentYear;
        checkBirthdayUsedThisYear(customer.phone).then((usedInOrders) => {
          if (usedInProfile || usedInOrders) {
            setIsBirthdayChecked(false);
          } else if (
            storeSettings.birthdayPromo?.enabled !== false &&
            isBirthdayToday(customer.birthDate)
          ) {
            setIsBirthdayChecked(true);
          } else {
            setIsBirthdayChecked(false);
          }
        });

        // Автовибір зони зі збережених даних клієнта
        let clientZone: DeliveryZoneId = 'city';
        const savedZone = customer.defaultAddress?.zone;
        const savedCity = customer.defaultAddress?.city?.trim();

        if (savedZone === 'suburb' || savedZone === 'suburb_10km' || savedZone === 'suburb_5km') {
          clientZone = 'suburb';
        } else if (savedCity && savedCity.toLowerCase() !== 'świdnica' && savedCity.toLowerCase() !== 'swidnica') {
          clientZone = 'suburb';
        }

        setSelectedZone(clientZone);
        setValue('zone', clientZone);

        if (customer.defaultAddress?.city) setValue('city', maskCity(customer.defaultAddress.city));
        if (customer.defaultAddress?.street) setValue('street', maskStreet(customer.defaultAddress.street));
        if (customer.defaultAddress?.house) setValue('house', maskHouse(customer.defaultAddress.house));
        if (customer.defaultAddress?.apartment) setValue('apartment', maskApartment(customer.defaultAddress.apartment));
        if (customer.defaultAddress?.floor) setValue('floor', maskFloor(customer.defaultAddress.floor));
        if (customer.defaultAddress?.entryCode) setValue('entryCode', maskEntryCode(customer.defaultAddress.entryCode));
      } else {
        setIsBirthdayChecked(false);
        // За замовчуванням завжди Свідниця
        setSelectedZone('city');
        setValue('zone', 'city');
      }
    }
  }, [isCheckoutOpen, customer, setValue, checkBirthdayUsedThisYear, storeSettings.birthdayPromo?.enabled]);

  // Перевірка по введеному номеру телефону, чи вже була використана знижка ДР цього року
  const watchPhoneVal = watch('phone');
  React.useEffect(() => {
    const digits = getRawPhoneDigits(watchPhoneVal || '');
    if (digits.length === 9) {
      checkPhoneUsedBirthdayThisYear(digits).then((used) => {
        setPhoneUsedBirthday(used);
        if (used) setIsBirthdayChecked(false);
      });
    } else {
      setPhoneUsedBirthday(false);
    }
  }, [watchPhoneVal]);

  const onSubmit = async (values: CheckoutFormValues) => {
    // Якщо заклад повністю зачинено (відпустка / аварія) — замовлення заборонені взагалі
    if (effectiveOrdersMode === 'closed') {
      return;
    }

    // Якщо прийом замовлень призупинено в адмінці через перевантаження кухні — дозволено ТІЛЬКИ майбутні відкриті дати
    if (effectiveOrdersMode === 'paused_today' && (!isFutureDateSelected || !isSelectedDateValid || values.timingType !== 'scheduled')) {
      return;
    }

    // Якщо прийом замовлень на сьогодні недоступний — забороняємо ASAP; для обраної дати перевіряємо її валідність у календарі
    if (isTodayUnavailable && values.timingType === 'asap') {
      return;
    }
    if (values.timingType === 'scheduled' && !isSelectedDateValid) {
      return;
    }

    // Блокуємо доставку курʼєром, якщо адреса за межами дозволеного радіусу доставки
    if (values.deliveryMethod === 'delivery' && selectedZone === 'suburb') {
      if (isDeliveryOutOfRange) {
        return;
      }
      if (!distanceData && values.city && values.city.trim().length >= 2) {
        try {
          const latestSettings = useSettingsStore.getState();
          const checkRes = await fetch('/api/delivery/calculate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              city: values.city.trim(),
              street: (values.street || '').trim(),
              house: (values.house || '').trim(),
              baseSuburbFee: latestSettings.suburb10kmFee,
              cityFee: latestSettings.cityStandardFee,
              cityFreeThreshold: latestSettings.cityFreeThreshold,
              maxDeliveryKm: latestSettings.maxDeliveryKm ?? 12,
            }),
          });
          if (checkRes.ok) {
            const checkData = await checkRes.json();
            const checkMaxKm = checkData?.maxDeliveryKm ?? latestSettings.maxDeliveryKm ?? 12;
            setDistanceData(checkData);
            if (checkData?.isOutOfRange || (checkData?.distanceKm && checkData.distanceKm > checkMaxKm)) {
              return;
            }
          }
        } catch { }
      }
    }

    setIsSubmitting(true);
    setOrderSubmitError(null);
    try {
      const orderId = `MS-${Math.floor(100000 + Math.random() * 900000)}`;

      const chosenTimeStr = values.scheduledTime || activeTimeBounds.minTime;
      const finalScheduledTime = values.timingType === 'scheduled'
        ? (isFutureDateSelected
          ? `${formatScheduledDateLabel(scheduledDateKey, locale)}, ${chosenTimeStr}`
          : chosenTimeStr)
        : undefined;

      const orderData: Order = {
        id: orderId,
        name: maskName(values.name),
        phone: getRawPhoneDigits(values.phone),
        deliveryMethod: values.deliveryMethod,
        address:
          values.deliveryMethod === 'delivery'
            ? {
              zone: selectedZone,
              city: selectedZone === 'suburb' ? maskCity(values.city || '') : 'Świdnica',
              street: maskStreet(values.street || ''),
              house: maskHouse(values.house || ''),
              apartment: values.apartment ? maskApartment(values.apartment) : undefined,
              floor: values.floor ? maskFloor(values.floor) : undefined,
              entryCode: values.entryCode ? maskEntryCode(values.entryCode) : undefined,
            }
            : undefined,
        paymentMethod: values.paymentMethod,
        changeFrom: values.changeFrom ? maskChangeFrom(values.changeFrom) : undefined,
        comment: [
          isBirthdayApplied
            ? `[🎂 URODZINY -${birthdayPromo.discountPercent || 10}% (-${birthdayDiscount} zł) | SPRAWDZIĆ DOKUMENT!]`
            : '',
          firstOrderDiscount > 0
            ? `[1. ZAMÓWIENIE: -${firstOrderPromo?.discountPercent || 10}% (-${firstOrderDiscount} zł)]`
            : '',
          values.comment || '',
        ]
          .filter(Boolean)
          .join(' ')
          .trim() || undefined,
        personsCount,
        timingType: values.timingType,
        scheduledDate: values.timingType === 'scheduled' ? scheduledDateKey : bounds.todayKey,
        scheduledTime: finalScheduledTime,
        items,
        subtotal,
        deliveryFee,
        firstOrderDiscount: firstOrderDiscount > 0 ? firstOrderDiscount : undefined,
        isBirthday: isBirthdayApplied || undefined,
        birthdayDiscount: birthdayDiscount > 0 ? birthdayDiscount : undefined,
        total,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };

      const elapsedMs = Math.max(0, Date.now() - formOpenedAtRef.current);
      const orderResult = await createOrder(orderData, {
        hp: hpRef,
        elapsedMs,
      });

      if (!orderResult.success) {
        if (orderResult.errorCode === 'invalidPhone') {
          setOrderSubmitError(
            locale === 'pl'
              ? 'Proszę podać prawidłowy numer telefonu.'
              : 'Будь ласка, введіть коректний номер телефону.'
          );
        } else if (orderResult.errorCode === 'dateClosed' || orderResult.errorCode === 'onlyTodayMode' || orderResult.errorCode === 'storeClosed') {
          setOrderSubmitError(
            locale === 'pl'
              ? 'Wybrany dzień jest niedostępny do zamówień online. Wybierz inną datę w kalendarzu.'
              : 'Обрана дата недоступна для онлайн-замовлень. Будь ласка, оберіть іншу дату в календарі.'
          );
        } else if (orderResult.errorCode === 'rateLimited') {
          setOrderSubmitError(
            locale === 'pl'
              ? 'Zbyt wiele zamówień w krótkim czasie. Spróbuj ponownie za kilka minut lub zadzwoń do lokalu.'
              : 'Забагато замовлень за короткий час. Спробуйте через кілька хвилин або зателефонуйте нам.'
          );
        } else {
          setOrderSubmitError(
            locale === 'pl'
              ? 'Nie udało się wysłać zamówienia. Spróbuj ponownie.'
              : 'Не вдалося оформити замовлення. Спробуйте ще раз.'
          );
        }
        return;
      }

      if (orderResult.silentDrop) {
        setCreatedOrder(orderData);
        clearCart();
        return;
      }

      // Якщо використано знижку на перше замовлення, миттєво знімаємо право на повторну знижку
      if (firstOrderDiscount > 0) {
        useCustomerStore.setState({ isFirstOrderEligible: false });
      }

      // Якщо використано знижку ДР — фіксуємо це в профілі та знімаємо банер над хедером
      const todayIso = new Date().toISOString().slice(0, 10);
      const currentYear = new Date().getFullYear();
      if (isBirthdayApplied) {
        useCustomerStore.setState({ isBirthdayUsedThisYear: true });
      }

      // Запам'ятовуємо або оновлюємо дані клієнта та адресу для майбутніх замовлень
      try {
        const addressObj: OrderAddress | undefined = values.deliveryMethod === 'delivery' && values.street ? {
          zone: selectedZone,
          city: selectedZone === 'suburb' ? maskCity(values.city || '') : 'Świdnica',
          street: values.street,
          house: values.house || '',
          apartment: values.apartment || undefined,
          floor: values.floor || undefined,
          entryCode: values.entryCode || undefined,
        } : (customer?.defaultAddress);

        if (customer) {
          const formPhoneDigits = getRawPhoneDigits(values.phone || '');
          const accountPhoneDigits = getRawPhoneDigits(customer.phone || '');
          const isSameAccountPhone =
            Boolean(formPhoneDigits) &&
            Boolean(accountPhoneDigits) &&
            formPhoneDigits === accountPhoneDigits;

          if (isSameAccountPhone) {
            updateProfile({
              name: customer.name || values.name,
              phone: customer.phone,
              defaultAddress: addressObj,
              ...(isBirthdayApplied
                ? {
                  birthDate: customer.birthDate || todayIso,
                  birthdayUsedYear: currentYear,
                }
                : {}),
            });
          } else if (isBirthdayApplied) {
            // Замовлення оформлено на інший номер (напр., для друга/чоловіка) —
            // НЕ перезаписуємо ім'я, телефон і адресу власника акаунту!
            updateProfile({
              birthDate: customer.birthDate || todayIso,
              birthdayUsedYear: currentYear,
            });
          }
        } else {
          // Якщо клієнт замовляє без реєстрації — зберігаємо його в таблицю гостей (public.guests) за мобільним номером разом з ім'ям та адресою
          await upsertGuestFromOrder(orderData);
        }
      } catch (e) {
        console.warn('Customer auto-save notice:', e);
      }

      // Запуск феєрверку конфеті
      try {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#e50914', '#eab308', '#ffffff', '#22c55e'],
        });
      } catch {
        // ігноруємо помилки confetti на деяких оточеннях
      }

      setCreatedOrder(orderData);
      clearCart();
    } catch (error) {
      console.error('Order checkout error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setIsCheckoutOpen(false);
    if (createdOrder) {
      setCreatedOrder(null);
      setIsBirthdayChecked(false);
      reset();
    }
  };

  return (
    <Dialog
      isOpen={isCheckoutOpen}
      onClose={handleClose}
      title={
        createdOrder ? (
          <span className="flex items-center gap-2 text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
            {t.checkout.successTitle}
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#e50914]" />
            {t.checkout.title}
          </span>
        )
      }
      maxWidth="max-w-2xl"
    >
      {createdOrder ? (
        /* Екран успіху після оформлення замовлення */
        <div className="py-4 sm:py-5 text-center space-y-5">
          <div className="inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shadow-lg shadow-emerald-500/20 mx-auto animate-in zoom-in">
            <Check className="w-8 h-8 sm:w-10 sm:h-10 stroke-[3] text-emerald-400" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-xl sm:text-2xl font-black text-white">
              {t.checkout.successTitle}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-300 max-w-md mx-auto leading-relaxed">
              {t.checkout.successMessage}
            </p>
          </div>

          {/* Інформаційна картка замовлення у формі клинка */}
          <div
            style={{
              clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
            }}
            className="max-w-md mx-auto p-4 sm:p-5 bg-[#171722] border border-white/10 text-left space-y-2.5"
          >
            <div className="flex justify-between items-center pb-2 border-b border-white/5">
              <span className="text-xs text-zinc-400">{t.checkout.orderNumber}</span>
              <span className="text-sm font-black text-[#e50914]">{createdOrder.id}</span>
            </div>

            <div className="flex justify-between items-center pb-2 border-b border-white/5">
              <span className="text-xs text-zinc-400">{t.checkout.deliveryMethod}</span>
              <span className="text-xs font-bold text-white">
                {createdOrder.deliveryMethod === 'delivery'
                  ? t.checkout.delivery
                  : (pickupDiscountAmount > 0)
                    ? `${t.checkout.pickup} (-${brandTheme.delivery.pickupDiscountPercent}%)`
                    : t.checkout.pickup}
              </span>
            </div>

            <div className="flex justify-between items-center pb-2 border-b border-white/5">
              <span className="text-xs text-zinc-400">
                {createdOrder.timingType === 'scheduled' && createdOrder.scheduledTime
                  ? (createdOrder.deliveryMethod === 'pickup'
                    ? (locale === 'pl' ? 'Zaplanowany odbiór' : 'Запланований самовивіз')
                    : (locale === 'pl' ? 'Zaplanowana dostawa' : 'Запланована доставка'))
                  : (createdOrder.deliveryMethod === 'pickup'
                    ? ((t.checkout as any).estimatedPickupTime || (locale === 'pl' ? 'Czas gotowości do odbioru' : 'Час готовності замовлення'))
                    : (t.checkout.estimatedTime || (locale === 'pl' ? 'Czas dostawy' : 'Час доставки')))}
              </span>
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {createdOrder.timingType === 'scheduled' && createdOrder.scheduledTime
                  ? `${locale === 'pl' ? 'na godz.' : 'на'} ${createdOrder.scheduledTime}`
                  : (createdOrder.deliveryMethod === 'delivery'
                    ? `~${prepWaitTimeMinutes + 15} ${locale === 'pl' ? 'min' : 'хв'}`
                    : `~${prepWaitTimeMinutes} ${locale === 'pl' ? 'min' : 'хв'}`)}
              </span>
            </div>

            {createdOrder.birthdayDiscount && createdOrder.birthdayDiscount > 0 ? (
              <div className="flex justify-between items-center pb-2 border-b border-white/5 text-rose-400">
                <span className="text-xs font-medium flex items-center gap-1">
                  <Cake className="w-3.5 h-3.5 shrink-0" />
                  <span>{locale === 'pl' ? 'Rabat urodzinowy (-10%)' : 'Знижка до Дня народження (-10%)'}</span>
                </span>
                <span className="text-xs font-bold">-{createdOrder.birthdayDiscount} zł</span>
              </div>
            ) : null}

            {createdOrder.firstOrderDiscount && createdOrder.firstOrderDiscount > 0 ? (
              <div className="flex justify-between items-center pb-2 border-b border-white/5 text-emerald-400">
                <span className="text-xs font-medium">
                  {locale === 'pl' ? 'Zniżka powitalna (-10%)' : 'Знижка привітальна (-10%)'}
                </span>
                <span className="text-xs font-bold">-{createdOrder.firstOrderDiscount} zł</span>
              </div>
            ) : null}

            <div className="flex justify-between items-center pt-1 text-base font-extrabold text-white">
              <span>{t.checkout.orderSummary}</span>
              <span className="text-[#e50914]">{formatPrice(createdOrder.total, locale)}</span>
            </div>
          </div>

          {/* Лагідне запрошення до реєстрації / входу для гостей після замовлення */}
          {!customer && (
            <div
              style={{
                clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
              }}
              className="max-w-md mx-auto p-4 sm:p-5 bg-gradient-to-br from-[#1b151c] via-[#151520] to-[#12121a] border border-[#e50914]/35 text-left space-y-3 shadow-lg shadow-black/50"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 flex items-center justify-center text-[#ff4d58] shrink-0 mt-0.5">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h4 className="text-xs sm:text-sm font-black text-white leading-snug">
                    {locale === 'pl'
                      ? 'Zapisz swój adres i historię zamówień!'
                      : 'Збережіть свою адресу та історію замовлень!'}
                  </h4>
                  <p className="text-[11px] sm:text-xs text-zinc-300 leading-relaxed">
                    {locale === 'pl'
                      ? 'Zarejestruj się lub zaloguj — to pozwoli zachować Twój adres dostawy oraz historię zamówień na kolejne wizyty.'
                      : 'Зареєструйтесь або увійдіть у кабінет — це дасть можливість зберегти вашу адресу доставки та історію замовлень для наступних разів.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const orderName = createdOrder.name;
                    const orderPhone = createdOrder.phone;
                    handleClose();
                    window.dispatchEvent(
                      new CustomEvent('open-customer-auth', {
                        detail: { mode: 'register', name: orderName, phone: orderPhone },
                      })
                    );
                    useCustomerStore.getState().setOpen(true);
                  }}
                  style={{
                    clipPath: 'polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px)',
                  }}
                  className="py-2.5 px-3 bg-[#e50914] hover:bg-[#f4222d] text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md shadow-[#e50914]/25 active:scale-95 select-none"
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>{locale === 'pl' ? 'Rejestracja' : 'Зареєструватись'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const orderPhone = createdOrder.phone;
                    handleClose();
                    window.dispatchEvent(
                      new CustomEvent('open-customer-auth', {
                        detail: { mode: 'login', phone: orderPhone },
                      })
                    );
                    useCustomerStore.getState().setOpen(true);
                  }}
                  style={{
                    clipPath: 'polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px)',
                  }}
                  className="py-2.5 px-3 bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 select-none"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0 text-zinc-300" />
                  <span>{locale === 'pl' ? 'Zaloguj się' : 'Увійти'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="w-full max-w-md mx-auto space-y-2.5">
            <button
              onClick={handleClose}
              style={{
                clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
              }}
              className="w-full py-3.5 px-6 bg-[#e50914] hover:bg-[#f4222d] text-white font-black text-sm shadow-lg shadow-[#e50914]/30 hover:shadow-[#e50914]/50 transition-all cursor-pointer select-none"
            >
              {t.checkout.backToMenu}
            </button>

            <a
              href={brandTheme.contacts.googleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
              }}
              className="w-full py-3 px-4 bg-white/[0.08] hover:bg-white/[0.14] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer select-none"
            >
              <svg className="w-4 h-4 text-[#e50914] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 1.75l3.09 6.51 7.18.91-5.27 4.97 1.35 7.11L12 17.75l-6.35 3.5 1.35-7.11L1.73 9.17l7.18-.91L12 1.75z" />
              </svg>
              <span>
                {locale === 'pl'
                  ? 'Smakowało? Oceń nas w Google (4.9)'
                  : 'Сподобалось? Залиште відгук у Google (4.9)'}
              </span>
            </a>
          </div>
        </div>
      ) : (
        /* Форма замовлення */
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5 sm:space-y-4 max-w-full">
          {/* Тихе Honeypot-поле для відсікання автоматичних ботів (невидиме для клієнтів, без автозаповнення) */}
          <div
            aria-hidden="true"
            className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden opacity-0 pointer-events-none"
          >
            <label htmlFor="ms_hp_ref">Reference</label>
            <input
              id="ms_hp_ref"
              name="hp_ref"
              type="text"
              value={hpRef}
              onChange={(e) => setHpRef(e.target.value)}
              tabIndex={-1}
              autoComplete="new-password"
            />
          </div>

          {orderSubmitError && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/60 flex items-center gap-2.5 text-xs text-red-200 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{orderSubmitError}</span>
            </div>
          )}
          {/* Попередження, якщо прийом замовлень призупинено з адмінки */}
          {effectiveOrdersMode === 'closed' ? (
            <div className="p-3 sm:p-3.5 rounded-xl bg-red-950/40 border border-red-500/50 flex items-start justify-between gap-3 text-xs animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5 text-red-200">
                <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-white text-xs sm:text-sm">
                    {locale === 'pl' ? 'Lokal tymczasowo zamknięty' : 'Заклад тимчасово зачинено'}
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-snug">
                    {locale === 'pl'
                      ? 'Przyjmowanie zamówień online zostało wstrzymane (przerwa techniczna / urlop). Przepraszamy za utrudnienia i zapraszamy wkrótce! W razie pytań zadzwoń do lokalu:'
                      : 'Прийом онлайн-замовлень тимчасово призупинено (технічна перерва / відпустка). Перепрошуємо за незручності та чекаємо вас незабаром! У разі запитань зателефонуйте:'}{' '}
                    <a href={`tel:${brandTheme.contacts.phoneRaw}`} className="text-red-400 font-bold hover:underline">
                      {brandTheme.contacts.phone}
                    </a>
                  </p>
                </div>
              </div>
            </div>
          ) : effectiveOrdersMode === 'paused_today' ? (
            <div className="p-3 sm:p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-3 text-xs animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5 text-amber-200">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-white text-xs sm:text-sm">
                    {locale === 'pl' ? 'Zamówienia na dzisiaj wstrzymane' : 'Замовлення на сьогодні призупинено'}
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-snug">
                    {isFutureDateSelected && selectedTiming === 'scheduled' && isSelectedDateValid
                      ? (locale === 'pl'
                        ? `Dziękujemy! Przygotujemy Twoje zamówienie na ${formatScheduledDateLabel(scheduledDateKey, locale)} na wskazaną godzinę.`
                        : `Дякуємо! Ми приготуємо ваше замовлення на ${formatScheduledDateLabel(scheduledDateKey, locale)} точно на вказаний час.`)
                      : bounds.firstFutureDateKey
                        ? (locale === 'pl'
                          ? 'Kuchnia jest dziś przeciążona. Wybierz inny dostępny dzień w kalendarzu lub zadzwoń do lokalu:'
                          : 'Кухня на сьогодні перевантажена. Оберіть інший доступний день у календарі або зателефонуйте:')
                        : (locale === 'pl'
                          ? 'Przyjmowanie zamówień na dzisiaj zostało wstrzymane. W razie pytań zadzwoń do lokalu:'
                          : 'Прийом замовлень на сьогодні призупинено. З питань замовлення телефонуйте:')}{' '}
                    <a href={`tel:${brandTheme.contacts.phoneRaw}`} className="text-amber-400 font-bold hover:underline">
                      {brandTheme.contacts.phone}
                    </a>
                  </p>
                </div>
              </div>

              {bounds.firstFutureDateKey && (!isFutureDateSelected || selectedTiming !== 'scheduled') && (
                <button
                  type="button"
                  onClick={() => {
                    if (!bounds.firstFutureDateKey) return;
                    setScheduledDateKey(bounds.firstFutureDateKey);
                    const fb = getFutureDateTimeBounds(bounds.firstFutureDateKey, prepWaitTimeMinutes, isPickup);
                    setValue('timingType', 'scheduled');
                    setValue('scheduledTime', fb.minTime);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-xs shrink-0 transition-all cursor-pointer shadow-sm select-none active:scale-95 whitespace-nowrap"
                >
                  {locale === 'pl' ? 'Wybierz inną datę' : 'Обрати дату'}
                </button>
              )}
            </div>
          ) : null}

          {/* Вибір: Доставка чи Самовивіз у формі клинка */}
          <div>
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  setDeliveryMethod('delivery');
                  setValue('deliveryMethod', 'delivery');
                }}
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                }}
                className={`flex items-center justify-center gap-2 p-2.5 sm:p-3 border text-center transition-all cursor-pointer select-none ${deliveryMethod === 'delivery'
                  ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-xs'
                  : 'bg-[#181822] border-white/5 text-zinc-400 hover:text-white'
                  }`}
              >
                <Truck className={`w-4 h-4 shrink-0 ${deliveryMethod === 'delivery' ? 'text-[#e50914]' : ''}`} />
                <div className="text-left">
                  <div className="font-bold text-xs sm:text-sm leading-none">{t.checkout.delivery}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">~{prepWaitTimeMinutes + 15} {locale === 'pl' ? 'min' : 'хв'}</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDeliveryMethod('pickup');
                  setValue('deliveryMethod', 'pickup');
                }}
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                }}
                className={`flex items-center justify-center gap-2 p-2.5 sm:p-3 border text-center transition-all cursor-pointer select-none ${deliveryMethod === 'pickup'
                  ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-xs'
                  : 'bg-[#181822] border-white/5 text-zinc-400 hover:text-white'
                  }`}
              >
                <Store className={`w-4 h-4 shrink-0 ${deliveryMethod === 'pickup' ? 'text-[#e50914]' : ''}`} />
                <div className="text-left">
                  <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm leading-none">
                    <span>{t.checkout.pickup}</span>
                    {!hasDiscountedItem && !isBirthdayApplied && (
                      <span className="text-[9px] bg-emerald-500/20 text-emerald-400 px-1 py-0.2 rounded font-black">-{brandTheme.delivery.pickupDiscountPercent}%</span>
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">~{prepWaitTimeMinutes} {locale === 'pl' ? 'min' : 'хв'}</div>
                </div>
              </button>
            </div>
          </div>

          {/* Контактні дані: компактні інпути з масками */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            <Input
              label={t.checkout.name}
              id="customer-name"
              placeholder={t.checkout.namePlaceholder}
              error={errors.name?.message}
              className="h-9 sm:h-9.5 text-xs sm:text-sm"
              maxLength={40}
              {...register('name', {
                onChange: (e) => {
                  const cleaned = maskName(e.target.value);
                  e.target.value = cleaned;
                  setValue('name', cleaned, { shouldValidate: true });
                },
              })}
            />
            <Input
              label={t.checkout.phone}
              id="customer-phone"
              type="tel"
              placeholder="000 000 000"
              error={errors.phone?.message}
              className="h-9 sm:h-9.5 text-xs sm:text-sm font-mono tracking-wider"
              maxLength={11}
              {...register('phone', {
                onChange: (e) => {
                  const formatted = maskPhone(e.target.value);
                  e.target.value = formatted;
                  setValue('phone', formatted, { shouldValidate: true });
                },
              })}
            />
          </div>

          {/* Чекбокс знижки на День народження (за замовчуванням неактивний, 1 раз на рік) */}
          {birthdayPromo.enabled !== false && (
            isBirthdayBlocked ? (
              <div className="flex items-center gap-2 p-2.5 rounded-xl border border-white/10 bg-[#14141c]/60 text-[11px] text-zinc-400">
                <Cake className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span>
                  {locale === 'pl'
                    ? 'Rabat urodzinowy (-10%) został już wykorzystany w tym roku.'
                    : 'Знижка до Дня народження (-10%) вже використана цього року.'}
                </span>
              </div>
            ) : (
              <label
                htmlFor="birthday-discount-checkbox"
                className={cn(
                  'flex items-start gap-2.5 p-2.5 sm:p-3 rounded-xl border transition-all cursor-pointer select-none',
                  isBirthdayChecked
                    ? 'bg-[#e50914]/15 border-[#e50914] shadow-sm shadow-[#e50914]/15'
                    : 'bg-[#14141c] border-white/10 hover:border-white/20'
                )}
              >
                <input
                  id="birthday-discount-checkbox"
                  type="checkbox"
                  checked={isBirthdayChecked}
                  onChange={(e) => setIsBirthdayChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#0d0d12] text-[#e50914] accent-[#e50914] cursor-pointer shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Cake className={cn('w-3.5 h-3.5 shrink-0', isBirthdayChecked ? 'text-[#ff4d58]' : 'text-zinc-400')} />
                    <span className="text-xs sm:text-sm font-bold text-white leading-tight">
                      {locale === 'pl'
                        ? `Mam dziś urodziny (-${birthdayPromo.discountPercent || 10}%)`
                        : `У мене сьогодні день народження (-${birthdayPromo.discountPercent || 10}%)`}
                    </span>
                  </div>
                  <p className="text-[10.5px] sm:text-[11px] text-zinc-400 leading-snug">
                    {locale === 'pl'
                      ? 'Rabat obowiązuje po okazaniu dokumentu potwierdzającego datę urodzenia przy odbiorze / u kuriera. Nie łączy się z zestawami promocyjnymi, innymi promocjami i rabatem za odbiór osobisty (-5%).'
                      : 'Знижка діє за наявності документа, що підтверджує дату народження, при отриманні / у курʼєра. Не сумується з акційними наборами, іншими знижками та самовивозом (-5%).'}
                  </p>
                  {isBirthdayChecked && birthdayEligibleSubtotal === 0 && (
                    <p className="text-[10.5px] font-semibold text-amber-400 pt-0.5">
                      {locale === 'pl'
                        ? 'Wszystkie pozycje w koszyku to zestawy lub produkty promocyjne (rabat urodzinowy nalicza się na pozycje standardowe).'
                        : 'Усі позиції в кошику вже є акційними (знижка на день народження діє тільки на стандартні позиції меню).'}
                    </p>
                  )}
                </div>
              </label>
            )
          )}

          {/* Адреса доставки (тільки при доставці) */}
          {deliveryMethod === 'delivery' && (
            <div className="space-y-2.5 p-2.5 sm:p-3 rounded-xl bg-[#161620] border border-white/5">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#e50914]" />
                <span className="text-[11px] font-bold text-white uppercase tracking-wider">
                  {t.checkout.addressTitle}
                </span>
              </div>

              {/* Вибір зони доставки */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                  {locale === 'pl' ? 'Strefa dostawy' : 'Зона доставки'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {/* 1. Свідниця */}
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedZone !== 'city') {
                        setSelectedZone('city');
                        setValue('zone', 'city');
                        setValue('city', 'Świdnica');
                        resetAddressDetails();
                        setDistanceData(null);
                      }
                    }}
                    className={cn(
                      'p-2 sm:p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                      selectedZone === 'city'
                        ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-sm shadow-[#e50914]/20'
                        : 'bg-[#121218] border-white/10 text-zinc-400 hover:text-white hover:border-white/20'
                    )}
                  >
                    <div className="text-xs sm:text-sm font-bold text-white flex items-center justify-between">
                      <span>Świdnica</span>
                      {selectedZone === 'city' && <span className="w-2 h-2 rounded-full bg-[#e50914] shadow-sm shadow-[#e50914]" />}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-zinc-400 mt-0.5 leading-tight">
                      {subtotal >= storeSettings.cityFreeThreshold
                        ? (locale === 'pl' ? 'Darmowa dostawa' : 'Безкоштовно')
                        : `${storeSettings.cityStandardFee} zł (od ${storeSettings.cityFreeThreshold} zł gratis)`}
                    </div>
                  </button>

                  {/* 2. За місто */}
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedZone !== 'suburb') {
                        setSelectedZone('suburb');
                        setValue('zone', 'suburb');
                        setValue('city', '');
                        resetAddressDetails();
                        setDistanceData(null);
                      }
                    }}
                    className={cn(
                      'p-2 sm:p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                      selectedZone === 'suburb'
                        ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-sm shadow-[#e50914]/20'
                        : 'bg-[#121218] border-white/10 text-zinc-400 hover:text-white hover:border-white/20'
                    )}
                  >
                    <div className="text-xs sm:text-sm font-bold text-white flex items-center justify-between">
                      <span>{locale === 'pl' ? 'Za miastem' : 'За місто'}</span>
                      {selectedZone === 'suburb' && <span className="w-2 h-2 rounded-full bg-[#e50914] shadow-sm shadow-[#e50914]" />}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-zinc-400 mt-0.5 leading-tight">
                      {distanceData && !isDeliveryOutOfRange
                        ? `${effectiveSuburbDeliveryPrice} zł (~${distanceData.distanceKm} km)`
                        : `${storeSettings.suburb10kmFee} zł (+1 zł/km)`}
                    </div>
                  </button>
                </div>
              </div>

              {/* Інформаційна плашка прорахунку доставки за місто або попередження про перевищення радіусу */}
              {selectedZone === 'suburb' && (
                <div
                  className={cn(
                    'p-2.5 sm:p-3 rounded-xl border text-xs space-y-2 animate-in fade-in duration-200',
                    isDeliveryOutOfRange
                      ? 'bg-red-950/40 border-[#e50914] shadow-md shadow-red-950/30'
                      : 'bg-amber-500/10 border-amber-500/30'
                  )}
                >
                  <div className="flex items-center justify-between text-white font-bold gap-2">
                    <div className={cn('flex items-center gap-1.5', isDeliveryOutOfRange ? 'text-[#ff4d58]' : 'text-amber-400')}>
                      {isCalculatingDistance ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : isDeliveryOutOfRange ? (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      ) : (
                        <Navigation className="w-4 h-4 shrink-0" />
                      )}
                      <span className="text-xs sm:text-sm font-black">
                        {isCalculatingDistance
                          ? (locale === 'pl' ? 'Obliczanie trasy OSRM...' : 'Розрахунок маршруту по карті...')
                          : isDeliveryOutOfRange
                            ? (locale === 'pl'
                              ? `Poza strefą dostawy (~${distanceData?.distanceKm} km)`
                              : `Поза зоною доставки (~${distanceData?.distanceKm} км)`)
                            : distanceData
                              ? (distanceData.precisionLevel === 'city'
                                ? (locale === 'pl'
                                  ? `Centrum ${distanceData.cityName || 'miejscowości'}: ~${distanceData.distanceKm} km`
                                  : `До центру ${distanceData.cityName || 'міста'}: ~${distanceData.distanceKm} км`)
                                : distanceData.precisionLevel === 'street'
                                  ? (locale === 'pl'
                                    ? `Początek ul. ${distanceData.streetName || ''}: ~${distanceData.distanceKm} km`
                                    : `Початок вул. ${distanceData.streetName || ''}: ~${distanceData.distanceKm} км`)
                                  : (locale === 'pl'
                                    ? `Dokładny adres (${distanceData.houseNumber || ''}): ~${distanceData.distanceKm} km`
                                    : `Точна адреса (буд. ${distanceData.houseNumber || ''}): ~${distanceData.distanceKm} км`))
                              : (locale === 'pl' ? 'Dostawa za miasto' : 'Доставка за місто')}
                      </span>
                    </div>

                    {!isDeliveryOutOfRange && (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-baseline gap-1">
                          <span className="text-[10px] text-zinc-400 uppercase font-semibold">
                            {locale === 'pl' ? 'Koszt:' : 'Вартість:'}
                          </span>
                          <span className="text-amber-300 font-black text-sm sm:text-base">
                            {distanceData ? `${effectiveSuburbDeliveryPrice} zł` : `od ${storeSettings.suburb10kmFee} zł`}
                          </span>
                        </div>

                        {watchCity && watchCity.trim().length >= 2 && (
                          <button
                            type="button"
                            onClick={() => calculateDistanceFee()}
                            disabled={isCalculatingDistance}
                            className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[10px] font-bold border border-amber-500/40 transition-all cursor-pointer"
                          >
                            {locale === 'pl' ? 'Przelicz' : 'Розрахувати'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isDeliveryOutOfRange ? (
                    <div className="space-y-2">
                      <p className="text-[11px] text-red-200 leading-snug font-medium">
                        {distanceData?.cityNotFound
                          ? (locale === 'pl'
                            ? 'Nie znaleziono podanej miejscowości w rejonie dostaw. Dostawa kurierem niemożliwa — dostępny wyłącznie odbiór osobisty w lokalu.'
                            : 'Не вдалося знайти вказаний населений пункт на карті. Доставка курʼєром неможлива — доступний лише самовивіз із закладу.')
                          : (locale === 'pl'
                            ? `Dostawa kurierem obowiązuje w promieniu do ${maxDeliveryKm} km od lokalu (~${distanceData?.distanceKm} km). Dla tej miejscowości dostępny jest wyłącznie odbiór osobisty.`
                            : `Доставка курʼєром діє в радіусі до ${maxDeliveryKm} км від закладу (~${distanceData?.distanceKm} км). Для цього населеного пункту доступний лише самовивіз.`)}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryMethod('pickup');
                          setValue('deliveryMethod', 'pickup');
                        }}
                        style={{
                          clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                        }}
                        className="w-full sm:w-auto px-3.5 py-1.5 bg-[#e50914] hover:bg-[#f4222d] text-white font-black text-[11px] uppercase tracking-wider transition-all cursor-pointer shadow-sm shadow-[#e50914]/30 flex items-center justify-center gap-1.5"
                      >
                        <Store className="w-3.5 h-3.5" />
                        <span>
                          {locale === 'pl'
                            ? 'Zmień na odbiór osobisty'
                            : 'Перемкнути на самовивіз'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-300 leading-snug">
                      {distanceData?.streetNotFoundOnMap
                        ? (locale === 'pl'
                          ? `Wyliczono trasę do centrum (${distanceData.cityName}): ~${distanceData.distanceKm} km (${effectiveSuburbDeliveryPrice} zł). Kurier dowiezie pod podany adres.`
                          : `Вартість розраховано до центру (${distanceData.cityName}): ~${distanceData.distanceKm} км (${effectiveSuburbDeliveryPrice} zł). Курʼєр доставить за вказаною адресою.`)
                        : distanceData?.isFallback
                          ? (locale === 'pl'
                            ? 'Nie znaleziono dokładnie tej miejscowości na mapie. Wybierz miejscowość z listy podpowiedzi lub wpisz ulicę.'
                            : 'Не вдалося точно знайти населений пункт на карті. Оберіть зі списку підказок або уточніть вулицю.')
                          : distanceData
                            ? (distanceData.precisionLevel === 'city'
                              ? (locale === 'pl'
                                ? `Wyliczono do centrum (${distanceData.cityName}). Wpisz ulicę oraz numer domu, aby doprecyzować trasę.`
                                : `Розраховано до центру (${distanceData.cityName}). Вкажіть вулицю та номер будинку для точного розрахунку.`)
                              : distanceData.precisionLevel === 'street'
                                ? (locale === 'pl'
                                  ? `Wyliczono do początku ulicy. Wpisz numer domu dla ostatecznej wyceny.`
                                  : `Розраховано до початку вулиці. Вкажіть номер будинку для фінальної ціни.`)
                                : (locale === 'pl'
                                  ? `Dokładna trasa pod wskazany dom (${storeSettings.suburb10kmFee} zł baza + ${suburbExtraKm} zł za dodatkowe km).`
                                  : `Точний маршрут за адресою (${storeSettings.suburb10kmFee} zł база + ${suburbExtraKm} zł за км понад 4.5 км).`))
                            : (locale === 'pl'
                              ? `Wpisz miejscowość poniżej — system natychmiast wyliczy dystans i cenę do centrum (od ${storeSettings.suburb10kmFee} zł + 1 zł/km).`
                              : `Вкажіть населений пункт нижче — система одразу прорахує відстань і ціну до центру (від ${storeSettings.suburb10kmFee} zł + 1 zł/км).`)}
                    </p>
                  )}
                </div>
              )}

              {/* Поле для вводу населеного пункту з автокомплітом та швидким вибором */}
              {selectedZone === 'suburb' && (
                <div className="animate-in fade-in duration-200 relative">
                  <Input
                    label={locale === 'pl' ? `Miejscowość (do ${maxDeliveryKm} km poza Świdnicą) *` : `Населений пункт (до ${maxDeliveryKm} км за містом) *`}
                    id="order-city"
                    placeholder={locale === 'pl' ? 'np. Pszenno, Witoszów Dolny, Bystrzyca...' : 'наприклад, Pszenno, Witoszów Dolny...'}
                    error={errors.city?.message}
                    className="h-8.5 sm:h-9 text-xs"
                    maxLength={40}
                    autoComplete="off"
                    {...register('city', {
                      onChange: (e) => {
                        const cleaned = maskCity(e.target.value);
                        const prevCity = watchCity;
                        e.target.value = cleaned;
                        setValue('city', cleaned, { shouldValidate: true });
                        setIsCitySuggestionsOpen(true);
                        // При зміні населеного пункту очищаємо вулицю, будинок, квартиру, поверх та код під'їзду
                        if (cleaned !== prevCity) {
                          resetAddressDetails();
                          if (!cleaned || cleaned.trim().length < 2) {
                            setDistanceData(null);
                          }
                        }
                      },
                      onBlur: () => {
                        setTimeout(() => setIsCitySuggestionsOpen(false), 250);
                        calculateDistanceFee();
                      },
                    })}
                    onFocus={() => setIsCitySuggestionsOpen(true)}
                  />

                  {/* Випадаючий список підказок при введенні літер */}
                  {isCitySuggestionsOpen && filteredTowns.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-[#181824] border border-amber-500/40 rounded-xl shadow-2xl z-30 overflow-hidden divide-y divide-white/5 animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-3 py-1.5 bg-black/50 text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 text-amber-400" />
                        <span>{locale === 'pl' ? 'Wybierz miejscowość:' : 'Оберіть населений пункт:'}</span>
                      </div>
                      <div className="max-h-48 overflow-y-auto">
                        {filteredTowns.map((town) => (
                          <button
                            key={town}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectCitySuggestion(town);
                            }}
                            className="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-500/20 hover:text-amber-300 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <span className="font-semibold">{town}</span>
                            <span className="text-[10px] text-zinc-400 font-mono">Powiat świdnicki</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 relative">
                  <Input
                    label={t.checkout.street}
                    id="order-street"
                    placeholder={t.checkout.streetPlaceholder}
                    error={errors.street?.message}
                    className="h-8.5 sm:h-9 text-xs"
                    maxLength={50}
                    autoComplete="off"
                    {...register('street', {
                      onChange: (e) => {
                        const cleaned = maskStreet(e.target.value);
                        e.target.value = cleaned;
                        setValue('street', cleaned, { shouldValidate: true });
                        setIsStreetSuggestionsOpen(true);
                      },
                      onBlur: () => {
                        setTimeout(() => setIsStreetSuggestionsOpen(false), 250);
                        if (selectedZone === 'suburb') {
                          calculateDistanceFee();
                        }
                      },
                    })}
                    onFocus={() => setIsStreetSuggestionsOpen(true)}
                  />

                  {/* Випадаючий список підказок вулиць при введенні літер */}
                  {isStreetSuggestionsOpen && filteredStreets.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-[#181824] border border-amber-500/40 rounded-xl shadow-2xl z-30 overflow-hidden divide-y divide-white/5 animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-3 py-1.5 bg-black/50 text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 text-amber-400" />
                        <span>{locale === 'pl' ? 'Wybierz ulicę:' : 'Оберіть вулицю:'}</span>
                      </div>
                      <div className="max-h-48 overflow-y-auto">
                        {filteredStreets.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectStreetSuggestion(st);
                            }}
                            className="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-500/20 hover:text-amber-300 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <span className="font-semibold">{st}</span>
                            <span className="text-[10px] text-zinc-400 font-mono">
                              {watchCity || 'Świdnica'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <Input
                    label={t.checkout.house}
                    id="order-house"
                    placeholder={t.checkout.housePlaceholder}
                    error={errors.house?.message}
                    className="h-8.5 sm:h-9 text-xs font-mono"
                    maxLength={8}
                    {...register('house', {
                      onChange: (e) => {
                        const cleaned = maskHouse(e.target.value);
                        e.target.value = cleaned;
                        setValue('house', cleaned, { shouldValidate: true });
                      },
                      onBlur: () => {
                        if (selectedZone === 'suburb') {
                          calculateDistanceFee();
                        }
                      },
                    })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 items-end">
                <div className="flex flex-col">
                  <span className="text-[10px] sm:text-[11px] font-medium text-zinc-300 mb-1 leading-tight h-8 sm:h-7 flex items-end">
                    {t.checkout.apartment}
                  </span>
                  <Input
                    id="order-apartment"
                    inputMode="numeric"
                    placeholder={t.checkout.apartmentPlaceholder}
                    className="h-8.5 text-xs font-mono"
                    maxLength={6}
                    {...register('apartment', {
                      onChange: (e) => {
                        const cleaned = maskApartment(e.target.value);
                        e.target.value = cleaned;
                        setValue('apartment', cleaned);
                      },
                    })}
                  />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] sm:text-[11px] font-medium text-zinc-300 mb-1 leading-tight h-8 sm:h-7 flex items-end">
                    {t.checkout.floor}
                  </span>
                  <Input
                    id="order-floor"
                    type="text"
                    inputMode="numeric"
                    placeholder={t.checkout.floorPlaceholder}
                    className="h-8.5 text-xs font-mono"
                    maxLength={3}
                    {...register('floor', {
                      onChange: (e) => {
                        const cleaned = maskFloor(e.target.value);
                        e.target.value = cleaned;
                        setValue('floor', cleaned);
                      },
                    })}
                  />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] sm:text-[11px] font-medium text-zinc-300 mb-1 leading-tight h-8 sm:h-7 flex items-end">
                    {t.checkout.entryCode}
                  </span>
                  <Input
                    id="order-entry-code"
                    placeholder={t.checkout.entryCodePlaceholder}
                    className="h-8.5 text-xs font-mono"
                    maxLength={8}
                    {...register('entryCode', {
                      onChange: (e) => {
                        const cleaned = maskEntryCode(e.target.value);
                        e.target.value = cleaned;
                        setValue('entryCode', cleaned);
                      },
                    })}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Спосіб оплати: рівно 2 опції у формі клинка (залежно від типу доставки) */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block">
              {t.checkout.paymentTitle}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
              {/* 1. Опція BLIK / Karta (і кур'єру, і особисто) */}
              <label
                style={{
                  clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                }}
                className={`flex items-center justify-start gap-2.5 px-3 py-2.5 sm:p-3 border cursor-pointer transition-all select-none ${selectedPayment === 'blik_online' || selectedPayment === 'card_courier'
                  ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-xs'
                  : 'bg-[#171720] border-white/5 text-zinc-400 hover:text-white'
                  }`}
              >
                <input
                  type="radio"
                  value="blik_online"
                  className="sr-only"
                  {...register('paymentMethod')}
                />
                <CreditCard className="w-4 h-4 text-[#e50914] shrink-0" />
                <span className="text-xs sm:text-sm font-bold truncate">BLIK / Karta</span>
              </label>

              {/* 2. Опція Gotówka (і кур'єру, і особисто) */}
              <label
                style={{
                  clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                }}
                className={`flex items-center justify-start gap-2.5 px-3 py-2.5 sm:p-3 border cursor-pointer transition-all select-none ${selectedPayment === 'cash'
                  ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-xs'
                  : 'bg-[#171720] border-white/5 text-zinc-400 hover:text-white'
                  }`}
              >
                <input
                  type="radio"
                  value="cash"
                  className="sr-only"
                  {...register('paymentMethod')}
                />
                <Banknote className="w-4 h-4 text-[#e50914] shrink-0" />
                <span className="text-xs sm:text-sm font-bold truncate">
                  {locale === 'pl' ? 'Gotówka' : 'Готівка'}
                </span>
              </label>
            </div>

            {selectedPayment === 'cash' && (
              <div className="mt-1.5">
                <Input
                  label={t.checkout.changeFrom}
                  id="order-change-from"
                  placeholder={t.checkout.changeFromPlaceholder}
                  className="h-8.5 text-xs font-mono"
                  maxLength={5}
                  {...register('changeFrom', {
                    onChange: (e) => {
                      const cleaned = maskChangeFrom(e.target.value);
                      e.target.value = cleaned;
                      setValue('changeFrom', cleaned);
                    },
                  })}
                />
              </div>
            )}
          </div>

          {/* Час виконання: Якнайшвидше АБО На обраний час */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#e50914]" />
              <span>
                {isPickup
                  ? (locale === 'pl' ? 'Czas odbioru zamówienia' : 'Коли плануєте забрати?')
                  : (locale === 'pl' ? 'Czas doręczenia zamówienia' : 'Коли доставити замовлення?')}
              </span>
            </span>

            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {/* Опція 1: Якнайшвидше */}
              <button
                type="button"
                disabled={bounds.isTodayCutoffPassed}
                onClick={() => {
                  if (bounds.isTodayCutoffPassed) return;
                  setValue('timingType', 'asap');
                  setValue('scheduledTime', '');
                }}
                style={{
                  clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                }}
                className={cn(
                  'flex flex-col items-start justify-center p-2.5 sm:p-3 border text-left transition-all select-none',
                  bounds.isTodayCutoffPassed
                    ? 'opacity-40 cursor-not-allowed bg-zinc-900/40 border-white/5'
                    : selectedTiming === 'asap'
                      ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-xs cursor-pointer'
                      : 'bg-[#171720] border-white/5 text-zinc-400 hover:text-white cursor-pointer'
                )}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-white">
                  <Zap className={cn('w-3.5 h-3.5', bounds.isTodayCutoffPassed ? 'text-zinc-500' : 'text-[#e50914]')} />
                  <span>{locale === 'pl' ? 'Jak najszybciej' : 'Якнайшвидше'}</span>
                </div>
                <span className="text-[10px] text-zinc-400 mt-0.5">
                  {bounds.isTodayClosed
                    ? (locale === 'pl' ? 'Dziś nieczynne' : 'Сьогодні вихідний')
                    : bounds.isTodayCutoffPassed
                      ? (locale === 'pl' ? 'Niedostępne dzisiaj' : 'Недоступно сьогодні')
                      : isPickup
                        ? `~${prepWaitTimeMinutes} ${locale === 'pl' ? 'min' : 'хв'}`
                        : `~${prepWaitTimeMinutes + 15} ${locale === 'pl' ? 'min' : 'хв'}`}
                </span>
              </button>

              {/* Опція 2: На обрану дату / час (Календар) */}
              <button
                type="button"
                onClick={() => {
                  setValue('timingType', 'scheduled');
                  if (isTodayUnavailable && bounds.firstFutureDateKey) {
                    setScheduledDateKey(bounds.firstFutureDateKey);
                    setIsCalendarExpanded(true);
                    const fb = getFutureDateTimeBounds(bounds.firstFutureDateKey, prepWaitTimeMinutes, isPickup);
                    setValue('scheduledTime', fb.minTime, { shouldValidate: true });
                  } else {
                    if (!isFutureDateSelected) {
                      setIsCalendarExpanded(false);
                    }
                    if (!watch('scheduledTime')) {
                      setValue('scheduledTime', activeTimeBounds.minTime, { shouldValidate: true });
                    }
                  }
                }}
                style={{
                  clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                }}
                className={cn(
                  'flex flex-col items-start justify-center p-2.5 sm:p-3 border text-left cursor-pointer transition-all select-none',
                  selectedTiming === 'scheduled'
                    ? 'bg-[#e50914]/15 border-[#e50914] text-white shadow-xs'
                    : 'bg-[#171720] border-white/5 text-zinc-400 hover:text-white'
                )}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-white">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {storeCalendar.onlyTodayMode
                      ? (locale === 'pl' ? 'Na godzinę (dziś)' : 'На час (сьогодні)')
                      : isTodayUnavailable
                        ? (locale === 'pl' ? 'Wybierz datę (Kalendarz)' : 'Обрати дату (Календар)')
                        : (locale === 'pl' ? 'Na godzinę / Inna data' : 'На час / Інша дата')}
                  </span>
                </div>
                <span className="text-[10px] text-zinc-400 mt-0.5">
                  {storeCalendar.onlyTodayMode
                    ? (locale === 'pl' ? 'Tylko na dzisiaj' : 'Лише на сьогодні')
                    : isTodayUnavailable && bounds.firstFutureDateKey
                      ? `${formatScheduledDateLabel(bounds.firstFutureDateKey, locale)} ${locale === 'pl' ? 'od 12:00' : 'з 12:00'}`
                      : (locale === 'pl' ? 'Kalendarz i z wyprzedzeniem' : 'Календар і передзамовлення')}
                </span>
              </button>
            </div>

            {/* Сповіщення про закритий сьогоднішній день (примусово з адмінки або вихідний Понеділок) */}
            {bounds.isAdminClosedToday ? (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs flex items-start gap-2.5 animate-in fade-in duration-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-rose-300">
                    {locale === 'pl'
                      ? 'Dzisiaj nie przyjmujemy zamówień online'
                      : 'Сьогодні онлайн-замовлення не приймаються'}
                  </p>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    {bounds.firstFutureDateKey
                      ? (locale === 'pl'
                        ? `Możesz wybrać inny dostępny dzień w kalendarzu (najbliższy: ${formatScheduledDateLabel(bounds.firstFutureDateKey, locale)}).`
                        : `Ви можете обрати інший доступний день у календарі (найближчий: ${formatScheduledDateLabel(bounds.firstFutureDateKey, locale)}).`)
                      : (locale === 'pl'
                        ? 'Zapraszamy ponownie w najbliższy dzień roboczy!'
                        : 'Чекаємо вас у найближчий робочий день!')}
                  </p>
                </div>
              </div>
            ) : bounds.isMondayClosedToday ? (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs flex items-start gap-2.5 animate-in fade-in duration-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-rose-300">
                    {locale === 'pl'
                      ? 'Dzisiaj mamy nieczynne (Poniedziałek — dzień wolny)'
                      : 'Сьогодні заклад зачинено (Понеділок — вихідний день)'}
                  </p>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    {bounds.firstFutureDateKey
                      ? (locale === 'pl'
                        ? `W poniedziałki odpoczywamy. Wybierz dowolny dostępny dzień w kalendarzu (od ${formatScheduledDateLabel(bounds.firstFutureDateKey, locale)})!`
                        : `По понеділках заклад відпочиває. Оберіть зручний день у календарі (з ${formatScheduledDateLabel(bounds.firstFutureDateKey, locale)})!`)
                      : (locale === 'pl'
                        ? 'W poniedziałki odpoczywamy. Zapraszamy jutro od 12:00!'
                        : 'По понеділках заклад відпочиває. Чекаємо завтра з 12:00!')}
                  </p>
                </div>
              </div>
            ) : bounds.isTodayCutoffPassed && (
              <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs flex items-center gap-2 animate-in fade-in duration-200">
                <Clock className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  {bounds.firstFutureDateKey
                    ? (locale === 'pl'
                      ? 'Przyjmowanie zamówień na dzisiaj zakończone. Możesz wybrać datę w kalendarzu!'
                      : 'Прийом замовлень на сьогодні завершено. Ви можете обрати дату в календарі!')
                    : (locale === 'pl'
                      ? 'Przyjmowanie zamówień na dzisiaj zakończone.'
                      : 'Прийом замовлень на сьогодні завершено.')}
                </span>
              </div>
            )}

            {/* Вибір часу (завжди зверху) + згорнутий/розгорнутий календар вибору дати */}
            {selectedTiming === 'scheduled' && (
              <div className="p-3 bg-[#13131c] border border-amber-500/30 rounded-xl space-y-3 animate-in fade-in duration-200">
                {/* 1. Вибір години — одразу перед очима (особливо зручно з телефону) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label htmlFor="order-scheduled-time" className="text-xs sm:text-sm font-bold text-amber-300 flex items-center gap-1.5 self-start sm:self-center">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      {isFutureDateSelected
                        ? (isPickup
                          ? (locale === 'pl' ? `Godzina odbioru — ${formatScheduledDateLabel(scheduledDateKey, locale)}:` : `Час самовивозу — ${formatScheduledDateLabel(scheduledDateKey, locale)}:`)
                          : (locale === 'pl' ? `Godzina dostawy — ${formatScheduledDateLabel(scheduledDateKey, locale)}:` : `Час доставки — ${formatScheduledDateLabel(scheduledDateKey, locale)}:`))
                        : (isPickup
                          ? (locale === 'pl' ? 'Podaj godzinę odbioru:' : 'Вкажіть час самовивозу:')
                          : (locale === 'pl' ? 'Podaj godzinę dostawy:' : 'Вкажіть час доставки:'))}
                    </span>
                  </label>
                  {(() => {
                    const minTime = activeTimeBounds.minTime;
                    const maxTime = activeTimeBounds.maxTime;
                    const { ref: timeFieldRef, ...timeFieldRest } = register('scheduledTime', {
                      required: selectedTiming === 'scheduled',
                      onChange: (e) => {
                        setValue('scheduledTime', e.target.value, { shouldValidate: true });
                      },
                      validate: (val) => {
                        if (selectedTiming !== 'scheduled' || !val) return true;
                        if (val < minTime) {
                          if (isFutureDateSelected) {
                            return locale === 'pl'
                              ? `Najwcześniejsza godzina: ${minTime}`
                              : `Найраніший час замовлення: ${minTime}`;
                          }
                          return locale === 'pl'
                            ? `Minimalny czas to ${minTime} (min. ${bounds.requiredWait} min)`
                            : `Мінімальний час: ${minTime} (не менше ${bounds.requiredWait} хв)`;
                        }
                        if (val > maxTime) {
                          return locale === 'pl'
                            ? `Lokal czynny do ${maxTime}`
                            : `Заклад зачиняється о ${maxTime}`;
                        }
                        return true;
                      },
                    });

                    return (
                      <div
                        onClick={(e) => {
                          const input = e.currentTarget.querySelector('input');
                          if (input) {
                            input.focus();
                            try {
                              (input as any).showPicker?.();
                            } catch { }
                          }
                        }}
                        className="w-full sm:w-36 relative cursor-pointer"
                      >
                        <input
                          {...timeFieldRest}
                          ref={timeFieldRef}
                          key={`${scheduledDateKey}-${minTime}`}
                          id="order-scheduled-time"
                          type="time"
                          min={minTime}
                          max={maxTime}
                          step="300"
                          value={selectedScheduledTime || minTime}
                          required={selectedTiming === 'scheduled'}
                          onKeyDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            try {
                              (e.currentTarget as any).showPicker?.();
                            } catch { }
                          }}
                          style={{
                            clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                          }}
                          className="w-full bg-[#0a0a0f] border border-amber-500/40 text-white font-mono font-bold text-sm px-3 py-1.5 focus:border-amber-400 focus:outline-none cursor-pointer select-none"
                        />
                      </div>
                    );
                  })()}
                </div>
                {errors.scheduledTime && (
                  <p className="text-xs text-rose-400 font-semibold">
                    {errors.scheduledTime.message}
                  </p>
                )}

                {/* 2. Рядок дати + кнопка розгортання календаря */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                      {locale === 'pl' ? 'Data:' : 'Дата:'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black">
                      {formatScheduledDateLabel(scheduledDateKey, locale)}
                    </span>
                    {storeCalendar.onlyTodayMode && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                        {locale === 'pl' ? 'Tylko na dzisiaj' : 'Тільки на сьогодні'}
                      </span>
                    )}
                  </div>

                  {!storeCalendar.onlyTodayMode && (
                    <button
                      type="button"
                      onClick={() => setIsCalendarExpanded((prev) => !prev)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer select-none',
                        isCalendarExpanded
                          ? 'bg-zinc-800/80 border-white/15 text-zinc-200 hover:bg-zinc-800'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                      )}
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isCalendarExpanded
                          ? (locale === 'pl' ? 'Ukryj kalendarz' : 'Сховати календар')
                          : (locale === 'pl' ? 'Zmień datę' : 'Змінити дату')}
                      </span>
                      <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200', isCalendarExpanded && 'rotate-180')} />
                    </button>
                  )}
                </div>

                {/* 3. Інтерактивний календар (згорнутий за замовчуванням, коли сьогодні відкрито; розгорнутий — якщо сьогодні недоступно або натиснуто "Змінити дату") */}
                {!storeCalendar.onlyTodayMode && isCalendarExpanded && (
                  <div className="pt-1 animate-in fade-in duration-200">
                    <StoreCalendarPicker
                      mode="customer"
                      locale={locale}
                      config={storeCalendar}
                      selectedDateKey={scheduledDateKey}
                      isTodayCutoffPassed={bounds.isTodayCutoffPassed}
                      isTodayPaused={effectiveOrdersMode === 'paused_today'}
                      isStoreClosed={effectiveOrdersMode === 'closed'}
                      onSelectDate={(nextDateKey) => {
                        setScheduledDateKey(nextDateKey);
                        const nextBounds =
                          nextDateKey > bounds.todayKey
                            ? getFutureDateTimeBounds(nextDateKey, prepWaitTimeMinutes, isPickup)
                            : { minTime: bounds.todayMinTimeString, maxTime: bounds.todayMaxTimeString };
                        setValue('scheduledTime', nextBounds.minTime, {
                          shouldValidate: true,
                          shouldDirty: true,
                        });
                      }}
                    />
                  </div>
                )}

                <p className="text-[10px] text-zinc-400">
                  {isFutureDateSelected
                    ? (isPickup
                      ? (locale === 'pl'
                        ? `Przygotujemy Twoje zamówienie na ${formatScheduledDateLabel(scheduledDateKey, locale)} na wskazaną godzinę.`
                        : `Ми приготуємо ваші роли на ${formatScheduledDateLabel(scheduledDateKey, locale)} точно на вказаний час.`)
                      : (locale === 'pl'
                        ? `Kurier dowiezie zamówienie na ${formatScheduledDateLabel(scheduledDateKey, locale)} na wskazaną godzinę.`
                        : `Курʼєр доставить замовлення на ${formatScheduledDateLabel(scheduledDateKey, locale)} на обраний час.`))
                    : (isPickup
                      ? (locale === 'pl' ? `Przygotujemy Twoje rolki dokładnie na tę godzinę (minimum ${prepWaitTimeMinutes} min).` : `Ми приготуємо ваші роли точно на вказаний час (не менше ${prepWaitTimeMinutes} хв).`)
                      : (locale === 'pl' ? `Kurier dowiezie zamówienie na wskazaną godzinę (minimum ${prepWaitTimeMinutes + 15} min).` : `Курʼєр доставить замовлення на обраний час (не менше ${prepWaitTimeMinutes + 15} хв).`))}
                </p>
              </div>
            )}
          </div>

          {/* Коментар: 1 рядок */}
          <div>
            <input
              id="order-comment"
              type="text"
              placeholder={t.checkout.commentPlaceholder}
              style={{
                clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
              }}
              className="w-full border border-zinc-800 bg-[#0d0d12] px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-[#e50914] focus:outline-none focus:ring-1 focus:ring-[#e50914]"
              {...register('comment')}
            />
          </div>

          {/* Підсумок замовлення та кнопка відправки у формі клинка */}
          <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-xs text-zinc-400 font-medium">{t.cart.total}:</span>
                {(birthdayDiscount > 0 || firstOrderDiscount > 0) && (
                  <span className="text-xs text-zinc-500 line-through font-semibold">
                    {formatPrice(baseTotalBeforePromo, locale)}
                  </span>
                )}
                <span className="text-lg sm:text-xl font-black text-[#e50914]">{formatPrice(total, locale)}</span>
                {isPickup && pickupDiscountAmount > 0 && !isBirthdayApplied && (
                  <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded">
                    {t.checkout.pickupDiscount} (-{pickupDiscountAmount} zł)
                  </span>
                )}
                {isBirthdayApplied && (
                  <span className="text-[10px] text-rose-300 font-bold bg-[#e50914]/20 border border-[#e50914]/40 px-1.5 py-0.5 rounded">
                    -{birthdayPromo.discountPercent || 10}%
                  </span>
                )}
                {firstOrderDiscount > 0 && (
                  <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                    -{firstOrderPromo?.discountPercent || 10}%
                  </span>
                )}
              </div>

              {birthdayDiscount > 0 && (
                <div className="text-[11px] text-rose-300 font-medium flex items-center gap-1.5">
                  <span>{locale === 'pl' ? 'Rabat urodzinowy:' : 'Знижка до Дня народження:'}</span>
                  <span className="font-bold">-{birthdayDiscount} zł</span>
                </div>
              )}

              {firstOrderDiscount > 0 && (
                <div className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
                  <span>{locale === 'pl' ? 'Zniżka powitalna:' : 'Знижка привітальна:'}</span>
                  <span className="font-bold">-{firstOrderDiscount} zł</span>
                </div>
              )}

              {!isPickup && (
                <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <span>{locale === 'pl' ? 'W tym dostawa:' : 'У тому числі доставка:'}</span>
                  <span className={cn('font-bold', deliveryFee === 0 ? 'text-emerald-400' : 'text-amber-300')}>
                    {deliveryFee === 0
                      ? (locale === 'pl' ? 'Gratis (Świdnica)' : 'Безкоштовно (Свідниця)')
                      : `${deliveryFee} zł ${selectedZone === 'suburb' ? (distanceData?.distanceKm ? `(~${distanceData.distanceKm} km)` : '(za miastem)') : '(Świdnica)'}`}
                  </span>
                </div>
              )}
            </div>

            {(() => {
              const isBlockedByClosed =
                effectiveOrdersMode === 'closed' || (isTodayUnavailable && !bounds.firstFutureDateKey);
              const isBlockedByPause =
                effectiveOrdersMode === 'paused_today' && (!isFutureDateSelected || selectedTiming !== 'scheduled');
              const isBlockedByInvalidDate =
                selectedTiming === 'scheduled' ? !isSelectedDateValid : isTodayUnavailable;
              const isDisabled =
                isSubmitting ||
                items.length === 0 ||
                isBlockedByClosed ||
                isBlockedByPause ||
                isBlockedByInvalidDate ||
                isDeliveryOutOfRange;

              return (
                <button
                  type="submit"
                  disabled={isDisabled}
                  id="submit-order-button"
                  style={{
                    clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                  }}
                  className="flex-1 sm:max-w-xs flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 bg-gradient-to-r from-[#e50914] via-[#f4222d] to-[#b80710] hover:brightness-110 text-white font-black text-sm shadow-md shadow-[#e50914]/30 hover:shadow-[#e50914]/50 active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer select-none"
                >
                  {isSubmitting ? (
                    <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : isBlockedByClosed ? (
                    <span>{locale === 'pl' ? 'Lokal zamknięty' : 'Заклад зачинено'}</span>
                  ) : isDeliveryOutOfRange ? (
                    <span>{locale === 'pl' ? `Poza strefą (>${maxDeliveryKm} km)` : `Поза зоною (>${maxDeliveryKm} км)`}</span>
                  ) : isBlockedByPause || isBlockedByInvalidDate ? (
                    <span>{locale === 'pl' ? 'Wybierz inną datę' : 'Оберіть іншу дату'}</span>
                  ) : isFutureDateSelected && selectedTiming === 'scheduled' ? (
                    <span>
                      {locale === 'pl'
                        ? `Zamawiam ${formatScheduledDateLabel(scheduledDateKey, locale)}`
                        : `Замовити ${formatScheduledDateLabel(scheduledDateKey, locale)}`}
                    </span>
                  ) : (
                    <span>{t.checkout.submitOrder}</span>
                  )}
                </button>
              );
            })()}
          </div>
        </form>
      )}
    </Dialog>
  );
}
