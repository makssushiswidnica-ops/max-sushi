import { create } from 'zustand';
import { CustomerProfile, GuestProfile, Order, OrderAddress } from '@/types';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

// Початкова база незареєстрованих гостей, які вже робили реальні замовлення (з таблиці orders)
export const INITIAL_KNOWN_GUESTS: GuestProfile[] = [
  {
    id: 'guest_721363530',
    phone: '721363530',
    name: 'Viktoriia',
    address: {
      city: 'Świdnica',
      zone: 'city',
      floor: '1',
      house: '29/1a',
      street: 'Ul.Długa',
      apartment: '1',
      entryCode: '11',
    },
    ordersCount: 1,
    lastOrderId: 'MS-582430',
    createdAt: '2026-11-19T15:20:52.260Z',
    updatedAt: '2026-11-19T15:20:52.260Z',
  },
  {
    id: 'guest_731321704',
    phone: '731321704',
    name: 'Milana ch',
    address: {
      city: 'Świdnica',
      zone: 'city',
      floor: '1',
      house: '24',
      street: 'Wałbrzyska',
    },
    ordersCount: 1,
    lastOrderId: 'MS-407889',
    createdAt: '2026-11-19T13:28:05.736Z',
    updatedAt: '2026-11-19T13:28:05.736Z',
  },
  {
    id: 'guest_576470955',
    phone: '576470955',
    name: 'Yelizaveta Mosina',
    address: {
      city: 'Świdnica',
      zone: 'city',
      floor: '1',
      house: '9',
      street: 'Zamkowa',
      apartment: '7',
    },
    ordersCount: 1,
    lastOrderId: 'MS-859834',
    createdAt: '2026-11-18T18:55:38.474Z',
    updatedAt: '2026-11-18T18:55:38.474Z',
  },
  {
    id: 'guest_605056180',
    phone: '605056180',
    name: 'Виктория Турченко',
    address: {
      city: 'Świdnica',
      zone: 'city',
      house: '25',
      street: 'ul. Saperów',
      apartment: '17',
    },
    ordersCount: 1,
    lastOrderId: 'MS-500652',
    createdAt: '2026-11-18T14:31:50.824Z',
    updatedAt: '2026-11-18T14:31:50.824Z',
  },
  {
    id: 'guest_722298426',
    phone: '722298426',
    name: 'Alina Marchenko',
    address: {
      city: 'Świdnica',
      zone: 'city',
      house: '9',
      street: 'Zamkowa',
    },
    ordersCount: 1,
    lastOrderId: 'MS-411826',
    createdAt: '2026-11-17T13:56:10.114Z',
    updatedAt: '2026-11-17T13:56:10.114Z',
  },
  {
    id: 'guest_692989602',
    phone: '692989602',
    name: 'Анна Харченко',
    address: {
      city: 'Świdnica',
      zone: 'city',
      floor: '4',
      house: '21',
      street: 'Bogusza Stęczyńskiego',
      apartment: '20',
      entryCode: '20',
    },
    ordersCount: 1,
    lastOrderId: 'MS-556541',
    createdAt: '2026-11-17T10:06:33.695Z',
    updatedAt: '2026-11-17T10:06:33.695Z',
  },
];

interface CustomerState {
  customer: CustomerProfile | null;
  isOpen: boolean;
  activeTab: 'orders' | 'profile';
  isFirstOrderEligible: boolean;
  isBirthdayUsedThisYear: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  setActiveTab: (tab: 'orders' | 'profile') => void;
  checkEligibility: (phone?: string) => Promise<boolean>;
  checkBirthdayUsedThisYear: (phone?: string) => Promise<boolean>;
  registerCustomer: (params: { phone: string; name: string; password: string; email?: string }) => Promise<CustomerProfile>;
  loginUser: (identifier: string, password: string) => Promise<{ type: 'admin' | 'customer'; profile?: CustomerProfile }>;
  updateProfile: (data: Partial<CustomerProfile>) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  fetchCustomerOrders: () => Promise<Order[]>;
}

