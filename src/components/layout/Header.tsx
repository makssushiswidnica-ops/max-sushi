'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShoppingBag, Phone, Clock, MapPin, User, Gift, Percent, AlertCircle, X } from 'lucide-react';
import { useCartStore } from '@/store/useCartStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useCustomerStore, normalizePhone, isBirthdayToday } from '@/store/useCustomerStore';
import { useI18n } from '@/lib/i18nContext';
import { brandTheme, getStoreStatus } from '@/config/theme';
import { formatPrice, getItemUnitPrice, cn } from '@/lib/utils';
import { supabase, isSupabaseConfigured, fetchStoreSettings, SyncedStoreSettings } from '@/lib/supabase';

interface HeaderProps {
  initialStoreSettings?: SyncedStoreSettings | null;
}

export function Header({ initialStoreSettings }: HeaderProps = {}) {
  const router = useRouter();
  const { locale, t } = useI18n();
  const toggleCart = useCartStore((s) => s.toggleOpen);
  const items = useCartStore((s) => s.items);
  const menuProducts = useCartStore((s) => s.menuProducts);
  const giftPromo = useSettingsStore((s) => s.giftPromo);
  const firstOrderPromo = useSettingsStore((s) => s.firstOrderPromo);
  const birthdayPromo = useSettingsStore((s) => s.birthdayPromo);
  const isOrdersPaused = useSettingsStore((s) => s.isOrdersPaused);
  const ordersAcceptanceMode = useSettingsStore((s) => s.ordersAcceptanceMode);
  const effectiveOrdersMode = ordersAcceptanceMode || (isOrdersPaused ? 'paused_today' : 'open');

  // Сповіщення-тост при додаванні товару (або якщо адмін увімкнув паузу під час збору кошика)
  const [ordersModeToast, setOrdersModeToast] = useState<'paused_today' | 'closed' | null>(null);
  const [mobilePausedStep, setMobilePausedStep] = useState<0 | 1>(0);
  const notifiedForModeRef = React.useRef<'paused_today' | 'closed' | null>(null);
  const prevOrdersModeRef = React.useRef<'open' | 'paused_today' | 'closed'>('open');
  const settingsHydratedRef = React.useRef(false);

  const toggleCustomerDrawer = useCustomerStore((s) => s.toggleOpen);
  const customer = useCustomerStore((s) => s.customer);
  const isFirstOrderEligible = useCustomerStore((s) => s.isFirstOrderEligible);
  const isBirthdayUsedThisYear = useCustomerStore((s) => s.isBirthdayUsedThisYear);

  const [mounted, setMounted] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasNewAdminOrder, setHasNewAdminOrder] = useState(false);
  const [customerOrderStatus, setCustomerOrderStatus] = useState<'pending' | 'kitchen' | 'in_delivery' | null>(null);

  // На мобільному чергуємо 2 короткі фрази ("Кухня переповнена." <-> "Замовлення на завтра.") кожні 2.8 сек
  useEffect(() => {
    if (!mounted || effectiveOrdersMode !== 'paused_today') {
      setMobilePausedStep(0);
      return;
    }
    const timer = setInterval(() => {
      setMobilePausedStep((prev) => (prev === 0 ? 1 : 0));
    }, 2800);
    return () => clearInterval(timer);
  }, [mounted, effectiveOrdersMode]);

  // Плашка про знижку на перше замовлення показується ЛИШЕ зареєстрованим користувачам, які ще не робили замовлень
  const showFirstOrderBanner = Boolean(customer && firstOrderPromo?.enabled && isFirstOrderEligible);

  // Плашка про знижку до Дня народження показується ЛИШЕ якщо сьогодні ДР і знижка ще не використана цього року
  const showBirthdayBanner = Boolean(
    customer &&
      birthdayPromo?.enabled !== false &&
      isBirthdayToday(customer.birthDate) &&
      customer.birthdayUsedYear !== new Date().getFullYear() &&
      !isBirthdayUsedThisYear
  );

  // Слайдер верхньої плашки: статус роботи / ДР / акція 1-го замовлення / акція ролу в подарунок
  const [activeTopSlide, setActiveTopSlide] = useState<'status' | 'birthday' | 'promo' | 'firstOrder'>('status');

  const giftProduct = React.useMemo(() => {
    if (!giftPromo?.enabled || !giftPromo.productId) return null;
    return menuProducts?.find((p) => p.id === giftPromo.productId) || null;
  }, [giftPromo, menuProducts]);

  const availableSlides = React.useMemo(() => {
    // Якщо кухня перевантажена або заклад зачинено — завжди фіксуємо статус, щоб клієнт одразу бачив попередження
    if (effectiveOrdersMode !== 'open') {
      return ['status'] as Array<'status' | 'birthday' | 'promo' | 'firstOrder'>;
    }
    const list: Array<'status' | 'birthday' | 'promo' | 'firstOrder'> = ['status'];
    if (showBirthdayBanner) list.push('birthday');
    if (showFirstOrderBanner) list.push('firstOrder');
    if (giftPromo?.enabled) list.push('promo');
    return list;
  }, [effectiveOrdersMode, showBirthdayBanner, showFirstOrderBanner, giftPromo?.enabled]);

  // Відстеження додавання товару в кошик та живої зміни режиму прийому замовлень адміном
  useEffect(() => {
    const handleCartItemAdded = () => {
      const s = useSettingsStore.getState();
      const currentMode = s.ordersAcceptanceMode || (s.isOrdersPaused ? 'paused_today' : 'open');
      if (currentMode === 'paused_today' || currentMode === 'closed') {
        if (notifiedForModeRef.current !== currentMode) {
          notifiedForModeRef.current = currentMode;
          setOrdersModeToast(currentMode);
        }
      }
    };

    window.addEventListener('max-sushi-cart-item-added', handleCartItemAdded);
    return () => window.removeEventListener('max-sushi-cart-item-added', handleCartItemAdded);
  }, []);

  // Якщо адмін увімкнув паузу/закриття під час того, як у клієнта вже є товари в кошику — одразу показуємо тост;
  // якщо адмін повернув режим "open" — скидаємо прапорець і ховаємо тост.
  useEffect(() => {
    if (!mounted) return;
    const prevMode = prevOrdersModeRef.current;
    prevOrdersModeRef.current = effectiveOrdersMode;

    if (effectiveOrdersMode === 'open') {
      notifiedForModeRef.current = null;
      setOrdersModeToast(null);
      return;
    }

    const hasItemsInCart = items.some((i) => !i.isGift);
    if (
      settingsHydratedRef.current &&
      prevMode !== effectiveOrdersMode &&
      hasItemsInCart &&
      notifiedForModeRef.current !== effectiveOrdersMode
    ) {
      notifiedForModeRef.current = effectiveOrdersMode;
      setOrdersModeToast(effectiveOrdersMode);
    }
  }, [effectiveOrdersMode, items, mounted]);

  // Автоматичне приховування тосту через 6 секунд
  useEffect(() => {
    if (!ordersModeToast) return;
    const timer = setTimeout(() => {
      setOrdersModeToast(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [ordersModeToast]);

  useEffect(() => {
    if (!mounted || availableSlides.length <= 1) {
      setActiveTopSlide(availableSlides[0] || 'status');
      return;
    }

    const duration = activeTopSlide === 'status' ? 5000 : 8000;
    const timer = setTimeout(() => {
      setActiveTopSlide((prev) => {
        const currentIndex = availableSlides.indexOf(prev);
        const nextIndex = (currentIndex + 1) % availableSlides.length;
        return availableSlides[nextIndex];
      });
    }, duration);

    return () => clearTimeout(timer);
  }, [activeTopSlide, availableSlides, mounted]);

  useEffect(() => {
    setMounted(true);

    const applyStoreSettings = (synced: SyncedStoreSettings | null) => {
      if (synced) {
        const settingsUpdates: Record<string, any> = {};
        if (typeof synced.isOrdersPaused === 'boolean') {
          settingsUpdates.isOrdersPaused = synced.isOrdersPaused;
        }
        if (synced.ordersAcceptanceMode) {
          settingsUpdates.ordersAcceptanceMode = synced.ordersAcceptanceMode;
        } else if (typeof synced.isOrdersPaused === 'boolean') {
          settingsUpdates.ordersAcceptanceMode = synced.isOrdersPaused ? 'paused_today' : 'open';
        }
        if (typeof synced.cityFreeThreshold === 'number') {
          settingsUpdates.cityFreeThreshold = synced.cityFreeThreshold;
        }
        if (typeof synced.cityStandardFee === 'number') {
          settingsUpdates.cityStandardFee = synced.cityStandardFee;
        }
        if (typeof synced.suburb10kmFee === 'number') {
          settingsUpdates.suburb10kmFee = synced.suburb10kmFee;
        }
        if (typeof synced.maxDeliveryKm === 'number' && synced.maxDeliveryKm > 0) {
          settingsUpdates.maxDeliveryKm = synced.maxDeliveryKm;
        }
        if (synced.firstOrderPromo) {
          settingsUpdates.firstOrderPromo = synced.firstOrderPromo;
        }
        if (synced.birthdayPromo) {
          settingsUpdates.birthdayPromo = synced.birthdayPromo;
        }
        if (synced.eventCombosPromo) {
          settingsUpdates.eventCombosPromo = synced.eventCombosPromo;
        }
        if (synced.storeCalendar) {
          settingsUpdates.storeCalendar = synced.storeCalendar;
        }
        if (synced.giftPromo) {
          settingsUpdates.giftPromo = synced.giftPromo;
        }
        if (Object.keys(settingsUpdates).length > 0) {
          useSettingsStore.getState().updateSettings(settingsUpdates);
        }
        if (typeof synced.prepWaitTimeMinutes === 'number') {
          useCartStore.getState().setPrepWaitTimeMinutes(synced.prepWaitTimeMinutes);
        }
      }
      settingsHydratedRef.current = true;
    };

    // Якщо налаштування вже прийшли із серверного кешу Next.js — не робимо зайвий клієнтський запит до Supabase
    if (initialStoreSettings) {
      applyStoreSettings(initialStoreSettings);
    } else {
      fetchStoreSettings().then(applyStoreSettings);
    }

    if (isSupabaseConfigured) {
      const channel = supabase
        .channel('client_store_settings_channel')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders', filter: 'id=eq.__settings__' },
          (payload) => {
            const rawComment = (payload.new as any)?.comment;
            if (rawComment) {
              try {
                const parsed = JSON.parse(rawComment);
                const settingsUpdates: Record<string, any> = {};
                if (typeof parsed.isOrdersPaused === 'boolean') {
                  settingsUpdates.isOrdersPaused = parsed.isOrdersPaused;
                }
                if (parsed.ordersAcceptanceMode) {
                  settingsUpdates.ordersAcceptanceMode = parsed.ordersAcceptanceMode;
                }
                if (typeof parsed.cityFreeThreshold === 'number') {
                  settingsUpdates.cityFreeThreshold = parsed.cityFreeThreshold;
                }
                if (typeof parsed.cityStandardFee === 'number') {
                  settingsUpdates.cityStandardFee = parsed.cityStandardFee;
                }
                if (typeof parsed.suburb10kmFee === 'number') {
                  settingsUpdates.suburb10kmFee = parsed.suburb10kmFee;
                }
                if (typeof parsed.maxDeliveryKm === 'number' && parsed.maxDeliveryKm > 0) {
                  settingsUpdates.maxDeliveryKm = parsed.maxDeliveryKm;
                }
                if (parsed.firstOrderPromo) {
                  settingsUpdates.firstOrderPromo = parsed.firstOrderPromo;
                }
                if (parsed.birthdayPromo) {
                  settingsUpdates.birthdayPromo = parsed.birthdayPromo;
                }
                if (parsed.eventCombosPromo) {
                  settingsUpdates.eventCombosPromo = parsed.eventCombosPromo;
                }
                if (parsed.storeCalendar) {
                  settingsUpdates.storeCalendar = parsed.storeCalendar;
                }
                if (parsed.giftPromo) {
                  settingsUpdates.giftPromo = parsed.giftPromo;
                }
                if (Object.keys(settingsUpdates).length > 0) {
                  useSettingsStore.getState().updateSettings(settingsUpdates);
                }
                if (typeof parsed.prepWaitTimeMinutes === 'number') {
                  useCartStore.getState().setPrepWaitTimeMinutes(parsed.prepWaitTimeMinutes);
                }
              } catch { }
            }
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, []);

  // Перевірка активного замовлення авторизованого клієнта (через захищений серверний API)
  const checkCustomerOrderStatus = async () => {
    const activeCust = useCustomerStore.getState().customer;
    if (!activeCust?.phone) {
      setCustomerOrderStatus(null);
      return;
    }
    const digits = normalizePhone(activeCust.phone).slice(-9);
    if (!digits) {
      setCustomerOrderStatus(null);
      return;
    }

    try {
      let activeStatus: 'pending' | 'kitchen' | 'in_delivery' | null = null;
      if (typeof window !== 'undefined' && isSupabaseConfigured) {
        const res = await fetch('/api/customer/orders?statusOnly=1', {
          method: 'GET',
          cache: 'no-store',
          headers: {
            'x-customer-id': activeCust.id || '',
            'x-customer-phone': activeCust.phone || '',
          },
        });
        if (res.ok) {
          const data = await res.json();
          activeStatus = data?.activeStatus || null;
        }
      } else if (typeof window !== 'undefined') {
        const local = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
        if (Array.isArray(local)) {
          const matching = local.filter((o: any) => normalizePhone(o.phone || '').includes(digits));
          const active = matching.find((o: any) => o.status !== 'delivered' && o.status !== 'cancelled');
          if (active) {
            if (active.status === 'pending') activeStatus = 'pending';
            else if (active.status === 'confirmed' || active.status === 'preparing') activeStatus = 'kitchen';
            else if (active.status === 'in_delivery') activeStatus = 'in_delivery';
          }
        }
      }

      setCustomerOrderStatus(activeStatus);
    } catch {}
  };

  // Реактивне оновлення статусу замовлення при зміні профілю клієнта
  useEffect(() => {
    if (mounted && customer) {
      checkCustomerOrderStatus();
    } else if (!customer) {
      setCustomerOrderStatus(null);
    }
  }, [mounted, customer]);

  // Відстеження адмін-сесії та надходження замовлень у реальному часі
  useEffect(() => {
    if (!mounted) return;

    let isMounted = true;
    let isAdminActive = false;

    const checkPendingOrders = async () => {
      if (!isAdminActive) return;
      try {
        let hasPending = false;
        if (isSupabaseConfigured) {
          const { data, error } = await supabase
            .from('orders')
            .select('id')
            .eq('status', 'pending')
            .limit(1);
          if (!error) {
            hasPending = Boolean(data && data.length > 0);
          }
        } else if (typeof window !== 'undefined') {
          const local = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
          if (Array.isArray(local) && local.some((o: any) => o.status === 'pending')) {
            hasPending = true;
          }
        }
        if (isMounted) setHasNewAdminOrder(hasPending);
      } catch (err) {
        console.warn('Check pending orders notice:', err);
      }
    };

    const verifyAdmin = async () => {
      let adminLogged = false;
      try {
        const { data } = await supabase.auth.getSession();
        const email = data?.session?.user?.email?.toLowerCase() || '';
        if (email === 'makssushiswidnica@gmail.com') {
          adminLogged = true;
        }
      } catch (e) { }

      isAdminActive = adminLogged;
      if (isMounted) {
        setIsAdmin(adminLogged);
        if (adminLogged) {
          ensureOrdersChannel();
          checkPendingOrders();
        }
      }
    };

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      const email = session?.user?.email?.toLowerCase() || '';
      const adminActive = email === 'makssushiswidnica@gmail.com';
      isAdminActive = adminActive;
      if (isMounted) {
        setIsAdmin(adminActive);
        if (adminActive) {
          ensureOrdersChannel();
          checkPendingOrders();
        } else {
          setHasNewAdminOrder(false);
        }
      }
    });

    const onAdminAuthChange = () => verifyAdmin();
    const onNewOrder = () => {
      if (isMounted && isAdminActive) setHasNewAdminOrder(true);
      checkCustomerOrderStatus();
    };
    const onOrdersUpdate = (e?: any) => {
      if (e?.detail && typeof e.detail.hasPending === 'boolean') {
        if (isMounted && isAdminActive) setHasNewAdminOrder(e.detail.hasPending);
      } else if (isAdminActive) {
        checkPendingOrders();
      }
      checkCustomerOrderStatus();
    };

    window.addEventListener('admin-auth-changed', onAdminAuthChange);
    window.addEventListener('max-sushi-new-order', onNewOrder);
    window.addEventListener('admin-orders-updated', onOrdersUpdate);
    window.addEventListener('storage', onOrdersUpdate);

    let channel: any = null;
    let lastHeaderCheckAt = Date.now();

    const ensureOrdersChannel = () => {
      // Realtime-підписка на всі замовлення відкривається ВИКЛЮЧНО для авторизованого адміна
      if (channel || !isSupabaseConfigured || !isAdminActive) return;
      channel = supabase
        .channel('header-admin-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders' },
          (payload) => {
            const changedId = (payload.new as any)?.id || (payload.old as any)?.id;
            if (changedId === '__settings__') return;

            if (isAdminActive) {
              if (payload.eventType === 'INSERT') {
                if (isMounted) setHasNewAdminOrder(true);
              } else {
                checkPendingOrders();
              }
            }
          }
        )
        .subscribe();
    };

    verifyAdmin();
    ensureOrdersChannel();

    const runHeaderStatusSync = () => {
      lastHeaderCheckAt = Date.now();
      ensureOrdersChannel();
      if (isAdminActive) {
        checkPendingOrders();
      }
      if (useCustomerStore.getState().customer?.phone) {
        checkCustomerOrderStatus();
      }
    };

    // Резервний поллінг раз на 5 хв лише для адміна або авторизованого клієнта при активній вкладці (Realtime обробляє події миттєво)
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      runHeaderStatusSync();
    }, 5 * 60 * 1000);

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        if (Date.now() - lastHeaderCheckAt >= 60000) {
          runHeaderStatusSync();
        }
      }
    };
    const handleOnline = () => runHeaderStatusSync();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    window.addEventListener('online', handleOnline);

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe();
      window.removeEventListener('admin-auth-changed', onAdminAuthChange);
      window.removeEventListener('max-sushi-new-order', onNewOrder);
      window.removeEventListener('admin-orders-updated', onOrdersUpdate);
      window.removeEventListener('storage', onOrdersUpdate);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      window.removeEventListener('online', handleOnline);
      if (channel) {
        supabase.removeChannel(channel);
      }
      clearInterval(interval);
    };
  }, [mounted]);

  // Реактивне обчислення напряму з items, щоб зміна кошика оновлювала хедер миттєво
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => (item.isGift ? sum : sum + getItemUnitPrice(item.product, item.selectedOptions) * item.quantity),
    0
  );
  const displayTotalCount = mounted ? totalCount : 0;
  const displaySubtotal = mounted ? subtotal : 0;

  // Захист від розбіжності часу SSR та клієнта:
  const defaultStatus = {
    isOpen: true,
    text: locale === 'pl' ? 'Otwarte teraz' : 'Відчинено зараз',
    todayHours: '12:00 – 21:00',
  };
  const storeStatus = mounted ? getStoreStatus(locale) : defaultStatus;

  // Анімація імпульсу при зміні кількості в кошику
  const [isBumping, setIsBumping] = useState(false);
  useEffect(() => {
    if (mounted && totalCount > 0) {
      setIsBumping(true);
      const timer = setTimeout(() => setIsBumping(false), 300);
      return () => clearTimeout(timer);
    }
  }, [totalCount, subtotal, mounted]);

  // Підказка кнопки користувача
  const getUserButtonTitle = () => {
    if (isAdmin) {
      return hasNewAdminOrder
        ? (locale === 'pl' ? 'Nowe zamówienie! Kliknij, aby przejść do panelu' : 'Нове замовлення! Клікніть, щоб відкрити адмінку')
        : (locale === 'pl' ? 'Panel administratora' : 'Панель адміністратора');
    }
    if (customer) {
      if (customerOrderStatus === 'pending') {
        return locale === 'pl' ? 'Twoje zamówienie oczekuje na potwierdzenie' : 'Ваше замовлення очікує підтвердження';
      }
      if (customerOrderStatus === 'kitchen') {
        return locale === 'pl' ? 'Twoje zamówienie jest przygotowywane na kuchni' : 'Ваше замовлення готується на кухні';
      }
      if (customerOrderStatus === 'in_delivery') {
        return locale === 'pl' ? 'Twoje zamówienie jest w drodze!' : 'Ваше замовлення в дорозі!';
      }
      return t.customer.myAccount;
    }
    return t.customer.loginTitle;
  };

  // Стиль рамки та фону кнопки користувача
  const getUserButtonClassName = () => {
    if (isAdmin && hasNewAdminOrder) {
      return 'bg-[#1a0808] border-[#e50914] shadow-[0_0_12px_rgba(229,9,20,0.5)]';
    }
    if (!isAdmin && customer) {
      if (customerOrderStatus === 'pending') {
        return 'bg-[#181824] border-amber-500/50 text-amber-300';
      }
      if (customerOrderStatus === 'kitchen') {
        return 'bg-[#1c1808] border-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.3)]';
      }
      if (customerOrderStatus === 'in_delivery') {
        return 'bg-[#0a1224] border-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.3)]';
      }
      return 'bg-[#181824] hover:bg-[#202030] border-white/10 text-white shadow-sm';
    }
    return 'bg-[#131318] hover:bg-[#1a1a22] border-white/10 text-zinc-300 hover:text-white';
  };

  // Стиль і колір іконки
  const getUserIconClassName = () => {
    if (isAdmin && hasNewAdminOrder) {
      return 'text-[#e50914] animate-pulse drop-shadow-[0_0_8px_rgba(229,9,20,0.9)] scale-110';
    }
    if (!isAdmin && customer) {
      if (customerOrderStatus === 'pending') {
        return 'text-amber-400';
      }
      if (customerOrderStatus === 'kitchen') {
        return 'text-amber-400';
      }
      if (customerOrderStatus === 'in_delivery') {
        return 'text-blue-400';
      }
    }
    return 'text-zinc-300 group-hover:text-white';
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full glass-nav border-b border-white/10 transition-all">
        {/* Верхня інформаційна стрічка */}
        <div className="top-info-bar border-b border-white/5 bg-[#070709]/90 py-1.5 sm:py-2 text-[11px] sm:text-xs text-zinc-400">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 sm:gap-5 min-w-0 flex-1 overflow-hidden">
              {activeTopSlide === 'status' ? (
                mounted && effectiveOrdersMode === 'paused_today' ? (
                  <div key="status-paused" className="flex items-center gap-1.5 min-w-0 truncate animate-in fade-in duration-300">
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                    </span>
                    {/* На телефоні: 2 короткі повідомлення по черзі, щоб гарантовано вміщалися без обрізання */}
                    <span
                      key={`mob-paused-${mobilePausedStep}`}
                      className="inline sm:hidden truncate text-amber-300 font-bold text-[11px] animate-in fade-in duration-300"
                    >
                      {mobilePausedStep === 0
                        ? (locale === 'pl' ? 'Kuchnia przeciążona.' : 'Кухня переповнена.')
                        : (locale === 'pl' ? 'Zamówienia na jutro.' : 'Замовлення на завтра.')}
                    </span>
                    {/* На ПК та планшетах: повний рядок */}
                    <span className="hidden sm:inline truncate text-amber-300 font-bold text-xs">
                      {locale === 'pl'
                        ? 'Kuchnia przeciążona. Zamówienia na jutro.'
                        : 'Кухня перевантажена. Замовлення на завтра.'}
                    </span>
                  </div>
                ) : mounted && effectiveOrdersMode === 'closed' ? (
                  <div key="status-closed" className="flex items-center gap-1.5 min-w-0 truncate animate-in fade-in duration-300">
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                    </span>
                    <span className="truncate text-[#ff4d58] font-bold text-[10px] xs:text-[11px] sm:text-xs tracking-tight">
                      <span className="inline sm:hidden">
                        {locale === 'pl' ? 'Lokal tymczasowo zamknięty.' : 'Заклад тимчасово зачинено.'}
                      </span>
                      <span className="hidden sm:inline">
                        {locale === 'pl'
                          ? 'Lokal tymczasowo zamknięty. Przyjmowanie zamówień wstrzymane.'
                          : 'Заклад тимчасово зачинено. Прийом замовлень призупинено.'}
                      </span>
                    </span>
                  </div>
                ) : (
                  <div key="status" className="flex items-center gap-1.5 min-w-0 truncate animate-in fade-in duration-300">
                    <span className="relative flex h-2 w-2 shrink-0">
                      {storeStatus.isOpen ? (
                        <>
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </>
                      ) : (
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                      )}
                    </span>
                    <span className={cn('truncate', storeStatus.isOpen ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold')}>
                      {storeStatus.text}
                    </span>
                    <span className="text-zinc-500 hidden xs:inline">•</span>
                    <span className="hidden xs:flex items-center gap-1 shrink-0">
                      <Clock className="w-3.5 h-3.5 text-zinc-500" />
                      {storeStatus.todayHours}
                    </span>
                  </div>
                )
              ) : activeTopSlide === 'birthday' ? (
                <button
                  key="birthday"
                  type="button"
                  onClick={() => {
                    useCartStore.getState().setOpen(true);
                  }}
                  className="flex items-center gap-1.5 text-left min-w-0 truncate animate-in fade-in duration-300 cursor-pointer group"
                >
                  <span className="text-xs shrink-0">🎂</span>
                  <span className="font-bold text-[#ff4d58] group-hover:text-rose-300 transition-colors truncate">
                    {locale === 'pl'
                      ? `Masz -${birthdayPromo?.discountPercent || 10}% rabatu urodzinowego!`
                      : `Маєш -${birthdayPromo?.discountPercent || 10}% до Дня народження!`}
                  </span>
                </button>
              ) : activeTopSlide === 'firstOrder' ? (
                <button
                  key="firstOrder"
                  type="button"
                  onClick={() => {
                    useCartStore.getState().setOpen(true);
                  }}
                  className="flex items-center gap-1.5 text-left min-w-0 truncate animate-in fade-in duration-300 cursor-pointer group"
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 shrink-0">
                    <Percent className="w-2.5 h-2.5" />
                  </span>
                  <span className="font-bold text-emerald-400 group-hover:text-emerald-300 transition-colors truncate">
                    {locale === 'pl'
                      ? `Masz -${firstOrderPromo?.discountPercent || 10}% na pierwsze zamówienie`
                      : `Маєш -${firstOrderPromo?.discountPercent || 10}% на перше замовлення`}
                  </span>
                </button>
              ) : (
                <button
                  key="promo"
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('select-menu-category', { detail: { categoryId: 'promocje' } }));
                    const el = document.getElementById('catalog-active-category') || document.getElementById('catalog') || document.getElementById('menu');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="flex items-center gap-1.5 text-left min-w-0 truncate animate-in fade-in duration-300 cursor-pointer group"
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#e50914]/20 border border-[#e50914]/40 text-[#ff4d58] shrink-0">
                    <Gift className="w-2.5 h-2.5 animate-bounce" />
                  </span>
                  <span className="font-bold text-amber-300 group-hover:text-amber-200 transition-colors truncate">
                    {/* На телефоні: короткий напис, що гарантовано поміщається в 1 рядок */}
                    <span className="inline sm:hidden">
                      {locale === 'pl'
                        ? `Rolka gratis od ${giftPromo.minAmount} zł!`
                        : `Рол безкоштовно від ${giftPromo.minAmount} zł!`}
                    </span>
                    {/* На планшетах та ПК: повна назва страви */}
                    <span className="hidden sm:inline">
                      {giftProduct
                        ? (locale === 'pl'
                          ? `${giftProduct.name.pl} gratis od ${giftPromo.minAmount} zł!`
                          : `${giftProduct.name.uk} безкоштовно від ${giftPromo.minAmount} zł!`)
                        : (locale === 'pl'
                          ? `Rolka gratis od ${giftPromo.minAmount} zł!`
                          : `Рол безкоштовно від ${giftPromo.minAmount} zł!`)}
                    </span>
                  </span>
                </button>
              )}
            </div>

            {/* Праворуч: Контакти (Адреса + Телефон) */}
            <div className="flex items-center gap-3 sm:gap-4 shrink-0">
              <a
                href={brandTheme.contacts.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:flex items-center gap-1.5 text-zinc-400 hover:text-white transition-colors group cursor-pointer text-xs"
                title={locale === 'pl' ? 'Pokaż na Google Maps' : 'Показати на Google Maps'}
              >
                <MapPin className="w-3.5 h-3.5 text-[#e50914] group-hover:scale-110 transition-transform shrink-0" />
                <span className="group-hover:underline underline-offset-2">{brandTheme.contacts.shortAddress}</span>
              </a>

              <span className="text-zinc-600 hidden md:inline">•</span>

              <a
                href={`tel:${brandTheme.contacts.phoneRaw}`}
                className="flex items-center gap-1.5 text-zinc-300 hover:text-[#e50914] transition-colors font-medium text-xs sm:text-sm shrink-0"
              >
                <Phone className="w-3 h-3 text-[#e50914]" />
                <span>{brandTheme.contacts.phone}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Головна панель навігації */}
        <div className="main-nav-bar max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-15 sm:h-18 flex items-center justify-between">
          {/* Логотип */}
          <div className="flex items-center gap-2">
            <Link
              href={`/${locale}`}
              onClick={(e) => {
                window.dispatchEvent(new CustomEvent('reset-to-initial-catalog'));
                if (window.location.pathname === `/${locale}` || window.location.pathname === `/${locale}/`) {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: 'instant' });
                }
              }}
              className="flex items-center gap-2.5 sm:gap-3 group text-left cursor-pointer"
              aria-label="Strona główna Maks Sushi"
            >
              <div className="relative flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden border-2 border-[#e50914] shadow-md shadow-[#e50914]/35 group-hover:scale-105 transition-all duration-300 bg-black shrink-0">
                <img
                  src={brandTheme.logo}
                  alt="Maks Sushi Świdnica"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex flex-col">
                <div className="flex items-baseline gap-1.5 font-brand">
                  <span className="text-xl sm:text-3xl text-[#e50914] leading-none drop-shadow-sm">
                    MAKS
                  </span>
                  <span className="text-xl sm:text-3xl text-white group-hover:text-zinc-200 transition-colors leading-none drop-shadow-sm">
                    SUSHI
                  </span>
                </div>
              </div>
            </Link>
          </div>

          {/* Права частина: Кнопка кабінету клієнта / адміна + Кнопка кошика */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Кнопка кабінету клієнта / адміна (пульсує відповідно до статусу замовлення без крапок) */}
            <button
              onClick={() => {
                if (isAdmin) {
                  router.push('/admin');
                } else {
                  toggleCustomerDrawer();
                }
              }}
              aria-label={mounted ? getUserButtonTitle() : t.customer.loginTitle}
              title={mounted ? getUserButtonTitle() : t.customer.loginTitle}
              style={{
                clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
              }}
              className={cn(
                'relative w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border transition-all cursor-pointer select-none active:scale-95 shrink-0',
                mounted ? getUserButtonClassName() : 'bg-[#18181f]/80 border-white/10 hover:border-white/20'
              )}
            >
              <div className="relative flex items-center justify-center">
                <User className={cn('w-4 h-4 transition-all duration-300', mounted ? getUserIconClassName() : 'text-zinc-400')} />
              </div>
            </button>

            {/* Реактивна кнопка кошика */}
            <button
              onClick={toggleCart}
              id="cart-trigger-button"
              aria-label={t.cart.title}
              style={{
                clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
              }}
              className={`relative flex items-center gap-2 bg-[#e50914] hover:bg-[#f4222d] text-white px-3 py-1.5 sm:px-4 sm:py-2 shadow-md shadow-[#e50914]/25 hover:shadow-[#e50914]/40 active:scale-95 transition-all duration-200 cursor-pointer font-bold text-xs sm:text-sm select-none ${isBumping ? 'scale-110 shadow-lg shadow-[#e50914]/50' : ''
                }`}
            >
              <div className="relative">
                <ShoppingBag className="w-4 h-4 text-white" />
                {displayTotalCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-white text-[#e50914] text-[9px] font-black rounded-full h-4 min-w-[16px] px-1 flex items-center justify-center shadow-xs animate-in zoom-in">
                    {displayTotalCount}
                  </span>
                )}
              </div>

              <span className="font-bold text-white text-xs sm:text-sm">
                {displaySubtotal > 0 ? formatPrice(displaySubtotal, locale) : '0 zł'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Неагресивне спливаюче сповіщення (Тост): на телефоні під хедером, на ПК — по центру екрана */}
      {mounted && ordersModeToast && (
        <div className="fixed top-[92px] sm:top-1/2 left-1/2 -translate-x-1/2 sm:-translate-y-1/2 z-50 w-[calc(100%-24px)] max-w-md sm:max-w-lg animate-in fade-in zoom-in-95 duration-200 pointer-events-auto">
          <div
            className={cn(
              'p-3 sm:p-5 rounded-2xl border backdrop-blur-md shadow-2xl sm:shadow-[0_0_60px_rgba(0,0,0,0.95)] shadow-black/90 flex items-start gap-2.5 sm:gap-3.5',
              ordersModeToast === 'closed'
                ? 'bg-[#1a0d10]/95 border-red-500/60 text-red-100'
                : 'bg-[#17130a]/95 border-amber-500/60 text-amber-100'
            )}
          >
            <div
              className={cn(
                'w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 border',
                ordersModeToast === 'closed'
                  ? 'bg-red-500/20 border-red-500/40 text-red-400'
                  : 'bg-amber-500/20 border-amber-500/40 text-amber-400'
              )}
            >
              {ordersModeToast === 'closed' ? (
                <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />
              ) : (
                <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-0.5 sm:space-y-1">
              <div className="text-xs sm:text-base font-black text-white leading-snug">
                {ordersModeToast === 'closed'
                  ? (locale === 'pl' ? 'Lokal tymczasowo zamknięty' : 'Заклад тимчасово зачинено')
                  : (locale === 'pl' ? 'Kuchnia przeciążona. Zamówienia na jutro.' : 'Кухня перевантажена. Замовлення на завтра.')}
              </div>
              <p className="text-[11px] sm:text-sm text-zinc-300 leading-snug">
                {ordersModeToast === 'closed'
                  ? (locale === 'pl'
                      ? 'Przyjmowanie zamówień online jest obecnie wstrzymane. Przepraszamy za utrudnienia!'
                      : 'Прийом онлайн-замовлень зараз тимчасово призупинено. Перепрошуємо за незручності!')
                  : (locale === 'pl'
                      ? 'Na dzisiaj nie przyjmujemy już zamówień, ale możesz spokojnie zebrać koszyk i zamówić na jutro!'
                      : 'На сьогодні замовлення вже не приймаються, але ви можете спокійно зібрати кошик і оформити на завтра!')}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOrdersModeToast(null)}
              aria-label={locale === 'pl' ? 'Zamknij' : 'Закрити'}
              className="p-1 sm:p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
