'use client';

import React, { useRef, useEffect } from 'react';
import Image from 'next/image';
import { ShoppingBag, ArrowRight, Trash2, Utensils, CheckCircle2, AlertCircle, Plus, ChevronLeft, ChevronRight, Gift, Clock } from 'lucide-react';
import { Drawer } from '@/components/ui/Drawer';
import { CartItem } from '@/components/cart/CartItem';
import { useCartStore } from '@/store/useCartStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { getFirstAvailableFutureDateKey, isTodayClosedByCalendar, normalizeStoreCalendar } from '@/lib/storeCalendar';
import { useCustomerStore } from '@/store/useCustomerStore';
import { FirstOrderCouponCard } from '@/components/cart/FirstOrderCouponCard';
import { useI18n } from '@/lib/i18nContext';
import { brandTheme } from '@/config/theme';
import { formatPrice, cn } from '@/lib/utils';
import { products as defaultProducts } from '@/lib/mockData';

export function CartDrawer() {
  const { locale, t } = useI18n();
  const isOpen = useCartStore((s) => s.isOpen);
  const setOpen = useCartStore((s) => s.setOpen);
  const items = useCartStore((s) => s.items);
  const clearCart = useCartStore((s) => s.clearCart);
  const personsCount = useCartStore((s) => s.personsCount);
  const isChopsticksSelected = useCartStore((s) => s.isChopsticksSelected);
  const setPersonsCount = useCartStore((s) => s.setPersonsCount);
  const setIsCheckoutOpen = useCartStore((s) => s.setIsCheckoutOpen);
  const [chopsticksError, setChopsticksError] = React.useState(false);
  const chopsticksSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isChopsticksSelected) {
      setChopsticksError(false);
    }
  }, [isChopsticksSelected]);

  useEffect(() => {
    if (!isOpen) {
      setChopsticksError(false);
    }
  }, [isOpen]);
  const menuProducts = useCartStore((s) => s.menuProducts);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const giftPromo = useSettingsStore((s) => s.giftPromo);
  const firstOrderPromo = useSettingsStore((s) => s.firstOrderPromo);
  const cityFreeThreshold = useSettingsStore((s) => s.cityFreeThreshold);
  const isOrdersPaused = useSettingsStore((s) => s.isOrdersPaused);
  const ordersAcceptanceMode = useSettingsStore((s) => s.ordersAcceptanceMode);
  const rawStoreCalendar = useSettingsStore((s) => s.storeCalendar);
  const storeCalendar = normalizeStoreCalendar(rawStoreCalendar);
  const { isAdminClosedToday } = isTodayClosedByCalendar(storeCalendar);
  const firstFutureDateKey = getFirstAvailableFutureDateKey(storeCalendar, {
    isStoreClosed: ordersAcceptanceMode === 'closed',
  });
  const effectiveOrdersMode = ordersAcceptanceMode || (isOrdersPaused ? 'paused_today' : 'open');
  const customer = useCustomerStore((s) => s.customer);
  const isFirstOrderEligible = useCustomerStore((s) => s.isFirstOrderEligible);
  const toggleCustomerDrawer = useCustomerStore((s) => s.toggleOpen);

  // Отримуємо соуси та додатки з категорії dodatki
  const allProducts = menuProducts && menuProducts.length > 0 ? menuProducts : defaultProducts;
  const sauceAddons = React.useMemo(() => {
    return allProducts.filter(
      (p) => p.categoryId === 'dodatki' && p.isAvailable !== false
    );
  }, [allProducts]);

  // Неперервна трикратна петля додатків для безшовного нескінченного гортання
  const loopedAddons = React.useMemo(() => {
    if (sauceAddons.length === 0) return [];
    return [
      ...sauceAddons.map((a) => ({ ...a, _cloneKey: `${a.id}-set0` })),
      ...sauceAddons.map((a) => ({ ...a, _cloneKey: `${a.id}-set1` })),
      ...sauceAddons.map((a) => ({ ...a, _cloneKey: `${a.id}-set2` })),
    ];
  }, [sauceAddons]);

  const subtotal = useCartStore((s) => s.getSubtotal)();
  const deliveryFee = useCartStore((s) => s.getDeliveryFee)();
  const total = useCartStore((s) => s.getTotal)();
  const remainingForFree = useCartStore((s) => s.getRemainingForFreeDelivery)();
  const freeThreshold = cityFreeThreshold || brandTheme.delivery.freeDeliveryThreshold;

  const freeDeliveryProgress = Math.min(100, (subtotal / freeThreshold) * 100);

  const remainingForGift = giftPromo?.enabled ? Math.max(0, giftPromo.minAmount - subtotal) : 0;
  const giftProgress = giftPromo?.enabled ? Math.min(100, (subtotal / giftPromo.minAmount) * 100) : 0;
  const hasGiftInCart = items.some((i) => i.isGift);

  const couponElement = firstOrderPromo?.enabled ? (
    <FirstOrderCouponCard
      locale={locale as 'pl' | 'uk'}
      discountPercent={firstOrderPromo.discountPercent}
      isRegistered={Boolean(customer)}
      isEligible={isFirstOrderEligible}
      onLoginClick={() => {
        setOpen(false);
        toggleCustomerDrawer();
      }}
    />
  ) : null;

  const handleProceedToCheckout = () => {
    if (!isChopsticksSelected) {
      setChopsticksError(true);
      chopsticksSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setOpen(false);
    setIsCheckoutOpen(true);
  };

  const handleAddMoreToOrder = () => {
    setOpen(false);
    const catalogEl = document.getElementById('catalog') || document.getElementById('menu') || document.querySelector('[data-menu-section]');
    if (catalogEl) {
      catalogEl.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 480, behavior: 'smooth' });
    }
  };

  // Рефи та методи для плавного скролу/перетягування каруселі додатків на компʼютері
  const carouselRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const scrollLeftPos = useRef(0);

  const handleMouseDown = (e: React.MouseEvent) => {
    isDragging.current = true;
    if (!carouselRef.current) return;
    startX.current = e.pageX - carouselRef.current.offsetLeft;
    scrollLeftPos.current = carouselRef.current.scrollLeft;
  };

  const handleMouseLeave = () => {
    isDragging.current = false;
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current || !carouselRef.current) return;
    e.preventDefault();
    const x = e.pageX - carouselRef.current.offsetLeft;
    const walk = (x - startX.current) * 1.5;
    carouselRef.current.scrollLeft = scrollLeftPos.current - walk;
  };

  // Ініціалізація скролу в центр безшовної петлі при відкритті кошика
  useEffect(() => {
    if (isOpen && carouselRef.current && sauceAddons.length > 0) {
      const timer = setTimeout(() => {
        const el = carouselRef.current;
        if (el) {
          const singleSetWidth = el.scrollWidth / 3;
          if (el.scrollLeft < 15) {
            el.scrollLeft = singleSetWidth;
          }
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen, sauceAddons.length]);

  // Невидиме безшовне коригування положення в центральний набір карток
  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || sauceAddons.length === 0) return;
    const singleSetWidth = el.scrollWidth / 3;
    if (singleSetWidth <= 0) return;

    if (el.scrollLeft < singleSetWidth * 0.25) {
      el.scrollLeft += singleSetWidth;
    } else if (el.scrollLeft > singleSetWidth * 1.75) {
      el.scrollLeft -= singleSetWidth;
    }
  };

  // Неперервне плавне гортання без різкого відмотування на початок
  const scrollCarousel = (direction: 'left' | 'right') => {
    const el = carouselRef.current;
    if (!el || sauceAddons.length === 0) return;
    const singleSetWidth = el.scrollWidth / 3;
    if (singleSetWidth <= 0) return;

    // Якщо наближаємось до меж, непомітно зміщуємо базу в центральний набір
    if (direction === 'right' && el.scrollLeft >= singleSetWidth * 1.6) {
      el.scrollLeft -= singleSetWidth;
    } else if (direction === 'left' && el.scrollLeft <= singleSetWidth * 0.4) {
      el.scrollLeft += singleSetWidth;
    }

    const cardWidth = 130;
    const scrollAmount = cardWidth * 1.5;
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={() => setOpen(false)}
      title={
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-[#e50914]" />
          <span>{t.cart.title}</span>
          {items.length > 0 && (
            <span className="text-xs font-semibold text-zinc-400 bg-white/10 px-2 py-0.5 rounded-full">
              {items.reduce((acc, curr) => acc + curr.quantity, 0)}
            </span>
          )}
        </div>
      }
    >
      {items.length === 0 ? (
        /* Порожній стан кошика */
        <div className="flex flex-col h-full justify-between -m-5 sm:-m-6 p-5 sm:p-6 space-y-4">
          {couponElement}
          <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4">
            <div className="flex items-center justify-center w-20 h-20 rounded-full bg-[#1b1b24] border border-white/5 text-zinc-500 mb-6">
              <ShoppingBag className="w-10 h-10 stroke-1 text-zinc-600" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">{t.cart.emptyTitle}</h3>
            <p className="text-sm text-zinc-400 max-w-xs mb-8">
              {t.cart.emptySubtitle}
            </p>
            <button
              onClick={() => setOpen(false)}
              style={{
                clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
              }}
              className="px-6 py-3 bg-[#e50914] hover:bg-[#f4222d] text-white font-bold text-sm shadow-lg shadow-[#e50914]/30 hover:shadow-[#e50914]/50 active:scale-95 transition-all cursor-pointer"
            >
              {t.cart.browseMenu}
            </button>
          </div>
        </div>
      ) : (
        /* Кошик із товарами */
        <div className="flex flex-col h-full justify-between -m-5 sm:-m-6 overscroll-contain">
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 overscroll-contain">
            {/* Купон на перше замовлення (першим у списку) */}
            {couponElement}

            {/* Компактний статус-бар безкоштовної доставки (показується тільки поки сума не досягла порогу) */}
            {remainingForFree > 0 && (
              <div className="px-3 py-2 rounded-xl bg-[#171722] border border-white/5 flex items-center justify-between gap-2.5">
                <div className="text-[11px] sm:text-xs shrink-0">
                  <span className="text-zinc-300 font-medium">
                    <strong className="text-white font-bold">{remainingForFree} zł</strong>{' '}
                    {locale === 'pl' ? 'do darmowej dostawy w Świdnicy' : 'до безкоштовної доставки по Свідниці'}
                  </span>
                </div>
                <div className="w-16 sm:w-24 shrink-0 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-[#e50914] transition-all duration-300 rounded-full"
                    style={{ width: `${freeDeliveryProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Статус-бар подарункового ролу (показується тільки поки рол ще не додано) */}
            {giftPromo?.enabled && !hasGiftInCart && (
              <div className="px-3 py-2 rounded-xl bg-[#1b1717] border border-red-500/20 text-zinc-300 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs shrink-0">
                  <Gift className="w-3.5 h-3.5 shrink-0 text-[#e50914]" />
                  <span>
                    <strong className="text-white font-bold">{remainingForGift} zł</strong>{' '}
                    {locale === 'pl' ? 'do darmowej rolki w prezencie' : 'до подарункового ролу'}
                  </span>
                </div>
                <div className="w-16 sm:w-24 shrink-0 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-500 to-emerald-400 transition-all duration-300 rounded-full"
                    style={{ width: `${giftProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Список страв */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  {locale === 'pl' ? 'Twoje dania' : 'Ваші страви'}
                </span>
                <button
                  onClick={() => {
                    if (confirm(t.cart.clearConfirm)) clearCart();
                  }}
                  className="flex items-center gap-1 text-xs text-zinc-500 hover:text-red-400 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.cart.clear}</span>
                </button>
              </div>

              {items.map((item) => (
                <CartItem key={item.isGift ? `${item.product.id}-gift` : item.product.id} item={item} />
              ))}
            </div>

            {/* Горизонтальна свайп-стрічка соусів та додатків */}
            {sauceAddons.length > 0 && (
              <div className="space-y-2.5 pt-3 pb-3 border-y border-white/5 my-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    {locale === 'pl' ? 'Dodaj sosy i dodatki' : 'Додати соуси та додатки'}
                  </span>
                  <span className="text-[11px] text-zinc-400 font-medium">
                    {locale === 'pl' ? 'Do smaku' : 'До смаку'}
                  </span>
                </div>

                {/* Контейнер каруселі зі стрілками по лівому та правому боках */}
                <div className="relative group/addons">
                  {/* Ліва напівпрозора кнопка-стрілка */}
                  <button
                    type="button"
                    onClick={() => scrollCarousel('left')}
                    aria-label="Вліво"
                    title={locale === 'pl' ? 'W lewo' : 'Вліво'}
                    className="absolute -left-1 sm:-left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/35 hover:bg-black/65 backdrop-blur-md text-white/70 hover:text-white border border-white/15 hover:border-white/30 shadow-md flex items-center justify-center transition-all cursor-pointer active:scale-90 opacity-75 hover:opacity-100"
                  >
                    <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                  </button>

                  {/* Права напівпрозора кнопка-стрілка */}
                  <button
                    type="button"
                    onClick={() => scrollCarousel('right')}
                    aria-label="Вправо"
                    title={locale === 'pl' ? 'W prawo' : 'Вправо'}
                    className="absolute -right-1 sm:-right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/35 hover:bg-black/65 backdrop-blur-md text-white/70 hover:text-white border border-white/15 hover:border-white/30 shadow-md flex items-center justify-center transition-all cursor-pointer active:scale-90 opacity-75 hover:opacity-100"
                  >
                    <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                  </button>

                  <div
                    ref={carouselRef}
                    onScroll={handleCarouselScroll}
                    onMouseDown={handleMouseDown}
                    onMouseLeave={handleMouseLeave}
                    onMouseUp={handleMouseUp}
                    onMouseMove={handleMouseMove}
                    className="flex gap-2.5 overflow-x-auto py-2.5 px-3 scrollbar-none snap-x cursor-grab active:cursor-grabbing select-none"
                    style={{ WebkitOverflowScrolling: 'touch' }}
                  >
                    {loopedAddons.map((addon) => {
                      const cartItem = items.find((i) => i.product.id === addon.id && !i.isGift);
                      const qty = cartItem ? cartItem.quantity : 0;
                      const name = typeof addon.name === 'object'
                        ? (addon.name[locale as 'uk' | 'pl'] || addon.name.uk || addon.name.pl)
                        : addon.name;

                      return (
                        <div
                          key={addon._cloneKey}
                          className={cn(
                            'w-[116px] sm:w-[124px] shrink-0 snap-start rounded-xl p-3 flex flex-col justify-between transition-all duration-200 border relative select-none',
                            qty > 0
                              ? 'bg-[#1b1b26] border-amber-500/50 shadow-md shadow-amber-500/10'
                              : 'bg-[#14141c] border-white/5 hover:border-white/15'
                          )}
                        >
                          {/* Бейдж кількості в кошику */}
                          {qty > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 bg-amber-500 text-black font-black text-[10px] w-5 h-5 rounded-full flex items-center justify-center shadow-md animate-in zoom-in-75 duration-150">
                              {qty}
                            </span>
                          )}

                          <div className="space-y-1.5 text-center">
                            {/* Картинка або стильна іконка */}
                            <div className="w-12 h-12 mx-auto rounded-lg bg-black/40 border border-white/5 flex items-center justify-center overflow-hidden relative">
                              {addon.image ? (
                                <Image
                                  src={addon.image}
                                  alt={name}
                                  fill
                                  sizes="48px"
                                  className="object-cover pointer-events-none"
                                />
                              ) : (
                                <span className="text-xl pointer-events-none">🥢</span>
                              )}
                            </div>

                            {/* Назва соусу */}
                            <p className="text-[11px] font-bold text-white line-clamp-2 leading-tight min-h-[26px]">
                              {name}
                            </p>
                          </div>

                          {/* Ціна та кнопка додавання */}
                          <div className="mt-2.5 pt-2 border-t border-white/5 flex items-center justify-between gap-1">
                            <span className="text-xs font-black text-amber-400">
                              {formatPrice(addon.price, locale)}
                            </span>

                            {qty === 0 ? (
                              <button
                                type="button"
                                onClick={() => addItem(addon, 1)}
                                aria-label={`Додати ${name}`}
                                className="w-6 h-6 rounded-full bg-[#e50914] hover:bg-[#f4222d] active:scale-90 text-white flex items-center justify-center transition-all cursor-pointer shadow-sm shadow-[#e50914]/40"
                              >
                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                              </button>
                            ) : (
                              <div className="flex items-center gap-1 bg-black/60 rounded-full p-0.5 border border-white/10">
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(addon.id, qty - 1)}
                                  className="w-5 h-5 flex items-center justify-center text-zinc-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                                >
                                  -
                                </button>
                                <span className="text-[11px] font-black text-white min-w-[12px] text-center">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(addon.id, qty + 1)}
                                  className="w-5 h-5 flex items-center justify-center text-zinc-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Вибір кількості приборів та паличок (обов'язкова опція) */}
            <div
              ref={chopsticksSectionRef}
              className={cn(
                'p-4 rounded-xl border space-y-3 transition-all duration-200',
                chopsticksError
                  ? 'bg-red-950/30 border-[#e50914] ring-1 ring-[#e50914]/60 shadow-lg shadow-red-950/40'
                  : isChopsticksSelected
                    ? 'bg-[#14141c] border-emerald-500/35'
                    : 'bg-[#14141c] border-amber-500/35'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Utensils className="w-4 h-4 text-[#e50914] shrink-0" />
                  <span className="text-xs font-bold text-white truncate">
                    {t.cart.chopsticks}
                  </span>
                </div>

                {isChopsticksSelected ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>
                      {personsCount === 0
                        ? (locale === 'pl' ? 'Bez pałeczek' : 'Без паличок')
                        : `${personsCount} ${locale === 'pl' ? 'zest.' : 'компл.'}`}
                    </span>
                  </span>
                ) : (
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 border',
                      chopsticksError
                        ? 'bg-[#e50914] text-white border-[#e50914] animate-pulse'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    )}
                  >
                    {locale === 'pl' ? 'Wymagane' : 'Обовʼязково'}
                  </span>
                )}
              </div>

              {/* Кнопки вибору: "Без паличок" (0) або лічильник кількості */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPersonsCount(0)}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className={cn(
                    'px-3 py-1.5 text-xs font-bold transition-all cursor-pointer select-none border shrink-0',
                    isChopsticksSelected && personsCount === 0
                      ? 'bg-[#e50914] text-white border-[#e50914] shadow-md shadow-[#e50914]/30'
                      : 'bg-[#1b1b24] hover:bg-white/10 text-zinc-300 hover:text-white border-white/10'
                  )}
                >
                  {locale === 'pl' ? 'Bez pałeczek' : 'Без паличок'}
                </button>

                {/* Лічильник - / + для вибору кількості паличок */}
                <div
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className={cn(
                    'flex items-center gap-1 bg-[#1b1b24] border p-1 shrink-0',
                    isChopsticksSelected && personsCount > 0
                      ? 'border-[#e50914]'
                      : 'border-white/10'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setPersonsCount(Math.max(0, (isChopsticksSelected ? personsCount : 1) - 1))}
                    className="w-6 h-6 flex items-center justify-center bg-white/5 hover:bg-white/15 text-zinc-300 text-xs font-bold cursor-pointer transition-colors shrink-0"
                  >
                    -
                  </button>
                  <span className="text-xs font-bold text-white px-2 whitespace-nowrap text-center select-none shrink-0">
                    {!isChopsticksSelected
                      ? `? ${t.cart.persons}`
                      : personsCount === 0
                        ? `0 ${t.cart.persons}`
                        : `${personsCount} ${t.cart.persons}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPersonsCount(!isChopsticksSelected ? 1 : personsCount + 1)}
                    className="w-6 h-6 flex items-center justify-center bg-[#e50914] hover:bg-[#f4222d] text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
                  >
                    +
                  </button>
                </div>
              </div>

              {chopsticksError && (
                <p className="text-[11px] font-bold text-[#ff4d58] flex items-center gap-1 animate-in fade-in duration-150">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {locale === 'pl'
                      ? 'Proszę wybrać liczbę pałeczek lub zaznaczyć „Bez pałeczek” przed przejściem do kasy.'
                      : 'Будь ласка, оберіть кількість паличок або натисніть «Без паличок» перед оформленням.'}
                  </span>
                </p>
              )}

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                {t.cart.chopsticksHelp}
              </p>
            </div>
          </div>

          {/* Нижня закріплена панель підсумку */}
          <div className="p-5 sm:p-6 bg-[#16161f] border-t border-white/10 space-y-3">
            <div className="space-y-1.5 text-xs text-zinc-300">
              <div className="flex justify-between">
                <span>{t.cart.subtotal}</span>
                <span className="font-semibold text-white">{formatPrice(subtotal, locale)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t.cart.delivery}</span>
                <span className="font-semibold text-white">
                  {deliveryFee === 0 ? (
                    <span className="text-emerald-400">{t.cart.free}</span>
                  ) : (
                    formatPrice(deliveryFee, locale)
                  )}
                </span>
              </div>
              <div className="pt-2 border-t border-white/5 flex justify-between text-base font-extrabold text-white">
                <span>{t.cart.total}</span>
                <span className="text-lg text-[#e50914]">{formatPrice(total, locale)}</span>
              </div>
            </div>

            {/* Головна кнопка оформлення замовлення або сповіщення про статус прийому замовлень */}
            {effectiveOrdersMode === 'closed' ? (
              <div className="w-full p-3.5 rounded-xl bg-red-950/50 border border-red-500/60 text-center space-y-2.5 shadow-lg shadow-black/80">
                <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-black text-red-400 uppercase tracking-wide">
                  <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                  <span>{locale === 'pl' ? 'Lokal tymczasowo zamknięty' : 'Заклад тимчасово зачинено'}</span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-snug">
                  {locale === 'pl'
                    ? 'Przyjmowanie zamówień online zostało wstrzymane (przerwa techniczna / urlop). Przepraszamy za utrudnienia i zapraszamy wkrótce!'
                    : 'Прийом онлайн-замовлень тимчасово призупинено (технічна перерва / відпустка). Перепрошуємо за незручності та чекаємо вас незабаром!'}
                </p>
                <div className="pt-0.5">
                  <a
                    href={`tel:${brandTheme.contacts.phoneRaw}`}
                    className="inline-flex items-center justify-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-white transition-colors"
                  >
                    <span>{locale === 'pl' ? 'Zadzwoń do lokalu:' : 'Зателефонувати:'} {brandTheme.contacts.phone}</span>
                  </a>
                </div>
              </div>
            ) : (effectiveOrdersMode === 'paused_today' || isAdminClosedToday) ? (
              <div className="w-full p-3.5 rounded-xl bg-red-950/40 border border-red-500/40 text-center space-y-2.5 shadow-lg shadow-black/80">
                <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-black text-red-400 uppercase tracking-wide">
                  <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                  <span>
                    {isAdminClosedToday
                      ? (locale === 'pl' ? 'Dzisiaj lokal nieczynny' : 'Сьогодні заклад не працює')
                      : (locale === 'pl' ? 'Kuchnia jest przeciążona' : 'Кухня перевантажена')}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-snug">
                  {firstFutureDateKey
                    ? (locale === 'pl'
                        ? 'Przyjmowanie zamówień online na dzisiaj jest niedostępne. Możesz wybrać inny dostępny dzień w kalendarzu!'
                        : 'Прийом онлайн-замовлень на сьогодні недоступний. Але ви можете обрати іншу дату в календарі!')
                    : (locale === 'pl'
                        ? 'Przyjmowanie zamówień online na dzisiaj zostało wstrzymane. Zapraszamy w najbliższy dzień roboczy!'
                        : 'Прийом онлайн-замовлень на сьогодні призупинено. Чекаємо вас у найближчий робочий день!')}
                </p>

                <div className="flex flex-col gap-2 pt-0.5">
                  {firstFutureDateKey && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isChopsticksSelected) {
                          setChopsticksError(true);
                          chopsticksSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          return;
                        }
                        setOpen(false);
                        setIsCheckoutOpen(true);
                        setTimeout(() => {
                          window.dispatchEvent(new CustomEvent('set-checkout-order-tomorrow'));
                        }, 50);
                      }}
                      style={{
                        clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                      }}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:brightness-110 text-black font-black text-xs sm:text-sm shadow-md shadow-amber-500/20 active:scale-[0.98] transition-all cursor-pointer select-none"
                    >
                      <Clock className="w-4 h-4 text-black shrink-0" />
                      <span>{locale === 'pl' ? 'Wybierz inną datę w kalendarzu' : 'Обрати іншу дату в календарі'}</span>
                      <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>
                  )}

                  <a
                    href={`tel:${brandTheme.contacts.phoneRaw}`}
                    className="inline-flex items-center justify-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-white transition-colors pt-0.5"
                  >
                    <span>{locale === 'pl' ? 'Zadzwoń do lokalu:' : 'Зателефонувати:'} {brandTheme.contacts.phone}</span>
                  </a>
                </div>
              </div>
            ) : (
              <button
                onClick={handleProceedToCheckout}
                id="proceed-to-checkout-btn"
                style={{
                  clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
                }}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 bg-gradient-to-r from-[#e50914] via-[#f4222d] to-[#b80710] hover:brightness-110 text-white font-black text-sm sm:text-base shadow-lg shadow-[#e50914]/30 hover:shadow-[#e50914]/50 active:scale-[0.99] transition-all cursor-pointer select-none"
              >
                <span>{t.cart.checkout}</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            )}

            {/* Кнопка "Додати ще щось", що закриває кошик і переносить до каталогу меню */}
            <button
              type="button"
              onClick={handleAddMoreToOrder}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-white/5 hover:bg-white/10 active:scale-[0.99] text-zinc-300 hover:text-white border border-white/10 rounded-xl text-xs font-bold transition-all cursor-pointer select-none"
            >
              <Plus className="w-3.5 h-3.5 text-[#e50914]" />
              <span>{t.customer.addMoreToOrder}</span>
            </button>
          </div>
        </div>
      )}
    </Drawer>
  );
}