// Завантаження збереженого профілю з localStorage при завантаженні сторінки
const getInitialCustomer = (): CustomerProfile | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('max-sushi-customer');
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse customer profile from localStorage:', e);
  }
  return null;
};

// Завантаження бази зареєстрованих клієнтів з localStorage
export const getStoredCustomersDb = (): CustomerProfile[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('max-sushi-customers-db');
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse customers db:', e);
  }
  return [];
};

// Очищення та стандартизація телефонного номера (тільки цифри та знак +)
export const normalizePhone = (phone: string): string => {
  return phone.replace(/[^\d+]/g, '').trim();
};

const buildPhoneIlikePattern = (digits: string): string => {
  const clean = digits.replace(/\D/g, '');
  if (clean.length >= 9) {
    const last9 = clean.slice(-9);
    return `%${last9.slice(0, 3)}%${last9.slice(3, 6)}%${last9.slice(6, 9)}%`;
  }
  return `%${clean}%`;
};

// Завантаження локального реєстру гостей (об'єднаного з INITIAL_KNOWN_GUESTS)
export const getStoredGuestsDb = (): GuestProfile[] => {
  const map = new Map<string, GuestProfile>();
  for (const g of INITIAL_KNOWN_GUESTS) {
    const p9 = normalizePhone(g.phone).replace(/\D/g, '').slice(-9);
    if (p9) map.set(p9, g);
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('max-sushi-guests-db');
      if (raw) {
        const parsed: GuestProfile[] = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const g of parsed) {
            const p9 = normalizePhone(g.phone || '').replace(/\D/g, '').slice(-9);
            if (p9) {
              const prev = map.get(p9);
              map.set(p9, {
                ...prev,
                ...g,
                phone: p9,
                address: g.address?.street ? g.address : prev?.address,
              });
            }
          }
        }
      }
    } catch {}
  }
  return Array.from(map.values());
};

// Пошук гостя за номером телефону в таблиці public.guests, локальній базі гостей або таблиці orders
export const findGuestByPhone = async (phone: string): Promise<GuestProfile | null> => {
  if (!phone) return null;
  const digits = normalizePhone(phone).replace(/\D/g, '').slice(-9);
  if (!digits || digits.length < 6) return null;

  // 1. Перевірка в таблиці public.guests у Supabase
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('guests')
        .select('id,phone,name,address,orders_count,last_order_id,created_at,updated_at')
        .ilike('phone', buildPhoneIlikePattern(digits))
        .limit(1);

      if (!error && data && data.length > 0) {
        const row = data[0];
        return {
          id: row.id || `guest_${digits}`,
          phone: digits,
          name: row.name || 'Гість',
          address: row.address || undefined,
          ordersCount: Number(row.orders_count || 1),
          lastOrderId: row.last_order_id || undefined,
          createdAt: row.created_at || new Date().toISOString(),
          updatedAt: row.updated_at || new Date().toISOString(),
        };
      }
    } catch {}
  }

  // 2. Перевірка в локальному реєстрі гостей (включно з INITIAL_KNOWN_GUESTS)
  const localGuests = getStoredGuestsDb();
  const localFound = localGuests.find(
    (g) => normalizePhone(g.phone).replace(/\D/g, '').slice(-9) === digits
  );
  if (localFound) return localFound;

  // 3. Перевірка в таблиці orders у Supabase (якщо гість робив замовлення, але ще не перенесений)
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('id, customer_name, phone, address, status, created_at')
        .ilike('phone', buildPhoneIlikePattern(digits))
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(5);

      if (!error && data && data.length > 0) {
        const validOrders = data.filter((o: any) => o.id !== '__settings__');
        if (validOrders.length > 0) {
          const withAddr = validOrders.find((o: any) => o.address && o.address.street) || validOrders[0];
          return {
            id: `guest_${digits}`,
            phone: digits,
            name: (withAddr.customer_name || 'Гість').trim(),
            address: withAddr.address || undefined,
            ordersCount: validOrders.length,
            lastOrderId: validOrders[0].id,
            createdAt: validOrders[validOrders.length - 1].created_at || new Date().toISOString(),
            updatedAt: validOrders[0].created_at || new Date().toISOString(),
          };
        }
      }
    } catch {}
  }

  return null;
};

// Збереження / оновлення гостя в таблиці public.guests після оформлення замовлення без реєстрації
export const upsertGuestFromOrder = async (order: Order): Promise<void> => {
  if (!order?.phone) return;
  const digits = normalizePhone(order.phone).replace(/\D/g, '').slice(-9);
  if (digits.length < 9) return;

  const cleanName = (order.name || 'Гість').trim();
  const nowIso = new Date().toISOString();

  // Зберігаємо в локальну базу гостей
  const localGuests = getStoredGuestsDb();
  const existingLocal = localGuests.find(
    (g) => normalizePhone(g.phone).replace(/\D/g, '').slice(-9) === digits
  );
  const mergedAddress = order.address?.street ? order.address : existingLocal?.address;
  const nextCount = (existingLocal?.ordersCount || 0) + 1;

  const guestProfile: GuestProfile = {
    id: `guest_${digits}`,
    phone: digits,
    name: cleanName || existingLocal?.name || 'Гість',
    address: mergedAddress,
    ordersCount: nextCount,
    lastOrderId: order.id,
    createdAt: existingLocal?.createdAt || order.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (typeof window !== 'undefined') {
    try {
      const updatedList = localGuests.filter(
        (g) => normalizePhone(g.phone).replace(/\D/g, '').slice(-9) !== digits
      );
      updatedList.push(guestProfile);
      localStorage.setItem('max-sushi-guests-db', JSON.stringify(updatedList));
    } catch {}
  }
  // Серверне збереження в public.guests тепер безпечно виконується всередині /api/orders/create
};

// Автоматична перевірка таблиці orders та синхронізація всіх незареєстрованих клієнтів у таблицю public.guests
export const syncGuestsFromOrders = async (): Promise<GuestProfile[]> => {
  const guestsMap = new Map<string, GuestProfile>();
  for (const g of getStoredGuestsDb()) {
    const p9 = normalizePhone(g.phone).replace(/\D/g, '').slice(-9);
    if (p9) guestsMap.set(p9, g);
  }

  if (!isSupabaseConfigured) {
    return Array.from(guestsMap.values());
  }

  try {
    const [ordersRes, customersRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id, customer_name, phone, address, status, created_at')
        .order('created_at', { ascending: true }),
      supabase.from('customers').select('phone'),
    ]);

    const registeredPhones = new Set<string>();
    for (const c of customersRes.data || []) {
      const p9 = normalizePhone(c.phone || '').replace(/\D/g, '').slice(-9);
      if (p9.length === 9) registeredPhones.add(p9);
    }

    // Виключаємо тих, хто вже зареєструвався
    for (const regPhone of registeredPhones) {
      guestsMap.delete(regPhone);
    }

    for (const ord of ordersRes.data || []) {
      if (!ord || ord.id === '__settings__' || ord.status === 'cancelled') continue;
      const p9 = normalizePhone(ord.phone || '').replace(/\D/g, '').slice(-9);
      if (p9.length !== 9 || registeredPhones.has(p9)) continue;

      const prev = guestsMap.get(p9);
      const nextAddress = ord.address && ord.address.street ? ord.address : prev?.address;
      guestsMap.set(p9, {
        id: `guest_${p9}`,
        phone: p9,
        name: (ord.customer_name || prev?.name || 'Гість').trim(),
        address: nextAddress,
        ordersCount: (prev?.ordersCount || 0) + 1,
        lastOrderId: ord.id || prev?.lastOrderId,
        createdAt: prev?.createdAt || ord.created_at || new Date().toISOString(),
        updatedAt: ord.created_at || new Date().toISOString(),
      });
    }

    const syncedList = Array.from(guestsMap.values());

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('max-sushi-guests-db', JSON.stringify(syncedList));
      } catch {}
    }

    if (syncedList.length > 0) {
      const rows = syncedList.map((g) => ({
        id: g.id,
        phone: g.phone,
        name: g.name,
        address: g.address || null,
        orders_count: g.ordersCount || 1,
        last_order_id: g.lastOrderId || null,
        created_at: g.createdAt,
        updated_at: g.updatedAt,
      }));
      await supabase.from('guests').upsert(rows, { onConflict: 'phone' });
    }

    return syncedList;
  } catch {
    return Array.from(guestsMap.values());
  }
};

// Кешований серверний запит на перевірку права на знижки (повертає лише true/false без витоку ПД)
const eligibilityCache = new Map<string, { hasPriorOrders: boolean; usedBirthdayThisYear: boolean; ts: number }>();

const fetchServerEligibility = async (
  digits: string
): Promise<{ hasPriorOrders: boolean; usedBirthdayThisYear: boolean } | null> => {
  if (typeof window === 'undefined' || !isSupabaseConfigured || !digits) return null;
  const cached = eligibilityCache.get(digits);
  if (cached && Date.now() - cached.ts < 30_000) {
    return { hasPriorOrders: cached.hasPriorOrders, usedBirthdayThisYear: cached.usedBirthdayThisYear };
  }
  try {
    const res = await fetch('/api/customer/eligibility', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: digits }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.ok) {
      const result = {
        hasPriorOrders: Boolean(data.hasPriorOrders),
        usedBirthdayThisYear: Boolean(data.usedBirthdayThisYear),
      };
      eligibilityCache.set(digits, { ...result, ts: Date.now() });
      return result;
    }
  } catch {}
  return null;
};

// Перевірка чи має номер телефону попередні замовлення або чи є він у таблиці гостей (для акції 10% на перше замовлення)
export const checkPhoneHasOrders = async (phone: string): Promise<boolean> => {
  if (!phone) return false;
  const digits = normalizePhone(phone).replace(/\D/g, '').slice(-9);
  if (!digits || digits.length < 6) return false;

  // 1. Перевірка в локальній базі гостей (включно з INITIAL_KNOWN_GUESTS із таблиці orders)
  const localGuests = getStoredGuestsDb();
  if (localGuests.some((g) => normalizePhone(g.phone).replace(/\D/g, '').slice(-9) === digits)) {
    return true;
  }

  // 2. Перевірка локальних замовлень у браузері
  if (typeof window !== 'undefined') {
    try {
      const localOrders: Order[] = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
      const hasLocal = localOrders.some(
        (o) => normalizePhone(o.phone).replace(/\D/g, '').includes(digits) && o.status !== 'cancelled'
      );
      if (hasLocal) return true;
    } catch {}
  }

  // 3. Захищена серверна перевірка (/api/customer/eligibility — повертає лише boolean без ПД)
  const serverRes = await fetchServerEligibility(digits);
  if (serverRes) {
    return serverRes.hasPriorOrders;
  }

  return false;
};

// Перевірка чи збігається день і місяць народження з сьогоднішньою датою
export const isBirthdayToday = (birthDate?: string): boolean => {
  if (!birthDate) return false;
  const match = birthDate.match(/^\d{4}-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return match[1] === month && match[2] === day;
};

// Перевірка чи клієнт вже використовував знижку до Дня народження у поточному році
export const checkPhoneUsedBirthdayThisYear = async (phone: string): Promise<boolean> => {
  if (!phone) return false;
  const digits = normalizePhone(phone).replace(/\D/g, '').slice(-9);
  if (!digits || digits.length < 6) return false;
  const currentYear = new Date().getFullYear();

  if (typeof window !== 'undefined') {
    try {
      const localOrders: Order[] = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
      const usedLocal = localOrders.some((o) => {
        if (o.status === 'cancelled') return false;
        const oYear = new Date(o.createdAt).getFullYear();
        if (oYear !== currentYear) return false;
        const phoneMatch = normalizePhone(o.phone).replace(/\D/g, '').includes(digits);
        const isBday = Boolean(o.isBirthday || o.birthdayDiscount || /URODZINY/i.test(o.comment || ''));
        return phoneMatch && isBday;
      });
      if (usedLocal) return true;
    } catch {}
  }

  const serverRes = await fetchServerEligibility(digits);
  if (serverRes) {
    return serverRes.usedBirthdayThisYear;
  }

  return false;
};

export const useCustomerStore = create<CustomerState>((set, get) => ({
  customer: getInitialCustomer(),
  isOpen: false,
  activeTab: 'orders',
  isFirstOrderEligible: true,
  isBirthdayUsedThisYear: false,

  setOpen: (open: boolean) => set({ isOpen: open }),
  toggleOpen: () => set((state) => ({ isOpen: !state.isOpen })),
  setActiveTab: (tab) => set({ activeTab: tab }),

  checkEligibility: async (phone?: string): Promise<boolean> => {
    const currentCustomer = get().customer;
    if (currentCustomer?.hadGuestOrders) {
      set({ isFirstOrderEligible: false });
      return false;
    }
    const targetPhone = phone || currentCustomer?.phone;
    if (!targetPhone) {
      set({ isFirstOrderEligible: false });
      return false;
    }
    const hasOrders = await checkPhoneHasOrders(targetPhone);
    const eligible = !hasOrders;
    set({ isFirstOrderEligible: eligible });
    return eligible;
  },

  checkBirthdayUsedThisYear: async (phone?: string): Promise<boolean> => {
    const currentCustomer = get().customer;
    const currentYear = new Date().getFullYear();
    if (currentCustomer?.birthdayUsedYear === currentYear) {
      set({ isBirthdayUsedThisYear: true });
      return true;
    }
    const targetPhone = phone || currentCustomer?.phone;
    if (!targetPhone) {
      set({ isBirthdayUsedThisYear: false });
      return false;
    }
    const used = await checkPhoneUsedBirthdayThisYear(targetPhone);
    set({ isBirthdayUsedThisYear: used });
    return used;
  },

  // 1. РЕЄСТРАЦІЯ НОВОГО КЛІЄНТА (через захищений серверний API /api/customer/auth із scrypt-хешуванням)
  registerCustomer: async ({ phone, name, password, email }) => {
    const cleanPhone = phone.trim();
    const cleanName = name.trim();
    const cleanEmail = email?.trim().toLowerCase() || undefined;

    if (!cleanPhone) throw new Error('phoneRequired');
    if (!cleanName) throw new Error('nameRequired');
    if (!password || password.length < 4) throw new Error('passwordTooShort');

    const db = getStoredCustomersDb();
    const cleanDigits = normalizePhone(cleanPhone).replace(/\D/g, '');
    const last9 = cleanDigits.slice(-9);

    // Перевірка локальної адреси з попередніх замовлень
    let localDefaultAddress: OrderAddress | undefined;
    if (typeof window !== 'undefined') {
      try {
        const localOrders: Order[] = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
        const matchingLocal = localOrders.find(
          (o) => normalizePhone(o.phone).replace(/\D/g, '').slice(-9) === last9
        );
        if (matchingLocal?.address?.street) {
          localDefaultAddress = matchingLocal.address;
        }
      } catch {}
    }

    let newProfile: CustomerProfile | null = null;
    let wasGuestBefore = false;

    if (typeof window !== 'undefined' && isSupabaseConfigured) {
      const res = await fetch('/api/customer/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          phone: cleanPhone,
          name: cleanName,
          email: cleanEmail,
          password,
          defaultAddress: localDefaultAddress,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 409 || data?.error === 'userAlreadyExists') {
        throw new Error('userAlreadyExists');
      }
      if (res.ok && data?.ok && data?.profile) {
        newProfile = data.profile as CustomerProfile;
        wasGuestBefore = Boolean(data.wasGuestBefore);
      } else if (res.status !== 503 && data?.error) {
        throw new Error(data.error);
      }
    }

    // Локальний fallback (якщо БД не налаштована)
    if (!newProfile) {
      const existing = db.find(
        (c) =>
          normalizePhone(c.phone).replace(/\D/g, '').slice(-9) === last9 ||
          (cleanEmail && c.email && c.email.trim().toLowerCase() === cleanEmail)
      );
      if (existing) throw new Error('userAlreadyExists');

      const hasPrior = await checkPhoneHasOrders(cleanPhone);
      wasGuestBefore = hasPrior;
      newProfile = {
        id: `cust_${Date.now()}`,
        phone: cleanPhone,
        name: cleanName,
        email: cleanEmail,
        hadGuestOrders: wasGuestBefore || undefined,
        defaultAddress: localDefaultAddress,
        preferredLanguage: 'pl',
        savedAt: new Date().toISOString(),
      };
    }

    // Зберігаємо профіль (без пароля!) в localStorage для миттєвого UI
    const nextDb = db.filter(
      (c) => normalizePhone(c.phone).replace(/\D/g, '').slice(-9) !== last9
    );
    nextDb.push(newProfile);
    if (typeof window !== 'undefined') {
      localStorage.setItem('max-sushi-customers-db', JSON.stringify(nextDb));
      localStorage.setItem('max-sushi-customer', JSON.stringify(newProfile));
      localStorage.setItem('max-sushi-has-logged-in', 'true');
      localStorage.setItem('max-sushi-last-identifier', cleanPhone);
    }

    set({
      customer: newProfile,
      isFirstOrderEligible: !wasGuestBefore,
    });
    if (!wasGuestBefore) {
      get().checkEligibility(newProfile.phone);
    }
    get().checkBirthdayUsedThisYear(newProfile.phone);
    return newProfile;
  },

  // 2. УНІФІКОВАНИЙ ВХІД (КЛІЄНТ ЧЕРЕЗ СЕРВЕРНИЙ API АБО АДМІНІСТРАТОР ЧЕРЕЗ SUPABASE AUTH)
  loginUser: async (identifier: string, password: string) => {
    const rawId = identifier.trim();
    const cleanPhone = normalizePhone(rawId);
    const cleanEmail = rawId.toLowerCase();

    if (typeof window !== 'undefined') {
      localStorage.setItem('max-sushi-has-logged-in', 'true');
      localStorage.setItem('max-sushi-last-identifier', rawId);
    }

    // Перевірка 1: ВХІД В АДМІНКУ (Supabase Auth)
    if (cleanEmail === 'makssushiswidnica@gmail.com' && isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: password,
        });

        if (!error && data?.session && data.session.user?.email?.toLowerCase() === 'makssushiswidnica@gmail.com') {
          if (typeof window !== 'undefined') {
            localStorage.setItem('max-sushi-is-admin', 'true');
            window.dispatchEvent(new Event('admin-auth-changed'));
          }
          return { type: 'admin' };
        }
      } catch {}
    }

    // Перевірка 2: Серверна автентифікація клієнта (/api/customer/auth — із підтримкою старих і нових scrypt-паролів)
    if (typeof window !== 'undefined' && isSupabaseConfigured) {
      try {
        const res = await fetch('/api/customer/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'login', identifier: rawId, password }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 401 || data?.error === 'invalidPassword') {
          throw new Error('invalidPassword');
        }
        if (res.ok && data?.ok && data?.profile) {
          const restoredProfile = data.profile as CustomerProfile;
          const db = getStoredCustomersDb();
          const last9 = normalizePhone(restoredProfile.phone).replace(/\D/g, '').slice(-9);
          const nextDb = db.filter(
            (c) => normalizePhone(c.phone).replace(/\D/g, '').slice(-9) !== last9
          );
          nextDb.push(restoredProfile);
          localStorage.setItem('max-sushi-customers-db', JSON.stringify(nextDb));
          localStorage.setItem('max-sushi-customer', JSON.stringify(restoredProfile));

          set({ customer: restoredProfile });
          get().checkEligibility(restoredProfile.phone);
          get().checkBirthdayUsedThisYear(restoredProfile.phone);
          return { type: 'customer', profile: restoredProfile };
        }
      } catch (e: any) {
        if (e?.message === 'invalidPassword') throw e;
      }
    }

    // Перевірка 3: Локальний fallback для клієнтів, які існували тільки в LocalStorage
    const isEmailLogin = rawId.includes('@');
    const cleanDigits = cleanPhone.replace(/\D/g, '');
    const last9 = cleanDigits.length >= 9 ? cleanDigits.slice(-9) : '';

    const db = getStoredCustomersDb();
    const localMatches = db.filter((c) => {
      const cDigits = normalizePhone(c.phone).replace(/\D/g, '');
      const phoneMatches =
        !isEmailLogin &&
        ((cleanDigits.length >= 7 && cDigits === cleanDigits) ||
          (last9.length === 9 && cDigits.slice(-9) === last9));
      const emailMatches = Boolean(isEmailLogin && c.email && c.email.trim().toLowerCase() === cleanEmail);
      return phoneMatches || emailMatches;
    });

    if (localMatches.length > 0) {
      const customerMatch =
        localMatches.find((c) => !c.password || c.password === password) || localMatches[0];
      if (customerMatch.password && customerMatch.password !== password) {
        throw new Error('invalidPassword');
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('max-sushi-customer', JSON.stringify(customerMatch));
      }
      set({ customer: customerMatch });
      get().checkEligibility(customerMatch.phone);
      get().checkBirthdayUsedThisYear(customerMatch.phone);
      return { type: 'customer', profile: customerMatch };
    }

    throw new Error('userNotFound');
  },

  updateProfile: async (data: Partial<CustomerProfile>) => {
    const current = get().customer;
    if (!current) return { ok: false, error: 'notLoggedIn' };

    const updated: CustomerProfile = {
      ...current,
      ...data,
      savedAt: new Date().toISOString(),
    };
    // Не зберігаємо пароль у відкритому вигляді в localStorage
    const safeForLocal: CustomerProfile = { ...updated };
    delete safeForLocal.password;

    // Спершу синхронізуємо з сервером, щоб не розсинхронізувати phone у localStorage з HttpOnly кукою
    if (typeof window !== 'undefined' && isSupabaseConfigured && updated.phone) {
      try {
        const res = await fetch('/api/customer/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerId: current.id,
            phone: updated.phone,
            name: updated.name,
            email: updated.email,
            newPassword: data.password,
            defaultAddress: updated.defaultAddress,
            birthDate: updated.birthDate,
            birthdayUsedYear: updated.birthdayUsedYear,
            hadGuestOrders: updated.hadGuestOrders,
            preferredLanguage: updated.preferredLanguage,
          }),
        });
        if (res.status === 409) {
          const errData = await res.json().catch(() => ({}));
          return { ok: false, error: errData?.error || 'phoneAlreadyUsed' };
        }
      } catch {}
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem('max-sushi-customer', JSON.stringify(safeForLocal));

      const db = getStoredCustomersDb();
      const idx = db.findIndex((c) => c.id === current.id || normalizePhone(c.phone) === normalizePhone(current.phone));
      if (idx !== -1) {
        db[idx] = safeForLocal;
      } else {
        db.push(safeForLocal);
      }
      localStorage.setItem('max-sushi-customers-db', JSON.stringify(db));
    }

    set({
      customer: safeForLocal,
      ...(updated.birthdayUsedYear === new Date().getFullYear() ? { isBirthdayUsedThisYear: true } : {}),
    });
    return { ok: true };
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('max-sushi-customer');
      fetch('/api/customer/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      }).catch(() => {});
    }
    set({ customer: null, activeTab: 'orders', isFirstOrderEligible: false, isBirthdayUsedThisYear: false });
  },

  fetchCustomerOrders: async (): Promise<Order[]> => {
    const customer = get().customer;
    if (!customer || !customer.phone) return [];

    let targetDigits = normalizePhone(customer.phone).slice(-9);
    const ordersMap = new Map<string, Order>();

    // 1. Захищене завантаження власних замовлень клієнта через серверний API (/api/customer/orders)
    let serverLoaded = false;
    const serverOrdersById = new Map<string, Order>();

    if (typeof window !== 'undefined' && isSupabaseConfigured) {
      try {
        const res = await fetch('/api/customer/orders', {
          method: 'GET',
          cache: 'no-store',
          headers: {
            'x-customer-id': customer.id || '',
            'x-customer-phone': customer.phone || '',
          },
        });
        if (res.ok) {
          const data = await res.json();
          serverLoaded = true;

          // Якщо виявилася розбіжність між localStorage та HttpOnly кукою — самовідновлюємо профіль!
          if (data?.accountSync?.phone) {
            const syncedPhone = String(data.accountSync.phone);
            const syncedName = data.accountSync.name ? String(data.accountSync.name) : customer.name;
            targetDigits = normalizePhone(syncedPhone).slice(-9);
            const healedProfile: CustomerProfile = {
              ...customer,
              phone: syncedPhone,
              name: syncedName,
              savedAt: new Date().toISOString(),
            };
            delete healedProfile.password;
            localStorage.setItem('max-sushi-customer', JSON.stringify(healedProfile));
            set({ customer: healedProfile });
          }

          if (Array.isArray(data?.orders)) {
            data.orders.forEach((ord: Order) => {
              if (ord?.id) {
                ordersMap.set(ord.id, ord);
                serverOrdersById.set(ord.id, ord);
              }
            });
          }
        } else {
          console.warn('Customer orders API status:', res.status);
        }
      } catch (e) {
        console.warn('Failed to load customer orders from API:', e);
      }
    }

    // 2. Синхронізація LocalStorage зі свіжими статусами сервера (щоб не залишався застарілий 'pending')
    if (typeof window !== 'undefined') {
      try {
        const localOrders: Order[] = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
        if (Array.isArray(localOrders) && localOrders.length > 0) {
          let localChanged = false;
          const syncedLocal = localOrders.map((lo) => {
            const srv = lo?.id ? serverOrdersById.get(lo.id) : undefined;
            if (srv && srv.status !== lo.status) {
              localChanged = true;
              return { ...lo, status: srv.status };
            }
            return lo;
          });
          if (localChanged) {
            localStorage.setItem('max-sushi-orders', JSON.stringify(syncedLocal));
          }

          // Підмішуємо локальні замовлення лише якщо сервер не відповів АБО це свіже замовлення (<5 хв)
          const nowMs = Date.now();
          syncedLocal.forEach((o) => {
            if (!o?.id || ordersMap.has(o.id)) return;
            if (!normalizePhone(o.phone).includes(targetDigits)) return;
            if (!serverLoaded) {
              ordersMap.set(o.id, o);
            } else {
              const createdMs = new Date(o.createdAt).getTime();
              if (!isNaN(createdMs) && nowMs - createdMs < 5 * 60 * 1000) {
                ordersMap.set(o.id, o);
              }
            }
          });
        }
      } catch (e) {
        console.warn('Failed to read/sync local orders:', e);
      }
    }

    return Array.from(ordersMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },
}));

// Фонова перевірка права на знижку + тихе видавання HttpOnly куки для вже залогіненого клієнта
if (typeof window !== 'undefined') {
  const initCust = getInitialCustomer();
  if (initCust?.phone) {
    // Безшовна видача захищеної сесійної куки для клієнтів, що зайшли до оновлення
    if (initCust.id && isSupabaseConfigured) {
      fetch('/api/customer/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bridge',
          customerId: initCust.id,
          phone: initCust.phone,
        }),
      }).catch(() => {});
    }

    const initDigits = normalizePhone(initCust.phone).replace(/\D/g, '').slice(-9);
    fetchServerEligibility(initDigits).then((res) => {
      if (res) {
        useCustomerStore.setState({
          isFirstOrderEligible: !res.hasPriorOrders,
          isBirthdayUsedThisYear:
            initCust.birthdayUsedYear === new Date().getFullYear() || res.usedBirthdayThisYear,
        });
      }
    });
  }
}
