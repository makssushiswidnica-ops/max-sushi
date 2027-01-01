'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  LogOut,
  ExternalLink,
  ShoppingBag,
  UtensilsCrossed,
  BarChart3,
  Settings,
  CheckCircle2,
  Clock,
  AlertCircle,
  Database,
  RefreshCw,
  Search,
  Plus,
  Pencil,
  Trash2,
  Upload,
  Image as ImageIcon,
  X,
  Menu,
  Sparkles,
  Flame,
  Check,
  ToggleLeft,
  ToggleRight,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  FolderPlus,
  Wand2,
  Globe,
  LayoutGrid,
  Truck,
  Store,
  Phone,
  MapPin,
  User,
  CreditCard,
  Banknote,
  MessageSquare,
  ChefHat,
  Package,
  Calendar,
  History,
  XCircle,
  Ban,
  RotateCcw,
  AlertTriangle,
  Copy,
  Minus,
  Timer,
  Printer,
  FileText,
  TrendingUp,
  Award,
  Users,
  UserCheck,
  ArrowUpRight,
  Gift,
  Bell,
  BellRing,
  Volume2,
  Percent,
  Tag,
  Download
} from 'lucide-react';
import { useCartStore } from '@/store/useCartStore';
import { useSettingsStore, DEFAULT_EVENT_COMBOS_PROMO } from '@/store/useSettingsStore';
import { syncGuestsFromOrders } from '@/store/useCustomerStore';
import { cn, formatPrice } from '@/lib/utils';
import { supabase, isSupabaseConfigured, createOrder, saveStoreSettings, fetchStoreSettings } from '@/lib/supabase';
import { brandTheme } from '@/config/theme';
import {
  Category,
  Product,
  ProductBadge as ProductBadgeType,
  ALLERGENS,
  AllergenKey,
  SauceChoiceKey,
  getSauceChoiceLabel,
  PromoComboItem,
  EventCombosPromo,
  OrdersAcceptanceMode,
  StoreCalendarConfig,
} from '@/types';
import {
  DEFAULT_STORE_CALENDAR,
  addDaysToDateKey,
  getWarsawDateParts,
  isDateKey,
  normalizeStoreCalendar,
  formatScheduledDateLabel,
} from '@/lib/storeCalendar';
import { StoreCalendarPicker } from '@/components/ui/StoreCalendarPicker';
import { DEFAULT_PRODUCT_ALLERGENS } from '@/lib/allergenData';
import { ProductBadge } from '@/components/menu/ProductBadge';
import { getProductZoom, ZOOM_PRESETS } from '@/lib/imageZoom';
import {
  fetchMenuData,
  updateProduct,
  createProduct,
  deleteProduct,
  uploadProductImage,
  createCategory
} from '@/lib/menuService';
import { autoTranslateDish } from '@/lib/translateService';
import { products as defaultProducts } from '@/lib/mockData';
import { ReceiptPreviewModal } from '@/components/admin/ReceiptPreviewModal';

type AdminTab = 'dashboard' | 'orders' | 'menu' | 'marketing' | 'stats' | 'settings';

export interface AdminOrder {
  id: string;
  customer_name: string;
  name?: string;
  phone: string;
  delivery_method: 'delivery' | 'pickup';
  deliveryMethod?: 'delivery' | 'pickup';
  address?: {
    zone?: string;
    city?: string;
    street?: string;
    house?: string;
    apartment?: string;
    floor?: string;
    entryCode?: string;
  };
  payment_method: string;
  paymentMethod?: string;
  changeFrom?: string;
  comment?: string;
  firstOrderDiscount?: number;
  first_order_discount?: number;
  isBirthday?: boolean;
  birthdayDiscount?: number;
  personsCount?: number;
  timing_type?: 'asap' | 'scheduled';
  timingType?: 'asap' | 'scheduled';
  scheduled_date?: 'today' | 'tomorrow' | string;
  scheduledDate?: 'today' | 'tomorrow' | string;
  scheduled_time?: string;
  scheduledTime?: string;
  items: Array<{
    isGift?: boolean;
    product: {
      id?: string;
      sku?: string;
      name?: { pl: string; uk: string } | string;
      price?: number;
      image?: string;
      nutrition?: any;
      canBeBaked?: boolean;
      canBeTempura?: boolean;
      bakedPrice?: number;
      tempuraPrice?: number;
    };
    quantity: number;
    selectedOptions?: {
      baked?: boolean;
      tempura?: boolean;
      sauce?: SauceChoiceKey;
    };
  }>;
  subtotal: number;
  delivery_fee: number;
  deliveryFee?: number;
  total: number;
  status: 'pending' | 'confirmed' | 'preparing' | 'in_delivery' | 'delivered' | 'cancelled';
  created_at: string;
  accepted_at?: string;
  acceptedAt?: string;
}

// Явний список колонок таблиці orders (без select('*') для мінімізації Database Egress у Supabase)
const ADMIN_ORDERS_SELECT_FULL =
  'id,customer_name,phone,delivery_method,address,payment_method,items,subtotal,delivery_fee,total,comment,status,created_at,timing_type,scheduled_time,scheduled_date,persons_count,change_from,accepted_at';
const ADMIN_ORDERS_SELECT_COMPAT =
  'id,customer_name,phone,delivery_method,address,payment_method,items,subtotal,delivery_fee,total,comment,status,created_at';
const ORDERS_RECENT_WINDOW_HOURS = 48;
const ORDERS_PAGE_LIMIT = 50;
const ORDERS_MICRO_CHECK_INTERVAL_MS = 60000; // Легкий мікро-чек (id, status ~1 КБ) раз на 60 сек
const ORDERS_FULL_SYNC_INTERVAL_MS = 5 * 60 * 1000; // Страховий повний рефетч раз на 5 хв
const ORDERS_VISIBILITY_COOLDOWN_MS = 30000;
const VERSION_CHECK_INTERVAL_MS = 7 * 60 * 1000; // Перевірка нової версії деплою кожні 7 хв
const VERSION_CHECK_MIN_GAP_MS = 5 * 60 * 1000;

const ALLOWED_ADMIN_EMAILS = ['makssushiswidnica@gmail.com'];
const isAllowedAdmin = (userEmail?: string | null): boolean =>
  Boolean(userEmail && ALLOWED_ADMIN_EMAILS.includes(userEmail.trim().toLowerCase()));

export default function AdminPage() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');

  // Дані меню
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingMenu, setIsLoadingMenu] = useState(false);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('mini-maki');
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [searchMenuQuery, setSearchMenuQuery] = useState('');

  // Дані замовлень
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('pending');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderRlsNotice, setOrderRlsNotice] = useState(false);
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());
  const [expandedHistoryDays, setExpandedHistoryDays] = useState<Set<string>>(new Set());
  const [statsPeriod, setStatsPeriod] = useState<'today' | '7days' | '30days' | 'all'>('7days');
  const [selectedChartBarDate, setSelectedChartBarDate] = useState<string | null>(null);

  // Відстеження вже відомих замовлень, щоб перемикати на "Нові" ЛИШЕ один раз при надходженні нового
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const isFirstOrdersLoadRef = useRef(true);
  const ordersRef = useRef<AdminOrder[]>([]);
  const hadRealtimeDisconnectRef = useRef(false);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  // Пагінація архівних замовлень та захист від зайвих запитів у Supabase
  const [isLoadingOlderOrders, setIsLoadingOlderOrders] = useState(false);
  const [hasMoreOlderOrders, setHasMoreOlderOrders] = useState(true);
  const useCompatOrdersSelectRef = useRef(false);
  const lastOrdersFetchAtRef = useRef<number>(0);
  const loadedHistorySinceRef = useRef<number>(Date.now());
  const loadedFullHistoryRef = useRef<boolean>(false);
  const hasSyncedGuestsRef = useRef<boolean>(false);

  // Захист від «вічних вкладок»: автооновлення сторінки при виході нового деплою
  const initialBuildVersionRef = useRef<string | null>(process.env.NEXT_PUBLIC_BUILD_VERSION || null);
  const lastVersionCheckAtRef = useRef<number>(0);
  const pendingVersionReloadRef = useRef<boolean>(false);
  const isEditingBusyRef = useRef<boolean>(false);

  // Захист локальних полів конструктора акцій/маркетингу від перезапису фоновою синхронізацією
  const activeTabRef = useRef<AdminTab>(activeTab);
  const isMktEventExpandedRef = useRef<boolean>(false);
  const hasUnsavedMktEventChangesRef = useRef<boolean>(false);
  const isMktCalendarExpandedRef = useRef<boolean>(false);
  const hasUnsavedMktCalendarChangesRef = useRef<boolean>(false);

  // Час очікування приготування / доставки від закладу (глобальний через store)
  const prepWaitTimeMinutes = useCartStore((s) => s.prepWaitTimeMinutes);
  const setPrepWaitTimeMinutes = useCartStore((s) => s.setPrepWaitTimeMinutes);
  const [isEditingWaitTime, setIsEditingWaitTime] = useState(false);
  const [tempWaitTime, setTempWaitTime] = useState(String(prepWaitTimeMinutes || 40));

  // Синхронізація локального часу при зміні в store
  useEffect(() => {
    setTempWaitTime(String(prepWaitTimeMinutes || 40));
  }, [prepWaitTimeMinutes]);

  // Стан мобільного бургер-меню в хедері
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const burgerButtonRef = useRef<HTMLButtonElement>(null);

  // Закриття мобільного меню при кліку за межами або натисканні Escape
  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(target) &&
        burgerButtonRef.current &&
        !burgerButtonRef.current.contains(target)
      ) {
        setIsMobileMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileMenuOpen]);

  // Модальне вікно редагування / створення страви
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [uploadingImageId, setUploadingImageId] = useState<string | null>(null);
  const [dragOverProductId, setDragOverProductId] = useState<string | null>(null);
  const [isModalDragOver, setIsModalDragOver] = useState(false);

  // Форма редагування
  const [formId, setFormId] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [isFormCategoryDropdownOpen, setIsFormCategoryDropdownOpen] = useState(false);
  const [formNamePl, setFormNamePl] = useState('');
  const [formNameUk, setFormNameUk] = useState('');
  const [formDescPl, setFormDescPl] = useState('');
  const [formDescUk, setFormDescUk] = useState('');
  const [formPrice, setFormPrice] = useState<number>(0);
  const [formWeight, setFormWeight] = useState<number>(0);
  const [formPieces, setFormPieces] = useState<string>('');
  const [formBadge, setFormBadge] = useState<string>('');
  const [formIngredientsPl, setFormIngredientsPl] = useState('');
  const [formIngredientsUk, setFormIngredientsUk] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formIsAvailable, setFormIsAvailable] = useState(true);
  const [formCanBeBaked, setFormCanBeBaked] = useState(false);
  const [formCanBeTempura, setFormCanBeTempura] = useState(false);
  const [formBakedPrice, setFormBakedPrice] = useState<number>(1);
  const [formTempuraPrice, setFormTempuraPrice] = useState<number>(2);
  const [formAllergens, setFormAllergens] = useState<AllergenKey[]>([]);
  const [formDiscountPercent, setFormDiscountPercent] = useState<0 | 10 | 15>(0);
  const [formImageFile, setFormImageFile] = useState<File | null>(null);
  const [formImagePreview, setFormImagePreview] = useState<string>('');
  const [formZoom, setFormZoom] = useState<number | ''>('');
  const [activeLangTab, setActiveLangTab] = useState<'pl' | 'uk'>('pl');
  const [isTranslating, setIsTranslating] = useState(false);
  const modalFileInputRef = useRef<HTMLInputElement>(null);
  const backupRestoreInputRef = useRef<HTMLInputElement>(null);
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  // Налаштування доставки та маркетингу
  const storeSettings = useSettingsStore();
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  // Клієнтська база (зареєстровані користувачі та гості з Supabase)
  const [customerBaseCounts, setCustomerBaseCounts] = useState<{ registered: number; guests: number; isLoading: boolean }>({
    registered: 0,
    guests: 0,
    isLoading: true,
  });

  const loadCustomerBaseCounts = async () => {
    setCustomerBaseCounts((prev) => ({ ...prev, isLoading: true }));
    if (!isSupabaseConfigured) {
      let localGuests = 0;
      try {
        const raw = localStorage.getItem('max-sushi-guests-db');
        if (raw) localGuests = JSON.parse(raw).length;
      } catch { }
      setCustomerBaseCounts({ registered: 0, guests: localGuests, isLoading: false });
      return;
    }
    try {
      const [custRes, guestRes] = await Promise.all([
        supabase.from('customers').select('id', { count: 'exact', head: true }),
        supabase.from('guests').select('id', { count: 'exact', head: true }),
      ]);
      setCustomerBaseCounts({
        registered: custRes.count ?? 0,
        guests: guestRes.count ?? 0,
        isLoading: false,
      });
    } catch (e) {
      console.warn('Failed to load customer base counts:', e);
      setCustomerBaseCounts((prev) => ({ ...prev, isLoading: false }));
    }
  };

  const [mktCityThreshold, setMktCityThreshold] = useState<number>(storeSettings.cityFreeThreshold);
  const [mktCityFee, setMktCityFee] = useState<number>(storeSettings.cityStandardFee);
  const [mktSuburb10kmFee, setMktSuburb10kmFee] = useState<number>(storeSettings.suburb10kmFee);
  const [mktMaxDeliveryKm, setMktMaxDeliveryKm] = useState<number>(storeSettings.maxDeliveryKm ?? 12);

  const [mktGiftEnabled, setMktGiftEnabled] = useState<boolean>(storeSettings.giftPromo.enabled);
  const [mktGiftMinAmount, setMktGiftMinAmount] = useState<number>(storeSettings.giftPromo.minAmount);
  const [mktGiftProductId, setMktGiftProductId] = useState<string>(storeSettings.giftPromo.productId);

  const [mktFirstOrderEnabled, setMktFirstOrderEnabled] = useState<boolean>(storeSettings.firstOrderPromo?.enabled ?? true);
  const [mktFirstOrderDiscount, setMktFirstOrderDiscount] = useState<number>(storeSettings.firstOrderPromo?.discountPercent ?? 10);

  const [mktBirthdayEnabled, setMktBirthdayEnabled] = useState<boolean>(storeSettings.birthdayPromo?.enabled ?? true);
  const [mktBirthdayDiscount, setMktBirthdayDiscount] = useState<number>(storeSettings.birthdayPromo?.discountPercent ?? 10);

  // Акційні комбо-набори до подій (напр. BLACK FRIDAY)
  const [mktEventEnabled, setMktEventEnabled] = useState<boolean>(
    storeSettings.eventCombosPromo?.enabled ?? DEFAULT_EVENT_COMBOS_PROMO.enabled
  );
  const [isMktEventExpanded, setIsMktEventExpanded] = useState<boolean>(false);
  const [mktEventNamePl, setMktEventNamePl] = useState<string>(
    storeSettings.eventCombosPromo?.eventName?.pl ?? DEFAULT_EVENT_COMBOS_PROMO.eventName.pl
  );
  const [mktEventNameUk, setMktEventNameUk] = useState<string>(
    storeSettings.eventCombosPromo?.eventName?.uk ?? DEFAULT_EVENT_COMBOS_PROMO.eventName.uk
  );
  const [mktEventCombos, setMktEventCombos] = useState<PromoComboItem[]>(
    storeSettings.eventCombosPromo?.combos?.length
      ? storeSettings.eventCombosPromo.combos
      : DEFAULT_EVENT_COMBOS_PROMO.combos
  );

  // Календар роботи закладу, закритих днів та передзамовлень
  const [isMktCalendarExpanded, setIsMktCalendarExpanded] = useState<boolean>(false);
  const [mktStoreCalendar, setMktStoreCalendar] = useState<StoreCalendarConfig>(() =>
    normalizeStoreCalendar(storeSettings.storeCalendar || DEFAULT_STORE_CALENDAR)
  );

  const [mktSoundEnabled, setMktSoundEnabled] = useState<boolean>(storeSettings.soundNotificationsEnabled);
  const [pushStatus, setPushStatus] = useState<string>('default');
  const [unreadOrderCount, setUnreadOrderCount] = useState<number>(0);

  // Швидке скидання пароля клієнта в адмінці (без сторонніх поштових сервісів)
  const [resetCustQuery, setResetCustQuery] = useState<string>('');
  const [isResettingCustPass, setIsResettingCustPass] = useState<boolean>(false);
  const [resetCustError, setResetCustError] = useState<string>('');
  const [resetCustResult, setResetCustResult] = useState<{
    name: string;
    phone: string;
    email?: string;
    tempPassword: string;
  } | null>(null);
  const [copiedTempPass, setCopiedTempPass] = useState<boolean>(false);

  const handleAdminResetCustomerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = resetCustQuery.trim();
    if (!q) {
      setResetCustError('Введіть номер телефону або e-mail клієнта');
      return;
    }
    setIsResettingCustPass(true);
    setResetCustError('');
    setResetCustResult(null);
    setCopiedTempPass(false);
    try {
      const { data: sessData } = await supabase.auth.getSession();
      const token = sessData?.session?.access_token;
      if (!token) {
        setResetCustError('Сесія адміністратора завершилась. Перезайдіть в адмінку.');
        return;
      }
      const res = await fetch('/api/admin/customer-reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setResetCustError(data?.error || 'Не вдалося скинути пароль');
        return;
      }
      setResetCustResult({
        name: data.customer.name,
        phone: data.customer.phone,
        email: data.customer.email,
        tempPassword: data.tempPassword,
      });
      showToast(`Пароль для ${data.customer.name} скинуто!`);
    } catch (err: any) {
      setResetCustError(err?.message || 'Помилка мережі');
    } finally {
      setIsResettingCustPass(false);
    }
  };
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Ініціалізація та розблокування аудіо браузера при першій взаємодії
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const audio = new Audio('/notification.wav');
      audio.preload = 'auto';
      audioRef.current = audio;

      const unlockAudio = () => {
        if (audioRef.current) {
          audioRef.current.load();
        }
        window.removeEventListener('click', unlockAudio);
        window.removeEventListener('touchstart', unlockAudio);
        window.removeEventListener('keydown', unlockAudio);
      };

      window.addEventListener('click', unlockAudio, { once: true });
      window.addEventListener('touchstart', unlockAudio, { once: true });
      window.addEventListener('keydown', unlockAudio, { once: true });

      return () => {
        window.removeEventListener('click', unlockAudio);
        window.removeEventListener('touchstart', unlockAudio);
        window.removeEventListener('keydown', unlockAudio);
      };
    }
  }, []);

  // Миготіння заголовку вкладки браузера при надходженні нового замовлення
  useEffect(() => {
    if (unreadOrderCount <= 0) {
      if (typeof document !== 'undefined') {
        document.title = 'Maks Sushi Admin';
      }
      return;
    }

    const timer = setInterval(() => {
      if (typeof document === 'undefined') return;
      document.title = document.title.startsWith('🔴')
        ? '(' + unreadOrderCount + ') 🔔 НОВЕ ЗАМОВЛЕННЯ!'
        : '🔴 ПЕРЕВІРТЕ ЗАМОВЛЕННЯ! — Maks Sushi';
    }, 1000);

    const clearAlert = () => {
      setUnreadOrderCount(0);
      if (typeof document !== 'undefined') {
        document.title = 'Maks Sushi Admin';
      }
    };

    window.addEventListener('focus', clearAlert);
    window.addEventListener('click', clearAlert);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', clearAlert);
      window.removeEventListener('click', clearAlert);
    };
  }, [unreadOrderCount]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPushStatus(Notification.permission);
    }
  }, []);

  useEffect(() => {
    setMktCityThreshold(storeSettings.cityFreeThreshold);
    setMktCityFee(storeSettings.cityStandardFee);
    setMktSuburb10kmFee(storeSettings.suburb10kmFee);
    setMktMaxDeliveryKm(storeSettings.maxDeliveryKm ?? 12);
    setMktGiftEnabled(storeSettings.giftPromo.enabled);
    setMktGiftMinAmount(storeSettings.giftPromo.minAmount);
    setMktGiftProductId(storeSettings.giftPromo.productId);
    if (storeSettings.firstOrderPromo) {
      setMktFirstOrderEnabled(storeSettings.firstOrderPromo.enabled ?? true);
      setMktFirstOrderDiscount(storeSettings.firstOrderPromo.discountPercent ?? 10);
    }
    if (storeSettings.birthdayPromo) {
      setMktBirthdayEnabled(storeSettings.birthdayPromo.enabled ?? true);
      setMktBirthdayDiscount(storeSettings.birthdayPromo.discountPercent ?? 10);
    }
    setMktSoundEnabled(storeSettings.soundNotificationsEnabled);
  }, [
    storeSettings.cityFreeThreshold,
    storeSettings.cityStandardFee,
    storeSettings.suburb10kmFee,
    storeSettings.maxDeliveryKm,
    storeSettings.giftPromo,
    storeSettings.firstOrderPromo,
    storeSettings.birthdayPromo,
    storeSettings.soundNotificationsEnabled,
  ]);

  useEffect(() => {
    if (storeSettings.eventCombosPromo) {
      setMktEventEnabled(Boolean(storeSettings.eventCombosPromo.enabled));
      if (storeSettings.eventCombosPromo.eventName?.pl) {
        setMktEventNamePl(storeSettings.eventCombosPromo.eventName.pl);
        setMktEventNameUk(storeSettings.eventCombosPromo.eventName.pl);
      }
      if (Array.isArray(storeSettings.eventCombosPromo.combos) && storeSettings.eventCombosPromo.combos.length > 0) {
        setMktEventCombos(storeSettings.eventCombosPromo.combos);
      }
    }
  }, [storeSettings.eventCombosPromo]);

  // Створення нової категорії
  const [isAddCategoryModalOpen, setIsAddCategoryModalOpen] = useState(false);
  const [newCatNamePl, setNewCatNamePl] = useState('');
  const [newCatNameUk, setNewCatNameUk] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  // Модальне вікно превʼю та PDF чеку
  const [receiptModalOrder, setReceiptModalOrder] = useState<AdminOrder | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  const quickFileInputRef = useRef<HTMLInputElement>(null);
  const [quickUploadProductId, setQuickUploadProductId] = useState<string | null>(null);

  // Перевірка сесії при завантаженні (сувора перевірка дозволеного email адміністратора)
  useEffect(() => {
    async function checkSession() {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session && isAllowedAdmin(data.session.user?.email)) {
          setSession(data.session);
          localStorage.setItem('max-sushi-is-admin', 'true');
          window.dispatchEvent(new Event('admin-auth-changed'));
        } else {
          setSession(null);
          localStorage.removeItem('max-sushi-is-admin');
          window.dispatchEvent(new Event('admin-auth-changed'));
        }
      } catch (err) {
        console.warn('Session check error:', err);
      } finally {
        setLoading(false);
      }
    }

    checkSession();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      if (currentSession && isAllowedAdmin(currentSession.user?.email)) {
        setSession(currentSession);
        localStorage.setItem('max-sushi-is-admin', 'true');
        window.dispatchEvent(new Event('admin-auth-changed'));
      } else {
        setSession(null);
        localStorage.removeItem('max-sushi-is-admin');
        window.dispatchEvent(new Event('admin-auth-changed'));
      }
      setLoading(false);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Блокування скролу фонової сторінки при відкритих модальних вікнах
  useEffect(() => {
    if (isModalOpen || isAddCategoryModalOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const handleEscape = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (isAddCategoryModalOpen) {
            setIsAddCategoryModalOpen(false);
          } else if (isModalOpen) {
            setIsModalOpen(false);
          }
        }
      };
      window.addEventListener('keydown', handleEscape);

      return () => {
        document.body.style.overflow = originalOverflow || '';
        window.removeEventListener('keydown', handleEscape);
      };
    }
  }, [isModalOpen, isAddCategoryModalOpen]);

  // Ресторанне звукове сповіщення через Web Audio API (резервний варіант)
  const playWebAudioBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      // Перший тон (Ding)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(659.25, ctx.currentTime);
      gain1.gain.setValueAtTime(0.4, ctx.currentTime);
      gain1.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc1.start(ctx.currentTime);
      osc1.stop(ctx.currentTime + 0.35);

      // Другий вищий тон (Dong)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.16);
      gain2.gain.setValueAtTime(0.4, ctx.currentTime + 0.16);
      gain2.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.6);
      osc2.start(ctx.currentTime + 0.16);
      osc2.stop(ctx.currentTime + 0.6);
    } catch {
      // ignore
    }
  };

  // Ресторанне звукове сповіщення про нове замовлення через Audio HTML5 + Web Audio API
  const playOrderSound = () => {
    if (typeof window === 'undefined') return;
    try {
      if (!audioRef.current) {
        audioRef.current = new Audio('/notification.wav');
      }
      audioRef.current.currentTime = 0;
      const playPromise = audioRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          playWebAudioBeep();
        });
      }
    } catch {
      playWebAudioBeep();
    }
  };

  // Виведення системного Push-сповіщення браузера
  const showPushNotification = (orderId?: string, customerName?: string, total?: number) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      try {
        const bodyText = orderId
          ? 'Нове замовлення #' + orderId + ' від ' + (customerName || 'Клієнта') + (total ? ' на ' + total + ' zł' : '')
          : 'Отримано нове замовлення! Перейдіть в адмінку для обробки.';
        const notif = new Notification('🔔 Нове замовлення Maks Sushi!', {
          body: bodyText,
          icon: '/icon.png',
          tag: orderId || 'new-order',
        });
        notif.onclick = () => {
          window.focus();
          setOrderStatusFilter('pending');
        };
      } catch (e) {
        console.warn('Push notification error:', e);
      }
    }
  };

  // Запит системних Web Push сповіщень
  const handleRequestPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      alert('Ваш браузер не підтримує Web Push сповіщення');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setPushStatus(perm);
      if (perm === 'granted') {
        new Notification('🔔 Maks Sushi Admin', {
          body: 'Push-сповіщення увімкнено! Ви отримуватимете повідомлення навіть зі згорнутим браузером.',
          icon: brandTheme.logo,
        });
        showToast('Push-сповіщення успішно активовано!');
      } else {
        showToast('Сповіщення заблоковано в браузері');
      }
    } catch (e) {
      console.warn('Push error:', e);
    }
  };

  // Швидке перемикання знижки на картці страви в меню (0% / 10% / 15%)
  const handleToggleDiscount = async (product: Product, percent: 0 | 10 | 15) => {
    const updated = {
      ...product,
      discountPercent: percent,
    };
    setProducts((prev) => prev.map((p) => (p.id === product.id ? updated : p)));
    const res = await updateProduct(product.id, {
      ...product,
      discountPercent: percent,
      nutrition: {
        ...(product.nutrition || { calories: 0, proteins: 0, fats: 0, carbs: 0 }),
        sku: product.sku,
        discountPercent: percent,
      },
    });
    if (res.success) {
      showToast(percent > 0 ? `Знижку ${percent}% увімкнено!` : 'Знижку знято (0%)');
    } else {
      showToast('Помилка оновлення знижки');
    }
  };

  // Завантаження меню після авторизації
  const loadMenu = async () => {
    setIsLoadingMenu(true);
    try {
      const data = await fetchMenuData();
      setCategories(data.categories);
      setProducts(data.products);
    } catch (err) {
      console.warn('Failed to load menu:', err);
    } finally {
      setIsLoadingMenu(false);
    }
  };

  // Експорт резервної копії меню або повної бази Supabase у JSON-файл
  const handleDownloadBackup = async (mode: 'menu' | 'full') => {
    setIsBackupBusy(true);
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      let payload: Record<string, any> = {
        exportedAt: new Date().toISOString(),
        mode,
        categories,
        products,
      };

      if (mode === 'full' && isSupabaseConfigured) {
        const [catRes, prodRes, ordRes, custRes, guestRes] = await Promise.all([
          supabase.from('categories').select('*'),
          supabase.from('products').select('*'),
          supabase.from('orders').select('*'),
          supabase.from('customers').select('*'),
          supabase.from('guests').select('*'),
        ]);
        payload = {
          exportedAt: new Date().toISOString(),
          mode: 'full',
          categories: catRes.data || categories,
          products: prodRes.data || products,
          orders: ordRes.data || [],
          customers: custRes.data || [],
          guests: guestRes.data || [],
        };
      } else if (mode === 'menu' && isSupabaseConfigured) {
        const [catRes, prodRes] = await Promise.all([
          supabase.from('categories').select('*'),
          supabase.from('products').select('*'),
        ]);
        if (catRes.data?.length) payload.categories = catRes.data;
        if (prodRes.data?.length) payload.products = prodRes.data;
      }

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maks-sushi-${mode}-backup-${todayStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(mode === 'full' ? 'Повний бекап бази завантажено!' : 'Бекап меню завантажено!');
    } catch (err) {
      console.error('Backup export error:', err);
      showToast('Помилка створення бекапу');
    } finally {
      setIsBackupBusy(false);
    }
  };

  // Відновлення меню або повної бази даних (categories, products, orders, customers) з JSON-бекапу
  const handleRestoreMenuFromFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const backupCategories = Array.isArray(parsed?.categories) ? parsed.categories : [];
      const backupProducts = Array.isArray(parsed?.products) ? parsed.products : [];
      const backupOrders = Array.isArray(parsed?.orders) ? parsed.orders : [];
      const backupCustomers = Array.isArray(parsed?.customers) ? parsed.customers : [];
      const backupGuests = Array.isArray(parsed?.guests) ? parsed.guests : [];

      if (
        backupCategories.length === 0 &&
        backupProducts.length === 0 &&
        backupOrders.length === 0 &&
        backupCustomers.length === 0 &&
        backupGuests.length === 0
      ) {
        showToast('Файл не містить даних для відновлення');
        return;
      }

      const parts = [
        backupCategories.length ? `${backupCategories.length} категорій` : null,
        backupProducts.length ? `${backupProducts.length} страв` : null,
        backupOrders.length ? `${backupOrders.length} замовлень` : null,
        backupCustomers.length ? `${backupCustomers.length} клієнтів` : null,
        backupGuests.length ? `${backupGuests.length} гостей` : null,
      ].filter(Boolean);

      if (!window.confirm(`Відновити з бекапу: ${parts.join(', ')}?`)) {
        return;
      }

      setIsBackupBusy(true);
      if (isSupabaseConfigured) {
        if (backupCategories.length > 0) {
          const catRows = backupCategories.map((c: any, idx: number) => ({
            id: c.id,
            name: c.name,
            icon: c.icon || 'CircleDot',
            image: c.image || '',
            sort_order: c.sort_order ?? idx + 1,
          }));
          const { error: catErr } = await supabase.from('categories').upsert(catRows, { onConflict: 'id' });
          if (catErr) throw new Error(catErr.message);
        }

        if (backupProducts.length > 0) {
          const prodRows = backupProducts.map((p: any) => ({
            id: p.id,
            category_id: p.category_id ?? p.categoryId,
            name: p.name,
            description: p.description,
            price: Number(p.price || 0),
            weight: Number(p.weight || 0),
            pieces: p.pieces ?? null,
            image: p.image || '',
            images: Array.isArray(p.images) ? p.images : [],
            badge: p.badge ?? null,
            ingredients: p.ingredients || { pl: [], uk: [] },
            nutrition: {
              ...(p.nutrition || { calories: 0, proteins: 0, fats: 0, carbs: 0 }),
              ...(p.sku ? { sku: p.sku } : {}),
              ...(p.discountPercent !== undefined ? { discountPercent: p.discountPercent } : {}),
            },
            is_available: p.is_available !== undefined ? Boolean(p.is_available) : p.isAvailable !== false,
          }));
          const { error: prodErr } = await supabase.from('products').upsert(prodRows, { onConflict: 'id' });
          if (prodErr) throw new Error(prodErr.message);
        }

        if (backupCustomers.length > 0) {
          const { error: custErr } = await supabase.from('customers').upsert(backupCustomers, { onConflict: 'phone' });
          if (custErr) throw new Error(custErr.message);
        }

        if (backupGuests.length > 0) {
          await supabase.from('guests').upsert(backupGuests, { onConflict: 'phone' });
        }

        if (backupOrders.length > 0) {
          const { error: ordErr } = await supabase.from('orders').upsert(backupOrders, { onConflict: 'id' });
          if (ordErr) throw new Error(ordErr.message);
        }
      }

      await Promise.all([loadMenu(), loadOrders(false, { syncSettings: true })]);
      showToast(`Відновлено: ${parts.join(', ')}!`);
    } catch (err: any) {
      console.error('Restore backup error:', err);
      showToast(`Помилка відновлення: ${err?.message || 'некоректний файл'}`);
    } finally {
      setIsBackupBusy(false);
    }
  };

  // Застосування розпарсених глобальних налаштувань зі службового рядка id = '__settings__'
  const applySyncedStoreSettings = (parsed: any) => {
    if (!parsed || typeof parsed !== 'object') return;
    const isEditingMarketing = activeTabRef.current === 'marketing';
    const isEditingEventCombos =
      isMktEventExpandedRef.current || hasUnsavedMktEventChangesRef.current;
    const isEditingCalendar =
      isMktCalendarExpandedRef.current || hasUnsavedMktCalendarChangesRef.current;

    if (typeof parsed.isOrdersPaused === 'boolean') {
      updateSettings({ isOrdersPaused: parsed.isOrdersPaused });
    }
    if (parsed.ordersAcceptanceMode) {
      updateSettings({ ordersAcceptanceMode: parsed.ordersAcceptanceMode });
    }
    if (typeof parsed.cityFreeThreshold === 'number') {
      updateSettings({ cityFreeThreshold: parsed.cityFreeThreshold });
      if (!isEditingMarketing) setMktCityThreshold(parsed.cityFreeThreshold);
    }
    if (typeof parsed.cityStandardFee === 'number') {
      updateSettings({ cityStandardFee: parsed.cityStandardFee });
      if (!isEditingMarketing) setMktCityFee(parsed.cityStandardFee);
    }
    if (typeof parsed.suburb10kmFee === 'number') {
      updateSettings({ suburb10kmFee: parsed.suburb10kmFee });
      if (!isEditingMarketing) setMktSuburb10kmFee(parsed.suburb10kmFee);
    }
    if (typeof parsed.maxDeliveryKm === 'number' && parsed.maxDeliveryKm > 0) {
      updateSettings({ maxDeliveryKm: parsed.maxDeliveryKm });
      if (!isEditingMarketing) setMktMaxDeliveryKm(parsed.maxDeliveryKm);
    }
    if (typeof parsed.prepWaitTimeMinutes === 'number') {
      setPrepWaitTimeMinutes(parsed.prepWaitTimeMinutes);
    }
    if (parsed.firstOrderPromo) {
      updateSettings({ firstOrderPromo: parsed.firstOrderPromo });
      if (!isEditingMarketing) {
        setMktFirstOrderEnabled(parsed.firstOrderPromo.enabled ?? true);
        setMktFirstOrderDiscount(parsed.firstOrderPromo.discountPercent ?? 10);
      }
    }
    if (parsed.birthdayPromo) {
      updateSettings({ birthdayPromo: parsed.birthdayPromo });
      if (!isEditingMarketing) {
        setMktBirthdayEnabled(parsed.birthdayPromo.enabled ?? true);
        setMktBirthdayDiscount(parsed.birthdayPromo.discountPercent ?? 10);
      }
    }
    if (parsed.eventCombosPromo) {
      updateSettings({ eventCombosPromo: parsed.eventCombosPromo });
      if (!isEditingEventCombos) {
        setMktEventEnabled(Boolean(parsed.eventCombosPromo.enabled));
        if (parsed.eventCombosPromo.eventName?.pl) {
          setMktEventNamePl(parsed.eventCombosPromo.eventName.pl);
        }
        if (parsed.eventCombosPromo.eventName?.uk) {
          setMktEventNameUk(parsed.eventCombosPromo.eventName.uk);
        }
        if (Array.isArray(parsed.eventCombosPromo.combos) && parsed.eventCombosPromo.combos.length > 0) {
          setMktEventCombos(parsed.eventCombosPromo.combos);
        }
      }
    }
    if (parsed.storeCalendar) {
      const cleanCal = normalizeStoreCalendar(parsed.storeCalendar);
      updateSettings({ storeCalendar: cleanCal });
      if (!isEditingCalendar) {
        setMktStoreCalendar(cleanCal);
      }
    }
  };

  // Окреме легке читання службового рядка id = '__settings__' (1 рядок, лише колонка comment)
  const syncAdminStoreSettings = async () => {
    if (!isSupabaseConfigured) return;
    try {
      const synced = await fetchStoreSettings();
      if (synced) {
        applySyncedStoreSettings(synced);
      }
    } catch (e) {
      console.warn('Admin settings sync notice:', e);
    }
  };

  const getLocalAcceptedMap = (): Record<string, string> => {
    if (typeof window === 'undefined') return {};
    try {
      return JSON.parse(localStorage.getItem('max-sushi-kitchen-accepted') || '{}');
    } catch {
      return {};
    }
  };

  // Маппінг одного рядка таблиці orders у формат AdminOrder
  const mapOrderRow = (d: any, localAcceptedMap: Record<string, string>): AdminOrder => {
    const rawComment = d.comment || '';
    const matchScheduled = !d.scheduled_time && rawComment.match(/\[НА ЧАС:\s*([^\]]+)\]/i);
    const scheduledTime = d.scheduled_time || d.scheduledTime || (matchScheduled ? matchScheduled[1].trim() : undefined);
    const timingType = d.timing_type || d.timingType || (scheduledTime ? 'scheduled' : 'asap');
    let cleanComment = matchScheduled ? rawComment.replace(/\[НА ЧАС:\s*[^\]]+\]\s*/i, '').trim() : rawComment;
    const matchFirstOrder = cleanComment.match(/\[1\.\s*ZAMÓWIENIE:\s*-[0-9]+%\s*\(-([0-9]+)\s*zł\)\]/i);
    const firstOrderDiscount = Number(d.first_order_discount ?? d.firstOrderDiscount ?? (matchFirstOrder ? matchFirstOrder[1] : 0)) || undefined;
    if (matchFirstOrder) {
      cleanComment = cleanComment.replace(/\[1\.\s*ZAMÓWIENIE:\s*-[0-9]+%\s*\(-[0-9]+\s*zł\)\]\s*/i, '').trim();
    }
    const matchBirthday = cleanComment.match(/\[🎂\s*URODZINY\s*-[0-9]+%\s*\(-([0-9]+)\s*zł\)[^\]]*\]/i);
    const birthdayDiscount = Number(d.birthday_discount ?? d.birthdayDiscount ?? (matchBirthday ? matchBirthday[1] : 0)) || undefined;
    const isBirthday = Boolean(d.is_birthday || d.isBirthday || matchBirthday || /URODZINY/i.test(rawComment));
    if (matchBirthday) {
      cleanComment = cleanComment.replace(/\[🎂\s*URODZINY[^\]]*\]\s*/i, '').trim();
    }
    const matchChopsticks = cleanComment.match(/\[ПАЛИЧКИ:\s*([0-9]+)\]/i);
    if (matchChopsticks) {
      cleanComment = cleanComment.replace(/\[ПАЛИЧКИ:\s*[0-9]+\]\s*/i, '').trim();
    }
    const parsedPersonsCount =
      typeof d.persons_count === 'number'
        ? d.persons_count
        : typeof d.personsCount === 'number'
          ? d.personsCount
          : matchChopsticks
            ? Number(matchChopsticks[1])
            : 1;

    return {
      id: String(d.id || ''),
      customer_name: d.customer_name || d.name || 'Клієнт',
      name: d.customer_name || d.name || 'Клієнт',
      phone: d.phone || '',
      delivery_method: d.delivery_method || d.deliveryMethod || 'delivery',
      deliveryMethod: d.delivery_method || d.deliveryMethod || 'delivery',
      address: d.address,
      payment_method: d.payment_method || d.paymentMethod || 'blik_online',
      paymentMethod: d.payment_method || d.paymentMethod || 'blik_online',
      changeFrom: d.change_from || d.changeFrom,
      comment: cleanComment,
      firstOrderDiscount: firstOrderDiscount,
      first_order_discount: firstOrderDiscount,
      isBirthday: isBirthday || undefined,
      birthdayDiscount: birthdayDiscount,
      personsCount: parsedPersonsCount,
      timing_type: timingType,
      timingType: timingType,
      scheduled_date: d.scheduled_date || d.scheduledDate,
      scheduledDate: d.scheduled_date || d.scheduledDate,
      scheduled_time: scheduledTime,
      scheduledTime: scheduledTime,
      items: Array.isArray(d.items) ? d.items : [],
      subtotal: Number(d.subtotal || 0),
      delivery_fee: Number(d.delivery_fee ?? d.deliveryFee ?? 0),
      deliveryFee: Number(d.delivery_fee ?? d.deliveryFee ?? 0),
      total: Number(d.total || 0),
      status: d.status || 'pending',
      created_at: d.created_at || d.createdAt || new Date().toISOString(),
      accepted_at: d.accepted_at || d.acceptedAt || localAcceptedMap[String(d.id)],
      acceptedAt: d.accepted_at || d.acceptedAt || localAcceptedMap[String(d.id)],
    };
  };

  // Виконання вибірки з orders з явним списком колонок та безпечним fallback для сумісності зі схемою БД
  const queryOrdersWithColumns = async (
    execute: (columns: string) => PromiseLike<{ data: any[] | null; error: any }>
  ) => {
    const primaryCols = useCompatOrdersSelectRef.current
      ? ADMIN_ORDERS_SELECT_COMPAT
      : ADMIN_ORDERS_SELECT_FULL;

    const firstRes = await execute(primaryCols);
    if (
      firstRes.error &&
      !useCompatOrdersSelectRef.current &&
      (firstRes.error.code === '42703' ||
        firstRes.error.message?.toLowerCase().includes('column') ||
        firstRes.error.message?.toLowerCase().includes('does not exist'))
    ) {
      useCompatOrdersSelectRef.current = true;
      return execute(ADMIN_ORDERS_SELECT_COMPAT);
    }
    return firstRes;
  };

  // Завантаження свіжих замовлень (останні 48 год або активні, макс. 50) + окремо налаштування '__settings__'
  const loadOrders = async (showLoading = true, options?: { syncSettings?: boolean }) => {
    const shouldSyncSettings = options?.syncSettings ?? showLoading;
    if (showLoading) setIsLoadingOrders(true);
    lastOrdersFetchAtRef.current = Date.now();

    let loadedRecent: AdminOrder[] = [];
    let rlsIssue = false;

    const localAcceptedMap = getLocalAcceptedMap();
    const cutoffMs = Date.now() - ORDERS_RECENT_WINDOW_HOURS * 60 * 60 * 1000;
    const cutoffIso = new Date(cutoffMs).toISOString();

    try {
      if (isSupabaseConfigured) {
        // 1) Усі активні замовлення та передзамовлення (до 200) — щоб передзамовлення на свята, зроблені за 2 тижні,
        //    НІКОЛИ не витіснялися лімітом 50 доставлених замовлень!
        const activeOrdersPromise = queryOrdersWithColumns((cols) =>
          supabase
            .from('orders')
            .select(cols)
            .neq('id', '__settings__')
            .in('status', ['pending', 'confirmed', 'preparing', 'in_delivery'])
            .order('created_at', { ascending: false })
            .limit(200)
        );
        // 2) Останні завершені/скасовані замовлення за 48 годин (макс. 50 для економії Egress)
        const recentClosedPromise = queryOrdersWithColumns((cols) =>
          supabase
            .from('orders')
            .select(cols)
            .neq('id', '__settings__')
            .in('status', ['delivered', 'cancelled'])
            .gte('created_at', cutoffIso)
            .order('created_at', { ascending: false })
            .limit(ORDERS_PAGE_LIMIT)
        );

        const settingsPromise = shouldSyncSettings ? syncAdminStoreSettings() : Promise.resolve();
        const [activeRes, recentClosedRes] = await Promise.all([
          activeOrdersPromise,
          recentClosedPromise,
          settingsPromise,
        ]);

        const primaryError = activeRes.error || recentClosedRes.error;
        if (primaryError) {
          console.warn('Supabase fetch orders notice:', primaryError.message);
          if (primaryError.code === '42501' || primaryError.message?.includes('policy') || primaryError.message?.includes('security')) {
            rlsIssue = true;
          }
        } else {
          const combinedMap = new Map<string, AdminOrder>();
          for (const raw of [...(activeRes.data || []), ...(recentClosedRes.data || [])]) {
            if (!raw || raw.id === '__settings__') continue;
            const mapped = mapOrderRow(raw, localAcceptedMap);
            combinedMap.set(mapped.id, mapped);
          }
          loadedRecent = Array.from(combinedMap.values());

          if (cutoffMs < loadedHistorySinceRef.current) {
            loadedHistorySinceRef.current = cutoffMs;
          }
        }
      }

      // Синхронізуємо LocalStorage тільки в межах свіжого 48-годинного вікна, щоб не видаляти старішу історію
      if (typeof window !== 'undefined' && isSupabaseConfigured && !rlsIssue) {
        try {
          const local = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
          if (Array.isArray(local) && local.length > 0) {
            const existingIds = new Set(loadedRecent.map((o) => o.id));
            const filteredLocal = local.filter((item: any) => {
              if (!item || !item.id) return false;
              const itemTime = new Date(item.created_at || item.createdAt || 0).getTime();
              if (!isNaN(itemTime) && itemTime < cutoffMs) return true;
              return existingIds.has(String(item.id));
            });
            if (filteredLocal.length !== local.length) {
              localStorage.setItem('max-sushi-orders', JSON.stringify(filteredLocal));
            }
          }
        } catch (e) {
          console.warn('LocalStorage orders cleanup error:', e);
        }
      }

      loadedRecent.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      // Об'єднуємо свіже вікно з уже підвантаженим вручну архівом (старіше 48 год), не затираючи його при поллінгу
      const activeStatuses = new Set(['pending', 'confirmed', 'preparing', 'in_delivery']);
      setOrders((prev) => {
        const recentIds = new Set(loadedRecent.map((o) => o.id));
        const preservedArchived = prev.filter((o) => {
          if (recentIds.has(o.id)) return false;
          if (activeStatuses.has(o.status)) return false;
          const t = new Date(o.created_at).getTime();
          return !isNaN(t) && t < cutoffMs;
        });
        return [...loadedRecent, ...preservedArchived].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });
      setOrderRlsNotice(rlsIssue);

      const hasAnyPending = loadedRecent.some((o) => o.status === 'pending');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('admin-orders-updated', { detail: { hasPending: hasAnyPending } }));
      }

      // Перемикаємо на вкладку "Нові" ЛИШЕ один раз при отриманні дійсно нового замовлення
      if (isFirstOrdersLoadRef.current) {
        isFirstOrdersLoadRef.current = false;
        knownOrderIdsRef.current = new Set(loadedRecent.map((o) => o.id));
        if (loadedRecent.some((o) => o.status === 'pending')) {
          setOrderStatusFilter('pending');
        }
      } else {
        const hasBrandNewPendingOrder = loadedRecent.some(
          (o) => o.status === 'pending' && !knownOrderIdsRef.current.has(o.id)
        );

        if (hasBrandNewPendingOrder) {
          setOrderStatusFilter('pending');
          if (storeSettings.soundNotificationsEnabled) {
            playOrderSound();
          }
          const firstNew = loadedRecent.find((o) => o.status === 'pending' && !knownOrderIdsRef.current.has(o.id));
          showPushNotification(firstNew?.id, firstNew?.customer_name, firstNew?.total);
          setUnreadOrderCount((prev) => prev + 1);
        }

        loadedRecent.forEach((o) => knownOrderIdsRef.current.add(o.id));
      }
    } catch (err) {
      console.warn('Failed to load orders:', err);
    } finally {
      if (showLoading) setIsLoadingOrders(false);
    }
  };

  // Ручне дозавантаження архівних замовлень (пагінація по 50 шт. за кнопкою "Показати старіші")
  const loadOlderOrders = async (batchLimit = ORDERS_PAGE_LIMIT) => {
    if (!isSupabaseConfigured || isLoadingOlderOrders || !hasMoreOlderOrders) return;
    setIsLoadingOlderOrders(true);
    try {
      const localAcceptedMap = getLocalAcceptedMap();
      const oldestLoaded = orders.reduce<number>((minTs, o) => {
        const ts = new Date(o.created_at).getTime();
        return !isNaN(ts) && ts < minTs ? ts : minTs;
      }, Date.now() - ORDERS_RECENT_WINDOW_HOURS * 60 * 60 * 1000);
      const cursorIso = new Date(oldestLoaded).toISOString();

      const { data, error } = await queryOrdersWithColumns((cols) =>
        supabase
          .from('orders')
          .select(cols)
          .neq('id', '__settings__')
          .lt('created_at', cursorIso)
          .order('created_at', { ascending: false })
          .limit(batchLimit)
      );

      if (error) {
        console.warn('Supabase load older orders notice:', error.message);
        return;
      }

      const batch = (data || [])
        .filter((d: any) => d.id !== '__settings__')
        .map((d: any) => mapOrderRow(d, localAcceptedMap));

      if (batch.length < batchLimit) {
        setHasMoreOlderOrders(false);
        loadedFullHistoryRef.current = true;
      }

      if (batch.length > 0) {
        const earliestInBatch = new Date(batch[batch.length - 1].created_at).getTime();
        if (!isNaN(earliestInBatch) && earliestInBatch < loadedHistorySinceRef.current) {
          loadedHistorySinceRef.current = earliestInBatch;
        }

        setOrders((prev) => {
          const map = new Map<string, AdminOrder>();
          prev.forEach((o) => map.set(o.id, o));
          batch.forEach((o) => {
            if (!map.has(o.id)) map.set(o.id, o);
          });
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });
      }
    } catch (err) {
      console.warn('Failed to load older orders:', err);
    } finally {
      setIsLoadingOlderOrders(false);
    }
  };

  // Дозавантаження історії на вимогу при відкритті вкладки "Статистика" (7 / 30 днів / весь час)
  const loadOrdersForStatsPeriod = async (period: 'today' | '7days' | '30days' | 'all') => {
    if (!isSupabaseConfigured || period === 'today' || loadedFullHistoryRef.current) return;

    const nowMs = Date.now();
    const requiredSinceMs =
      period === '7days'
        ? nowMs - 10 * 24 * 60 * 60 * 1000
        : period === '30days'
          ? nowMs - 40 * 24 * 60 * 60 * 1000
          : 0; // 'all'

    if (requiredSinceMs > 0 && loadedHistorySinceRef.current <= requiredSinceMs) {
      return;
    }

    setIsLoadingOrders(true);
    try {
      const localAcceptedMap = getLocalAcceptedMap();
      const { data, error } = await queryOrdersWithColumns((cols) => {
        let query = supabase
          .from('orders')
          .select(cols)
          .neq('id', '__settings__')
          .order('created_at', { ascending: false });

        if (requiredSinceMs > 0) {
          query = query.gte('created_at', new Date(requiredSinceMs).toISOString()).limit(500);
        } else {
          query = query.limit(1000);
        }
        return query;
      });

      if (!error && data) {
        const fetched = data
          .filter((d: any) => d.id !== '__settings__')
          .map((d: any) => mapOrderRow(d, localAcceptedMap));

        if (period === 'all' || fetched.length < (requiredSinceMs > 0 ? 500 : 1000)) {
          if (period === 'all') {
            loadedFullHistoryRef.current = true;
            setHasMoreOlderOrders(false);
          }
        }
        if (requiredSinceMs > 0 && requiredSinceMs < loadedHistorySinceRef.current) {
          loadedHistorySinceRef.current = requiredSinceMs;
        }

        setOrders((prev) => {
          const map = new Map<string, AdminOrder>();
          fetched.forEach((o) => map.set(o.id, o));
          prev.forEach((o) => {
            if (!map.has(o.id)) map.set(o.id, o);
          });
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });
      }
    } catch (err) {
      console.warn('Failed to load orders for stats period:', err);
    } finally {
      setIsLoadingOrders(false);
    }
  };

  // Оновлення статусу замовлення
  const handleUpdateOrderStatus = async (orderId: string, newStatus: string) => {
    const nowIso = new Date().toISOString();
    const isAcceptedToKitchen = newStatus === 'preparing' || newStatus === 'confirmed';
    const prevOrdersSnapshot = ordersRef.current;

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id === orderId) {
          const acceptedTime = o.accepted_at || o.acceptedAt || (isAcceptedToKitchen ? nowIso : undefined);
          return {
            ...o,
            status: newStatus as any,
            ...(acceptedTime ? { accepted_at: acceptedTime, acceptedAt: acceptedTime } : {}),
          };
        }
        return o;
      })
    );

    // Зберігаємо час прийняття на кухню в localStorage для надійного відновлення
    if (typeof window !== 'undefined' && isAcceptedToKitchen) {
      try {
        const saved = JSON.parse(localStorage.getItem('max-sushi-kitchen-accepted') || '{}');
        if (!saved[orderId]) {
          saved[orderId] = nowIso;
          localStorage.setItem('max-sushi-kitchen-accepted', JSON.stringify(saved));
        }
      } catch { }
    }

    try {
      if (isSupabaseConfigured) {
        const payload: Record<string, any> = { status: newStatus };
        if (isAcceptedToKitchen) {
          payload.accepted_at = nowIso;
        }
        const { error } = await supabase
          .from('orders')
          .update(payload)
          .eq('id', orderId);

        if (error) {
          // Якщо в базі даних ще немає стовпця accepted_at, оновлюємо тільки статус
          if (error.message?.includes('accepted_at')) {
            const retryRes = await supabase.from('orders').update({ status: newStatus }).eq('id', orderId);
            if (retryRes.error) {
              throw new Error(retryRes.error.message);
            }
          } else {
            throw new Error(error.message);
          }
        }
      }

      if (typeof window !== 'undefined') {
        try {
          const local = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
          const updated = local.map((o: any) =>
            o.id === orderId
              ? {
                ...o,
                status: newStatus,
                ...(isAcceptedToKitchen && !o.accepted_at && !o.acceptedAt
                  ? { accepted_at: nowIso, acceptedAt: nowIso }
                  : {}),
              }
              : o
          );
          localStorage.setItem('max-sushi-orders', JSON.stringify(updated));
        } catch { }
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('admin-orders-updated'));
      }
    } catch (err: any) {
      console.error('Error changing order status:', err);
      // Відкочуємо локальний стан і показуємо помилку, щоб адмін не думав, що статус оновився
      setOrders(prevOrdersSnapshot);
      showNotice(`Помилка збереження статусу #${orderId} в базі: ${err?.message || 'перевірте інтернет'}. Спробуйте ще раз!`);
    }
  };

  // Видалення замовлення
  const handleDeleteOrder = async (orderId: string) => {
    if (!window.confirm(`Ви дійсно бажаєте видалити замовлення #${orderId}?`)) return;

    setOrders((prev) => prev.filter((o) => o.id !== orderId));

    try {
      if (isSupabaseConfigured) {
        await supabase.from('orders').delete().eq('id', orderId);
      }
      if (typeof window !== 'undefined') {
        try {
          const local = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
          const updated = local.filter((o: any) => o.id !== orderId);
          localStorage.setItem('max-sushi-orders', JSON.stringify(updated));
        } catch { }
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('admin-orders-updated'));
      }
    } catch (err) {
      console.error('Error deleting order:', err);
    }
  };

  // Копіювання номера телефону
  const handleCopyPhone = (phone: string, id: string) => {
    navigator.clipboard.writeText(phone);
    setCopiedPhoneId(id);
    setTimeout(() => setCopiedPhoneId(null), 2000);
  };

  // Форматування дати замовлення
  const formatOrderTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return (
        date.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) +
        ', ' +
        date.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' })
      );
    } catch {
      return isoString;
    }
  };

  // Підрахунок часу від оформлення
  const getTimeAgo = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const diffMs = Date.now() - new Date(isoString).getTime();
      const diffMin = Math.floor(diffMs / 60000);
      if (diffMin < 1) return 'щойно';
      if (diffMin < 60) return `${diffMin} хв тому`;
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return `${diffHours} год тому`;
      return `${Math.floor(diffHours / 24)} дн тому`;
    } catch {
      return '';
    }
  };

  // Перевірка чи дата сьогоднішня
  const isToday = (iso?: string) => {
    if (!iso) return false;
    const d = new Date(iso);
    const now = new Date();
    return (
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear()
    );
  };

  // Форматування запланованого часу замовлення у конкретну дату (наприклад "24.12, 18:00")
  const formatScheduledBadgeTime = (order: AdminOrder): string => {
    const scheduled = order.scheduled_time || order.scheduledTime;
    if (!scheduled) return '';

    const timeMatch = scheduled.match(/(\d{1,2}):(\d{2})/);
    if (!timeMatch) return scheduled;

    const timeStr = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2].padStart(2, '0')}`;
    const rawSchedDate = order.scheduled_date || order.scheduledDate;

    if (isDateKey(rawSchedDate)) {
      const [, m, d] = rawSchedDate.split('-');
      return `${Number(d)}.${m}, ${timeStr}`;
    }

    const isTomorrow =
      rawSchedDate === 'tomorrow' ||
      /завтра|jutro|tomorrow/i.test(scheduled);

    const targetDate = new Date(order.created_at);
    if (isNaN(targetDate.getTime())) {
      return scheduled;
    }

    if (isTomorrow) {
      targetDate.setDate(targetDate.getDate() + 1);
    }

    const day = targetDate.getDate();
    const month = targetDate.getMonth() + 1;
    return `${day}.${month < 10 ? '0' + month : month}, ${timeStr}`;
  };

  // Друк чека замовлення для кухні (польською мовою)
  const handlePrintKitchenReceipt = (order: AdminOrder) => {
    const isPickup = order.delivery_method === 'pickup' || order.deliveryMethod === 'pickup';
    const scheduled = order.scheduled_time || order.scheduledTime;
    const isScheduled = (order.timing_type === 'scheduled' || order.timingType === 'scheduled') && Boolean(scheduled);
    const timingBadge = isScheduled ? `NA GODZINĘ: ${formatScheduledBadgeTime(order)}` : 'JAK NAJSZYBCIEJ';
    const addressStr = order.address
      ? `${order.address.city && order.address.zone !== 'city' ? `${order.address.city}, ` : ''}ul. ${order.address.street || ''} ${order.address.house || ''}${order.address.apartment ? `, lok. ${order.address.apartment}` : ''}${order.address.floor ? `, piętro ${order.address.floor}` : ''}${order.address.entryCode ? `, kod: ${order.address.entryCode}` : ''}`
      : 'Brak adresu';

    const zoneStr = order.address?.city
      ? order.address.city
      : (order.address?.zone === 'city' ? 'Świdnica' : '');

    const formatReceiptDate = (isoString?: string) => {
      if (!isoString) return '';
      try {
        const d = new Date(isoString);
        return d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
      } catch {
        return isoString;
      }
    };

    const itemsHtml = order.items
      .map((item) => {
        const prod = item.product || {};
        const title = typeof prod.name === 'object' ? (prod.name.pl || prod.name.uk || 'Pozycja') : (prod.name || 'Pozycja');
        const rawBasePrice = Number(prod.price || 0);
        const discPct = Math.max(0, Number((prod as any).discountPercent ?? (prod as any).nutrition?.discountPercent ?? 0));
        const effectiveBase = discPct > 0 ? Math.round(rawBasePrice * (1 - discPct / 100)) : rawBasePrice;
        const extraOptsPrice =
          (item.selectedOptions?.baked ? Number(prod.bakedPrice ?? (prod as any).nutrition?.bakedPrice ?? 1) : 0) +
          (item.selectedOptions?.tempura ? Number(prod.tempuraPrice ?? (prod as any).nutrition?.tempuraPrice ?? 2) : 0);
        const price = effectiveBase + extraOptsPrice;

        // Пошук коду каси (PLU) страви з обʼєкта страви або зі списку меню
        const matchedProduct = products.find(
          (p) =>
            (prod.id && p.id === prod.id) ||
            (typeof prod.name === 'object' && ((prod.name.pl && p.name.pl === prod.name.pl) || (prod.name.uk && p.name.uk === prod.name.uk))) ||
            (typeof prod.name === 'string' && (p.name.pl === prod.name || p.name.uk === prod.name))
        );
        const defaultMatched = defaultProducts.find(
          (p) =>
            (prod.id && p.id === prod.id) ||
            (typeof prod.name === 'object' && ((prod.name.pl && p.name.pl === prod.name.pl) || (prod.name.uk && p.name.uk === prod.name.uk))) ||
            (typeof prod.name === 'string' && (p.name.pl === prod.name || p.name.uk === prod.name))
        );
        const sku =
          prod.sku ||
          (prod as any).nutrition?.sku ||
          matchedProduct?.sku ||
          (matchedProduct as any)?.nutrition?.sku ||
          defaultMatched?.sku ||
          (defaultMatched as any)?.nutrition?.sku ||
          '';
        const skuText = sku ? ` ${sku}` : '';
        const isGift = Boolean(item.isGift);
        const opts: string[] = [];
        const optBakedP = prod.bakedPrice ?? (prod as any).nutrition?.bakedPrice ?? 1;
        const optTempuraP = prod.tempuraPrice ?? (prod as any).nutrition?.tempuraPrice ?? 2;
        if (item.selectedOptions?.sauce) opts.push(getSauceChoiceLabel(item.selectedOptions.sauce, 'pl').toUpperCase());
        if (item.selectedOptions?.baked) opts.push(`PIECZONA RYBA (+${optBakedP} zł)`);
        if (item.selectedOptions?.tempura) opts.push(`W TEMPURZE (+${optTempuraP} zł)`);
        const optsHtml = opts.length > 0
          ? `<div style="font-size: 11px; font-weight: 900; color: #000; margin-top: 2px;">➔ ${opts.join(', ')}</div>`
          : '';
        const displayPrice = isGift ? '0 zł' : `${price * item.quantity} zł`;
        const giftLabel = isGift ? '<span style="font-size: 10px; font-weight: 900; background: #000; color: #fff; padding: 1px 4px; border-radius: 2px; margin-left: 4px;">GRATIS</span>' : '';
        return `
          <tr style="border-bottom: 1px dashed #666;">
            <td style="padding: 6px 0; font-size: 16px; font-weight: 900; width: 36px; vertical-align: top;">
              ${item.quantity}×
            </td>
            <td style="padding: 6px 4px; font-size: 14px; font-weight: bold; vertical-align: top;">
              <div>${title}${skuText}${giftLabel}</div>
              ${optsHtml}
            </td>
            <td style="padding: 6px 0; font-size: 13px; text-align: right; vertical-align: top; white-space: nowrap;">
              ${displayPrice}
            </td>
          </tr>
        `;
      })
      .join('');

    const printWindow = window.open('', '_blank', 'width=420,height=650');
    if (!printWindow) {
      alert('Zezwól na wyskakujące okienka w przeglądarce, aby wydrukować paragon.');
      return;
    }

    let savedWidthMm = 72;
    let savedPaddingMm = 2;
    let savedFontSizePx = 13;
    if (typeof window !== 'undefined') {
      try {
        const s = JSON.parse(localStorage.getItem('max-sushi-receipt-settings') || '{}');
        if (s.widthMm) savedWidthMm = Number(s.widthMm);
        if (typeof s.paddingMm === 'number') savedPaddingMm = Number(s.paddingMm);
        if (s.fontSizePx) savedFontSizePx = Number(s.fontSizePx);
      } catch { }
    }

    const receiptHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Paragon #${order.id} - Maks Sushi</title>
          <style>
            @page {
              size: ${savedWidthMm + savedPaddingMm * 2}mm auto;
              margin: 0;
            }
            * {
              box-sizing: border-box;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
              width: ${savedWidthMm}mm;
              margin: 0 auto;
              padding: 3mm ${savedPaddingMm}mm;
              color: #000;
              background: #fff;
              font-size: ${savedFontSizePx}px;
              line-height: 1.35;
            }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .header {
              border-bottom: 2px solid #000;
              padding-bottom: 6px;
              margin-bottom: 8px;
            }
            .logo {
              font-size: 22px;
              font-weight: 900;
              letter-spacing: 1.5px;
            }
            .order-id {
              font-size: 20px;
              font-weight: 900;
              margin: 4px 0 2px 0;
            }
            .timing-banner {
              background: #000;
              color: #fff;
              font-size: 15px;
              font-weight: 900;
              padding: 6px;
              margin: 8px 0;
              text-align: center;
              border-radius: 4px;
              letter-spacing: 0.5px;
            }
            .info-row {
              display: flex;
              justify-content: space-between;
              margin: 3px 0;
              font-size: 12px;
            }
            .divider {
              border-top: 1px dashed #000;
              margin: 8px 0;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 6px 0;
            }
            .comment-box {
              border: 2px solid #000;
              padding: 5px 7px;
              margin: 8px 0;
              font-size: 13px;
              background: #fff;
              border-radius: 3px;
            }
            .total-row {
              display: flex;
              justify-content: space-between;
              font-size: 16px;
              font-weight: 900;
              margin-top: 6px;
              padding-top: 6px;
              border-top: 2px solid #000;
            }
            @media print {
              body { width: 100%; margin: 0; padding: 0; }
              .no-print { display: none !important; }
            }
          </style>
        </head>
        <body>
          <div class="center header">
            <div class="logo">MAKS SUSHI</div>
            <div class="order-id">#${order.id}</div>
            <div style="font-size: 11px; color: #444;">${formatReceiptDate(order.created_at)}</div>
          </div>

          <div class="timing-banner">
            ${timingBadge}
          </div>

          <div class="info-row">
            <span class="bold">Sposób:</span>
            <span class="bold" style="font-size: 13px;">${isPickup ? 'ODBIÓR OSOBISTY' : 'DOSTAWA KURIEREM'}</span>
          </div>
          ${!isPickup ? `<div style="font-size: 12px; margin: 3px 0 6px 0;"><strong>Adres:</strong> ${addressStr}</div>` : ''}
          ${(!isPickup && zoneStr) ? `<div style="font-size: 11px; margin: -2px 0 6px 0; font-weight: bold; color: #222;">📍 Strefa: ${zoneStr}</div>` : ''}

          <div class="info-row">
            <span>Klient:</span>
            <span class="bold">${order.customer_name || order.name || 'Klient'}</span>
          </div>
          <div class="info-row">
            <span>Telefon:</span>
            <span class="bold">${order.phone}</span>
          </div>
          <div class="info-row">
            <span>Pałeczki:</span>
            <span class="bold">${order.personsCount === 0 ? 'Bez pałeczek (0)' : `${order.personsCount ?? 1} szt.`}</span>
          </div>

          ${(order as any).isBirthday ? `
            <div class="comment-box" style="text-align: center; font-weight: 900; text-transform: uppercase;">
              🎂 URODZINY (-10%) • SPRAWDZIĆ DOKUMENT!
            </div>
          ` : ''}
          ${order.comment ? `
            <div class="comment-box">
              <strong style="text-transform: uppercase;">Uwagi:</strong> ${order.comment}
            </div>
          ` : ''}

          <div class="divider"></div>
          <div class="bold" style="font-size: 13px; margin-bottom: 2px;">
            POZYCJE (${order.items.reduce((s, i) => s + (i.quantity || 1), 0)} szt.):
          </div>

          <table>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          ${(order as any).birthdayDiscount ? `
          <div class="info-row" style="margin-top: 4px; font-weight: bold;">
            <span>Rabat urodzinowy (-10%):</span>
            <span>-${(order as any).birthdayDiscount} zł</span>
          </div>
          ` : ''}
          ${(order.firstOrderDiscount || order.first_order_discount) ? `
          <div class="info-row" style="margin-top: 4px; font-weight: bold;">
            <span>Zniżka na 1. zamówienie:</span>
            <span>-${order.firstOrderDiscount || order.first_order_discount} zł</span>
          </div>
          ` : ''}

          <div class="total-row">
            <span>RAZEM:</span>
            <span>${order.total} zł</span>
          </div>
          <div class="info-row" style="margin-top: 5px;">
            <span>Płatność:</span>
            <span class="bold">${order.payment_method === 'cash' || order.paymentMethod === 'cash' ? 'Gotówka' : 'BLIK / Karta'}</span>
          </div>
          ${(order.changeFrom || (order as any).change_from) ? `
            <div class="info-row">
              <span>Reszta z:</span>
              <span class="bold">${order.changeFrom || (order as any).change_from}</span>
            </div>
          ` : ''}

          <div class="divider" style="margin-top: 10px;"></div>
          <div class="center" style="font-size: 11px; margin-top: 8px; color: #555;">
            Maks Sushi • Smacznego!
          </div>

          <div class="no-print center" style="margin-top: 15px;">
            <button onclick="window.print()" style="padding: 8px 16px; font-weight: bold; cursor: pointer; border-radius: 4px;">
              Drukuj ponownie
            </button>
          </div>

          <script>
            window.onload = function() {
              window.focus();
              window.print();
            };
          </script>
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(receiptHtml);
    printWindow.document.close();
  };

  // Підрахунки для статистики
  const newOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const inKitchenCount = orders.filter((o) => o.status === 'preparing' || o.status === 'confirmed').length;
  const inDeliveryCount = orders.filter((o) => o.status === 'in_delivery').length;
  const deliveredTodayCount = orders.filter((o) => o.status === 'delivered' && isToday(o.created_at)).length;
  const cancelledOrdersCount = orders.filter((o) => o.status === 'cancelled').length;
  const todayRevenue = orders
    .filter((o) => o.status === 'delivered' && isToday(o.created_at))
    .reduce((sum, o) => sum + (o.total || 0), 0);

  // Фільтрація та розумне сортування списку замовлень за активною плашкою
  const filteredOrders = useMemo(() => {
    const list = orders.filter((order) => {
      if (orderStatusFilter === 'pending') {
        return order.status === 'pending';
      }
      if (orderStatusFilter === 'in_progress') {
        return order.status === 'preparing' || order.status === 'confirmed';
      }
      if (orderStatusFilter === 'in_delivery') {
        return order.status === 'in_delivery';
      }
      if (orderStatusFilter === 'delivered') {
        return order.status === 'delivered';
      }
      if (orderStatusFilter === 'cancelled') {
        return order.status === 'cancelled';
      }
      if (orderStatusFilter === 'history') {
        return order.status === 'delivered';
      }
      return true;
    });

    // Розумне сортування:
    // Для вкладки "Кухня" (in_progress): сортуємо від найтерміновішого до найпізнішого!
    // Розраховуємо цільовий timestamp дедлайну для кожного замовлення.
    if (orderStatusFilter === 'in_progress') {
      const getTargetTimestamp = (o: AdminOrder) => {
        const scheduled = o.scheduled_time || o.scheduledTime;
        const isScheduled = (o.timing_type === 'scheduled' || o.timingType === 'scheduled') && Boolean(scheduled);
        if (isScheduled && scheduled) {
          const rawSchedDate = o.scheduled_date || o.scheduledDate;
          const timeMatch = scheduled.match(/(\d{1,2}):(\d{2})/);
          if (timeMatch) {
            const hours = parseInt(timeMatch[1], 10);
            const mins = parseInt(timeMatch[2], 10);
            if (isDateKey(rawSchedDate)) {
              const [y, m, d] = rawSchedDate.split('-').map(Number);
              return new Date(y, m - 1, d, hours, mins, 0, 0).getTime();
            }
            const isTomorrow =
              rawSchedDate === 'tomorrow' ||
              scheduled.toLowerCase().includes('завтра') ||
              scheduled.toLowerCase().includes('jutro') ||
              scheduled.toLowerCase().includes('tomorrow');
            const date = new Date(o.created_at);
            if (isTomorrow) {
              date.setDate(date.getDate() + 1);
            }
            date.setHours(hours, mins, 0, 0);
            return date.getTime();
          }
        }
        // Для ASAP замовлень: рахуємо від часу прийняття на кухню (або створення) + час очікування
        const base = (o.accepted_at || o.acceptedAt)
          ? new Date(o.accepted_at || o.acceptedAt!).getTime()
          : new Date(o.created_at).getTime();
        return base + (prepWaitTimeMinutes || 40) * 60 * 1000;
      };

      return list.sort((a, b) => getTargetTimestamp(a) - getTargetTimestamp(b));
    }

    // Для решти вкладок (Нові, Курʼєр, Скасовані тощо):
    return list.sort((a, b) => {
      const aScheduled = a.scheduled_time || a.scheduledTime;
      const bScheduled = b.scheduled_time || b.scheduledTime;
      const aIsScheduled = (a.timing_type === 'scheduled' || a.timingType === 'scheduled') && Boolean(aScheduled);
      const bIsScheduled = (b.timing_type === 'scheduled' || b.timingType === 'scheduled') && Boolean(bScheduled);

      // Якщо одне термінове (ASAP), а інше попереднє на час:
      if (!aIsScheduled && bIsScheduled) return -1; // ASAP спочатку!
      if (aIsScheduled && !bIsScheduled) return 1;

      // Якщо обидва заплановані на час: сортуємо за точною датою (YYYY-MM-DD) та часом (HH:MM), незалежно від мови клієнта
      if (aIsScheduled && bIsScheduled && aScheduled && bScheduled) {
        const getSortKey = (o: AdminOrder, schedStr: string) => {
          const rawDate = o.scheduled_date || o.scheduledDate;
          let dateKey = '9999-99-99';
          if (isDateKey(rawDate)) {
            dateKey = rawDate;
          } else {
            const createdKey = getWarsawDateParts(new Date(o.created_at)).dateKey;
            const isTmrw = rawDate === 'tomorrow' || /завтра|jutro|tomorrow/i.test(schedStr);
            dateKey = isTmrw ? addDaysToDateKey(createdKey, 1) : createdKey;
          }
          const timeMatch = schedStr.match(/(\d{1,2}):(\d{2})/);
          const timeKey = timeMatch
            ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`
            : '99:99';
          return `${dateKey}T${timeKey}`;
        };
        const cmp = getSortKey(a, aScheduled).localeCompare(getSortKey(b, bScheduled));
        if (cmp !== 0) return cmp;
      }

      // Інакше за часом створення (новіші вище)
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [orders, orderStatusFilter]);

  // Групування замовлень по днях для розділу "Історія" (тільки виконані замовлення)
  const historyByDays = useMemo(() => {
    const groups: {
      [key: string]: {
        dateLabel: string;
        orders: AdminOrder[];
        totalRevenue: number;
        deliveredCount: number;
      };
    } = {};

    // В історію потрапляють виключно виконані замовлення
    const deliveredOrders = orders.filter((o) => o.status === 'delivered');
    const sorted = [...deliveredOrders].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    for (const order of sorted) {
      const d = new Date(order.created_at);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dateKey = `${year}-${month}-${day}`;

      if (!groups[dateKey]) {
        const now = new Date();
        const isCurrentDay =
          d.getDate() === now.getDate() &&
          d.getMonth() === now.getMonth() &&
          d.getFullYear() === now.getFullYear();

        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        const isYesterday =
          d.getDate() === yesterday.getDate() &&
          d.getMonth() === yesterday.getMonth() &&
          d.getFullYear() === yesterday.getFullYear();

        const dayName = d.toLocaleDateString('uk-UA', { weekday: 'long' });
        const dayAndMonth = d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
        const yearStr = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '';

        let dateLabel = `${dayAndMonth}${yearStr} (${dayName})`;
        if (isCurrentDay) dateLabel = `Сьогодні, ${dayAndMonth}`;
        if (isYesterday) dateLabel = `Вчора, ${dayAndMonth}`;

        groups[dateKey] = {
          dateLabel,
          orders: [],
          totalRevenue: 0,
          deliveredCount: 0,
        };
      }

      groups[dateKey].orders.push(order);
      groups[dateKey].totalRevenue += order.total || 0;
      groups[dateKey].deliveredCount += 1;
    }

    return Object.entries(groups).map(([dateKey, data]) => ({
      dateKey,
      ...data,
    }));
  }, [orders]);

  // Згортання / розгортання окремого дня в історії (за замовчуванням усі дні згорнуті)
  const toggleHistoryDay = (dateKey: string) => {
    setExpandedHistoryDays((prev) => {
      const next = new Set(prev);
      if (next.has(dateKey)) {
        next.delete(dateKey);
      } else {
        next.add(dateKey);
      }
      return next;
    });
  };

  // Згортання / розгортання складу замовлення
  const toggleOrderExpand = (orderId: string) => {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  const toggleExpandAllOrders = () => {
    if (expandedOrderIds.size === filteredOrders.length && filteredOrders.length > 0) {
      setExpandedOrderIds(new Set());
    } else {
      setExpandedOrderIds(new Set(filteredOrders.map((o) => o.id)));
    }
  };

  // Розрахунок детальної аналітики та статистики на основі замовлень
  const statsData = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    // Визначення чи день є зачиненим (вихідним) закладу за графіком (наприклад, понеділок)
    const isDayClosed = (date: Date) => {
      const day = date.getDay(); // 0 = Нд, 1 = Пн, 2 = Вт, ...
      const scheduleIdx = day === 0 ? 6 : day - 1;
      return Boolean(brandTheme.contacts.schedule[scheduleIdx]?.isClosed);
    };

    const shortDayNamesUk = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const fullDayNamesUk = ['Неділя', 'Понеділок', 'Вівторок', 'Середа', 'Четвер', 'Пʼятниця', 'Субота'];

    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    // Збираємо робочі дні для графіка відповідно до обраного періоду:
    // 7 робочих днів для 'today' та '7days', 30 робочих днів для '30days', або всі робочі дні для 'all'.
    // Вихідні дні закладу (понеділки) пропускаються, рахуються виключно РЕАЛЬНІ РОБОЧІ ДНІ.
    const workingDaysList: Date[] = [];
    const targetWorkingDays =
      statsPeriod === 'today' || statsPeriod === '7days' ? 7 :
        statsPeriod === '30days' ? 30 :
          0; // 'all'

    if (targetWorkingDays > 0) {
      if (isDayClosed(now)) {
        workingDaysList.push(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
      }

      let offset = isDayClosed(now) ? 1 : 0;
      const maxSearchDays = targetWorkingDays * 2 + 10;
      let count = 0;

      while (count < targetWorkingDays && offset < maxSearchDays) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
        if (!isDayClosed(d)) {
          workingDaysList.push(d);
          count++;
        }
        offset++;
      }

      workingDaysList.reverse();
    } else {
      // 'all' — Усі робочі дні закладу від найпершого замовлення до сьогодні (пропускаючи зачинені понеділки)
      const validOrderTimestamps = orders
        .map((o) => new Date(o.created_at).getTime())
        .filter((t) => !isNaN(t) && t > 0);

      const earliestTime = validOrderTimestamps.length > 0
        ? Math.min(...validOrderTimestamps)
        : now.getTime() - 30 * 24 * 60 * 60 * 1000;

      const earliestDate = new Date(earliestTime);
      const startDay = new Date(earliestDate.getFullYear(), earliestDate.getMonth(), earliestDate.getDate());
      const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      const diffDays = Math.min(
        Math.max(1, Math.round((endDay.getTime() - startDay.getTime()) / (24 * 60 * 60 * 1000))),
        180
      );

      for (let i = diffDays; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        if (i === 0 || !isDayClosed(d)) {
          workingDaysList.push(d);
        }
      }
    }

    const startOfPeriod = workingDaysList.length > 0
      ? new Date(workingDaysList[0].getFullYear(), workingDaysList[0].getMonth(), workingDaysList[0].getDate()).getTime()
      : startOfToday;

    const filtered = orders.filter((o) => {
      const orderTime = new Date(o.created_at).getTime();
      if (isNaN(orderTime)) return true;

      if (statsPeriod === 'today') {
        return orderTime >= startOfToday;
      }
      if (statsPeriod === '7days' || statsPeriod === '30days') {
        return orderTime >= startOfPeriod;
      }
      return true;
    });

    const validOrders = filtered.filter((o) => o.status !== 'cancelled');
    const totalRevenue = validOrders.reduce((acc, curr) => acc + (Number(curr.total) || 0), 0);
    const totalSubtotal = validOrders.reduce((acc, curr) => acc + (Number(curr.subtotal) || 0), 0);
    const totalDeliveryFees = validOrders.reduce((acc, curr) => acc + (Number(curr.delivery_fee ?? curr.deliveryFee ?? 0)), 0);
    const ordersCount = validOrders.length;
    const avgCheck = ordersCount > 0 ? Math.round((totalRevenue / ordersCount) * 100) / 100 : 0;

    // Статуси
    const deliveredCount = validOrders.filter((o) => o.status === 'delivered').length;
    const inProgressCount = validOrders.filter((o) => o.status === 'confirmed' || o.status === 'preparing' || o.status === 'in_delivery').length;
    const pendingCount = validOrders.filter((o) => o.status === 'pending').length;
    const cancelledCount = filtered.filter((o) => o.status === 'cancelled').length;

    // Доставка vs Самовивіз
    const deliveryCount = validOrders.filter((o) => (o.delivery_method || o.deliveryMethod) === 'delivery').length;
    const pickupCount = validOrders.filter((o) => (o.delivery_method || o.deliveryMethod) === 'pickup').length;
    const deliveryPercent = ordersCount > 0 ? Math.round((deliveryCount / ordersCount) * 100) : 0;
    const pickupPercent = ordersCount > 0 ? 100 - deliveryPercent : 0;

    // Способи оплати (2 активні способи: Безготівковий (BLIK / Термінал) та Готівка)
    const paymentStats = {
      blik: { count: 0, sum: 0, label: 'Безготівковий' },
      cash: { count: 0, sum: 0, label: 'Готівка' },
    };

    validOrders.forEach((o) => {
      const pm = (o.payment_method || o.paymentMethod || '').toLowerCase();
      const amount = Number(o.total) || 0;
      if (pm.includes('cash') || pm.includes('gotowka') || pm.includes('готівка')) {
        paymentStats.cash.count += 1;
        paymentStats.cash.sum += amount;
      } else {
        paymentStats.blik.count += 1;
        paymentStats.blik.sum += amount;
      }
    });

    // Топ-5 популярних страв
    const dishMap = new Map<string, { id: string; name: string; count: number; revenue: number; image?: string }>();

    validOrders.forEach((o) => {
      if (Array.isArray(o.items)) {
        o.items.forEach((item) => {
          if (!item?.product) return;
          const p = item.product;
          const id = String(p.id || 'unknown');
          let name = 'Страва';
          if (typeof p.name === 'object' && p.name) {
            name = (p.name as any).uk || (p.name as any).pl || 'Страва';
          } else if (typeof p.name === 'string') {
            name = p.name;
          }
          const price = Number(p.price || 0);
          const qty = Number(item.quantity || 1);

          const existing = dishMap.get(id);
          if (existing) {
            existing.count += qty;
            existing.revenue += price * qty;
          } else {
            dishMap.set(id, {
              id,
              name,
              count: qty,
              revenue: price * qty,
              image: p.image,
            });
          }
        });
      }
    });

    const topDishes = Array.from(dishMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const maxDishCount = topDishes.length > 0 ? Math.max(...topDishes.map((d) => d.count)) : 1;

    // Динаміка замовлень по робочих днях для стовпчастого графіка (без вихідних днів закладу)
    const daysMap = new Map<string, {
      label: string;
      dayName: string;
      fullDateLabel: string;
      dateStr: string;
      isToday: boolean;
      revenue: number;
      count: number;
    }>();

    workingDaysList.forEach((d) => {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
      const dayName = shortDayNamesUk[d.getDay()];
      const fullDateLabel = `${fullDayNamesUk[d.getDay()]}, ${label}`;
      const isToday = key === todayKey;
      daysMap.set(key, { label, dayName, fullDateLabel, dateStr: key, isToday, revenue: 0, count: 0 });
    });

    // Для графіка динаміки беремо всі некасовані замовлення за дні на графіку,
    // щоб у режимі "Сьогодні" відображався реальний контекст 7 днів!
    const chartOrders = orders.filter((o) => o.status !== 'cancelled');

    chartOrders.forEach((o) => {
      const d = new Date(o.created_at);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const item = daysMap.get(key);
      if (item) {
        item.revenue += Number(o.total) || 0;
        item.count += 1;
      }
    });

    const chartBars = Array.from(daysMap.values());
    const maxBarRevenue = chartBars.length > 0 ? Math.max(...chartBars.map((b) => b.revenue), 100) : 100;

    // Пікові години
    const hoursStats = {
      lunch: { label: '12:00 – 15:00', sub: 'Обідній час', count: 0, revenue: 0 },
      day: { label: '15:00 – 18:00', sub: 'Денний час', count: 0, revenue: 0 },
      evening: { label: '18:00 – 21:00', sub: 'Вечірній пік', count: 0, revenue: 0 },
      other: { label: 'Інший час', sub: 'До / після', count: 0, revenue: 0 },
    };

    validOrders.forEach((o) => {
      const d = new Date(o.created_at);
      if (isNaN(d.getTime())) return;
      const h = d.getHours();
      const amount = Number(o.total) || 0;
      if (h >= 12 && h < 15) {
        hoursStats.lunch.count += 1;
        hoursStats.lunch.revenue += amount;
      } else if (h >= 15 && h < 18) {
        hoursStats.day.count += 1;
        hoursStats.day.revenue += amount;
      } else if (h >= 18 && h <= 21) {
        hoursStats.evening.count += 1;
        hoursStats.evening.revenue += amount;
      } else {
        hoursStats.other.count += 1;
        hoursStats.other.revenue += amount;
      }
    });

    // Унікальні клієнти
    const uniquePhones = new Set(validOrders.map((o) => (o.phone || '').replace(/[^\d]/g, '').slice(-9)).filter(Boolean));

    return {
      totalRevenue,
      totalSubtotal,
      totalDeliveryFees,
      ordersCount,
      avgCheck,
      deliveredCount,
      inProgressCount,
      pendingCount,
      cancelledCount,
      deliveryCount,
      pickupCount,
      deliveryPercent,
      pickupPercent,
      paymentStats,
      topDishes,
      maxDishCount,
      chartBars,
      maxBarRevenue,
      hoursStats,
      uniqueClientsCount: uniquePhones.size,
    };
  }, [orders, statsPeriod]);

  // Точкове дозавантаження лише конкретних замовлень за ID (для мікро-чеку або неповного Realtime payload)
  const fetchOrdersByIds = async (ids: string[]) => {
    if (!isSupabaseConfigured || ids.length === 0) return;
    const cleanIds = Array.from(new Set(ids.filter((id) => id && id !== '__settings__')));
    if (cleanIds.length === 0) return;

    try {
      const localAcceptedMap = getLocalAcceptedMap();
      const { data, error } = await queryOrdersWithColumns((cols) =>
        supabase
          .from('orders')
          .select(cols)
          .in('id', cleanIds)
      );

      if (error || !data) return;

      const fetched = data
        .filter((d: any) => d.id !== '__settings__')
        .map((d: any) => mapOrderRow(d, localAcceptedMap));

      if (fetched.length === 0) return;

      const brandNewPending = fetched.filter(
        (o) => o.status === 'pending' && !knownOrderIdsRef.current.has(o.id)
      );

      fetched.forEach((o) => knownOrderIdsRef.current.add(o.id));

      setOrders((prev) => {
        const map = new Map<string, AdminOrder>();
        prev.forEach((o) => map.set(o.id, o));
        fetched.forEach((o) => map.set(o.id, o));
        const next = Array.from(map.values()).sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        ordersRef.current = next;
        if (typeof window !== 'undefined') {
          const hasAnyPending = next.some((item) => item.status === 'pending');
          window.dispatchEvent(new CustomEvent('admin-orders-updated', { detail: { hasPending: hasAnyPending } }));
        }
        return next;
      });

      if (brandNewPending.length > 0) {
        setOrderStatusFilter('pending');
        if (storeSettings.soundNotificationsEnabled) {
          playOrderSound();
        }
        const firstNew = brandNewPending[0];
        showPushNotification(firstNew.id, firstNew.customer_name, firstNew.total);
        setUnreadOrderCount((prev) => prev + brandNewPending.length);
      }
    } catch (err) {
      console.warn('Failed to fetch orders by IDs:', err);
    }
  };

  // Пряме оновлення одного замовлення в стейті з Realtime payload (із захистом від неповного TOAST payload та дублів звуку)
  const applyRealtimeOrderChange = (payload: any) => {
    const eventType = payload?.eventType as 'INSERT' | 'UPDATE' | 'DELETE' | undefined;
    const rawNew = payload?.new as any;
    const rawOld = payload?.old as any;
    const changedId = String(rawNew?.id || rawOld?.id || '');

    if (!changedId || changedId === '__settings__') return;

    if (eventType === 'DELETE') {
      setOrders((prev) => {
        const next = prev.filter((o) => o.id !== changedId);
        ordersRef.current = next;
        if (typeof window !== 'undefined') {
          const hasAnyPending = next.some((item) => item.status === 'pending');
          window.dispatchEvent(new CustomEvent('admin-orders-updated', { detail: { hasPending: hasAnyPending } }));
        }
        return next;
      });
      return;
    }

    if (!rawNew) return;

    const existing = ordersRef.current.find((o) => o.id === changedId);
    const mapped = mapOrderRow(rawNew, getLocalAcceptedMap());

    // Захист від PostgreSQL TOAST: при UPDATE/INSERT, якщо payload.new не містить items або address — зберігаємо існуючі
    const merged: AdminOrder = existing
      ? {
        ...existing,
        ...mapped,
        items: Array.isArray(rawNew.items) && rawNew.items.length > 0 ? mapped.items : existing.items,
        address: rawNew.address !== undefined && rawNew.address !== null ? mapped.address : existing.address,
        comment: rawNew.comment !== undefined ? mapped.comment : existing.comment,
        accepted_at: rawNew.accepted_at || existing.accepted_at || mapped.accepted_at,
        acceptedAt: rawNew.accepted_at || existing.acceptedAt || mapped.acceptedAt,
      }
      : mapped;

    const isBrandNew = eventType === 'INSERT' && !knownOrderIdsRef.current.has(changedId);
    knownOrderIdsRef.current.add(changedId);

    setOrders((prev) => {
      const existsIdx = prev.findIndex((o) => o.id === changedId);
      const next =
        existsIdx >= 0
          ? prev.map((o) => (o.id === changedId ? merged : o))
          : [merged, ...prev];
      next.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      ordersRef.current = next;
      if (typeof window !== 'undefined') {
        const hasAnyPending = next.some((item) => item.status === 'pending');
        window.dispatchEvent(new CustomEvent('admin-orders-updated', { detail: { hasPending: hasAnyPending } }));
      }
      return next;
    });

    if (isBrandNew && merged.status === 'pending') {
      setOrderStatusFilter('pending');
      if (storeSettings.soundNotificationsEnabled) {
        playOrderSound();
      }
      showPushNotification(merged.id, merged.customer_name || merged.name, merged.total);
      setUnreadOrderCount((prev) => prev + 1);
    }

    // Якщо при INSERT або новому UPDATE рядок прийшов без items (напр. TOAST), довантажуємо лише 1 цей рядок
    if (!existing && (!Array.isArray(rawNew.items) || rawNew.items.length === 0)) {
      fetchOrdersByIds([changedId]);
    }
  };

  // Легкий 60-секундний мікро-чек (select('id,status') ~1 КБ): качає повні дані ЛИШЕ якщо Realtime щось пропустив
  const runOrdersMicroCheck = async () => {
    if (!isSupabaseConfigured) return;

    // Раз на 5 хв виконуємо страховий повний рефетч активного 48-годинного вікна
    if (Date.now() - lastOrdersFetchAtRef.current >= ORDERS_FULL_SYNC_INTERVAL_MS) {
      await loadOrders(false, { syncSettings: false });
      return;
    }

    try {
      const cutoffMs = Date.now() - ORDERS_RECENT_WINDOW_HOURS * 60 * 60 * 1000;
      const cutoffIso = new Date(cutoffMs).toISOString();

      const [activeMicroRes, closedMicroRes] = await Promise.all([
        supabase
          .from('orders')
          .select('id,status')
          .neq('id', '__settings__')
          .in('status', ['pending', 'confirmed', 'preparing', 'in_delivery'])
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('orders')
          .select('id,status')
          .neq('id', '__settings__')
          .in('status', ['delivered', 'cancelled'])
          .gte('created_at', cutoffIso)
          .order('created_at', { ascending: false })
          .limit(ORDERS_PAGE_LIMIT),
      ]);

      if (activeMicroRes.error || closedMicroRes.error) return;

      const remoteRows = [...(activeMicroRes.data || []), ...(closedMicroRes.data || [])].filter(
        (r: any) => r.id && r.id !== '__settings__'
      );
      const localMap = new Map(ordersRef.current.map((o) => [o.id, o]));
      const remoteIds = new Set(remoteRows.map((r: any) => String(r.id)));
      const changedIds: string[] = [];

      for (const row of remoteRows) {
        const id = String(row.id);
        const localOrder = localMap.get(id);
        if (!localOrder || localOrder.status !== row.status) {
          changedIds.push(id);
        }
      }

      // Прибираємо з локального стейту видалені на іншому пристрої замовлення в межах 48 год
      const activeStatuses = new Set(['pending', 'confirmed', 'preparing', 'in_delivery']);
      const removedIds = ordersRef.current
        .filter((o) => {
          if (remoteIds.has(o.id)) return false;
          const t = new Date(o.created_at).getTime();
          return activeStatuses.has(o.status) || (!isNaN(t) && t >= cutoffMs);
        })
        .map((o) => o.id);

      if (removedIds.length > 0) {
        const removedSet = new Set(removedIds);
        setOrders((prev) => {
          const next = prev.filter((o) => !removedSet.has(o.id));
          ordersRef.current = next;
          return next;
        });
      }

      if (changedIds.length > 0) {
        await fetchOrdersByIds(changedIds);
      }
    } catch (err) {
      console.warn('Orders micro-check notice:', err);
    }
  };

  // Автозавантаження меню, замовлень та гібридна синхронізація (Realtime + 60с мікро-чек + 5 хв страховий рефетч)
  useEffect(() => {
    if (session) {
      loadMenu();
      loadOrders(true, { syncSettings: true });

      const channel = supabase
        .channel('admin_orders_channel')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders' },
          (payload) => {
            const changedRow = (payload.new || payload.old) as any;

            // Окрема обробка службового рядка '__settings__' без додавання в замовлення і звуку
            if (changedRow?.id === '__settings__') {
              const rawComment = (payload.new as any)?.comment;
              if (typeof rawComment === 'string' && rawComment.trim()) {
                try {
                  applySyncedStoreSettings(JSON.parse(rawComment));
                  return;
                } catch { }
              }
              syncAdminStoreSettings();
              return;
            }

            applyRealtimeOrderChange(payload);
          }
        )
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            hadRealtimeDisconnectRef.current = true;
          } else if (status === 'SUBSCRIBED' && hadRealtimeDisconnectRef.current) {
            hadRealtimeDisconnectRef.current = false;
            loadOrders(false, { syncSettings: true });
          }
        });

      // Раз на 60 сек — легкий мікро-чек (id, status ~1 КБ); раз на 5 хв — страховий повний рефетч (пауза при document.hidden)
      const interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) {
          return;
        }
        runOrdersMicroCheck();
      }, ORDERS_MICRO_CHECK_INTERVAL_MS);

      // Миттєве оновлення при поверненні на вкладку (не частіше ніж раз на 30 сек)
      const handleVisibilityChange = () => {
        if (typeof document !== 'undefined' && !document.hidden) {
          if (Date.now() - lastOrdersFetchAtRef.current >= ORDERS_VISIBILITY_COOLDOWN_MS) {
            loadOrders(false, { syncSettings: true });
          } else {
            runOrdersMicroCheck();
          }
        }
      };

      // Миттєве оновлення при відновленні інтернету / Wi-Fi після збою або сну
      const handleOnline = () => {
        loadOrders(false, { syncSettings: true });
      };

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', handleOnline);
      }

      return () => {
        supabase.removeChannel(channel);
        clearInterval(interval);
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', handleOnline);
        }
      };
    }
  }, [session]);

  // Ліниве завантаження бази клієнтів/гостей лише при відкритті вкладки "Статистика"
  useEffect(() => {
    if (session && activeTab === 'stats') {
      if (!hasSyncedGuestsRef.current) {
        hasSyncedGuestsRef.current = true;
        syncGuestsFromOrders().finally(() => {
          loadCustomerBaseCounts();
        });
      } else {
        loadCustomerBaseCounts();
      }
    }
  }, [session, activeTab]);

  // Ліниве підвантаження історії замовлень лише для обраного періоду на вкладці "Статистика"
  useEffect(() => {
    if (session && activeTab === 'stats') {
      loadOrdersForStatsPeriod(statsPeriod);
    }
  }, [session, activeTab, statsPeriod]);

  // Синхронізуємо прапорець активного редагування та виконуємо відкладене оновлення після закриття форм
  useEffect(() => {
    activeTabRef.current = activeTab;
    isMktEventExpandedRef.current = isMktEventExpanded;
    isMktCalendarExpandedRef.current = isMktCalendarExpanded;
    const isBusy =
      isModalOpen ||
      isAddCategoryModalOpen ||
      isReceiptModalOpen ||
      isSavingProduct ||
      isBackupBusy ||
      isMktEventExpanded ||
      isMktCalendarExpanded ||
      hasUnsavedMktEventChangesRef.current ||
      hasUnsavedMktCalendarChangesRef.current;
    isEditingBusyRef.current = isBusy;

    if (!isBusy && pendingVersionReloadRef.current && typeof window !== 'undefined') {
      pendingVersionReloadRef.current = false;
      window.location.reload();
    }
  }, [
    activeTab,
    isModalOpen,
    isAddCategoryModalOpen,
    isReceiptModalOpen,
    isSavingProduct,
    isBackupBusy,
    isMktEventExpanded,
    isMktCalendarExpanded,
  ]);

  // Перевірка версії збірки (/api/version) раз на 7 хв для автооновлення «вічних вкладок» після деплою
  useEffect(() => {
    if (!session || typeof window === 'undefined') return;
    if (process.env.NODE_ENV === 'development') return;

    const isInputFocused = () => {
      const tag = document.activeElement?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };

    const checkAppVersion = async () => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastVersionCheckAtRef.current < VERSION_CHECK_MIN_GAP_MS) return;
      lastVersionCheckAtRef.current = now;

      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const serverVersion = typeof data?.version === 'string' ? data.version.trim() : '';
        if (!serverVersion) return;

        if (!initialBuildVersionRef.current) {
          initialBuildVersionRef.current = serverVersion;
          return;
        }

        if (serverVersion !== initialBuildVersionRef.current) {
          if (isEditingBusyRef.current || isInputFocused()) {
            pendingVersionReloadRef.current = true;
          } else {
            window.location.reload();
          }
        }
      } catch {
        // Ігноруємо тимчасові мережеві помилки при перевірці версії
      }
    };

    const interval = setInterval(checkAppVersion, VERSION_CHECK_INTERVAL_MS);
    const handleVisibility = () => {
      if (!document.hidden) {
        checkAppVersion();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [session]);

  // Обробник входу із захистом від перебору пароля (brute-force) та перевіркою прав
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Date.now() < lockoutUntil) {
      const secs = Math.ceil((lockoutUntil - Date.now()) / 1000);
      setErrorMessage(`Забагато спроб входу. Спробуйте знову через ${secs} сек.`);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const cleanEmail = email.trim().toLowerCase();
      if (!isAllowedAdmin(cleanEmail)) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setLockoutUntil(Date.now() + 60000); // Блокування на 60 секунд
        }
        setErrorMessage('Невірний логін або пароль');
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: password,
      });

      if (error) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setLockoutUntil(Date.now() + 60000);
        }
        if (error.message?.includes('Failed to fetch')) {
          setErrorMessage('Помилка з\'єднання (Failed to fetch). Перевірте правильність налаштувань бази.');
        } else {
          setErrorMessage('Невірний логін або пароль');
        }
      } else if (data.session) {
        if (!isAllowedAdmin(data.session.user?.email)) {
          await supabase.auth.signOut();
          setErrorMessage('Доступ заборонено.');
          return;
        }
        setFailedAttempts(0);
        setSession(data.session);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Помилка з\'єднання з сервером');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Обробник виходу
  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      setSession(null);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('max-sushi-is-admin');
        window.dispatchEvent(new Event('admin-auth-changed'));
      }
    } catch (err) {
      console.warn('Logout error:', err);
    }
  };

  // Відкриття модалки для додавання нової страви
  const handleOpenAddModal = () => {
    setEditingProduct(null);
    setFormId(`dish-${Date.now()}`);
    // Автоматично пропонуємо наступний порядковий номер на касі
    const nextSku = Math.max(0, ...products.map((p) => Number(p.sku || (p as any).nutrition?.sku || 0)).filter((n) => !isNaN(n))) + 1;
    setFormSku(String(nextSku));
    // Враховуємо обраний зараз розділ меню або перший з наявних
    const defaultCat = selectedCategoryFilter !== 'all'
      ? selectedCategoryFilter
      : (categories[0]?.id || 'mini-maki');
    setFormCategoryId(defaultCat);
    setIsFormCategoryDropdownOpen(false);
    setActiveLangTab('pl');
    setFormNamePl('');
    setFormNameUk('');
    setFormDescPl('');
    setFormDescUk('');
    setFormPrice(25);
    setFormWeight(250);
    setFormPieces('8');
    setFormBadge('');
    setFormIngredientsPl('');
    setFormIngredientsUk('');
    setFormImage('');
    setFormImageFile(null);
    setFormImagePreview('');
    setFormZoom('');
    setFormDiscountPercent(0);
    setFormIsAvailable(true);
    setFormCanBeBaked(false);
    setFormCanBeTempura(false);
    setFormBakedPrice(1);
    setFormTempuraPrice(2);
    setFormAllergens([]);
    setIsModalOpen(true);
  };

  // Відкриття модалки для редагування існуючої страви
  const handleOpenEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormId(product.id);
    setFormSku(product.sku || (product as any).nutrition?.sku || '');
    setFormCategoryId(product.categoryId);
    setIsFormCategoryDropdownOpen(false);
    setActiveLangTab('pl');
    setFormNamePl(product.name.pl || '');
    setFormNameUk(product.name.uk || '');
    setFormDescPl(product.description.pl || '');
    setFormDescUk(product.description.uk || '');
    setFormPrice(product.price);
    setFormWeight(product.weight);
    setFormPieces(product.pieces ? String(product.pieces) : '');
    setFormBadge(product.badge || '');
    setFormDiscountPercent(product.discountPercent || (product.nutrition as any)?.discountPercent || 0);
    setFormIngredientsPl(product.ingredients.pl?.join(', ') || '');
    setFormIngredientsUk(product.ingredients.uk?.join(', ') || '');
    setFormImage(product.image || '');
    setFormImageFile(null);
    setFormImagePreview(product.image || '');
    const currentZoom = (product.nutrition as any)?.zoom;
    setFormZoom(currentZoom ? Number(currentZoom) : '');
    setFormIsAvailable(product.isAvailable);
    setFormCanBeBaked(Boolean(product.canBeBaked || (product.nutrition as any)?.canBeBaked));
    setFormCanBeTempura(Boolean(product.canBeTempura || (product.nutrition as any)?.canBeTempura));
    setFormBakedPrice(product.bakedPrice ?? (product.nutrition as any)?.bakedPrice ?? 1);
    setFormTempuraPrice(product.tempuraPrice ?? (product.nutrition as any)?.tempuraPrice ?? 2);
    setFormAllergens(product.allergens || (product.nutrition as any)?.allergens || DEFAULT_PRODUCT_ALLERGENS[product.id] || []);
    setIsModalOpen(true);
  };

  // Швидкий автопереклад з польської на українську
  const handleAutoTranslate = async () => {
    if (!formNamePl.trim() && !formIngredientsPl.trim()) {
      setErrorMessage('Спочатку заповніть назву або інгредієнти польською мовою.');
      return;
    }
    setIsTranslating(true);
    setErrorMessage('');
    try {
      const res = await autoTranslateDish({
        namePl: formNamePl,
        descPl: formDescPl,
        ingredientsPl: formIngredientsPl,
      });
      if (res.nameUk) setFormNameUk(res.nameUk);
      if (res.descUk) setFormDescUk(res.descUk);
      if (res.ingredientsUk) setFormIngredientsUk(res.ingredientsUk);
      setActiveLangTab('uk');
      showToast('Автопереклад виконано! Перевірте українську версію.');
    } catch (err: any) {
      setErrorMessage('Помилка під час автоперекладу.');
    } finally {
      setIsTranslating(false);
    }
  };

  // Створення нової категорії
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatNamePl.trim()) {
      setErrorMessage('Вкажіть назву категорії польською.');
      return;
    }
    setIsCreatingCategory(true);
    setErrorMessage('');
    try {
      const slug = newCatNamePl
        .toLowerCase()
        .trim()
        .replace(/ł/g, 'l')
        .replace(/ą/g, 'a')
        .replace(/ę/g, 'e')
        .replace(/ć/g, 'c')
        .replace(/ń/g, 'n')
        .replace(/ó/g, 'o')
        .replace(/ś/g, 's')
        .replace(/ź|ż/g, 'z')
        .replace(/[^a-z0-9]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || `cat-${Date.now()}`;

      const res = await createCategory({
        id: slug,
        name: {
          pl: newCatNamePl.trim(),
          uk: newCatNameUk.trim() || newCatNamePl.trim(),
        },
        icon: 'CircleDot',
        sort_order: categories.length,
      });

      if (!res.success || !res.data) throw new Error(res.error || 'Помилка збереження');

      setCategories((prev) => [...prev, res.data!]);
      setFormCategoryId(res.data.id);
      setSelectedCategoryFilter(res.data.id);
      setIsAddCategoryModalOpen(false);
      setNewCatNamePl('');
      setNewCatNameUk('');
      showToast(`Категорію "${res.data.name.pl}" успішно створено!`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Не вдалося створити категорію');
    } finally {
      setIsCreatingCategory(false);
    }
  };

  // Швидке перемикання доступності (наявність страви)
  const handleToggleAvailability = async (product: Product) => {
    const newStatus = !product.isAvailable;
    // Оптимістично оновлюємо UI
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, isAvailable: newStatus } : p))
    );

    const res = await updateProduct(product.id, { isAvailable: newStatus });
    if (!res.success) {
      // Відкат назад при помилці
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, isAvailable: !newStatus } : p))
      );
      setErrorMessage(`Помилка оновлення наявності: ${res.error}`);
    } else {
      showToast(newStatus ? 'Страву активовано в меню' : 'Страву знято з меню (стоп-лист)');
    }
  };

  // Видалення страви
  const handleDeleteProduct = async (product: Product) => {
    if (!confirm(`Точно видалити страву "${product.name.pl} / ${product.name.uk}"?`)) {
      return;
    }

    const res = await deleteProduct(product.id);
    if (res.success) {
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      showToast('Страву успішно видалено');
    } else {
      setErrorMessage(`Помилка видалення: ${res.error}`);
    }
  };

  // Пряме завантаження фотографії (клік через файл або Drag & Drop)
  const handleDirectFileUpload = async (file: File, productId: string) => {
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Будь ласка, перетягуйте лише файли зображень (JPG, PNG, WEBP).');
      return;
    }
    setUploadingImageId(productId);
    const uploadRes = await uploadProductImage(file, productId);

    if (uploadRes.success && uploadRes.url) {
      const updateRes = await updateProduct(productId, { image: uploadRes.url });
      if (updateRes.success) {
        setProducts((prev) =>
          prev.map((p) => (p.id === productId ? { ...p, image: uploadRes.url! } : p))
        );
        showToast('Фотографію страви успішно збережено!');
      } else {
        setErrorMessage(`Помилка збереження URL фото: ${updateRes.error}`);
      }
    } else {
      setErrorMessage(`Помилка завантаження фото в Supabase Storage: ${uploadRes.error}. Переконайтесь, що бакет "products" створено як Public!`);
    }

    setUploadingImageId(null);
  };

  // Швидке завантаження фото прямо зі списку карток
  const triggerQuickUpload = (productId: string) => {
    setQuickUploadProductId(productId);
    quickFileInputRef.current?.click();
  };

  const handleQuickFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const pId = quickUploadProductId;
    if (file && pId) {
      await handleDirectFileUpload(file, pId);
    }
    setQuickUploadProductId(null);
    e.target.value = '';
  };

  // Вибір фото всередині модального вікна
  const handleModalImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFormImageFile(file);
      const previewUrl = URL.createObjectURL(file);
      setFormImagePreview(previewUrl);
    }
  };

  // Збереження страви з модалки (створення або редагування)
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!formNamePl.trim()) {
      setActiveLangTab('pl');
      setErrorMessage('Вкажіть назву страви.');
      return;
    }

    setIsSavingProduct(true);

    try {
      let finalNameUk = formNameUk.trim();
      let finalDescUk = formDescUk.trim();
      let finalIngUk = formIngredientsUk.trim();
      let wasAutoTranslated = false;

      // Автоматичний автопереклад, якщо українську назву не ввели вручну
      if (!finalNameUk && formNamePl.trim()) {
        try {
          const trans = await autoTranslateDish({
            namePl: formNamePl.trim(),
            descPl: formDescPl.trim(),
            ingredientsPl: formIngredientsPl.trim(),
          });
          finalNameUk = trans.nameUk || formNamePl.trim();
          if (!finalDescUk && trans.descUk) finalDescUk = trans.descUk;
          if (!finalIngUk && trans.ingredientsUk) finalIngUk = trans.ingredientsUk;
          wasAutoTranslated = true;
        } catch (err) {
          console.warn('Auto translation fallback:', err);
          finalNameUk = formNamePl.trim();
          if (!finalDescUk) finalDescUk = formDescPl.trim();
          if (!finalIngUk) finalIngUk = formIngredientsPl.trim();
        }
      }

      let finalImageUrl = formImage;

      // Якщо обрано новий файл, спочатку вантажимо його в Storage
      if (formImageFile) {
        const uploadRes = await uploadProductImage(formImageFile, formId);
        if (uploadRes.success && uploadRes.url) {
          finalImageUrl = uploadRes.url;
        } else {
          throw new Error(`Помилка завантаження фото в Storage: ${uploadRes.error}`);
        }
      }

      const ingPlArray = formIngredientsPl
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const ingUkArray = finalIngUk
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

      const baseNutrition: any = { ...(editingProduct?.nutrition || { calories: 0, proteins: 0, fats: 0, carbs: 0 }) };
      if (formZoom) {
        baseNutrition.zoom = Number(formZoom);
      } else {
        delete baseNutrition.zoom;
      }
      if (formSku.trim()) {
        baseNutrition.sku = formSku.trim();
      } else {
        delete baseNutrition.sku;
      }
      if (formDiscountPercent > 0) {
        baseNutrition.discountPercent = formDiscountPercent;
      } else {
        delete baseNutrition.discountPercent;
      }
      baseNutrition.canBeBaked = formCanBeBaked;
      baseNutrition.canBeTempura = formCanBeTempura;
      baseNutrition.bakedPrice = formBakedPrice;
      baseNutrition.tempuraPrice = formTempuraPrice;
      baseNutrition.allergens = formAllergens;

      const productPayload: Product = {
        id: formId,
        sku: formSku.trim() || undefined,
        discountPercent: formDiscountPercent,
        categoryId: formCategoryId,
        name: { pl: formNamePl.trim(), uk: finalNameUk },
        description: { pl: formDescPl.trim(), uk: finalDescUk },
        price: Number(formPrice),
        weight: Number(formWeight),
        pieces: formPieces ? Number(formPieces) : undefined,
        badge: (formBadge as ProductBadgeType) || undefined,
        image: finalImageUrl,
        ingredients: { pl: ingPlArray, uk: ingUkArray },
        nutrition: baseNutrition,
        isAvailable: formIsAvailable,
        canBeBaked: formCanBeBaked,
        canBeTempura: formCanBeTempura,
        bakedPrice: formBakedPrice,
        tempuraPrice: formTempuraPrice,
        allergens: formAllergens,
      };

      if (editingProduct) {
        // Редагування
        const res = await updateProduct(editingProduct.id, productPayload);
        if (!res.success) throw new Error(res.error);

        setProducts((prev) =>
          prev.map((p) => (p.id === editingProduct.id ? productPayload : p))
        );
      } else {
        // Створення нової
        const res = await createProduct(productPayload);
        if (!res.success) throw new Error(res.error);

        setProducts((prev) => [productPayload, ...prev]);
      }

      setIsModalOpen(false);

      if (wasAutoTranslated) {
        showNotice('Увага: переклад на українську задіявся автоматично! Перевірте та відредагуйте в разі некоректності.');
      } else {
        showToast(editingProduct ? 'Дані страви оновлено!' : 'Нову страву успішно додано в меню!');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Не вдалося зберегти страву');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const showToast = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => {
      setSuccessMessage('');
    }, 4000);
  };

  const showNotice = (msg: string) => {
    setNoticeMessage(msg);
    setTimeout(() => {
      setNoticeMessage('');
    }, 8000);
  };

  // Швидка зміна масштабу фотографії страви прямо з картки списку
  const handleQuickZoomChange = async (product: Product, delta: number) => {
    const currentZoom = getProductZoom(product);
    const newZoom = Number(Math.max(0.8, Math.min(1.6, currentZoom + delta)).toFixed(2));

    const updatedNutrition = {
      ...(product.nutrition || { calories: 0, proteins: 0, fats: 0, carbs: 0 }),
      zoom: newZoom,
    };

    // Оптимістично оновлюємо локальний стейт
    setProducts((prev) =>
      prev.map((p) =>
        p.id === product.id ? { ...p, nutrition: updatedNutrition } : p
      )
    );

    try {
      await updateProduct(product.id, { nutrition: updatedNutrition });
      showToast(`Масштаб «${product.name.uk || product.name.pl}»: ${Math.round(newZoom * 100)}%`);
    } catch (err: any) {
      console.error('Quick zoom update failed', err);
    }
  };

  // Ефективний зум для форми редагування
  const effectiveModalZoom = formZoom
    ? Number(formZoom)
    : getProductZoom({ id: formId, categoryId: formCategoryId, nutrition: null });

  // Фільтрація страв для списку
  const filteredProducts = products.filter((p) => {
    return selectedCategoryFilter === 'all' || p.categoryId === selectedCategoryFilter;
  });

  // Активна категорія для мобільного випадаючого списку
  const activeCategoryObj = categories.find((c) => c.id === selectedCategoryFilter);
  const activeCount = selectedCategoryFilter === 'all'
    ? products.length
    : products.filter((p) => p.categoryId === selectedCategoryFilter).length;

  // Екран завантаження
  if (loading) {
    return (
      <div className="min-h-screen bg-[#07070a] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-[#e50914] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-zinc-400 font-semibold tracking-wider uppercase">Завантаження адмін-панелі...</p>
        </div>
      </div>
    );
  }

  // Якщо не авторизований — форма входу
  if (!session) {
    return (
      <div className="min-h-screen bg-[#07070a] flex items-center justify-center p-4 selection:bg-[#e50914] selection:text-white">
        <div
          style={{
            clipPath: 'polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px)',
          }}
          className="w-full max-w-md p-[1px] bg-gradient-to-b from-white/20 via-[#e50914]/40 to-white/10 shadow-2xl shadow-black/90"
        >
          <div
            style={{
              clipPath: 'polygon(15px 0, 100% 0, 100% calc(100% - 15px), calc(100% - 15px) 100%, 0 100%, 0 15px)',
            }}
            className="bg-[#0e0e14] p-6 sm:p-8 flex flex-col"
          >
            <div className="flex flex-col items-center text-center mb-6">
              <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#e50914] shadow-lg shadow-[#e50914]/40 mb-3 bg-black">
                <img
                  src={brandTheme.logo}
                  alt={brandTheme.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-wide uppercase">
                Maks Sushi Admin
              </h1>
              <p className="text-xs text-zinc-400 mt-1">
                Панель керування закладом та замовленнями
              </p>
            </div>

            {errorMessage && (
              <div className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg flex items-center gap-2.5 text-xs text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5">
                  Email адміністратора
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@example.com"
                    className="w-full bg-[#161622] border border-white/10 focus:border-[#e50914] rounded-lg pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5">
                  Пароль
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-[#161622] border border-white/10 focus:border-[#e50914] rounded-lg pl-9 pr-10 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                }}
                className="mt-2 w-full py-3 bg-[#e50914] hover:bg-[#f4222d] text-white text-xs sm:text-sm font-black uppercase tracking-wider transition-all duration-200 cursor-pointer shadow-lg shadow-[#e50914]/30 active:scale-98 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Перевірка входу...</span>
                  </>
                ) : (
                  <span>Увійти в панель</span>
                )}
              </button>
            </form>

            <div className="mt-6 pt-4 border-t border-white/10 text-center">
              <Link
                href="/pl"
                className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                <span>Повернутися на сайт Maks Sushi</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Розрахунок часу, що залишився до дедлайну приготування / доставки (хвилини)
  const getOrderRemainingMinutes = (order: AdminOrder) => {
    const scheduled = order.scheduled_time || order.scheduledTime;
    const isScheduled = (order.timing_type === 'scheduled' || order.timingType === 'scheduled') && Boolean(scheduled);
    const now = Date.now();

    if (isScheduled && scheduled) {
      const rawSchedDate = order.scheduled_date || order.scheduledDate;
      const timeMatch = scheduled.match(/(\d{1,2}):(\d{2})/);
      if (timeMatch) {
        const hours = parseInt(timeMatch[1], 10);
        const mins = parseInt(timeMatch[2], 10);

        if (isDateKey(rawSchedDate)) {
          const [y, m, d] = rawSchedDate.split('-').map(Number);
          const targetDate = new Date(y, m - 1, d, hours, mins, 0, 0);
          return Math.round((targetDate.getTime() - now) / 60000);
        }

        const isTomorrow =
          rawSchedDate === 'tomorrow' ||
          scheduled.toLowerCase().includes('завтра') ||
          scheduled.toLowerCase().includes('jutro') ||
          scheduled.toLowerCase().includes('tomorrow');
        const targetDate = new Date(order.created_at);
        if (isTomorrow) {
          targetDate.setDate(targetDate.getDate() + 1);
        }
        targetDate.setHours(hours, mins, 0, 0);
        return Math.round((targetDate.getTime() - now) / 60000);
      }
    }

    // Для ASAP: рахуємо від моменту натиску "Прийняти на кухню" (або від створення, якщо ще не прийнято)
    const baseTime = (order.accepted_at || order.acceptedAt)
      ? new Date(order.accepted_at || order.acceptedAt!).getTime()
      : new Date(order.created_at).getTime();

    const targetTime = baseTime + (prepWaitTimeMinutes || 40) * 60000;
    return Math.round((targetTime - now) / 60000);
  };

  // Функція рендерингу однієї картки замовлення
  const renderOrderCard = (order: AdminOrder, index = 0, isUrgent = false) => {
    const isNew = order.status === 'pending';
    const isKitchen = order.status === 'preparing' || order.status === 'confirmed';
    const isInDelivery = order.status === 'in_delivery';
    const isDelivered = order.status === 'delivered';
    const isPickup = order.delivery_method === 'pickup' || order.deliveryMethod === 'pickup';
    const isExpanded = expandedOrderIds.has(order.id);
    const isEven = index % 2 === 0;

    // Розрахунок залишку хвилин для кухні
    const remainingMins = isKitchen ? getOrderRemainingMinutes(order) : null;

    // Чергування відтінків (зебра) для максимального розрізнення сусідніх карток
    // Чітко контрастні стилі для парних і непарних карток:
    const cardBgClass = isNew
      ? isEven
        ? 'bg-[#150f16] border-rose-500/70 shadow-lg shadow-rose-950/40 ring-1 ring-rose-500/40'
        : 'bg-[#0f0c13] border-rose-500/40 shadow-md shadow-rose-950/20'
      : isKitchen
        ? isEven
          ? 'bg-[#181510] border-amber-500/50 shadow-lg shadow-amber-950/30'
          : 'bg-[#111118] border-amber-500/25 shadow-md shadow-black/40'
        : isEven
          ? 'bg-[#13131e] border-white/15'
          : 'bg-[#0c0c14] border-white/10';

    return (
      <div
        key={order.id}
        style={{
          clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
        }}
        className={cn(
          'p-4 sm:p-5 transition-all duration-300 relative border',
          cardBgClass
        )}
      >
        {/* Верхня плашка картки: Номер замовлення, статус, час, видалення */}
        <div className="flex flex-col gap-2 pb-3.5 border-b border-white/5">
          {/* Рядок 1: Номер замовлення, статус та плашка таймінгу (flex-col на мобільних для 100% захисту від накладання) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="text-base sm:text-lg font-black text-white tracking-wide">
                #{order.id}
              </span>

              {/* Статус замовлення: на кухні, у курʼєра та в доставлених статуси не показуються */}
              {!isKitchen && !isInDelivery && !isDelivered && orderStatusFilter !== 'in_progress' && orderStatusFilter !== 'in_delivery' && orderStatusFilter !== 'delivered' && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black border shrink-0',
                    order.status === 'pending' && 'bg-rose-500/15 text-rose-400 border-rose-500/40',
                    order.status === 'confirmed' && 'bg-blue-500/15 text-blue-400 border-blue-500/40',
                    order.status === 'preparing' && 'bg-amber-500/15 text-amber-400 border-amber-500/40',
                    order.status === 'in_delivery' && 'bg-purple-500/15 text-purple-400 border-purple-500/40',
                    order.status === 'delivered' && 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40',
                    order.status === 'cancelled' && 'bg-zinc-700/20 text-zinc-400 border-zinc-700/40'
                  )}
                >
                  <span
                    className={cn(
                      'w-1.5 h-1.5 rounded-full shrink-0',
                      order.status === 'pending' && 'bg-rose-500 animate-ping',
                      order.status === 'confirmed' && 'bg-blue-500',
                      order.status === 'preparing' && 'bg-amber-500 animate-pulse',
                      order.status === 'in_delivery' && 'bg-purple-500',
                      order.status === 'delivered' && 'bg-emerald-500',
                      order.status === 'cancelled' && 'bg-zinc-500'
                    )}
                  />
                  {order.status === 'pending' && 'Нове'}
                  {order.status === 'confirmed' && 'Підтверджено'}
                  {order.status === 'preparing' && 'Кухня (готується)'}
                  {order.status === 'in_delivery' && (isPickup ? 'Готово до видачі' : 'Курʼєр (в дорозі)')}
                  {order.status === 'delivered' && 'Виконано'}
                  {order.status === 'cancelled' && 'Скасовано'}
                </span>
              )}
            </div>

            {/* Бейдж бажаного часу / зворотній відлік для кухні */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {((order.timing_type === 'scheduled' || order.timingType === 'scheduled') && (order.scheduled_time || order.scheduledTime)) ? (
                <span
                  style={{
                    clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)',
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-500/25 border border-amber-500/60 text-amber-300 font-black text-xs shadow-xs"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
                  <span>НА ЧАС: {formatScheduledBadgeTime(order)}</span>
                </span>
              ) : (!isKitchen && !isInDelivery && !isDelivered && orderStatusFilter !== 'in_progress' && orderStatusFilter !== 'in_delivery' && orderStatusFilter !== 'delivered') ? (
                <span
                  style={{
                    clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)',
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-zinc-800/80 border border-white/10 text-zinc-300 font-bold text-[10px]"
                >
                  <span>Якнайшвидше</span>
                </span>
              ) : null}

              {/* Бейдж знижки на День народження */}
              {(order as any).isBirthday ? (
                <span
                  style={{
                    clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)',
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-500/20 border border-rose-500/50 text-rose-300 font-black text-[11px]"
                  title="День народження — перевірити документ!"
                >
                  <span>🎂 ДР (-10%) • ПЕРЕВІРИТИ ДОКУМЕНТ</span>
                </span>
              ) : null}

              {/* Бейдж знижки на 1-ше замовлення */}
              {(order as any).birthdayDiscount ? (
                <span className="text-rose-400 font-bold">
                  ДР: -{formatPrice((order as any).birthdayDiscount)}
                </span>
              ) : null}
              {(order.firstOrderDiscount || order.first_order_discount) ? (
                <span
                  style={{
                    clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)',
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[11px]"
                  title={`Знижка на 1-ше замовлення: -${order.firstOrderDiscount || order.first_order_discount} zł`}
                >
                  <Percent className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>1. Замовлення (-{order.firstOrderDiscount || order.first_order_discount} zł)</span>
                </span>
              ) : null}

              {/* Пульсуючий відлік для кухні: показується лише коли часу залишилось менше або дорівнює часу очікування */}
              {isKitchen && remainingMins !== null && remainingMins <= (prepWaitTimeMinutes || 40) && (
                <span
                  style={{
                    clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)',
                  }}
                  className={cn(
                    'inline-flex items-center gap-1 px-2.5 py-1 font-black text-xs tracking-wider border shadow-sm animate-pulse',
                    remainingMins <= 0
                      ? 'bg-rose-600 text-white border-rose-400'
                      : 'bg-rose-500/25 text-rose-300 border-rose-500/50'
                  )}
                >
                  <Timer className="w-3.5 h-3.5 text-rose-400" />
                  <span>
                    {remainingMins <= 0
                      ? `ПРОСТРОЧЕНО: ${Math.abs(remainingMins)} хв`
                      : `Залишилось: ~${remainingMins} хв`}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Рядок 2: Дата та час створення зліва, кнопки друку та видалення справа */}
          <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              {/* Дата створення замовлення (на кухні прихована на мобільних телефонах та планшетах) */}
              <span
                className={cn(
                  'items-center gap-1.5 font-mono whitespace-nowrap text-zinc-400',
                  (isKitchen || orderStatusFilter === 'in_progress')
                    ? 'hidden lg:inline-flex'
                    : 'inline-flex'
                )}
              >
                <Clock className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
                <span>{formatOrderTime(order.created_at)}</span>
              </span>

              {/* Час тому */}
              <span className="text-[11px] text-zinc-500 font-medium whitespace-nowrap">
                ({getTimeAgo(order.created_at)})
              </span>
            </div>

            {/* Кнопки дій: Друк чека та Видалення */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Кнопка швидкого друку чека для кухні */}
              <button
                type="button"
                onClick={() => handlePrintKitchenReceipt(order)}
                title="Роздрукувати чек замовлення"
                className="p-1.5 text-zinc-400 hover:text-amber-300 bg-white/5 hover:bg-white/10 rounded-lg transition-all cursor-pointer active:scale-95 border border-white/5"
              >
                <Printer className="w-4 h-4 text-amber-400/90 hover:text-amber-300" />
              </button>

              {/* Кнопка PDF чека та налаштування ширини */}
              <button
                type="button"
                onClick={() => {
                  setReceiptModalOrder(order);
                  setIsReceiptModalOpen(true);
                }}
                title="Відкрити PDF / Налаштувати ширину чека"
                className="p-1.5 text-zinc-400 hover:text-rose-400 bg-white/5 hover:bg-rose-500/10 rounded-lg transition-all cursor-pointer active:scale-95 border border-white/5"
              >
                <FileText className="w-4 h-4 text-rose-400/90 hover:text-rose-300" />
              </button>

              {/* Іконка видалення замовлення (доступна на всіх етапах) */}
              <button
                type="button"
                onClick={() => handleDeleteOrder(order.id)}
                title="Видалити замовлення"
                className="p-1.5 text-zinc-400 hover:text-rose-400 bg-white/5 hover:bg-rose-500/10 rounded-lg transition-all cursor-pointer active:scale-95 border border-white/5"
              >
                <Trash2 className="w-4 h-4 text-zinc-400 hover:text-rose-400" />
              </button>
            </div>
          </div>
        </div>

        {/* Основна інформація: Клієнт, Адреса, Оплата */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 py-3.5 text-xs border-b border-white/5">
          {/* Клієнт */}
          <div className="space-y-1 bg-[#14141e] p-3 rounded-xl border border-white/5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider font-bold block">
              Клієнт
            </span>
            <div className="flex items-center gap-1.5 font-bold text-white text-sm">
              <User className="w-3.5 h-3.5 text-[#e50914] shrink-0" />
              <span className="truncate">{order.customer_name || order.name || 'Клієнт'}</span>
            </div>
            <div className="flex items-center justify-between pt-0.5">
              <a
                href={`tel:${order.phone}`}
                className="font-mono text-zinc-300 hover:text-[#e50914] flex items-center gap-1 font-semibold transition-colors"
              >
                <Phone className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>{order.phone}</span>
              </a>
              <button
                type="button"
                onClick={() => handleCopyPhone(order.phone, order.id)}
                className="text-[10px] text-zinc-400 hover:text-white px-1.5 py-0.5 bg-white/5 hover:bg-white/10 rounded transition-all cursor-pointer"
              >
                {copiedPhoneId === order.id ? 'Скопійовано' : 'Копіювати'}
              </button>
            </div>
            <div className="pt-1 border-t border-white/5 flex items-center justify-between text-[11px]">
              <span className="text-zinc-400">🥢 Палички:</span>
              <span className={cn('font-bold', order.personsCount === 0 ? 'text-amber-300' : 'text-white')}>
                {order.personsCount === 0 ? 'Без паличок (0)' : `${order.personsCount ?? 1} компл.`}
              </span>
            </div>
          </div>

          {/* Доставка / Самовивіз */}
          <div className="space-y-1 bg-[#14141e] p-3 rounded-xl border border-white/5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider font-bold block">
              Спосіб отримання
            </span>
            {isPickup ? (
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-bold text-white text-sm">
                  <Store className="w-3.5 h-3.5 text-[#e50914] shrink-0" />
                  <span>Самовивіз</span>
                </div>
                <span className="inline-block text-[10px] bg-emerald-500/15 text-emerald-400 px-1.5 py-0.2 rounded font-black">
                  Знижка -{brandTheme.delivery.pickupDiscountPercent}% застосована
                </span>
              </div>
            ) : (
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-bold text-white text-sm">
                  <Truck className="w-3.5 h-3.5 text-[#e50914] shrink-0" />
                  <span>Доставка кур'єром</span>
                </div>
                <div className="text-zinc-300 flex items-start gap-1 font-medium leading-tight">
                  <MapPin className="w-3 h-3 text-[#e50914] shrink-0 mt-0.5" />
                  <span>
                    {order.address?.street
                      ? `${order.address.city && order.address.zone !== 'city' ? `${order.address.city}, ` : ''}вул. ${order.address.street} ${order.address.house || ''}`
                      : 'Адреса не вказана'}
                    {order.address?.apartment && `, кв. ${order.address.apartment}`}
                    {order.address?.floor && `, пов. ${order.address.floor}`}
                    {order.address?.entryCode && `, код ${order.address.entryCode}`}
                  </span>
                </div>
                {order.address?.zone && (
                  <div className="pt-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      {order.address.city || (order.address.zone === 'city' ? 'Свідниця' : 'За місто')}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Спосіб оплати */}
          <div className="space-y-1 bg-[#14141e] p-3 rounded-xl border border-white/5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider font-bold block">
              Оплата
            </span>
            <div className="flex items-center gap-1.5 font-bold text-white text-sm">
              {order.payment_method === 'cash' || order.paymentMethod === 'cash' ? (
                <>
                  <Banknote className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Готівка при отриманні</span>
                </>
              ) : (
                <>
                  <CreditCard className="w-3.5 h-3.5 text-[#e50914] shrink-0" />
                  <span>BLIK / Картка</span>
                </>
              )}
            </div>
            {(order.changeFrom || (order as any).change_from) && (
              <p className="text-[11px] text-amber-300 font-medium">
                Решта з купюри: <span className="font-bold">{order.changeFrom || (order as any).change_from}</span>
              </p>
            )}
          </div>
        </div>

        {/* Коментар клієнта (якщо є) */}
        {order.comment && (
          <div className="my-3 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200 flex items-start gap-2">
            <MessageSquare className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-amber-300 block text-[10px] uppercase tracking-wider">
                Коментар клієнта:
              </span>
              <span className="italic leading-relaxed">{order.comment}</span>
            </div>
          </div>
        )}

        {/* Склад замовлення: компактний режим зі згортанням/розгортанням */}
        <div className="py-2.5">
          <button
            type="button"
            onClick={() => toggleOrderExpand(order.id)}
            style={{
              clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
            }}
            className={cn(
              'w-full flex items-center justify-between gap-3 px-3 py-2 transition-all cursor-pointer border select-none group',
              isExpanded
                ? 'bg-[#181824] border-white/20 text-white shadow-xs'
                : 'bg-[#13131e] hover:bg-[#1a1a28] border-white/5 hover:border-white/15 text-zinc-300'
            )}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Package className={cn('w-3.5 h-3.5 shrink-0 transition-colors', isExpanded ? 'text-[#e50914]' : 'text-zinc-400 group-hover:text-white')} />
              <span className="text-xs font-bold text-white shrink-0">
                Склад ({order.items.reduce((acc, i) => acc + (i.quantity || 1), 0)} шт):
              </span>
              {!isExpanded && (
                <span className="text-xs text-zinc-400 truncate font-normal">
                  {order.items
                    .map((i) => {
                      const prod = i.product || {};
                      const title = typeof prod.name === 'object' ? prod.name.uk || prod.name.pl : prod.name;
                      return `${title || 'Страва'} ×${i.quantity || 1}`;
                    })
                    .join(', ')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-zinc-400 group-hover:text-white">
              <span className="hidden xs:inline text-[11px] text-zinc-500 font-semibold">
                {isExpanded ? 'Згорнути' : 'Розгорнути'}
              </span>
              <ChevronDown
                className={cn(
                  'w-3.5 h-3.5 text-[#e50914] transition-transform duration-200',
                  isExpanded ? 'rotate-180' : ''
                )}
              />
            </div>
          </button>

          {/* Розгорнутий детальний список страв */}
          {isExpanded && (
            <div className="mt-2 divide-y divide-white/5 bg-[#12121c] rounded-xl p-2.5 sm:p-3 border border-white/5 animate-in fade-in zoom-in-98 duration-150">
              {order.items.map((item, idx) => {
                const prod = item.product || {};
                const title =
                  typeof prod.name === 'object'
                    ? prod.name.uk || prod.name.pl || 'Страва'
                    : prod.name || 'Страва';
                const titlePl =
                  typeof prod.name === 'object' ? prod.name.pl : '';
                const rawBasePrice = Number(prod.price || 0);
                const discPct = Math.max(0, Number((prod as any).discountPercent ?? (prod as any).nutrition?.discountPercent ?? 0));
                const effectiveBase = discPct > 0 ? Math.round(rawBasePrice * (1 - discPct / 100)) : rawBasePrice;
                const extraOptsPrice =
                  (item.selectedOptions?.baked ? Number(prod.bakedPrice ?? (prod as any).nutrition?.bakedPrice ?? 1) : 0) +
                  (item.selectedOptions?.tempura ? Number(prod.tempuraPrice ?? (prod as any).nutrition?.tempuraPrice ?? 2) : 0);
                const price = effectiveBase + extraOptsPrice;
                const itemSku =
                  prod.sku ||
                  (prod as any).nutrition?.sku ||
                  products.find((p) => (prod.id && p.id === prod.id) || (typeof prod.name === 'object' && p.name.pl === prod.name.pl))?.sku ||
                  defaultProducts.find((p) => (prod.id && p.id === prod.id) || (typeof prod.name === 'object' && p.name.pl === prod.name.pl))?.sku;

                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between py-2 first:pt-0 last:pb-0 gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {prod.image ? (
                        <img
                          src={prod.image}
                          alt={title}
                          className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover bg-black/40 shrink-0 border border-white/10"
                        />
                      ) : (
                        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-white/5 flex items-center justify-center shrink-0 border border-white/10 text-zinc-500">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs sm:text-sm font-bold text-white truncate">{title}</p>
                          {item.isGift && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-red-500/25 text-[#ff4d58] border border-red-500/40">
                              ПОДАРУНОК
                            </span>
                          )}
                          {itemSku && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-400/20 text-amber-300 border border-amber-400/30">
                              #{itemSku}
                            </span>
                          )}
                        </div>
                        {(item.selectedOptions?.baked || item.selectedOptions?.tempura || item.selectedOptions?.sauce) && (
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            {item.selectedOptions?.sauce && (
                              <span className="px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                {getSauceChoiceLabel(item.selectedOptions.sauce, 'uk')}
                              </span>
                            )}
                            {item.selectedOptions?.baked && (
                              <span className="px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                Печена риба (+{item.product.bakedPrice ?? (item.product as any)?.nutrition?.bakedPrice ?? 1} zł)
                              </span>
                            )}
                            {item.selectedOptions?.tempura && (
                              <span className="px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-red-500/20 text-[#ff4d58] border border-red-500/30">
                                У темпурі (+{item.product.tempuraPrice ?? (item.product as any)?.nutrition?.tempuraPrice ?? 2} zł)
                              </span>
                            )}
                          </div>
                        )}
                        {titlePl && titlePl !== title && (
                          <p className="text-[10px] text-zinc-400 truncate italic mt-0.5">{titlePl}</p>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs sm:text-sm font-black text-white">
                        <span className="text-[#e50914] font-bold mr-1.5">×{item.quantity}</span>
                        {item.isGift ? (
                          <span className="text-emerald-400 font-bold">0 zł</span>
                        ) : (
                          <span>{formatPrice(price * (item.quantity || 1))}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        {item.isGift ? 'Gratis' : `${formatPrice(price)} / шт`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Фінансовий підсумок + Кнопки зміни статусів */}
        <div className="pt-3 border-t border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          {/* Суми */}
          <div className="flex items-baseline gap-3 text-xs flex-wrap">
            <span className="text-zinc-400">
              Страви: <strong className="text-white">{formatPrice(order.subtotal)}</strong>
            </span>
            {(order as any).birthdayDiscount ? (
              <span className="text-rose-400 font-bold">
                ДР: -{formatPrice((order as any).birthdayDiscount)}
              </span>
            ) : null}
            {(order.firstOrderDiscount || order.first_order_discount) ? (
              <span className="text-emerald-400 font-bold">
                Знижка: -{formatPrice(order.firstOrderDiscount || order.first_order_discount || 0)}
              </span>
            ) : null}
            {!isPickup && order.delivery_fee > 0 && (
              <span className="text-zinc-400">
                Доставка: <strong className="text-white">{formatPrice(order.delivery_fee)}</strong>
              </span>
            )}
            <div className="text-sm sm:text-base font-black text-white pl-2 border-l border-white/10">
              Разом: <span className="text-[#e50914]">{formatPrice(order.total)}</span>
            </div>
          </div>

          {/* Кнопки переходу між статусами (випадаючі списки прибрано — всі дії виконують прямі кнопки) */}
          <div className="w-full sm:w-auto flex flex-wrap items-center justify-center sm:justify-end gap-2">
            {/* 1. Нове замовлення: кнопка прийняти на кухню + скасувати */}
            {order.status === 'pending' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleUpdateOrderStatus(order.id, 'preparing')}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-amber-500/20 active:scale-95"
                >
                  <ChefHat className="w-3.5 h-3.5" />
                  <span>Прийняти на кухню</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Скасувати замовлення #${order.id}?`)) {
                      handleUpdateOrderStatus(order.id, 'cancelled');
                    }
                  }}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="px-3 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                  title="Скасувати нове замовлення"
                >
                  <Ban className="w-3.5 h-3.5 text-rose-500" />
                  <span>Скасувати</span>
                </button>
              </div>
            )}

            {/* 2. Кухня: кнопка друку та передати курʼєру або готово до видачі */}
            {(order.status === 'preparing' || order.status === 'confirmed') && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePrintKitchenReceipt(order)}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer border border-white/10 hover:border-white/25 active:scale-95 shadow-sm"
                  title="Роздрукувати чек для кухаря"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Друк</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setReceiptModalOrder(order);
                    setIsReceiptModalOpen(true);
                  }}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer border border-white/10 hover:border-white/25 active:scale-95 shadow-sm"
                  title="Відкрити PDF / Налаштувати ширину чека"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-400" />
                  <span>PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleUpdateOrderStatus(order.id, 'in_delivery')}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="px-3.5 py-2 bg-purple-500 hover:bg-purple-400 text-white font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-purple-500/20 active:scale-95"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>{isPickup ? 'Готово до видачі' : 'Передати курʼєру'}</span>
                </button>
              </div>
            )}

            {/* 3. Доставка: кнопка позначити виконаним */}
            {order.status === 'in_delivery' && (
              <button
                type="button"
                onClick={() => handleUpdateOrderStatus(order.id, 'delivered')}
                style={{
                  clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                }}
                className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Позначити виконаним</span>
              </button>
            )}

            {/* 4. Виконано: красива плашка завершеного замовлення */}
            {order.status === 'delivered' && (
              <span className="px-3 py-1.5 text-xs font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-md flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Виконано</span>
              </span>
            )}

            {/* 5. Скасовано: статус та можливість відновити */}
            {order.status === 'cancelled' && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-zinc-500 flex items-center gap-1 bg-zinc-900/80 px-2.5 py-1.5 border border-zinc-700/40 rounded">
                  <Ban className="w-3.5 h-3.5 text-zinc-500" />
                  Скасовано
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateOrderStatus(order.id, 'pending')}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="px-2.5 py-1.5 bg-blue-500/15 hover:bg-blue-500/25 text-blue-400 border border-blue-500/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all active:scale-95"
                  title="Відновити замовлення назад у 'Нові'"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Відновити</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Dashboard адмін-панелі
  return (
    <div className="min-h-screen bg-[#07070a] text-zinc-100 flex flex-col selection:bg-[#e50914] selection:text-white">
      {/* Прихований інпут для швидкого завантаження фото зі списку */}
      <input
        ref={quickFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleQuickFileChange}
      />

      {/* Хедер адмінки */}
      <header className="sticky top-0 z-40 bg-[#0d0d14]/95 backdrop-blur-xl border-b border-white/10 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-3 cursor-pointer group select-none"
            title="Головна панель керування"
          >
            <div className="w-9 h-9 rounded-full overflow-hidden border-2 border-[#e50914] bg-black shrink-0 transition-transform group-hover:scale-105 shadow-md shadow-[#e50914]/30">
              <img
                src={brandTheme.logo}
                alt={brandTheme.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-block text-sm font-black text-white tracking-wide uppercase group-hover:text-[#ff4d58] transition-colors">
                  Maks Sushi
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#e50914]/20 text-[#e50914] border border-[#e50914]/40">
                  Admin
                </span>
              </div>
            </div>
          </div>

          {/* Десктопні кнопки дій у шапці */}
          <div className="hidden sm:flex items-center gap-2 sm:gap-3">
            {/* Кнопка налаштувань (іконка шестерні) */}
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              title="Налаштування системи"
              className={cn(
                'p-2 rounded-lg border transition-all cursor-pointer flex items-center justify-center',
                activeTab === 'settings'
                  ? 'bg-[#e50914] text-white border-[#e50914] shadow-md shadow-[#e50914]/40'
                  : 'text-zinc-400 hover:text-white bg-[#151520] hover:bg-[#1e1e2d] border-white/10'
              )}
            >
              <Settings className="w-4 h-4" />
            </button>

            <Link
              href="/pl"
              title="Перейти на клієнтський сайт"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-white bg-[#151520] hover:bg-[#1e1e2d] border border-white/10 rounded-lg transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#e50914]" />
              <span className="hidden sm:inline">На сайт</span>
            </Link>
            <button
              onClick={handleLogout}
              title="Вийти з адмін-панелі"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-300 hover:text-white bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Вийти</span>
            </button>
          </div>

          {/* Мобільні кнопки дій у шапці */}
          <div className="flex sm:hidden items-center gap-1.5">
            <button
              ref={burgerButtonRef}
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              title={isMobileMenuOpen ? 'Закрити меню' : 'Меню керування'}
              className="p-2 rounded-lg bg-[#151520] hover:bg-[#1e1e2d] border border-white/10 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
            >
              {isMobileMenuOpen ? (
                <X className="w-5 h-5 text-white" />
              ) : (
                <Menu className="w-5 h-5 text-white" />
              )}
            </button>
          </div>
        </div>

        {/* Мобільне висувне бургер-меню (розділи та пункти, клік за межами закриває) */}
        {isMobileMenuOpen && (
          <>
            {/* Оверлей-підкладка на весь екран */}
            <div
              onClick={() => setIsMobileMenuOpen(false)}
              className="sm:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
              aria-hidden="true"
            />

            {/* Меню у вигляді розділів та пунктів */}
            <div
              ref={mobileMenuRef}
              className="sm:hidden fixed inset-x-0 top-16 z-50 bg-[#0e0e16] border-b border-white/15 shadow-2xl max-h-[calc(100vh-4rem)] overflow-y-auto animate-in slide-in-from-top-2 duration-150"
            >
              {/* РОЗДІЛ: НАВІГАЦІЯ */}
              <div className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-zinc-500 bg-white/[0.02] border-b border-white/5">
                Розділи адмін-панелі
              </div>

              <div className="divide-y divide-white/5">
                {/* 1. Головна панель (Дашборд) */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('dashboard');
                    setIsMobileMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer',
                    activeTab === 'dashboard'
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                      activeTab === 'dashboard' ? 'bg-[#e50914] text-white' : 'bg-white/5 text-zinc-400'
                    )}>
                      <LayoutDashboard className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider">Головна</span>
                  </div>
                  <ChevronRight className={cn('w-4 h-4', activeTab === 'dashboard' ? 'text-[#e50914]' : 'text-zinc-600')} />
                </button>

                {/* 2. Меню страв */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('menu');
                    setIsMobileMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer',
                    activeTab === 'menu'
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                      activeTab === 'menu' ? 'bg-[#e50914] text-white' : 'bg-white/5 text-zinc-400'
                    )}>
                      <UtensilsCrossed className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider">Меню страв</span>
                      <span className="text-[10px] text-zinc-500">({products.length})</span>
                    </div>
                  </div>
                  <ChevronRight className={cn('w-4 h-4', activeTab === 'menu' ? 'text-[#e50914]' : 'text-zinc-600')} />
                </button>

                {/* 3. Замовлення */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('orders');
                    setIsMobileMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer',
                    activeTab === 'orders'
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                      activeTab === 'orders' ? 'bg-[#e50914] text-white' : 'bg-white/5 text-zinc-400'
                    )}>
                      <ShoppingBag className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Замовлення</span>
                      {newOrdersCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#e50914] text-white text-[10px] font-black leading-none animate-pulse">
                          {newOrdersCount}
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronRight className={cn('w-4 h-4', activeTab === 'orders' ? 'text-[#e50914]' : 'text-zinc-600')} />
                </button>

                {/* 4. Маркетинг & Доставка */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('marketing');
                    setIsMobileMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer',
                    activeTab === 'marketing'
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                      activeTab === 'marketing' ? 'bg-[#e50914] text-white' : 'bg-rose-500/10 text-rose-400'
                    )}>
                      <Gift className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider">Маркетинг & Доставка</span>
                  </div>
                  <ChevronRight className={cn('w-4 h-4', activeTab === 'marketing' ? 'text-[#e50914]' : 'text-zinc-600')} />
                </button>

                {/* 5. Аналітика та статистика */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('stats');
                    setIsMobileMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer',
                    activeTab === 'stats'
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                      activeTab === 'stats' ? 'bg-[#e50914] text-white' : 'bg-amber-500/10 text-amber-400'
                    )}>
                      <BarChart3 className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider">Аналітика та статистика</span>
                  </div>
                  <ChevronRight className={cn('w-4 h-4', activeTab === 'stats' ? 'text-[#e50914]' : 'text-zinc-600')} />
                </button>

                {/* 6. Налаштування системи */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('settings');
                    setIsMobileMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer',
                    activeTab === 'settings'
                      ? 'bg-white/10 text-white'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                      activeTab === 'settings' ? 'bg-[#e50914] text-white' : 'bg-white/5 text-zinc-400'
                    )}>
                      <Settings className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider">Налаштування системи</span>
                  </div>
                  <ChevronRight className={cn('w-4 h-4', activeTab === 'settings' ? 'text-[#e50914]' : 'text-zinc-600')} />
                </button>
              </div>

              {/* РОЗДІЛ: ДІЇ ТА СИСТЕМА */}
              <div className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-zinc-500 bg-white/[0.02] border-t border-b border-white/5">
                Дії та профіль
              </div>

              <div className="divide-y divide-white/5">
                <Link
                  href="/pl"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="w-full flex items-center justify-between px-4 py-3 text-left text-zinc-300 hover:bg-white/5 hover:text-white transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider">Повернутися на сайт</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-600" />
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 text-left text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-400 flex items-center justify-center shrink-0">
                      <LogOut className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider">Вийти з адмін-панелі</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-rose-400/40" />
                </button>
              </div>
            </div>
          </>
        )}
      </header>

      {/* Стікі-навігація під хедером (на мобілці тільки 2 вкладки: Меню та Замовлення) */}
      {activeTab !== 'dashboard' && (
        <div className="sticky top-16 z-30 w-full bg-[#0d0d14]/95 backdrop-blur-xl border-b border-white/10 shadow-md">
          <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
            <div className="flex items-center gap-1 sm:gap-4 overflow-x-auto scrollbar-none w-full py-0.5">
              {/* Розділ МЕНЮ */}
              <button
                type="button"
                onClick={() => setActiveTab('menu')}
                className={cn(
                  'relative py-3 px-3 sm:px-4 text-xs sm:text-sm font-bold tracking-wider uppercase whitespace-nowrap transition-all duration-200 cursor-pointer select-none flex items-center justify-center gap-1.5 sm:gap-2 shrink-0',
                  activeTab === 'menu' ? 'text-white font-black' : 'text-zinc-400 hover:text-zinc-200'
                )}
              >
                <UtensilsCrossed className={cn('w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0', activeTab === 'menu' ? 'text-[#e50914]' : 'text-zinc-400')} />
                <span className="truncate">МЕНЮ <span className="opacity-75 text-[11px] sm:text-xs">({products.length})</span></span>
                {activeTab === 'menu' && (
                  <span className="absolute bottom-0 left-2 right-2 sm:left-2 sm:right-2 h-[2.5px] rounded-full bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_12px_#e50914]" />
                )}
              </button>

              {/* Розділ ЗАМОВЛЕННЯ */}
              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                className={cn(
                  'relative py-3 px-3 sm:px-4 text-xs sm:text-sm font-bold tracking-wider uppercase whitespace-nowrap transition-all duration-200 cursor-pointer select-none flex items-center justify-center gap-1.5 sm:gap-2 shrink-0',
                  activeTab === 'orders' ? 'text-white font-black' : 'text-zinc-400 hover:text-zinc-200'
                )}
              >
                <ShoppingBag className={cn('w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0', activeTab === 'orders' ? 'text-[#e50914]' : 'text-zinc-400')} />
                <span className="truncate">ЗАМОВЛЕННЯ</span>
                {newOrdersCount > 0 && (
                  <span
                    style={{
                      clipPath: 'polygon(3px 0, 100% 0, 100% calc(100% - 3px), calc(100% - 3px) 100%, 0 100%, 0 3px)',
                    }}
                    className="px-1.5 py-0.5 text-[9px] sm:text-[10px] bg-[#e50914] text-white font-black shadow-sm shadow-[#e50914]/40"
                  >
                    {newOrdersCount}
                  </span>
                )}
                {activeTab === 'orders' && (
                  <span className="absolute bottom-0 left-2 right-2 sm:left-2 sm:right-2 h-[2.5px] rounded-full bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_12px_#e50914]" />
                )}
              </button>

              {/* Розділ МАРКЕТИНГ & ДОСТАВКА */}
              <button
                type="button"
                onClick={() => setActiveTab('marketing')}
                className={cn(
                  'hidden sm:flex relative py-3 px-3 sm:px-4 text-xs sm:text-sm font-bold tracking-wider uppercase whitespace-nowrap transition-all duration-200 cursor-pointer select-none items-center justify-center gap-1.5 sm:gap-2 shrink-0',
                  activeTab === 'marketing' ? 'text-white font-black' : 'text-zinc-400 hover:text-zinc-200'
                )}
              >
                <Gift className={cn('w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0', activeTab === 'marketing' ? 'text-[#e50914]' : 'text-zinc-400')} />
                <span className="truncate">МАРКЕТИНГ & ДОСТАВКА</span>
                {activeTab === 'marketing' && (
                  <span className="absolute bottom-0 left-2 right-2 sm:left-2 sm:right-2 h-[2.5px] rounded-full bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_12px_#e50914]" />
                )}
              </button>

              {/* Розділ СТАТИСТИКА */}
              <button
                type="button"
                onClick={() => setActiveTab('stats')}
                className={cn(
                  'hidden sm:flex relative py-3 px-3 sm:px-4 text-xs sm:text-sm font-bold tracking-wider uppercase whitespace-nowrap transition-all duration-200 cursor-pointer select-none items-center justify-center gap-1.5 sm:gap-2 shrink-0',
                  activeTab === 'stats' ? 'text-white font-black' : 'text-zinc-400 hover:text-zinc-200'
                )}
              >
                <BarChart3 className={cn('w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0', activeTab === 'stats' ? 'text-[#e50914]' : 'text-zinc-400')} />
                <span className="truncate">СТАТИСТИКА</span>
                {activeTab === 'stats' && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_12px_#e50914]" />
                )}
              </button>

              {/* Розділ НАЛАШТУВАННЯ */}
              {activeTab === 'settings' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="relative py-3 px-3 sm:px-4 text-xs sm:text-sm font-black tracking-wider uppercase whitespace-nowrap text-white select-none flex items-center justify-center gap-1.5 sm:gap-2 shrink-0"
                >
                  <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#e50914] shrink-0" />
                  <span className="truncate">ОПЦІЇ</span>
                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_12px_#e50914]" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Спливаюче сповіщення про успіх */}
      {successMessage && (
        <div className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-5 duration-300 bg-emerald-500 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 font-bold text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Спливаюча плашка-підказка про автопереклад */}
      {noticeMessage && (
        <div className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-5 duration-300 bg-amber-500 text-zinc-950 p-4 rounded-xl shadow-2xl flex items-start gap-3 font-bold text-xs max-w-md border-2 border-amber-300">
          <Sparkles className="w-5 h-5 shrink-0 mt-0.5 text-zinc-950" />
          <div className="flex-1">
            <span className="block text-zinc-900 font-black uppercase text-[10px] tracking-wider mb-0.5">Підказка</span>
            <span className="leading-relaxed">{noticeMessage}</span>
          </div>
          <button onClick={() => setNoticeMessage('')} className="p-1 text-zinc-900 hover:text-black cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Повідомлення про помилку */}
      {errorMessage && (
        <div className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-5 duration-300 bg-red-600 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 font-bold text-xs max-w-md">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
          <button onClick={() => setErrorMessage('')} className="ml-auto p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Головна робоча зона */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 min-w-0 max-w-full">
        {/* 0. ПОЧАТКОВИЙ ЕКРАН: 4 КАРТКИ (МЕНЮ, ЗАМОВЛЕННЯ, МАРКЕТИНГ, СТАТИСТИКА) */}
        {activeTab === 'dashboard' && (
          <div className="space-y-4 sm:space-y-8 animate-in fade-in zoom-in-95 duration-200">
            <div className="text-center max-w-2xl mx-auto pt-1 sm:pt-4">
              <h1 className="text-xl sm:text-3xl font-black uppercase tracking-wider text-white">
                Панель керування
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 mt-1 sm:mt-2">
                Оберіть потрібний розділ для роботи з закладом
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-1 sm:pt-2">
              {/* 1. КАРТКА: МЕНЮ */}
              <div
                onClick={() => {
                  setActiveTab('menu');
                  setSelectedCategoryFilter('mini-maki');
                }}
                style={{
                  clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
                }}
                className="group relative p-[1px] bg-gradient-to-b from-white/20 via-white/5 to-[#e50914]/30 hover:to-[#e50914] cursor-pointer transition-all duration-300 hover:shadow-2xl hover:shadow-[#e50914]/25 hover:-translate-y-1 active:scale-98"
              >
                <div
                  style={{
                    clipPath: 'polygon(11px 0, 100% 0, 100% calc(100% - 11px), calc(100% - 11px) 100%, 0 100%, 0 11px)',
                  }}
                  className="bg-[#0f0f18] p-3.5 sm:p-6 lg:p-7 h-full flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between sm:block">
                    <div className="flex items-center gap-3 sm:block">
                      <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-[#e50914]/10 border border-[#e50914]/30 flex items-center justify-center text-[#e50914] group-hover:scale-110 group-hover:bg-[#e50914] group-hover:text-white transition-all duration-300 shadow-md shadow-[#e50914]/20 shrink-0 sm:mb-6">
                        <UtensilsCrossed className="w-5 h-5 sm:w-7 sm:h-7" />
                      </div>
                      <div>
                        <h2 className="text-base sm:text-xl lg:text-2xl font-black uppercase tracking-wider text-white group-hover:text-[#ff4d58] transition-colors">
                          МЕНЮ
                        </h2>
                        <p className="hidden sm:block text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
                          Керування стравами, категоріями, цінами, стоп-листом та завантаження фотографій.
                        </p>
                      </div>
                    </div>
                    <div className="sm:hidden flex items-center gap-1 text-xs font-bold text-zinc-400 group-hover:text-white transition-colors shrink-0">
                      <span className="text-[#e50914] text-base group-hover:translate-x-1 transition-transform">→</span>
                    </div>
                  </div>
                  <div className="hidden sm:flex pt-6 mt-6 border-t border-white/10 items-center justify-between text-xs font-black uppercase tracking-wider text-zinc-400 group-hover:text-white transition-colors">
                    <span>Перейти до меню</span>
                    <span className="text-base text-[#e50914] group-hover:translate-x-1.5 transition-transform">→</span>
                  </div>
                </div>
              </div>

              {/* 2. КАРТКА: ЗАМОВЛЕННЯ (пульсує червоним, якщо є нові замовлення) */}
              <div
                onClick={() => setActiveTab('orders')}
                style={{
                  clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
                }}
                className={cn(
                  'group relative p-[1px] cursor-pointer transition-all duration-300 hover:-translate-y-1 active:scale-98',
                  newOrdersCount > 0
                    ? 'bg-gradient-to-b from-[#ff3844] via-[#e50914] to-[#99060e] shadow-[0_0_35px_rgba(229,9,20,0.6)] animate-pulse'
                    : 'bg-gradient-to-b from-white/20 via-white/5 to-[#e50914]/30 hover:to-[#e50914] hover:shadow-2xl hover:shadow-[#e50914]/25'
                )}
              >
                <div
                  style={{
                    clipPath: 'polygon(11px 0, 100% 0, 100% calc(100% - 11px), calc(100% - 11px) 100%, 0 100%, 0 11px)',
                  }}
                  className={cn(
                    'p-3.5 sm:p-6 lg:p-7 h-full flex flex-col justify-between transition-colors duration-300',
                    newOrdersCount > 0
                      ? 'bg-gradient-to-br from-[#2b080b] via-[#1a0608] to-[#110406]'
                      : 'bg-[#0f0f18]'
                  )}
                >
                  <div className="flex items-center justify-between sm:block">
                    <div className="flex items-center gap-3 sm:block">
                      <div
                        className={cn(
                          'w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all duration-300 shrink-0 sm:mb-6',
                          newOrdersCount > 0
                            ? 'bg-[#e50914] text-white shadow-lg shadow-[#e50914]/60 scale-105'
                            : 'bg-[#e50914]/10 border border-[#e50914]/30 text-[#e50914] group-hover:scale-110 group-hover:bg-[#e50914] group-hover:text-white shadow-md shadow-[#e50914]/20'
                        )}
                      >
                        <ShoppingBag className="w-5 h-5 sm:w-7 sm:h-7" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2
                            className={cn(
                              'text-base sm:text-xl lg:text-2xl font-black uppercase tracking-wider transition-colors',
                              newOrdersCount > 0 ? 'text-[#ff4d58]' : 'text-white group-hover:text-[#ff4d58]'
                            )}
                          >
                            ЗАМОВЛЕННЯ
                          </h2>
                          {newOrdersCount > 0 && (
                            <span
                              style={{
                                clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)',
                              }}
                              className="px-2 py-0.5 text-[10px] sm:text-xs bg-[#e50914] text-white font-black tracking-wider shadow-md shadow-[#e50914]/40"
                            >
                              +{newOrdersCount}
                            </span>
                          )}
                        </div>
                        <p className={cn(
                          'hidden sm:block text-xs sm:text-sm mt-2 leading-relaxed',
                          newOrdersCount > 0 ? 'text-zinc-300' : 'text-zinc-400'
                        )}>
                          {newOrdersCount > 0
                            ? `У вас ${newOrdersCount} нових замовлень! Натисніть, щоб відкрити.`
                            : "Потік онлайн-замовлень, кухня, кур'єрська доставка та чеки."}
                        </p>
                      </div>
                    </div>
                    <div className="sm:hidden flex items-center gap-1 text-xs font-bold text-zinc-400 group-hover:text-white transition-colors shrink-0">
                      <span className="text-[#e50914] text-base group-hover:translate-x-1 transition-transform">→</span>
                    </div>
                  </div>
                  <div className="hidden sm:flex pt-6 mt-6 border-t border-white/10 items-center justify-between text-xs font-black uppercase tracking-wider text-zinc-400 group-hover:text-white transition-colors">
                    <span className={cn(newOrdersCount > 0 ? 'text-[#ff4d58] font-black' : '')}>
                      {newOrdersCount > 0 ? `Нові замовлення (${newOrdersCount})` : 'Перейти до замовлень'}
                    </span>
                    <span className="text-base text-[#e50914] group-hover:translate-x-1.5 transition-transform">→</span>
                  </div>
                </div>
              </div>

              {/* 3. КАРТКА: МАРКЕТИНГ & ДОСТАВКА */}
              <div
                onClick={() => setActiveTab('marketing')}
                style={{
                  clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
                }}
                className="group relative p-[1px] bg-gradient-to-b from-white/20 via-white/5 to-[#e50914]/30 hover:to-[#e50914] cursor-pointer transition-all duration-300 hover:shadow-2xl hover:shadow-[#e50914]/25 hover:-translate-y-1 active:scale-98"
              >
                <div
                  style={{
                    clipPath: 'polygon(11px 0, 100% 0, 100% calc(100% - 11px), calc(100% - 11px) 100%, 0 100%, 0 11px)',
                  }}
                  className="bg-[#0f0f18] p-3.5 sm:p-6 lg:p-7 h-full flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between sm:block">
                    <div className="flex items-center gap-3 sm:block">
                      <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-[#e50914]/10 border border-[#e50914]/30 flex items-center justify-center text-[#e50914] group-hover:scale-110 group-hover:bg-[#e50914] group-hover:text-white transition-all duration-300 shadow-md shadow-[#e50914]/20 shrink-0 sm:mb-6">
                        <Gift className="w-5 h-5 sm:w-7 sm:h-7" />
                      </div>
                      <div>
                        <h2 className="text-base sm:text-xl lg:text-2xl font-black uppercase tracking-wider text-white group-hover:text-[#ff4d58] transition-colors">
                          МАРКЕТИНГ
                        </h2>
                        <p className="hidden sm:block text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
                          Тарифи доставки, безкоштовний поріг, рол у подарунок та сповіщення.
                        </p>
                      </div>
                    </div>
                    <div className="sm:hidden flex items-center gap-1 text-xs font-bold text-zinc-400 group-hover:text-white transition-colors shrink-0">
                      <span className="text-[#e50914] text-base group-hover:translate-x-1 transition-transform">→</span>
                    </div>
                  </div>
                  <div className="hidden sm:flex pt-6 mt-6 border-t border-white/10 items-center justify-between text-xs font-black uppercase tracking-wider text-zinc-400 group-hover:text-white transition-colors">
                    <span>Керувати тарифами</span>
                    <span className="text-base text-[#e50914] group-hover:translate-x-1.5 transition-transform">→</span>
                  </div>
                </div>
              </div>

              {/* 4. КАРТКА: СТАТИСТИКА */}
              <div
                onClick={() => setActiveTab('stats')}
                style={{
                  clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
                }}
                className="group relative p-[1px] bg-gradient-to-b from-white/20 via-white/5 to-[#e50914]/30 hover:to-[#e50914] cursor-pointer transition-all duration-300 hover:shadow-2xl hover:shadow-[#e50914]/25 hover:-translate-y-1 active:scale-98"
              >
                <div
                  style={{
                    clipPath: 'polygon(11px 0, 100% 0, 100% calc(100% - 11px), calc(100% - 11px) 100%, 0 100%, 0 11px)',
                  }}
                  className="bg-[#0f0f18] p-3.5 sm:p-6 lg:p-7 h-full flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between sm:block">
                    <div className="flex items-center gap-3 sm:block">
                      <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-[#e50914]/10 border border-[#e50914]/30 flex items-center justify-center text-[#e50914] group-hover:scale-110 group-hover:bg-[#e50914] group-hover:text-white transition-all duration-300 shadow-md shadow-[#e50914]/20 shrink-0 sm:mb-6">
                        <BarChart3 className="w-5 h-5 sm:w-7 sm:h-7" />
                      </div>
                      <div>
                        <h2 className="text-base sm:text-xl lg:text-2xl font-black uppercase tracking-wider text-white group-hover:text-[#ff4d58] transition-colors">
                          СТАТИСТИКА
                        </h2>
                        <p className="hidden sm:block text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
                          Аналітика продажів, виручка закладу, середній чек та найпопулярніші страви.
                        </p>
                      </div>
                    </div>
                    <div className="sm:hidden flex items-center gap-1 text-xs font-bold text-zinc-400 group-hover:text-white transition-colors shrink-0">
                      <span className="text-[#e50914] text-base group-hover:translate-x-1 transition-transform">→</span>
                    </div>
                  </div>
                  <div className="hidden sm:flex pt-6 mt-6 border-t border-white/10 items-center justify-between text-xs font-black uppercase tracking-wider text-zinc-400 group-hover:text-white transition-colors">
                    <span>Перейти до аналітики</span>
                    <span className="text-base text-[#e50914] group-hover:translate-x-1.5 transition-transform">→</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 1. РОЗДІЛ: МЕНЮ ТА СТРАВИ */}
        {activeTab === 'menu' && (
          <div className="space-y-6">
            {/* СТІКІ-ПАНЕЛЬ КАТЕГОРІЙ: на мобілці фірмова кнопка меню з випадаючим списком, на десктопі центровані кнопки з підкресленням */}
            <div className="sticky top-28 sm:top-29 z-20 bg-[#0d0d14]/95 backdrop-blur-xl border border-white/10 rounded-2xl p-2.5 sm:p-3.5 shadow-xl shadow-black/60">
              {/* Мобільний вигляд (sm:hidden): компактна кнопка меню з сайту з випадаючим списком категорій */}
              <div className="relative sm:hidden flex items-center justify-between w-full">
                <button
                  type="button"
                  onClick={() => setIsCategoryDropdownOpen((prev) => !prev)}
                  style={{
                    clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                  }}
                  className={cn(
                    'relative z-30 flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-black transition-all duration-200 cursor-pointer select-none active:scale-95 shadow-md',
                    isCategoryDropdownOpen
                      ? 'bg-[#181822] text-white border border-white/20'
                      : 'bg-[#e50914] text-white shadow-lg shadow-[#e50914]/40 hover:bg-[#f4222d]'
                  )}
                >
                  <LayoutGrid className={cn('w-4 h-4 transition-transform duration-200', isCategoryDropdownOpen ? 'rotate-90 text-[#e50914]' : 'text-white')} />
                  <span className="tracking-wide">Категорії</span>
                  <ChevronDown className={cn('w-3.5 h-3.5 text-white/80 transition-transform duration-200', isCategoryDropdownOpen ? 'rotate-180' : '')} />
                </button>

                {/* Назва поточної активної категорії поряд */}
                <button
                  type="button"
                  onClick={() => setIsCategoryDropdownOpen((prev) => !prev)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white cursor-pointer select-none truncate max-w-[200px]"
                >
                  <span className="text-[#e50914] font-black">•</span>
                  <span className="truncate">{activeCategoryObj ? (activeCategoryObj.name.uk || activeCategoryObj.name.pl) : 'Всі страви'}</span>
                  <span className="text-[10px] text-zinc-400 font-mono">({activeCount})</span>
                </button>

                {/* Прозорий бекдроп для закриття списку */}
                {isCategoryDropdownOpen && (
                  <div
                    className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs"
                    onClick={() => setIsCategoryDropdownOpen(false)}
                  />
                )}

                {/* Випадаючий акуратний самурайський список категорій */}
                {isCategoryDropdownOpen && (
                  <div
                    style={{
                      clipPath: 'polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px)',
                    }}
                    className="absolute left-0 top-full mt-2 w-72 max-h-[65vh] p-[1px] bg-white/20 shadow-2xl shadow-black/90 z-50 animate-in fade-in zoom-in-95 duration-150"
                  >
                    <div
                      style={{
                        clipPath: 'polygon(15px 0, 100% 0, 100% calc(100% - 15px), calc(100% - 15px) 100%, 0 100%, 0 15px)',
                      }}
                      className="w-full h-full max-h-[65vh] overflow-y-auto bg-[#0d0d12] backdrop-blur-2xl p-2.5 flex flex-col no-scrollbar"
                    >
                      <div className="px-3 py-2 border-b border-white/10 mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                          Оберіть категорію
                        </span>
                        <span className="text-[10px] font-bold text-zinc-400 bg-white/5 px-2 py-0.5 rounded-full">
                          {categories.length} розділів
                        </span>
                      </div>

                      <div className="flex flex-col gap-1">
                        {categories.map((cat) => {
                          const isActive = selectedCategoryFilter === cat.id;
                          const count = products.filter((p) => p.categoryId === cat.id).length;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => {
                                setSelectedCategoryFilter(cat.id);
                                setIsCategoryDropdownOpen(false);
                              }}
                              style={{
                                clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                              }}
                              className={cn(
                                'w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-all cursor-pointer group select-none',
                                isActive
                                  ? 'bg-gradient-to-r from-[#e50914]/25 to-[#e50914]/10 border-l-2 border-[#e50914] text-white font-black shadow-sm'
                                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
                              )}
                            >
                              <span className={cn('truncate text-xs font-bold', isActive ? 'text-white font-black' : 'text-zinc-300')}>
                                {cat.name.uk || cat.name.pl}
                              </span>
                              <span className="flex-1 border-b border-dotted border-white/15 min-w-4" />
                              <span className={cn('text-xs font-bold tracking-tight shrink-0', isActive ? 'text-red-300 font-black' : 'text-zinc-400')}>
                                {count} поз.
                              </span>
                            </button>
                          );
                        })}

                        {/* Всі страви в кінець випадаючого списку */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategoryFilter('all');
                            setIsCategoryDropdownOpen(false);
                          }}
                          style={{
                            clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                          }}
                          className={cn(
                            'w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-all cursor-pointer group select-none mt-1 pt-2 border-t border-white/10',
                            selectedCategoryFilter === 'all'
                              ? 'bg-gradient-to-r from-[#e50914]/25 to-[#e50914]/10 border-l-2 border-[#e50914] text-white font-black shadow-sm'
                              : 'text-zinc-300 hover:text-white hover:bg-white/10'
                          )}
                        >
                          <span className={cn('truncate text-xs font-bold', selectedCategoryFilter === 'all' ? 'text-white font-black' : 'text-zinc-300')}>
                            Всі страви
                          </span>
                          <span className="flex-1 border-b border-dotted border-white/15 min-w-4" />
                          <span className={cn('text-xs font-bold tracking-tight shrink-0', selectedCategoryFilter === 'all' ? 'text-red-300 font-black' : 'text-zinc-400')}>
                            {products.length} поз.
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Десктопний вигляд (hidden sm:flex): центровані кнопки з підкресленням */}
              <div className="hidden sm:flex flex-wrap items-center justify-center gap-x-2 sm:gap-x-3.5 gap-y-1.5 sm:gap-y-2">
                {/* 1. Спочатку всі категорії меню */}
                {categories.map((cat) => {
                  const count = products.filter((p) => p.categoryId === cat.id).length;
                  const isActive = selectedCategoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryFilter(cat.id)}
                      className={cn(
                        'relative px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold tracking-wider uppercase whitespace-nowrap transition-all duration-200 cursor-pointer select-none flex items-center justify-center gap-1.5',
                        isActive
                          ? 'text-white font-black scale-105'
                          : 'text-zinc-400 hover:text-white'
                      )}
                    >
                      <span>{cat.name.uk || cat.name.pl}</span>
                      <span
                        className={cn(
                          'text-[10px] px-1.5 py-0.2 rounded-full font-bold',
                          isActive
                            ? 'bg-[#e50914]/25 text-[#ff4d58] border border-[#e50914]/40'
                            : 'bg-white/5 text-zinc-500'
                        )}
                      >
                        {count}
                      </span>
                      {isActive && (
                        <span className="absolute bottom-0 left-1 right-1 sm:left-2 sm:right-2 h-[2px] rounded-full bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_10px_#e50914]" />
                      )}
                    </button>
                  );
                })}

                {/* 2. «Всі страви» в самий кінець */}
                <button
                  type="button"
                  onClick={() => setSelectedCategoryFilter('all')}
                  className={cn(
                    'relative px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold tracking-wider uppercase whitespace-nowrap transition-all duration-200 cursor-pointer select-none flex items-center justify-center gap-1.5',
                    selectedCategoryFilter === 'all'
                      ? 'text-white font-black scale-105'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  <span>Всі страви</span>
                  <span
                    className={cn(
                      'text-[10px] px-1.5 py-0.2 rounded-full font-bold',
                      selectedCategoryFilter === 'all'
                        ? 'bg-[#e50914]/25 text-[#ff4d58] border border-[#e50914]/40'
                        : 'bg-white/5 text-zinc-500'
                    )}
                  >
                    {products.length}
                  </span>
                  {selectedCategoryFilter === 'all' && (
                    <span className="absolute bottom-0 left-1 right-1 sm:left-2 sm:right-2 h-[2px] rounded-full bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_10px_#e50914]" />
                  )}
                </button>
              </div>
            </div>

            {/* Статус порожнього меню з підказкою */}
            {products.length === 0 && !isLoadingMenu && (
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-10 text-center">
                <UtensilsCrossed className="w-12 h-12 text-[#e50914] mx-auto mb-3" />
                <h3 className="text-base font-bold text-white mb-2">У базі Supabase ще немає завантажених страв</h3>
                <p className="text-xs text-zinc-400 max-w-md mx-auto mb-6">
                  Виконай SQL-скрипт <code className="text-amber-400 bg-white/5 px-2 py-1 rounded">supabase_seed_menu.sql</code> в SQL Editor кабінету Supabase, або натисни кнопку вище «Додати страву».
                </p>
              </div>
            )}

            {/* Список страв: сітка з центруванням останнього неповного рядка */}
            <div className="flex flex-wrap justify-center gap-4">
              {filteredProducts.map((product) => {
                const categoryObj = categories.find((c) => c.id === product.categoryId);
                const isUploadingThis = uploadingImageId === product.id;
                const isDragOverThis = dragOverProductId === product.id;

                return (
                  <div
                    key={product.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (dragOverProductId !== product.id) {
                        setDragOverProductId(product.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                      setDragOverProductId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverProductId(null);
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        handleDirectFileUpload(file, product.id);
                      }
                    }}
                    onClick={() => handleOpenEditModal(product)}
                    className={cn(
                      'w-full md:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)] shrink-0',
                      'relative bg-[#0f0f17] border rounded-2xl p-4 flex flex-col justify-between transition-all duration-200 group cursor-pointer hover:border-white/30 hover:shadow-xl',
                      isDragOverThis
                        ? 'border-[#e50914] bg-[#e50914]/15 ring-2 ring-[#e50914] shadow-2xl shadow-[#e50914]/30 scale-[1.02]'
                        : product.isAvailable
                          ? 'border-white/10 hover:border-[#e50914]/40'
                          : 'border-red-500/20 opacity-75 bg-[#0a0a0f]'
                    )}
                  >
                    {/* Анімований оверлей при перетягуванні файлу прямо на цю страву */}
                    {isDragOverThis && (
                      <div className="absolute inset-0 bg-black/90 backdrop-blur-xs rounded-2xl z-30 flex flex-col items-center justify-center p-4 border-2 border-dashed border-[#e50914] animate-in fade-in duration-150 pointer-events-none">
                        <Upload className="w-9 h-9 text-[#e50914] animate-bounce mb-2" />
                        <span className="text-xs font-black uppercase text-white tracking-wider text-center">
                          Відпустіть фото для «{product.name.uk || product.name.pl}»
                        </span>
                        <span className="text-[10px] text-zinc-400 mt-1">
                          Файл завантажиться та оновиться в Supabase
                        </span>
                      </div>
                    )}
                    <div>
                      {/* Верхня плашка: фото, назви, категорія та статус */}
                      <div className="flex gap-3.5 mb-3">
                        {/* Прев'ю фотографії з можливістю завантаження в 1 клік */}
                        <div className="flex flex-col items-center shrink-0">
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerQuickUpload(product.id);
                            }}
                            title="Клікніть, щоб завантажити або замінити фотографію цієї страви"
                            className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-xl overflow-hidden bg-[radial-gradient(circle_at_center,_rgba(255,255,255,0.08)_0%,_#07070b_70%)] border border-white/10 group-hover:border-[#e50914]/50 cursor-pointer flex items-center justify-center transition-colors shadow-md"
                          >
                            {product.image ? (
                              <div
                                className="w-full h-full flex items-center justify-center transition-transform duration-200"
                                style={{ transform: `scale(${getProductZoom(product)})` }}
                              >
                                <img
                                  src={product.image}
                                  alt={product.name.pl}
                                  className="w-full h-full object-contain p-1"
                                />
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center p-2 text-center text-zinc-500 hover:text-white">
                                <ImageIcon className="w-5 h-5 mb-1 text-zinc-600" />
                                <span className="text-[9px] font-bold uppercase leading-none">Додати фото</span>
                              </div>
                            )}

                            {/* Індикатор завантаження */}
                            {isUploadingThis && (
                              <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
                                <div className="w-5 h-5 border-2 border-[#e50914] border-t-transparent rounded-full animate-spin" />
                              </div>
                            )}

                            {/* Бейдж заміни фото при наведенні */}
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[10px] font-bold text-white uppercase">
                              <Upload className="w-4 h-4 text-white" />
                            </div>
                          </div>

                          {/* Швидке регулювання масштабу прямо на картці списку: дві компактні кнопки + та - з кроком 20% без показу відсотків */}
                          {product.image && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center justify-between w-full mt-1.5 px-0.5 py-0.5 bg-black/70 border border-white/10 rounded-md"
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickZoomChange(product, -0.2);
                                }}
                                title="Зменшити масштаб фото (-20%)"
                                className="flex-1 h-4 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/15 rounded text-xs font-bold leading-none cursor-pointer"
                              >
                                -
                              </button>
                              <div className="w-[1px] h-3 bg-white/10 mx-0.5" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickZoomChange(product, 0.2);
                                }}
                                title="Збільшити масштаб фото (+20%)"
                                className="flex-1 h-4 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/15 rounded text-xs font-bold leading-none cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Інформація про страву */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {(product.sku || (product as any).nutrition?.sku) && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-400/20 text-amber-300 border border-amber-400/30 shrink-0">
                                  #{product.sku || (product as any).nutrition?.sku}
                                </span>
                              )}
                              <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 truncate bg-white/5 px-2 py-0.5 rounded">
                                {categoryObj?.name.pl || product.categoryId}
                              </span>
                            </div>
                            {product.badge && (
                              <ProductBadge badge={product.badge} locale="uk" />
                            )}
                          </div>

                          <h3 className="text-sm font-black text-white line-clamp-2 leading-tight">
                            {product.name.pl}
                          </h3>
                          <p className="text-xs text-zinc-400 line-clamp-2 leading-tight mt-0.5">
                            {product.name.uk}
                          </p>

                          <div className="flex items-center gap-2 mt-2">
                            {product.discountPercent && product.discountPercent > 0 ? (
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-sm font-black text-[#ff4d58]">
                                  {Math.round(product.price * (1 - product.discountPercent / 100))} zł
                                </span>
                                <span className="text-xs text-zinc-500 line-through">
                                  {product.price} zł
                                </span>
                              </div>
                            ) : (
                              <span className="text-sm font-black text-[#e50914]">
                                {product.price} zł
                              </span>
                            )}
                            {product.pieces && (
                              <span className="text-[11px] text-zinc-500">
                                {product.pieces} шт.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Опис страви: повний текст без обрізання */}
                      <p className="text-[11px] text-zinc-400 leading-relaxed mb-3 break-words">
                        {product.description.pl || product.description.uk}
                      </p>
                    </div>

                    {/* Нижня панель дій */}
                    <div className="pt-3 border-t border-white/5 flex items-center justify-between gap-2">
                      {/* Акуратний компактний тумблер наявності + напис "В меню" */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-2"
                      >
                        <button
                          type="button"
                          role="switch"
                          aria-checked={product.isAvailable}
                          onClick={() => handleToggleAvailability(product)}
                          className={cn(
                            'relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none select-none border border-white/15',
                            product.isAvailable
                              ? 'bg-emerald-500 shadow-xs shadow-emerald-500/30'
                              : 'bg-rose-600 shadow-xs shadow-rose-600/30'
                          )}
                          title={product.isAvailable ? 'Увімкнено: в меню' : 'Вимкнено: стоп-лист'}
                        >
                          <span
                            className={cn(
                              'pointer-events-none inline-block h-3 w-3 rounded-full bg-white shadow-xs transform transition-transform duration-200 ease-in-out',
                              product.isAvailable ? 'translate-x-3' : 'translate-x-0'
                            )}
                          />
                        </button>
                        <span
                          onClick={() => handleToggleAvailability(product)}
                          className={cn(
                            'text-[11px] font-bold cursor-pointer select-none transition-colors',
                            product.isAvailable ? 'text-zinc-200' : 'text-zinc-500'
                          )}
                        >
                          В меню
                        </span>
                      </div>

                      {/* Швидкі кнопки знижки 0% / 10% / 15% */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-0.5 bg-[#14141e] border border-white/10 p-0.5 rounded-lg select-none"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleDiscount(product, 0)}
                          title="Без знижки (0%)"
                          className={cn(
                            'px-1.5 py-0.5 text-[10px] font-bold rounded transition-all cursor-pointer',
                            !product.discountPercent
                              ? 'bg-white/15 text-white font-extrabold'
                              : 'text-zinc-500 hover:text-zinc-300'
                          )}
                        >
                          0%
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDiscount(product, 10)}
                          title="Знижка 10%"
                          className={cn(
                            'px-1.5 py-0.5 text-[10px] font-black rounded transition-all cursor-pointer',
                            product.discountPercent === 10
                              ? 'bg-amber-500 text-black shadow-xs shadow-amber-500/30'
                              : 'text-zinc-400 hover:text-amber-400'
                          )}
                        >
                          -10%
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDiscount(product, 15)}
                          title="Знижка 15%"
                          className={cn(
                            'px-1.5 py-0.5 text-[10px] font-black rounded transition-all cursor-pointer',
                            product.discountPercent === 15
                              ? 'bg-[#e50914] text-white shadow-xs shadow-[#e50914]/40'
                              : 'text-zinc-400 hover:text-red-400'
                          )}
                        >
                          -15%
                        </button>
                      </div>

                      {/* Кнопки редагування та видалення */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditModal(product);
                          }}
                          title="Редагувати страву"
                          className="p-1.5 rounded-lg bg-[#181824] hover:bg-[#252538] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteProduct(product);
                          }}
                          title="Видалити страву"
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Плаваюча 3D стікі-кнопка "Додати страву", що парить над картками */}
            <div className="fixed bottom-10 sm:bottom-12 md:bottom-14 inset-x-0 z-40 pointer-events-none">
              <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 flex justify-end">
                <div className="relative group animate-levitate pointer-events-auto">
                  {/* М'яка динамічна тінь під кнопкою, що показує паріння над контентом */}
                  <div className="absolute -bottom-3.5 inset-x-3 h-4 bg-black/80 blur-md rounded-full animate-shadow-levitate" />
                  <div className="absolute -bottom-2 inset-x-4 h-3 bg-[#e50914]/50 blur-lg rounded-full animate-shadow-levitate" />

                  {/* 3D кнопка з об'ємним відблиском, рельєфною нижньою гранню та тактильним натисканням */}
                  <button
                    type="button"
                    onClick={handleOpenAddModal}
                    style={{
                      clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
                    }}
                    className="relative flex items-center gap-2.5 px-6 sm:px-7 py-3.5 sm:py-4 bg-gradient-to-b from-[#ff3344] via-[#e50914] to-[#a3060f] text-white text-xs sm:text-sm font-black uppercase tracking-wider cursor-pointer border-t border-x border-white/35 border-b-[4px] border-b-[#6b0207] shadow-[inset_0_1px_1px_rgba(255,255,255,0.7),_inset_0_-2px_4px_rgba(0,0,0,0.5),_0_15px_35px_rgba(0,0,0,0.7),_0_10px_25px_rgba(229,9,20,0.5)] transition-all duration-200 group-hover:brightness-110 group-hover:scale-105 active:scale-98 active:translate-y-1 active:border-b-2 active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.7),_0_6px_15px_rgba(0,0,0,0.5)] select-none"
                  >
                    <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0 shadow-inner group-hover:rotate-90 transition-transform duration-300">
                      <Plus className="w-3.5 h-3.5 stroke-[3] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" />
                    </div>
                    <span className="drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">Додати страву</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. РОЗДІЛ: ЗАМОВЛЕННЯ */}
        {activeTab === 'orders' && (
          <div className="space-y-6">
            {/* Попередження, якщо системні сповіщення не дозволені в браузері */}
            {pushStatus !== 'granted' && (
              <div
                style={{
                  clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                }}
                className="p-3 sm:p-4 bg-gradient-to-r from-red-500/15 via-[#161622] to-[#12121c] border border-[#e50914]/40 flex items-center justify-between gap-3 flex-wrap"
              >
                <div className="flex items-center gap-3 text-xs sm:text-sm text-zinc-200">
                  <div className="w-8 h-8 rounded-lg bg-[#e50914]/20 border border-[#e50914]/40 flex items-center justify-center shrink-0">
                    <BellRing className="w-4 h-4 text-[#e50914] animate-bounce" />
                  </div>
                  <div>
                    <strong className="text-white block sm:inline">Системні сповіщення вимкнено у вашому браузері.</strong>{' '}
                    <span className="text-zinc-400">Натисніть кнопку, щоб комп&apos;ютер вчасно подавав звуковий сигнал та виводив спливаюче вікно при нових замовленнях.</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      playOrderSound();
                      showToast('🔊 Відтворено тестовий звук');
                    }}
                    className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-xs font-bold rounded-lg border border-white/10 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>Тест звуку</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRequestPush}
                    className="px-3.5 py-1.5 bg-[#e50914] hover:bg-[#f4222d] text-white text-xs font-bold rounded-lg transition-all cursor-pointer shadow-md shadow-[#e50914]/40 flex items-center gap-1.5 active:scale-95"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>Увімкнути Push</span>
                  </button>
                </div>
              </div>
            )}

            {/* Попередження про RLS, якщо виявлено проблему з політиками Supabase */}
            {orderRlsNotice && (
              <div
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                }}
                className="p-4 bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <span>Потрібно налаштувати Row Level Security (RLS) для таблиці orders у Supabase</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Supabase блокує пряме читання замовлень через увімкнений RLS без політики на SELECT. Виконайте наступний SQL у вашому Supabase SQL Editor, щоб замовлення читалися миттєво:
                </p>
                <div className="flex items-center gap-2 bg-[#0c0c14] p-2.5 rounded-lg border border-white/10 text-xs font-mono text-emerald-400 overflow-x-auto">
                  <span className="flex-1 select-all">
                    ALTER TABLE orders ENABLE ROW LEVEL SECURITY; DROP POLICY IF EXISTS &quot;Allow all for orders&quot; ON orders; CREATE POLICY &quot;Allow all for orders&quot; ON orders FOR ALL USING (true) WITH CHECK (true);
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        'ALTER TABLE orders ENABLE ROW LEVEL SECURITY; DROP POLICY IF EXISTS "Allow all for orders" ON orders; CREATE POLICY "Allow all for orders" ON orders FOR ALL USING (true) WITH CHECK (true);'
                      );
                      setCopiedSql(true);
                      setTimeout(() => setCopiedSql(false), 2500);
                    }}
                    className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded transition-all shrink-0 cursor-pointer"
                  >
                    {copiedSql ? 'Скопійовано!' : 'Копіювати SQL'}
                  </button>
                </div>
              </div>
            )}

            {/* Верхня панель дій: статус підключення та швидкі дії */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shadow-sm shadow-emerald-500/50" />
                <h2 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                  Онлайн-замовлення
                </h2>
                <span className="text-xs text-zinc-400 font-mono">
                  ({orders.length})
                </span>
                {isLoadingOrders && (
                  <span className="text-xs text-amber-400 animate-pulse font-medium">Оновлення...</span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                {/* Інтерактивний захищений блок встановлення часу очікування (за замовчуванням 40 хв) */}
                <div
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="flex items-center justify-between sm:justify-start bg-[#151522] border border-amber-500/40 p-1 sm:p-1.5 gap-1.5 shadow-md shadow-black/60 select-none"
                  title="Час приготування/доставки для клієнтів (за замовчуванням 40 хв)"
                >
                  <div className="flex items-center gap-1 pl-1.5 pr-1 text-amber-400 font-black text-[10px] sm:text-xs uppercase tracking-wider whitespace-nowrap">
                    <Timer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Час очікування:</span>
                  </div>

                  <div className="flex items-center gap-1">
                    {/* Кнопка швидкого зменшення (-5 хв) */}
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(10, prepWaitTimeMinutes - 5);
                        setPrepWaitTimeMinutes(next);
                        saveStoreSettings({ prepWaitTimeMinutes: next });
                      }}
                      className="w-6 h-6 sm:w-7 sm:h-7 rounded bg-[#202030] hover:bg-amber-500/20 text-zinc-300 hover:text-amber-300 font-black flex items-center justify-center transition-all cursor-pointer border border-white/10 active:scale-95"
                      title="Зменшити на 5 хв"
                    >
                      <Minus className="w-3 h-3" />
                    </button>

                    {/* Захищене поле числа (без реакції на колесико миші) */}
                    <div className="relative flex items-center">
                      <input
                        type="number"
                        min={10}
                        max={240}
                        step={5}
                        value={tempWaitTime}
                        onWheel={(e) => (e.target as HTMLElement).blur()} // блокуємо зміну колесиком миші
                        onChange={(e) => {
                          setTempWaitTime(e.target.value);
                          const val = parseInt(e.target.value, 10);
                          if (!isNaN(val) && val >= 10 && val <= 240) {
                            setPrepWaitTimeMinutes(val);
                            saveStoreSettings({ prepWaitTimeMinutes: val });
                          }
                        }}
                        onBlur={() => {
                          const val = parseInt(tempWaitTime, 10);
                          if (isNaN(val) || val < 10) {
                            setTempWaitTime('10');
                            setPrepWaitTimeMinutes(10);
                            saveStoreSettings({ prepWaitTimeMinutes: 10 });
                          } else if (val > 240) {
                            setTempWaitTime('240');
                            setPrepWaitTimeMinutes(240);
                            saveStoreSettings({ prepWaitTimeMinutes: 240 });
                          } else {
                            setPrepWaitTimeMinutes(val);
                            saveStoreSettings({ prepWaitTimeMinutes: val });
                          }
                        }}
                        className="w-12 sm:w-14 text-center font-mono font-black text-xs sm:text-sm bg-black/60 text-white border border-amber-500/50 rounded py-0.5 sm:py-1 focus:outline-none focus:border-amber-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <span className="text-[10px] sm:text-xs text-amber-300 font-bold ml-1 mr-0.5">хв</span>
                    </div>

                    {/* Кнопка швидкого збільшення (+5 хв) */}
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(240, prepWaitTimeMinutes + 5);
                        setPrepWaitTimeMinutes(next);
                        saveStoreSettings({ prepWaitTimeMinutes: next });
                      }}
                      className="w-6 h-6 sm:w-7 sm:h-7 rounded bg-[#202030] hover:bg-amber-500/20 text-zinc-300 hover:text-amber-300 font-black flex items-center justify-center transition-all cursor-pointer border border-white/10 active:scale-95"
                      title="Збільшити на 5 хв"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Рядок додаткових кнопок дій (на мобілці розміщуються під часом очікування, на ПК — в один рядок) */}
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {/* 3 таби статусу прийому замовлень: Працюємо | На завтра | Закрито */}
                  {(() => {
                    const currentOrdersMode: OrdersAcceptanceMode =
                      storeSettings.ordersAcceptanceMode || (storeSettings.isOrdersPaused ? 'paused_today' : 'open');

                    const handleSetOrdersMode = async (mode: OrdersAcceptanceMode) => {
                      const isPaused = mode !== 'open';
                      updateSettings({ ordersAcceptanceMode: mode, isOrdersPaused: isPaused });
                      await saveStoreSettings({ ordersAcceptanceMode: mode, isOrdersPaused: isPaused });
                    };

                    return (
                      <div
                        style={{
                          clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                        }}
                        className="w-full sm:w-auto inline-flex items-center p-0.5 bg-[#12121d] border border-white/10 shadow-md select-none shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => handleSetOrdersMode('open')}
                          title="Прийом замовлень активний у звичайному режимі (на сьогодні та за графіком)"
                          className={cn(
                            'flex-1 sm:flex-initial flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all cursor-pointer rounded-md whitespace-nowrap',
                            currentOrdersMode === 'open'
                              ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50 shadow-sm shadow-emerald-950/60'
                              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                          )}
                        >
                          <span
                            className={cn(
                              'w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0',
                              currentOrdersMode === 'open'
                                ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)] animate-pulse'
                                : 'bg-zinc-600'
                            )}
                          />
                          <span>Працюємо</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetOrdersMode('paused_today')}
                          title="Кухня завантажена: замовлення тільки на завтра. Опівночі автоматично повернеться в робочий режим."
                          className={cn(
                            'flex-1 sm:flex-initial flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all cursor-pointer rounded-md whitespace-nowrap',
                            currentOrdersMode === 'paused_today'
                              ? 'bg-amber-500/25 text-amber-300 border border-amber-500/60 shadow-sm shadow-amber-950/60 animate-pulse'
                              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                          )}
                        >
                          <span
                            className={cn(
                              'w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0',
                              currentOrdersMode === 'paused_today'
                                ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]'
                                : 'bg-zinc-600'
                            )}
                          />
                          <span>На завтра</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetOrdersMode('closed')}
                          title="Заклад повністю зачинено (відпустка / ремонт / аварія). Будь-які замовлення заблоковані. Не скидається опівночі!"
                          className={cn(
                            'flex-1 sm:flex-initial flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all cursor-pointer rounded-md whitespace-nowrap',
                            currentOrdersMode === 'closed'
                              ? 'bg-red-600 text-white border border-red-400 shadow-sm shadow-red-950/60 animate-pulse'
                              : 'text-zinc-400 hover:text-rose-400 hover:bg-white/5 border border-transparent'
                          )}
                        >
                          <span
                            className={cn(
                              'w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0',
                              currentOrdersMode === 'closed'
                                ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]'
                                : 'bg-zinc-600'
                            )}
                          />
                          <span>Закрито</span>
                        </button>
                      </div>
                    );
                  })()}

                  {/* Швидкий перемикач режиму "Приймаємо тільки на сьогодні" (вимикає замовлення на завтра / майбутні дати) */}
                  <button
                    type="button"
                    onClick={async () => {
                      const currentCal = normalizeStoreCalendar(storeSettings.storeCalendar || mktStoreCalendar);
                      const nextCal: StoreCalendarConfig = {
                        ...currentCal,
                        onlyTodayMode: !currentCal.onlyTodayMode,
                      };
                      setMktStoreCalendar(nextCal);
                      updateSettings({ storeCalendar: nextCal });
                      await saveStoreSettings({ storeCalendar: nextCal });
                      showToast(
                        nextCal.onlyTodayMode
                          ? 'Увімкнено: приймаємо замовлення ТІЛЬКИ на сьогодні!'
                          : 'Вимкнено: календар майбутніх дат знову доступний'
                      );
                    }}
                    style={{
                      clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                    }}
                    title="Заборонити замовлення на завтра та майбутні дні — приймати лише на сьогодні"
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 border font-black text-[10px] sm:text-xs uppercase tracking-wider transition-all cursor-pointer shrink-0 select-none',
                      storeSettings.storeCalendar?.onlyTodayMode
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200 shadow-sm shadow-sky-500/25'
                        : 'bg-[#171724] hover:bg-[#202030] border-white/10 text-zinc-400 hover:text-zinc-200'
                    )}
                  >
                    <Calendar className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>Тільки сьогодні</span>
                  </button>

                  {/* Кнопка перегляду скасованих замовлень (якщо є) */}
                  {cancelledOrdersCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setOrderStatusFilter(orderStatusFilter === 'cancelled' ? 'pending' : 'cancelled')}
                      style={{
                        clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                      }}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 border font-bold text-[11px] sm:text-xs uppercase tracking-wider transition-all cursor-pointer shrink-0',
                        orderStatusFilter === 'cancelled'
                          ? 'bg-rose-500/20 border-rose-500 text-rose-300 shadow-sm'
                          : 'bg-[#171724] hover:bg-[#202030] border-white/10 text-zinc-400 hover:text-zinc-200'
                      )}
                      title="Переглянути скасовані замовлення"
                    >
                      <Ban className="w-3.5 h-3.5 text-rose-400" />
                      <span>Скасовані ({cancelledOrdersCount})</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 4 великі клікабельні плашки етапів замовлення (Нові, Кухня, Курʼєр, Доставлено) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {/* 1. НОВІ */}
              <button
                type="button"
                onClick={() => setOrderStatusFilter('pending')}
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                }}
                className={cn(
                  'p-3.5 sm:p-4 text-left transition-all duration-200 cursor-pointer select-none relative overflow-hidden border',
                  orderStatusFilter === 'pending'
                    ? 'bg-rose-500/15 border-rose-500 text-rose-400 shadow-lg shadow-rose-500/20 ring-1 ring-rose-500/40'
                    : 'bg-[#0f0f17] border-white/10 hover:border-white/25 hover:bg-[#151522] text-zinc-400 hover:text-white'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider">
                    Нові
                  </span>
                  {newOrdersCount > 0 ? (
                    <span
                      style={{
                        clipPath: 'polygon(3px 0, 100% 0, 100% calc(100% - 3px), calc(100% - 3px) 100%, 0 100%, 0 3px)',
                      }}
                      className="px-1.5 py-0.5 text-[9px] bg-rose-600 text-white font-black"
                    >
                      +{newOrdersCount}
                    </span>
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-zinc-600" />
                  )}
                </div>
                <p className={cn('text-2xl sm:text-3xl font-black mt-1.5', orderStatusFilter === 'pending' ? 'text-rose-400' : 'text-white')}>
                  {newOrdersCount}
                </p>
                <div className="text-[10px] text-zinc-400 mt-0.5">Очікують підтвердження</div>
                <div className="absolute -right-3 -bottom-3 text-rose-500/10 pointer-events-none">
                  <ShoppingBag className="w-16 h-16" />
                </div>
              </button>

              {/* 2. КУХНЯ */}
              <button
                type="button"
                onClick={() => setOrderStatusFilter('in_progress')}
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                }}
                className={cn(
                  'p-3.5 sm:p-4 text-left transition-all duration-200 cursor-pointer select-none relative overflow-hidden border',
                  orderStatusFilter === 'in_progress'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-400 shadow-lg shadow-amber-500/20 ring-1 ring-amber-500/40'
                    : 'bg-[#0f0f17] border-white/10 hover:border-white/25 hover:bg-[#151522] text-zinc-400 hover:text-white'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider">
                    Кухня
                  </span>
                  <span className={cn('w-2 h-2 rounded-full', inKitchenCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-zinc-600')} />
                </div>
                <p className={cn('text-2xl sm:text-3xl font-black mt-1.5', orderStatusFilter === 'in_progress' ? 'text-amber-400' : 'text-white')}>
                  {inKitchenCount}
                </p>
                <div className="text-[10px] text-zinc-400 mt-0.5">Готуються шефом</div>
                <div className="absolute -right-3 -bottom-3 text-amber-500/10 pointer-events-none">
                  <ChefHat className="w-16 h-16" />
                </div>
              </button>

              {/* 3. КУРʼЄР */}
              <button
                type="button"
                onClick={() => setOrderStatusFilter('in_delivery')}
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                }}
                className={cn(
                  'p-3.5 sm:p-4 text-left transition-all duration-200 cursor-pointer select-none relative overflow-hidden border',
                  orderStatusFilter === 'in_delivery'
                    ? 'bg-purple-500/15 border-purple-500 text-purple-400 shadow-lg shadow-purple-500/20 ring-1 ring-purple-500/40'
                    : 'bg-[#0f0f17] border-white/10 hover:border-white/25 hover:bg-[#151522] text-zinc-400 hover:text-white'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider">
                    Курʼєр
                  </span>
                  <span className={cn('w-2 h-2 rounded-full', inDeliveryCount > 0 ? 'bg-purple-500' : 'bg-zinc-600')} />
                </div>
                <p className={cn('text-2xl sm:text-3xl font-black mt-1.5', orderStatusFilter === 'in_delivery' ? 'text-purple-400' : 'text-white')}>
                  {inDeliveryCount}
                </p>
                <div className="text-[10px] text-zinc-400 mt-0.5">В дорозі до клієнта</div>
                <div className="absolute -right-3 -bottom-3 text-purple-500/10 pointer-events-none">
                  <Truck className="w-16 h-16" />
                </div>
              </button>

              {/* 4. ДОСТАВЛЕНО (всі виконані замовлення по днях) */}
              <button
                type="button"
                onClick={() => setOrderStatusFilter('delivered')}
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                }}
                className={cn(
                  'p-3.5 sm:p-4 text-left transition-all duration-200 cursor-pointer select-none relative overflow-hidden border',
                  orderStatusFilter === 'delivered'
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400 shadow-lg shadow-emerald-500/20 ring-1 ring-emerald-500/40'
                    : 'bg-[#0f0f17] border-white/10 hover:border-white/25 hover:bg-[#151522] text-zinc-400 hover:text-white'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider">
                    Доставлено
                  </span>
                  <span className={cn('w-2 h-2 rounded-full', orders.filter((o) => o.status === 'delivered').length > 0 ? 'bg-emerald-500' : 'bg-zinc-600')} />
                </div>
                <p className={cn('text-2xl sm:text-3xl font-black mt-1.5', orderStatusFilter === 'delivered' ? 'text-emerald-400' : 'text-white')}>
                  {orders.filter((o) => o.status === 'delivered').length}
                </p>
                <div className="text-[10px] text-zinc-400 mt-0.5">
                  {historyByDays.length > 0 ? `${historyByDays.length} дн. в архіві` : 'Виконані замовлення'}
                </div>
                <div className="absolute -right-3 -bottom-3 text-emerald-500/10 pointer-events-none">
                  <CheckCircle2 className="w-16 h-16" />
                </div>
              </button>
            </div>

            {/* Вміст: Доставлені замовлення по днях АБО активний список замовлень */}
            {orderStatusFilter === 'delivered' ? (
              historyByDays.length === 0 ? (
                <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-12 text-center space-y-3">
                  <div className="w-14 h-14 rounded-full bg-[#181824] flex items-center justify-center mx-auto text-zinc-500">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <h3 className="text-base font-bold text-white">Немає доставлених замовлень за останні 48 год</h3>
                  <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                    Для економії трафіку БД за замовчуванням завантажуються замовлення за останні 48 годин. Старіший архів можна підвантажити кнопкою нижче.
                  </p>
                  {hasMoreOlderOrders && isSupabaseConfigured && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => loadOlderOrders()}
                        disabled={isLoadingOlderOrders}
                        style={{
                          clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                        }}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#181826] hover:bg-[#222236] border border-white/15 hover:border-[#e50914]/60 text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
                      >
                        <History className={cn('w-4 h-4 text-[#e50914]', isLoadingOlderOrders && 'animate-spin')} />
                        <span>{isLoadingOlderOrders ? 'Завантаження архіву...' : 'Показати старіші'}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {historyByDays.map((dayGroup) => {
                    const isCollapsed = !expandedHistoryDays.has(dayGroup.dateKey);
                    return (
                      <div key={dayGroup.dateKey} className="space-y-3">
                        {/* Плашка дня */}
                        <button
                          type="button"
                          onClick={() => toggleHistoryDay(dayGroup.dateKey)}
                          style={{
                            clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                          }}
                          className="w-full p-3.5 sm:p-4 bg-[#141420] hover:bg-[#1a1a28] border border-white/10 hover:border-white/20 transition-all flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0">
                              <Calendar className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-sm sm:text-base font-black text-white capitalize">
                                {dayGroup.dateLabel}
                              </div>
                              <div className="text-xs text-zinc-400 flex items-center gap-2 mt-0.5">
                                <span>{dayGroup.orders.length} {dayGroup.orders.length === 1 ? 'замовлення' : dayGroup.orders.length < 5 ? 'замовлення' : 'замовлень'}</span>
                                <span>•</span>
                                <span className="text-emerald-400 font-semibold">{dayGroup.deliveredCount} виконано</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <span className="text-[10px] text-zinc-400 uppercase tracking-wider block font-bold">Каса за день</span>
                              <span className="text-base sm:text-lg font-black text-[#e50914]">{formatPrice(dayGroup.totalRevenue)}</span>
                            </div>
                            <ChevronDown
                              className={cn(
                                'w-5 h-5 text-zinc-400 transition-transform duration-200',
                                !isCollapsed && 'rotate-180 text-white'
                              )}
                            />
                          </div>
                        </button>

                        {/* Замовлення за цей день */}
                        {!isCollapsed && (
                          <div className="space-y-3.5 pl-0 sm:pl-3 border-l-0 sm:border-l-2 border-sky-500/20">
                            {dayGroup.orders.map((order, idx) => renderOrderCard(order, idx, false))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Кнопка пагінації архівних замовлень */}
                  {hasMoreOlderOrders && isSupabaseConfigured && (
                    <div className="pt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() => loadOlderOrders()}
                        disabled={isLoadingOlderOrders}
                        style={{
                          clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                        }}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#151522] hover:bg-[#1e1e30] border border-white/15 hover:border-[#e50914]/60 text-zinc-200 hover:text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
                      >
                        <History className={cn('w-4 h-4 text-[#e50914]', isLoadingOlderOrders && 'animate-spin')} />
                        <span>{isLoadingOlderOrders ? 'Завантаження архіву...' : `Показати старіші (+${ORDERS_PAGE_LIMIT})`}</span>
                      </button>
                    </div>
                  )}
                </div>
              )
            ) : filteredOrders.length === 0 ? (
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-12 text-center space-y-3">
                <div className="w-14 h-14 rounded-full bg-[#181824] flex items-center justify-center mx-auto text-zinc-500">
                  <ShoppingBag className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-white">
                  {orderStatusFilter === 'pending' && 'Немає нових замовлень'}
                  {orderStatusFilter === 'in_progress' && 'На кухні чисто — замовлень немає'}
                  {orderStatusFilter === 'in_delivery' && 'Зараз немає замовлень у дорозі'}
                  {orderStatusFilter === 'delivered' && 'Немає виконаних замовлень'}
                  {orderStatusFilter === 'cancelled' && 'Немає скасованих замовлень'}
                </h3>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                  {orderStatusFilter === 'pending' && 'Коли клієнт оформить замовлення на сайті, воно з\'явиться тут автоматично зі звуковим сигналом.'}
                  {orderStatusFilter === 'in_progress' && 'Прийміть нове замовлення на кухню, і воно відобразиться тут для приготування.'}
                  {orderStatusFilter === 'in_delivery' && 'Передайте готове замовлення курʼєру або на видачу.'}
                  {orderStatusFilter === 'delivered' && 'Тут зберігаються замовлення, які вже успішно передані клієнту.'}
                  {orderStatusFilter === 'cancelled' && 'Скасовані замовлення зʼявляються тут з можливістю їх відновлення.'}
                </p>
                {orderStatusFilter === 'cancelled' && hasMoreOlderOrders && isSupabaseConfigured && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => loadOlderOrders()}
                      disabled={isLoadingOlderOrders}
                      style={{
                        clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#181826] hover:bg-[#222236] border border-white/15 hover:border-[#e50914]/60 text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
                    >
                      <History className={cn('w-4 h-4 text-[#e50914]', isLoadingOlderOrders && 'animate-spin')} />
                      <span>{isLoadingOlderOrders ? 'Завантаження архіву...' : 'Показати старіші'}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {(() => {
                  const shouldGroupPreorders =
                    orderStatusFilter === 'pending' ||
                    orderStatusFilter === 'in_progress' ||
                    orderStatusFilter === 'in_delivery';

                  if (!shouldGroupPreorders) {
                    return (
                      <div className="space-y-4">
                        {filteredOrders.map((order, idx) => renderOrderCard(order, idx, false))}
                      </div>
                    );
                  }

                  const todayKey = getWarsawDateParts().dateKey;
                  const tomorrowKey = addDaysToDateKey(todayKey, 1);

                  const getFutureDateKey = (order: AdminOrder): string | null => {
                    const isScheduled =
                      (order.timing_type === 'scheduled' || order.timingType === 'scheduled') &&
                      Boolean(order.scheduled_time || order.scheduledTime);
                    if (!isScheduled) return null;

                    const rawDate = order.scheduled_date || order.scheduledDate;
                    if (isDateKey(rawDate)) {
                      return rawDate > todayKey ? rawDate : null;
                    }
                    if (
                      rawDate === 'tomorrow' ||
                      /завтра|jutro|tomorrow/i.test(order.scheduled_time || order.scheduledTime || '')
                    ) {
                      const createdKey = getWarsawDateParts(new Date(order.created_at)).dateKey;
                      const resolvedTomorrow = addDaysToDateKey(createdKey, 1);
                      return resolvedTomorrow > todayKey ? resolvedTomorrow : null;
                    }
                    return null;
                  };

                  const regularOrders: AdminOrder[] = [];
                  const preordersByDate = new Map<string, AdminOrder[]>();

                  for (const ord of filteredOrders) {
                    const futureKey = getFutureDateKey(ord);
                    if (futureKey) {
                      const arr = preordersByDate.get(futureKey) || [];
                      arr.push(ord);
                      preordersByDate.set(futureKey, arr);
                    } else {
                      regularOrders.push(ord);
                    }
                  }

                  const sortedPreorderGroups = Array.from(preordersByDate.entries()).sort(([a], [b]) =>
                    a.localeCompare(b)
                  );
                  const totalPreorders = sortedPreorderGroups.reduce((sum, [, list]) => sum + list.length, 0);

                  return (
                    <>
                      {/* Звичайні замовлення на сьогодні */}
                      {regularOrders.length > 0 && (
                        <div className="space-y-4">
                          {regularOrders.map((order, idx) =>
                            renderOrderCard(order, idx, idx === 0 && orderStatusFilter === 'in_progress')
                          )}
                        </div>
                      )}

                      {/* Окремий візуальний блок унизу: Передзамовлення, згруповані по датах */}
                      {sortedPreorderGroups.length > 0 && (
                        <div className={cn('space-y-4', regularOrders.length > 0 && 'pt-4 border-t border-amber-500/25')}>
                          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
                            <div className="flex items-center gap-2">
                              <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                              <span className="text-xs sm:text-sm font-black text-amber-300 uppercase tracking-wider">
                                Передзамовлення
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-black">
                              {totalPreorders}
                            </span>
                          </div>

                          <div className="space-y-5">
                            {sortedPreorderGroups.map(([dateKey, groupOrders]) => (
                              <div key={`preorder-group-${dateKey}`} className="space-y-3">
                                <div className="flex items-center gap-2 px-1">
                                  <span className="px-2.5 py-1 rounded-lg bg-[#171724] border border-amber-400/40 text-amber-200 text-xs font-black tracking-wide">
                                    {formatScheduledDateLabel(dateKey, 'uk')}
                                  </span>
                                  <span className="text-[11px] text-zinc-400 font-semibold">
                                    {groupOrders.length}{' '}
                                    {groupOrders.length === 1
                                      ? 'замовлення'
                                      : groupOrders.length < 5
                                        ? 'замовлення'
                                        : 'замовлень'}
                                  </span>
                                  <div className="flex-1 h-px bg-amber-500/15" />
                                </div>

                                <div className="space-y-3.5 pl-0 sm:pl-2.5 border-l-0 sm:border-l-2 border-amber-500/30">
                                  {groupOrders.map((order, idx) => renderOrderCard(order, idx, false))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
                {orderStatusFilter === 'cancelled' && hasMoreOlderOrders && isSupabaseConfigured && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() => loadOlderOrders()}
                      disabled={isLoadingOlderOrders}
                      style={{
                        clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#151522] hover:bg-[#1e1e30] border border-white/15 hover:border-[#e50914]/60 text-zinc-200 hover:text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
                    >
                      <History className={cn('w-4 h-4 text-[#e50914]', isLoadingOlderOrders && 'animate-spin')} />
                      <span>{isLoadingOlderOrders ? 'Завантаження архіву...' : `Показати старіші (+${ORDERS_PAGE_LIMIT})`}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3. РОЗДІЛ: СТАТИСТИКА ТА АНАЛІТИКА */}
        {activeTab === 'stats' && (
          <div className="space-y-6 w-full min-w-0 max-w-full">
            {/* Верхня панель статистики: заголовок + фільтри періоду */}
            <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full min-w-0">
              <div className="flex items-start justify-between gap-3 w-full sm:w-auto">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#e50914]/20 border border-[#e50914]/40 flex items-center justify-center text-[#e50914] shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-white uppercase tracking-wide">
                      Аналітика та Статистика Продажів
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Динаміка виручки, середній чек, популярні роли та піковий час замовлень
                    </p>
                  </div>
                </div>

                {/* Кнопка оновлення на мобільному поруч із заголовком, щоб не тіснити вкладки періоду */}
                <button
                  type="button"
                  onClick={() => {
                    loadOrders(true);
                    loadCustomerBaseCounts();
                  }}
                  title="Оновити дані"
                  className="sm:hidden p-2 text-zinc-400 hover:text-white transition-colors cursor-pointer rounded-lg hover:bg-white/5 active:scale-95 shrink-0 -mr-1"
                >
                  <RefreshCw className={cn('w-4 h-4', (isLoadingOrders || customerBaseCounts.isLoading) && 'animate-spin text-[#e50914]')} />
                </button>
              </div>

              {/* Перемикач періоду (в дизайні як категорії в StickyNav з червоним підкресленням — рівномірно в 1 рядок на мобільному) */}
              <div className="w-full sm:w-auto flex items-center pt-2 sm:pt-0 border-t border-white/5 sm:border-t-0">
                <div className="grid grid-cols-4 sm:flex items-center w-full sm:w-auto gap-0.5 sm:gap-1.5">
                  {(
                    [
                      { id: 'today', label: 'Сьогодні' },
                      { id: '7days', label: '7 днів' },
                      { id: '30days', label: '30 днів' },
                      { id: 'all', label: 'Весь час' },
                    ] as const
                  ).map((p) => {
                    const isActive = statsPeriod === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setStatsPeriod(p.id)}
                        className={cn(
                          'relative px-1 sm:px-3 py-1.5 sm:py-2 text-[10.5px] xs:text-[11.5px] sm:text-[13px] font-bold tracking-tight uppercase whitespace-nowrap transition-all duration-200 cursor-pointer select-none active:scale-95 text-center flex items-center justify-center',
                          isActive
                            ? 'text-white font-extrabold'
                            : 'text-zinc-400 hover:text-white'
                        )}
                      >
                        <span className="relative z-10">{p.label}</span>
                        {/* Неонова рубінова лінія підкреслення як у категоріях меню */}
                        <span
                          className={cn(
                            'absolute bottom-0 left-0.5 right-0.5 sm:left-2 sm:right-2 h-[2.5px] rounded-full transition-all duration-300 ease-out',
                            isActive
                              ? 'bg-gradient-to-r from-[#e50914] via-[#ff4d58] to-[#e50914] shadow-[0_0_12px_#e50914] opacity-100 scale-x-100'
                              : 'opacity-0 scale-x-50 pointer-events-none'
                          )}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* На комп'ютері розділювач та кнопка оновлення */}
                <div className="hidden sm:block h-5 w-[1px] bg-white/10 mx-2 shrink-0" />
                <button
                  type="button"
                  onClick={() => {
                    loadOrders(true);
                    loadCustomerBaseCounts();
                  }}
                  title="Оновити дані"
                  className="hidden sm:flex p-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer rounded-lg hover:bg-white/5 active:scale-95 shrink-0"
                >
                  <RefreshCw className={cn('w-4 h-4', (isLoadingOrders || customerBaseCounts.isLoading) && 'animate-spin text-[#e50914]')} />
                </button>
              </div>
            </div>

            {/* Картки головних KPI (4 картки) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* Картка 1: Виручка */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-emerald-500/30 transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Виручка
                    </span>
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {formatPrice(statsData.totalRevenue, 'pl')}
                  </div>
                </div>
                <div className="text-[10px] sm:text-[11px] text-zinc-400 mt-2 flex items-center justify-between gap-1 pt-1.5 border-t border-white/5">
                  <span className="text-zinc-500 whitespace-nowrap">Чиста вартість:</span>
                  <span className="font-mono text-zinc-300 font-semibold whitespace-nowrap">{formatPrice(statsData.totalSubtotal, 'pl')}</span>
                </div>
              </div>

              {/* Картка 2: Замовлення */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-blue-500/30 transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Замовлень
                    </span>
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                      <ShoppingBag className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {statsData.ordersCount}
                  </div>
                </div>
                <div className="text-[10px] sm:text-[11px] mt-2 flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/5">
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-medium whitespace-nowrap">
                    {statsData.deliveredCount} дост.
                  </span>
                  {statsData.inProgressCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-400 font-medium whitespace-nowrap">
                      {statsData.inProgressCount} в роботі
                    </span>
                  )}
                  {statsData.pendingCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-400 font-medium whitespace-nowrap animate-pulse">
                      {statsData.pendingCount} {statsData.pendingCount === 1 ? 'нове' : 'нових'}
                    </span>
                  )}
                  {statsData.cancelledCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-red-500/10 border border-red-500/20 text-red-400 font-medium whitespace-nowrap">
                      {statsData.cancelledCount} скас.
                    </span>
                  )}
                </div>
              </div>

              {/* Картка 3: Середній чек */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-amber-500/30 transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Середній чек
                    </span>
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                      <Award className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {formatPrice(statsData.avgCheck, 'pl')}
                  </div>
                </div>
                <div className="text-[10px] sm:text-[11px] text-zinc-500 mt-2 truncate pt-1.5 border-t border-white/5">
                  На 1 успішне замовлення
                </div>
              </div>

              {/* Картка 4: Клієнти та доставка */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-purple-500/30 transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">
                      Клієнтів
                    </span>
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                      <Users className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {statsData.uniqueClientsCount}
                  </div>
                </div>
                <div className="mt-2 pt-1.5 border-t border-white/5 space-y-1.5">
                  <div className="text-[10px] sm:text-[11px] flex flex-wrap items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded-md bg-red-500/10 border border-red-500/20 text-red-400 font-medium whitespace-nowrap">
                      {statsData.deliveryPercent}% курʼєр ({statsData.deliveryCount})
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-blue-500/10 border border-blue-500/20 text-blue-400 font-medium whitespace-nowrap">
                      {statsData.pickupPercent}% самовивіз ({statsData.pickupCount})
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden flex">
                    <div style={{ width: `${statsData.deliveryPercent}%` }} className="h-full bg-[#e50914] transition-all" />
                    <div style={{ width: `${statsData.pickupPercent}%` }} className="h-full bg-blue-500 transition-all" />
                  </div>
                </div>
              </div>
            </div>

            {/* Верхній блок графіків та топу страв: вирівняні по висоті на десктопі */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch w-full min-w-0 max-w-full">
              {/* Ліва частина (2/3): Графік динаміки + Пікові години */}
              <div className="lg:col-span-2 space-y-6 flex flex-col justify-between w-full min-w-0 max-w-full">
                {/* 1. Графік динаміки виручки по днях */}
                <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-6 space-y-3 w-full min-w-0 max-w-full">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                        Динаміка виручки
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {statsPeriod === 'today'
                          ? 'Динаміка за 7 останніх робочих днів (сьогодні виділено бурштиновим)'
                          : statsPeriod === '7days'
                            ? 'Динаміка за 7 останніх робочих днів (сьогодні виділено бурштиновим)'
                            : statsPeriod === '30days'
                              ? 'Динаміка за 30 останніх робочих днів (сьогодні виділено бурштиновим)'
                              : 'Динаміка за всі робочі дні закладу (сьогодні виділено бурштиновим)'}
                      </p>
                    </div>
                    <span className="text-xs font-mono text-zinc-500 whitespace-nowrap">
                      макс. {formatPrice(statsData.maxBarRevenue, 'pl')}
                    </span>
                  </div>

                  {/* Інтерактивна плашка деталей обраного дня (зручно для мобільних при тапі та на десктопі) */}
                  {(() => {
                    const activeBar = statsData.chartBars.find((b) => b.dateStr === selectedChartBarDate);
                    return (
                      <div className="flex items-center justify-between gap-2 min-h-[30px]">
                        {activeBar ? (
                          <div className="inline-flex items-center flex-wrap gap-2 px-3 py-1 rounded-xl bg-white/10 border border-white/20 text-xs shadow-md animate-in fade-in duration-150">
                            <span className="font-bold text-white flex items-center gap-1.5">
                              {activeBar.isToday && <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />}
                              <span>{activeBar.fullDateLabel}</span>
                              {activeBar.isToday && <span className="text-amber-400 font-bold">(Сьогодні)</span>}
                            </span>
                            <span className="text-zinc-500">•</span>
                            <span className="font-mono font-black text-emerald-400 text-xs sm:text-sm">{formatPrice(activeBar.revenue, 'pl')}</span>
                            <span className="text-zinc-300 text-[11px] font-semibold">({activeBar.count} {activeBar.count === 1 ? 'замовлення' : 'замовлень'})</span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-zinc-500 italic select-none">
                            💡 Торкніться будь-якого стовпчика для перегляду деталей
                          </span>
                        )}

                        {selectedChartBarDate && (
                          <button
                            type="button"
                            onClick={() => setSelectedChartBarDate(null)}
                            className="text-[11px] text-zinc-400 hover:text-white underline cursor-pointer ml-auto shrink-0"
                          >
                            Скинути вибір
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {/* Стовпчаста діаграма без скролу: адаптивні стовпці з акуратними відступами, що звужуються до тонких рисок */}
                  <div className="pt-10 sm:pt-12 pb-2 w-full">
                    <div className={cn(
                      'h-44 sm:h-52 flex items-end border-b border-white/10 pb-2 w-full',
                      statsData.chartBars.length <= 8
                        ? 'justify-center gap-2 sm:gap-4 max-w-lg mx-auto'
                        : statsData.chartBars.length <= 32
                          ? 'justify-center gap-1 sm:gap-1.5 w-full'
                          : 'justify-center gap-0.5 sm:gap-1 w-full'
                    )}>
                      {statsData.chartBars.map((bar, idx) => {
                        const heightPercent = Math.max(
                          bar.revenue > 0 ? Math.round((bar.revenue / statsData.maxBarRevenue) * 100) : 4,
                          bar.count > 0 ? 8 : 4
                        );

                        const totalBars = statsData.chartBars.length;
                        const isManyBars = totalBars > 10;
                        const step = totalBars > 25 ? Math.ceil(totalBars / 6) : totalBars > 14 ? 3 : 1;
                        const showLabel = !isManyBars || idx === 0 || idx === totalBars - 1 || idx % step === 0;
                        const isSelected = selectedChartBarDate === bar.dateStr;

                        return (
                          <div
                            key={bar.dateStr}
                            onClick={() => setSelectedChartBarDate(isSelected ? null : bar.dateStr)}
                            className={cn(
                              'flex flex-col items-center justify-end h-full group/bar relative min-w-0 cursor-pointer select-none',
                              totalBars <= 8
                                ? 'flex-1 max-w-[48px]'
                                : totalBars <= 32
                                  ? 'flex-1 max-w-[16px] sm:max-w-[22px]'
                                  : 'flex-1 max-w-[6px] sm:max-w-[10px]'
                            )}
                          >
                            {/* Спливаюча підказка (Tooltip) при наведенні або тапі */}
                            <div
                              className={cn(
                                'absolute -top-11 sm:-top-12 left-1/2 -translate-x-1/2 z-30 transition-all duration-200 pointer-events-none bg-black/95 text-white text-[10px] px-2.5 py-1.5 rounded-lg border border-white/20 whitespace-nowrap shadow-2xl',
                                isSelected
                                  ? 'opacity-100 scale-100 z-40 ring-1 ring-white/30'
                                  : 'opacity-0 scale-95 group-hover/bar:opacity-100 group-hover/bar:scale-100'
                              )}
                            >
                              <p className="font-bold flex items-center justify-center gap-1.5">
                                {bar.isToday && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block animate-pulse" />
                                )}
                                <span>{bar.fullDateLabel}</span>
                                {bar.isToday && (
                                  <span className="text-amber-400 font-black">(Сьогодні)</span>
                                )}
                              </p>
                              <p className="text-emerald-400 font-mono text-center">
                                {formatPrice(bar.revenue, 'pl')} {bar.count > 0 ? `(${bar.count} зам.)` : '(0 зам.)'}
                              </p>
                            </div>

                            {/* Стовпчик */}
                            <div className={cn(
                              'w-full bg-white/5 rounded-t-sm sm:rounded-t-md overflow-hidden flex flex-col justify-end h-full transition-all duration-200',
                              isSelected && 'ring-2 ring-white/70 ring-offset-1 ring-offset-[#0f0f17] brightness-125'
                            )}>
                              <div
                                style={{ height: `${heightPercent}%` }}
                                className={cn(
                                  'w-full transition-all duration-500 rounded-t-sm sm:rounded-t-md',
                                  bar.isToday
                                    ? bar.revenue > 0
                                      ? 'bg-gradient-to-t from-amber-500 via-amber-400 to-yellow-300 shadow-md shadow-amber-500/50'
                                      : 'bg-gradient-to-t from-amber-500/30 to-amber-400/60 border-t-2 border-amber-400'
                                    : bar.revenue > 0
                                      ? 'bg-gradient-to-t from-[#8b1419] to-[#e50914] group-hover/bar:brightness-125'
                                      : 'bg-white/10'
                                )}
                              />
                            </div>

                            {/* Дата та день тижня під стовпчиком (ховається для проміжних днів, коли стовпчиків багато) */}
                            <div className={cn(
                              'text-[10px] mt-2 font-mono text-center flex flex-col items-center leading-tight whitespace-nowrap',
                              bar.isToday ? 'text-amber-300 font-bold' : isSelected ? 'text-white font-bold' : 'text-zinc-500',
                              !showLabel && 'opacity-0 pointer-events-none select-none'
                            )}>
                              <span className={cn(
                                'text-[8px] sm:text-[9px] uppercase tracking-wider font-sans font-semibold',
                                bar.isToday ? 'text-amber-400 font-black' : isSelected ? 'text-zinc-200' : 'text-zinc-400'
                              )}>
                                {bar.isToday ? 'Сьогодні' : bar.dayName}
                              </span>
                              <span className={cn('text-[9px] sm:text-[10px]', (bar.isToday || isSelected) && 'font-black text-amber-300')}>
                                {bar.label}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 2. Піковий час замовлень */}
                <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                      Пікові години активності
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Коли клієнти замовляють суші найчастіше
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(Object.keys(statsData.hoursStats) as Array<keyof typeof statsData.hoursStats>).map((key) => {
                      const h = statsData.hoursStats[key];
                      const percent = statsData.ordersCount > 0 ? Math.round((h.count / statsData.ordersCount) * 100) : 0;

                      return (
                        <div key={key} className="p-3.5 rounded-xl bg-[#14141f] border border-white/5 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-mono font-bold text-white">{h.label}</span>
                            <span className="text-[10px] font-bold text-zinc-400">{percent}%</span>
                          </div>
                          <p className="text-[11px] text-zinc-500">{h.sub}</p>
                          <div className="text-sm font-black text-zinc-200">
                            {h.count} зам.
                          </div>
                          <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden mt-1">
                            <div
                              style={{ width: `${percent}%` }}
                              className="h-full bg-[#e50914] rounded-full transition-all"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Права частина (1/3): ТОП страв (вирівняна по висоті в рівень з нижнім краєм пікових годин) */}
              <div className="lg:col-span-1 flex flex-col w-full min-w-0 max-w-full">
                <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-6 flex flex-col justify-between h-full w-full min-w-0 overflow-hidden">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                          ТОП страв за продажами
                        </h3>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Фаворити клієнтів за обраний період
                        </p>
                      </div>
                      <Award className="w-4 h-4 text-amber-400 shrink-0" />
                    </div>

                    {statsData.topDishes.length === 0 ? (
                      <div className="py-20 text-center text-zinc-500 text-xs">
                        Ще немає даних про продані страви
                      </div>
                    ) : (
                      <div className="flex flex-col justify-between gap-2.5 sm:gap-3">
                        {statsData.topDishes.map((dish, rank) => {
                          const percent = Math.round((dish.count / statsData.maxDishCount) * 100);

                          return (
                            <div key={dish.id} className="p-2.5 sm:p-3 rounded-xl bg-[#14141f] border border-white/5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className={cn(
                                    'w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0',
                                    rank === 0 ? 'bg-amber-400 text-black' :
                                      rank === 1 ? 'bg-zinc-300 text-black' :
                                        rank === 2 ? 'bg-amber-700 text-white' :
                                          'bg-white/10 text-zinc-400'
                                  )}>
                                    {rank + 1}
                                  </span>
                                  {dish.image ? (
                                    <img
                                      src={dish.image}
                                      alt={dish.name}
                                      className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/10"
                                    />
                                  ) : (
                                    <div className="w-8 h-8 rounded-lg bg-black/40 border border-white/10 flex items-center justify-center text-xs shrink-0">
                                      🍣
                                    </div>
                                  )}
                                  <span className="text-xs font-bold text-white truncate">
                                    {dish.name}
                                  </span>
                                </div>

                                <div className="text-right shrink-0">
                                  <span className="text-xs font-black text-white">{dish.count} шт.</span>
                                </div>
                              </div>

                              <div className="flex items-center justify-between text-[10px] text-zinc-500">
                                <span>Виручка: {formatPrice(dish.revenue, 'pl')}</span>
                                <span>{percent}%</span>
                              </div>

                              <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
                                <div
                                  style={{ width: `${percent}%` }}
                                  className={cn(
                                    'h-full rounded-full transition-all',
                                    rank === 0 ? 'bg-gradient-to-r from-amber-400 to-[#e50914]' : 'bg-[#e50914]'
                                  )}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Нижній блок: Способи оплати та Спосіб отримання (розміщені під піковими годинами) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full min-w-0 max-w-full">
              {/* 1. Способи оплати */}
              {(() => {
                const totalPaidSum = statsData.paymentStats.blik.sum + statsData.paymentStats.cash.sum;
                const blikPercent = totalPaidSum > 0 ? Math.round((statsData.paymentStats.blik.sum / totalPaidSum) * 100) : 0;
                const cashPercent = totalPaidSum > 0 ? 100 - blikPercent : 0;

                return (
                  <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-6 space-y-4 flex flex-col justify-between w-full min-w-0 overflow-hidden">
                    <div>
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                        Способи оплати
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Структура платежів за обраний період
                      </p>
                    </div>

                    <div className="space-y-3 my-auto">
                      {[
                        {
                          key: 'blik',
                          label: 'Безготівковий',
                          subDetails: (
                            <div className="flex flex-col gap-1 text-[11px] text-zinc-400 mt-1.5">
                              <span className="inline-flex items-center gap-1.5">
                                <CreditCard className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                <span>Термінал (карта)</span>
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded text-[8px] font-black bg-black text-white leading-none tracking-wider">
                                  BLIK
                                </span>
                                <span>BLIK</span>
                              </span>
                            </div>
                          ),
                          data: statsData.paymentStats.blik,
                          itemPercent: blikPercent,
                        },
                        {
                          key: 'cash',
                          label: 'Готівка',
                          icon: <Banknote className="w-4 h-4 text-emerald-400 shrink-0" />,
                          data: statsData.paymentStats.cash,
                          itemPercent: cashPercent,
                        },
                      ].map((m) => {
                        return (
                          <div key={m.key} className="p-3 rounded-xl bg-[#14141f] border border-white/5 space-y-2">
                            <div className="flex items-start justify-between text-xs gap-2">
                              <div className="min-w-0">
                                <span className="flex items-center gap-2 font-bold text-zinc-300">
                                  {'icon' in m && m.icon}
                                  <span>{m.label}</span>
                                </span>
                                {m.subDetails}
                              </div>
                              <span className="font-mono font-bold text-white shrink-0 text-right">
                                {formatPrice(m.data.sum, 'pl')}
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
                              <span>{m.data.count} замовлень</span>
                              <span>{m.itemPercent}% від виручки</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Загальна шкала співвідношення способів оплати */}
                    <div className="space-y-1.5 pt-2 border-t border-white/5">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400 font-medium">
                        <span className="flex items-center gap-1.5 text-zinc-300">
                          <span className="w-2 h-2 rounded-full bg-blue-500" />
                          Безготівковий ({blikPercent}%)
                        </span>
                        <span className="flex items-center gap-1.5 text-zinc-300">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          Готівка ({cashPercent}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden flex">
                        <div style={{ width: `${blikPercent}%` }} className="h-full bg-blue-500 transition-all" />
                        <div style={{ width: `${cashPercent}%` }} className="h-full bg-emerald-500 transition-all" />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 2. База клієнтів (Зареєстровані vs Гості з Supabase) */}
              {(() => {
                const totalBase = customerBaseCounts.registered + customerBaseCounts.guests;
                const regPercent = totalBase > 0 ? Math.round((customerBaseCounts.registered / totalBase) * 100) : 0;
                const guestPercent = totalBase > 0 ? 100 - regPercent : 0;

                return (
                  <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-6 space-y-4 flex flex-col justify-between w-full min-w-0 overflow-hidden">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                          База клієнтів
                        </h3>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Структура зареєстрованих та гостей
                        </p>
                      </div>
                      <span className="text-xs font-mono font-bold text-purple-400 bg-purple-500/10 border border-purple-500/20 px-2.5 py-1 rounded-lg shrink-0 whitespace-nowrap">
                        {totalBase} всього
                      </span>
                    </div>

                    <div className="space-y-3 my-auto">
                      <div className="p-3 rounded-xl bg-[#14141f] border border-white/5 space-y-2">
                        <div className="flex items-start justify-between text-xs gap-2">
                          <div className="min-w-0">
                            <span className="flex items-center gap-2 font-bold text-zinc-300">
                              <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                              <span>Зареєстровані</span>
                            </span>
                            <div className="text-[11px] text-zinc-400 mt-1">
                              Клієнти з профілем
                            </div>
                          </div>
                          <span className="font-mono font-bold text-white shrink-0 text-right text-sm sm:text-base">
                            {customerBaseCounts.isLoading ? '...' : customerBaseCounts.registered}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
                          <span>Акаунти в базі</span>
                          <span>{regPercent}% від бази</span>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#14141f] border border-white/5 space-y-2">
                        <div className="flex items-start justify-between text-xs gap-2">
                          <div className="min-w-0">
                            <span className="flex items-center gap-2 font-bold text-zinc-300">
                              <Users className="w-4 h-4 text-purple-400 shrink-0" />
                              <span>Гості (без реєстрації)</span>
                            </span>
                            <div className="text-[11px] text-zinc-400 mt-1">
                              Швидкі замовлення за телефоном
                            </div>
                          </div>
                          <span className="font-mono font-bold text-white shrink-0 text-right text-sm sm:text-base">
                            {customerBaseCounts.isLoading ? '...' : customerBaseCounts.guests}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
                          <span>Унікальні номери</span>
                          <span>{guestPercent}% від бази</span>
                        </div>
                      </div>
                    </div>

                    {/* Загальна шкала співвідношення */}
                    <div className="space-y-1.5 pt-2 border-t border-white/5">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400 font-medium">
                        <span className="flex items-center gap-1.5 text-zinc-300">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          Зареєстровані ({regPercent}%)
                        </span>
                        <span className="flex items-center gap-1.5 text-zinc-300">
                          <span className="w-2 h-2 rounded-full bg-purple-400" />
                          Гості ({guestPercent}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden flex">
                        <div style={{ width: `${regPercent}%` }} className="h-full bg-emerald-500 transition-all" />
                        <div style={{ width: `${guestPercent}%` }} className="h-full bg-purple-500 transition-all" />
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* 4. РОЗДІЛ: МАРКЕТИНГ & ДОСТАВКА */}
        {activeTab === 'marketing' && (
          <div className="space-y-5 sm:space-y-6 w-full min-w-0 max-w-full">
            {/* -1. КАЛЕНДАР РОБОТИ, ЗАКРИТИХ ДНІВ ТА ПЕРЕДЗАМОВЛЕНЬ */}
            <div className="bg-[#0f0f17] border border-sky-500/35 rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_10px_35px_rgba(14,165,233,0.08)]">
              <div
                className={cn(
                  'flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                  isMktCalendarExpanded && 'pb-3.5 border-b border-white/10'
                )}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-5 h-5 text-sky-400 shrink-0" />
                    <h3 className="text-sm sm:text-lg font-black text-white uppercase tracking-wider leading-tight">
                      Календар роботи та передзамовлень
                    </h3>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Керуйте вихідними та днями передзамовлень одним кліком — зміни зберігаються миттєво. Режим «Тільки на сьогодні» вимикає календар майбутніх дат і приймає замовлення лише на поточний день.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 self-start sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsMktCalendarExpanded((prev) => !prev)}
                    style={{
                      clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                    }}
                    className={cn(
                      'order-2 sm:order-1 group flex items-center gap-2 px-3 py-1.5 border text-xs font-extrabold uppercase tracking-wider transition-all duration-200 cursor-pointer select-none active:scale-95',
                      isMktCalendarExpanded
                        ? 'bg-sky-500 border-sky-300 text-black shadow-md shadow-sky-500/30'
                        : 'bg-gradient-to-r from-sky-500/15 via-[#131722] to-[#141422] hover:from-sky-500/25 border-sky-500/45 hover:border-sky-400 text-zinc-100'
                    )}
                  >
                    <Calendar className={cn('w-3.5 h-3.5', isMktCalendarExpanded ? 'text-black' : 'text-sky-400')} />
                    <span>{isMktCalendarExpanded ? 'Згорнути календар' : 'Налаштувати дні'}</span>
                    {(mktStoreCalendar.closedDates.length + mktStoreCalendar.preorderDates.length) > 0 && (
                      <span
                        className={cn(
                          'px-1.5 py-0.2 rounded text-[10px] font-black',
                          isMktCalendarExpanded
                            ? 'bg-black/20 text-black'
                            : 'bg-sky-500/25 text-sky-300 border border-sky-500/40'
                        )}
                      >
                        {mktStoreCalendar.closedDates.length + mktStoreCalendar.preorderDates.length}
                      </span>
                    )}
                    <ChevronDown
                      className={cn(
                        'w-3.5 h-3.5 transition-transform duration-200',
                        isMktCalendarExpanded ? 'text-black rotate-180' : 'text-sky-400'
                      )}
                    />
                  </button>

                  {/* Швидкий тумблер "Приймаємо тільки на сьогодні" */}
                  <div className="order-1 sm:order-2 flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={mktStoreCalendar.onlyTodayMode}
                      onClick={async () => {
                        const nextCal: StoreCalendarConfig = {
                          ...normalizeStoreCalendar(mktStoreCalendar),
                          onlyTodayMode: !mktStoreCalendar.onlyTodayMode,
                        };
                        setMktStoreCalendar(nextCal);
                        updateSettings({ storeCalendar: nextCal });
                        const ok = await saveStoreSettings({ storeCalendar: nextCal });
                        if (ok) hasUnsavedMktCalendarChangesRef.current = false;
                        showToast(
                          nextCal.onlyTodayMode
                            ? 'Увімкнено: приймаємо замовлення ТІЛЬКИ на сьогодні!'
                            : 'Вимкнено: календар доступний для замовлень наперед'
                        );
                      }}
                      className={cn(
                        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none border border-white/15',
                        mktStoreCalendar.onlyTodayMode
                          ? 'bg-sky-500 shadow-sm shadow-sky-500/40'
                          : 'bg-zinc-700'
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 ease-in-out',
                          mktStoreCalendar.onlyTodayMode ? 'translate-x-4' : 'translate-x-0'
                        )}
                      />
                    </button>
                    <span className="text-xs font-bold text-zinc-300 select-none">
                      Тільки на сьогодні
                    </span>
                  </div>
                </div>
              </div>

              {isMktCalendarExpanded && (
                <div className="w-full max-w-md mx-auto space-y-2.5">
                  <StoreCalendarPicker
                    mode="admin"
                    locale="uk"
                    config={mktStoreCalendar}
                    onChangeConfig={async (next) => {
                      const clean = normalizeStoreCalendar(next);
                      setMktStoreCalendar(clean);
                      updateSettings({ storeCalendar: clean });
                      const ok = await saveStoreSettings({ storeCalendar: clean });
                      if (ok) {
                        hasUnsavedMktCalendarChangesRef.current = false;
                        showToast('Календар збережено');
                      }
                    }}
                  />
                  <p className="text-[11px] text-zinc-400 text-center">
                    Клік по даті додає позначку, повторний клік — знімає. Усі зміни одразу застосовуються на сайті.
                  </p>
                </div>
              )}
            </div>

            {/* 0. ГОЛОВНИЙ БЛОК: КОНСТРУКТОР АКЦІЙНИХ КОМБО-НАБОРІВ ДО ПОДІЙ (1+1 ... до 5) */}
            <div className="bg-[#0f0f17] border border-[#e50914]/35 rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_10px_35px_rgba(229,9,20,0.08)]">
              {/* Шапка конструктора + Кнопка згортання/розгортання + Тумблер ВКЛ / ВИКЛ */}
              <div
                className={cn(
                  'flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                  isMktEventExpanded && 'pb-3.5 border-b border-white/10'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm sm:text-lg font-black text-white uppercase tracking-wider">
                    Акційні Комбо-Набори до Подій (Конструктор 1+1)
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-3 self-start sm:self-center shrink-0">
                  {/* Стильна самурайська кнопка розгортання / згортання конструктора наборів */}
                  <button
                    type="button"
                    onClick={() => setIsMktEventExpanded((prev) => !prev)}
                    style={{
                      clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                    }}
                    className={cn(
                      'order-2 sm:order-1 group flex items-center gap-2 px-3 py-1.5 border text-xs font-extrabold uppercase tracking-wider transition-all duration-200 cursor-pointer select-none active:scale-95',
                      isMktEventExpanded
                        ? 'bg-[#e50914] border-[#ff4d58] text-white shadow-md shadow-[#e50914]/35'
                        : 'bg-gradient-to-r from-[#e50914]/15 via-[#17131d] to-[#141422] hover:from-[#e50914]/25 border-[#e50914]/45 hover:border-[#e50914] text-zinc-100 shadow-sm shadow-[#e50914]/15'
                    )}
                  >
                    <LayoutGrid
                      className={cn(
                        'w-3.5 h-3.5 transition-transform duration-200',
                        isMktEventExpanded ? 'text-white rotate-90' : 'text-[#ff4d58] group-hover:scale-110'
                      )}
                    />
                    <span>
                      {isMktEventExpanded ? 'Згорнути конструктор' : 'Налаштувати набори'}
                    </span>
                    <span
                      className={cn(
                        'px-1.5 py-0.2 rounded text-[10px] font-black',
                        isMktEventExpanded
                          ? 'bg-black/30 text-white'
                          : 'bg-[#e50914]/25 text-[#ff4d58] border border-[#e50914]/40'
                      )}
                    >
                      {mktEventCombos.length}
                    </span>
                    <ChevronDown
                      className={cn(
                        'w-3.5 h-3.5 transition-transform duration-200',
                        isMktEventExpanded ? 'text-white rotate-180' : 'text-[#ff4d58]'
                      )}
                    />
                  </button>

                  {/* Компактний акуратний тумблер увімкнення/вимкнення події (як в інших блоках маркетингу) */}
                  <div className="order-1 sm:order-2 flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={mktEventEnabled}
                      onClick={async () => {
                        const nextEnabled = !mktEventEnabled;
                        setMktEventEnabled(nextEnabled);
                        const universalName = mktEventNamePl.trim() || 'BLACK FRIDAY';
                        const payload: EventCombosPromo = {
                          enabled: nextEnabled,
                          eventName: {
                            pl: universalName,
                            uk: universalName,
                          },
                          combos: mktEventCombos,
                        };
                        updateSettings({ eventCombosPromo: payload });
                        await saveStoreSettings({ eventCombosPromo: payload });
                        showToast(
                          nextEnabled
                            ? `Подію "${payload.eventName.pl}" увімкнено на сайті!`
                            : 'Акційну подію вимкнено на сайті'
                        );
                      }}
                      className={cn(
                        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none border border-white/15',
                        mktEventEnabled
                          ? 'bg-emerald-500 shadow-sm shadow-emerald-500/40'
                          : 'bg-zinc-700'
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 ease-in-out',
                          mktEventEnabled ? 'translate-x-4' : 'translate-x-0'
                        )}
                      />
                    </button>
                    <span className="text-xs font-bold text-zinc-300 select-none">
                      {mktEventEnabled ? 'Увімкнено' : 'Вимкнено'}
                    </span>
                  </div>
                </div>
              </div>

              {isMktEventExpanded && (
                <>
                  {/* Єдине універсальне поле назви події */}
                  <div className="p-3.5 sm:p-4 bg-[#141420] border border-white/8 rounded-xl">
                    <label className="text-xs font-bold text-zinc-300 block mb-1.5">
                      Назва події
                    </label>
                    <input
                      type="text"
                      value={mktEventNamePl}
                      onChange={(e) => {
                        const val = e.target.value;
                        hasUnsavedMktEventChangesRef.current = true;
                        setMktEventNamePl(val);
                        setMktEventNameUk(val);
                      }}
                      placeholder="Наприклад: BLACK FRIDAY"
                      className="w-full sm:max-w-md bg-[#1b1b2a] border border-white/15 focus:border-[#e50914] rounded-lg px-3.5 py-2 text-sm text-white font-black uppercase tracking-wider focus:outline-none"
                    />
                  </div>

                  {/* Список комбо-наборів (шаблон: 1 позиція + 1 позиція ... до 5 позицій) */}
                  <div className="space-y-4">
                    {mktEventCombos.map((combo, comboIdx) => {
                      const slots = combo.slots || [];
                      const allCurrentSlotsFilled = slots.every(
                        (s) => Array.isArray(s.productIds) && Boolean(s.productIds[0])
                      );
                      const canAddMoreSlots = slots.length < 5 && allCurrentSlotsFilled;

                      // Розрахунок вартості набору для прев'ю в адмінці
                      const baseSum = slots.reduce((acc, s) => {
                        const firstProdId = s.productIds?.[0];
                        if (!firstProdId) return acc;
                        const found = products.find((p) => p.id === firstProdId);
                        return acc + (found?.price || 0);
                      }, 0);
                      const disc = Math.max(1, Math.min(90, Number(combo.discountPercent) || 10));
                      const finalSum = Math.round(baseSum * (1 - disc / 100));
                      const savedSum = Math.max(0, baseSum - finalSum);

                      return (
                        <div
                          key={combo.id}
                          className="p-3.5 sm:p-4 bg-[#141420] border border-white/10 hover:border-[#e50914]/40 rounded-2xl space-y-3.5 transition-all"
                        >
                          {/* Верхній рядок набору: Номер + Кнопки порядку + Інпут % знижки + Прев'ю ціни + Видалити набір */}
                          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              {/* Кнопки зміни послідовності (Вгору / Вниз) */}
                              {mktEventCombos.length > 1 && (
                                <div className="flex items-center gap-1 bg-[#0d0d15] p-1 rounded-lg border border-white/10">
                                  <button
                                    type="button"
                                    disabled={comboIdx === 0}
                                    onClick={() => {
                                      if (comboIdx === 0) return;
                                      hasUnsavedMktEventChangesRef.current = true;
                                      setMktEventCombos((prev) => {
                                        const next = [...prev];
                                        const temp = next[comboIdx - 1];
                                        next[comboIdx - 1] = next[comboIdx];
                                        next[comboIdx] = temp;
                                        return next;
                                      });
                                    }}
                                    title="Перемістити набір вище"
                                    className="w-6 h-6 rounded bg-white/5 hover:bg-white/15 disabled:opacity-25 disabled:pointer-events-none text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <ChevronDown className="w-3.5 h-3.5 rotate-180" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={comboIdx === mktEventCombos.length - 1}
                                    onClick={() => {
                                      if (comboIdx >= mktEventCombos.length - 1) return;
                                      hasUnsavedMktEventChangesRef.current = true;
                                      setMktEventCombos((prev) => {
                                        const next = [...prev];
                                        const temp = next[comboIdx + 1];
                                        next[comboIdx + 1] = next[comboIdx];
                                        next[comboIdx] = temp;
                                        return next;
                                      });
                                    }}
                                    title="Перемістити набір нижче"
                                    className="w-6 h-6 rounded bg-white/5 hover:bg-white/15 disabled:opacity-25 disabled:pointer-events-none text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              <span className="px-2.5 py-1 rounded-lg bg-[#e50914] text-white text-xs font-black uppercase tracking-wider shadow-sm shadow-[#e50914]/40">
                                Набір #{comboIdx + 1}
                              </span>
                              <span className="text-xs font-bold text-zinc-300">
                                Формат: <strong className="text-white">{slots.map(() => '1').join(' + ')}</strong> ({slots.length} поз.)
                              </span>
                              {baseSum > 0 && (
                                <div className="flex items-center gap-1.5 text-xs bg-[#0d0d15] px-2.5 py-1 rounded-lg border border-white/10">
                                  <span className="text-zinc-400 line-through">{baseSum} zł</span>
                                  <span className="text-zinc-500">➔</span>
                                  <span className="text-emerald-400 font-black">{finalSum} zł</span>
                                  <span className="text-[11px] text-amber-400 font-bold">(-{savedSum} zł)</span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2.5 flex-wrap">
                              {/* Інпут відсотка знижки */}
                              <div className="flex items-center gap-1.5 bg-[#0d0d15] px-2.5 py-1.5 rounded-xl border border-white/10">
                                <span className="text-xs font-bold text-zinc-300">Знижка:</span>
                                <input
                                  type="number"
                                  min="1"
                                  max="90"
                                  step="1"
                                  value={combo.discountPercent}
                                  onChange={(e) => {
                                    const val = Math.max(1, Math.min(90, Number(e.target.value) || 0));
                                    hasUnsavedMktEventChangesRef.current = true;
                                    setMktEventCombos((prev) =>
                                      prev.map((c) => (c.id === combo.id ? { ...c, discountPercent: val } : c))
                                    );
                                  }}
                                  className="w-14 bg-[#1b1b2a] border border-[#e50914]/50 focus:border-[#e50914] rounded-lg px-2 py-1 text-center text-xs sm:text-sm text-white font-black focus:outline-none"
                                />
                                <span className="text-xs font-black text-[#ff4d58]">%</span>
                              </div>

                              {/* Кнопка видалення комбо-набору */}
                              <button
                                type="button"
                                onClick={() => {
                                  if (mktEventCombos.length <= 1) {
                                    showToast('Має залишитися хоча б 1 набір у події');
                                    return;
                                  }
                                  hasUnsavedMktEventChangesRef.current = true;
                                  setMktEventCombos((prev) => prev.filter((c) => c.id !== combo.id));
                                }}
                                title="Видалити цей набір"
                                className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Ячейки вибору страв: 1 позиція + 1 позиція (+ ще до 5 позицій) */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 items-stretch">
                            {slots.map((slot, slotIdx) => {
                              const prodId = slot.productIds?.[0] || '';
                              const selectedProd = prodId ? products.find((p) => p.id === prodId) : undefined;

                              return (
                                <div
                                  key={slotIdx}
                                  className={cn(
                                    'p-3 rounded-xl border flex flex-col justify-between gap-2.5 relative transition-all',
                                    selectedProd
                                      ? 'bg-[#0f0f18] border-white/10'
                                      : 'bg-[#171219] border-dashed border-[#e50914]/50'
                                  )}
                                >
                                  <div className="space-y-2.5">
                                    {/* Шапка ячейки */}
                                    <div className="flex items-center justify-between gap-1.5">
                                      <div className="flex items-center gap-1.5">
                                        <span className="w-5 h-5 rounded-md bg-[#e50914]/20 border border-[#e50914]/50 text-[#ff4d58] text-[11px] font-black flex items-center justify-center">
                                          {slotIdx + 1}
                                        </span>
                                        <span className="text-xs font-extrabold text-white">
                                          Позиція #{slotIdx + 1}
                                        </span>
                                      </div>

                                      {/* Видалення додаткової ячейки (доступно якщо ячейок > 2) */}
                                      {slots.length > 2 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            hasUnsavedMktEventChangesRef.current = true;
                                            setMktEventCombos((prev) =>
                                              prev.map((c) =>
                                                c.id === combo.id
                                                  ? { ...c, slots: c.slots.filter((_, idx) => idx !== slotIdx) }
                                                  : c
                                              )
                                            );
                                          }}
                                          title="Прибрати цю ячейку з набору"
                                          className="text-zinc-500 hover:text-red-400 p-0.5 cursor-pointer transition-colors"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>

                                    {/* Вміст ячейки: Обрана страва АБО селектор вибору нової страви */}
                                    {selectedProd ? (
                                      <div className="space-y-2 bg-[#161624] p-2.5 rounded-lg border border-white/10">
                                        <div className="flex items-center gap-2 min-w-0">
                                          {selectedProd.image ? (
                                            <img
                                              src={selectedProd.image}
                                              alt={selectedProd.name.uk || selectedProd.name.pl}
                                              className="w-10 h-10 rounded-lg object-cover shrink-0 border border-white/10"
                                            />
                                          ) : (
                                            <div className="w-10 h-10 rounded-lg bg-black/40 flex items-center justify-center text-sm shrink-0">
                                              🍣
                                            </div>
                                          )}
                                          <div className="min-w-0 flex-1">
                                            <p className="text-xs font-bold text-white truncate">
                                              {selectedProd.name.uk || selectedProd.name.pl}
                                            </p>
                                            <div className="flex items-center gap-1.5 mt-0.5">
                                              {selectedProd.sku && (
                                                <span className="text-[10px] font-bold text-zinc-400">
                                                  #{selectedProd.sku}
                                                </span>
                                              )}
                                              <span className="text-xs font-black text-amber-400">
                                                {selectedProd.price} zł
                                              </span>
                                            </div>
                                          </div>
                                        </div>

                                        {/* Селект для швидкої заміни позиції */}
                                        <select
                                          value={prodId}
                                          onChange={(e) => {
                                            const newId = e.target.value;
                                            hasUnsavedMktEventChangesRef.current = true;
                                            setMktEventCombos((prev) =>
                                              prev.map((c) => {
                                                if (c.id !== combo.id) return c;
                                                const nextSlots = c.slots.map((s, sIdx) =>
                                                  sIdx === slotIdx ? { productIds: newId ? [newId] : [] } : s
                                                );
                                                return { ...c, slots: nextSlots };
                                              })
                                            );
                                          }}
                                          className="w-full bg-[#0f0f18] border border-white/10 focus:border-[#e50914] rounded-md px-2 py-1.5 text-[11px] text-white focus:outline-none cursor-pointer"
                                        >
                                          {products.map((p) => (
                                            <option key={p.id} value={p.id}>
                                              {p.name.uk || p.name.pl} (#{p.sku || '—'}) — {p.price} zł
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    ) : (
                                      <div className="space-y-2 bg-[#161624] p-2.5 rounded-lg border border-[#e50914]/30">
                                        <p className="text-[11px] font-bold text-[#ff4d58]">
                                          Оберіть страву з меню:
                                        </p>
                                        <select
                                          value=""
                                          onChange={(e) => {
                                            const newId = e.target.value;
                                            if (!newId) return;
                                            hasUnsavedMktEventChangesRef.current = true;
                                            setMktEventCombos((prev) =>
                                              prev.map((c) => {
                                                if (c.id !== combo.id) return c;
                                                const nextSlots = c.slots.map((s, sIdx) =>
                                                  sIdx === slotIdx ? { productIds: [newId] } : s
                                                );
                                                return { ...c, slots: nextSlots };
                                              })
                                            );
                                          }}
                                          className="w-full bg-[#0f0f18] border border-[#e50914]/50 focus:border-[#e50914] rounded-md px-2 py-2 text-xs text-white focus:outline-none cursor-pointer"
                                        >
                                          <option value="">-- Оберіть позицію з меню --</option>
                                          {products.map((p) => (
                                            <option key={p.id} value={p.id}>
                                              {p.name.uk || p.name.pl} (#{p.sku || '—'}) — {p.price} zł
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}
                                  </div>

                                  {/* Кнопка видалення позиції з ячейки, щоб обрати нову (або прибрати додаткову ячейку) */}
                                  {selectedProd && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        hasUnsavedMktEventChangesRef.current = true;
                                        setMktEventCombos((prev) =>
                                          prev.map((c) => {
                                            if (c.id !== combo.id) return c;
                                            const nextSlots = c.slots.map((s, sIdx) =>
                                              sIdx === slotIdx ? { productIds: [] } : s
                                            );
                                            return { ...c, slots: nextSlots };
                                          })
                                        );
                                      }}
                                      className="w-full py-1.5 px-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-[11px] font-bold text-red-300 hover:text-red-200 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Видалити позицію</span>
                                    </button>
                                  )}
                                </div>
                              );
                            })}

                            {/* Кнопка-віконце "+ Додати ще 1 позицію (до 5)", коли попередні ячейки заповнені */}
                            {canAddMoreSlots && (
                              <button
                                type="button"
                                onClick={() => {
                                  hasUnsavedMktEventChangesRef.current = true;
                                  setMktEventCombos((prev) =>
                                    prev.map((c) =>
                                      c.id === combo.id
                                        ? { ...c, slots: [...c.slots, { productIds: [] }] }
                                        : c
                                    )
                                  );
                                }}
                                className="p-4 rounded-xl border-2 border-dashed border-white/15 hover:border-[#e50914] bg-[#0f0f18]/50 hover:bg-[#e50914]/10 transition-all cursor-pointer flex flex-col items-center justify-center gap-2 min-h-[140px] group"
                              >
                                <div className="w-9 h-9 rounded-full bg-[#e50914]/20 border border-[#e50914]/40 group-hover:bg-[#e50914] text-[#ff4d58] group-hover:text-white flex items-center justify-center transition-colors">
                                  <Plus className="w-5 h-5" />
                                </div>
                                <span className="text-xs font-black text-zinc-300 group-hover:text-white uppercase tracking-wider text-center">
                                  + Додати позицію #{slots.length + 1}
                                </span>
                                <span className="text-[10px] text-zinc-500 text-center">
                                  (до 5 позицій у наборі)
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Нижня панель дій конструктора: Додати новий комбо-набір + Зберегти */}
                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const newCombo: PromoComboItem = {
                            id: `combo-${Date.now()}`,
                            slots: [
                              { productIds: [] },
                              { productIds: [] },
                            ],
                            discountPercent: 15,
                          };
                          hasUnsavedMktEventChangesRef.current = true;
                          setMktEventCombos((prev) => [...prev, newCombo]);
                        }}
                        style={{
                          clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                        }}
                        className="px-4 py-2.5 bg-[#1b1b2a] hover:bg-[#252538] border border-white/15 hover:border-[#e50914] text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4 text-[#e50914]" />
                        <span>Додати новий набір (1 + 1)</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const universalName = mktEventNamePl.trim() || 'BLACK FRIDAY';
                        const payload: EventCombosPromo = {
                          enabled: mktEventEnabled,
                          eventName: {
                            pl: universalName,
                            uk: universalName,
                          },
                          combos: mktEventCombos,
                        };
                        updateSettings({ eventCombosPromo: payload });
                        const ok = await saveStoreSettings({ eventCombosPromo: payload });
                        if (ok) {
                          hasUnsavedMktEventChangesRef.current = false;
                        }
                        showToast(
                          ok
                            ? `Акційні набори "${universalName}" успішно збережено!`
                            : 'Збережено локально'
                        );
                      }}
                      style={{
                        clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                      }}
                      className="w-full sm:w-auto px-6 py-2.5 bg-[#e50914] hover:bg-[#f4222d] text-white font-black text-xs sm:text-sm uppercase tracking-wider transition-all cursor-pointer shadow-lg shadow-[#e50914]/35 active:scale-98 flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4" />
                      <span>Зберегти акційні набори</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Верхній ряд: Зони доставки та Акція (однакової висоти) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-stretch">
              {/* 1. Блок тарифів та зон доставки */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-white/10">
                    <Truck className="w-5 h-5 text-[#e50914]" />
                    <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                      Зони та вартість доставки
                    </h3>
                  </div>

                  <div className="space-y-2.5">
                    {/* Безкоштовна доставка */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-white">
                          Безкоштовна доставка
                        </span>
                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                          Свідниця
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-bold text-zinc-400 uppercase">від:</span>
                        <input
                          type="number"
                          min="0"
                          step="5"
                          value={mktCityThreshold}
                          onChange={(e) => setMktCityThreshold(Number(e.target.value))}
                          className="w-20 sm:w-24 bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-1.5 text-right text-sm text-white font-black focus:outline-none"
                        />
                        <span className="text-xs font-bold text-zinc-400">zł</span>
                      </div>
                    </div>

                    {/* Стандартна ціна по місту */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-white">
                          Стандартна доставка
                        </span>
                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 border border-white/15 shrink-0">
                          Свідниця
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={mktCityFee}
                          onChange={(e) => setMktCityFee(Number(e.target.value))}
                          className="w-20 sm:w-24 bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-1.5 text-right text-sm text-white font-black focus:outline-none"
                        />
                        <span className="text-xs font-bold text-zinc-400">zł</span>
                      </div>
                    </div>

                    {/* За місто */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-white">
                          За місто (до {mktMaxDeliveryKm} км)
                        </span>
                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                          завжди платна
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={mktSuburb10kmFee}
                          onChange={(e) => setMktSuburb10kmFee(Number(e.target.value))}
                          className="w-20 sm:w-24 bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-1.5 text-right text-sm text-white font-black focus:outline-none"
                        />
                        <span className="text-xs font-bold text-zinc-400">zł</span>
                      </div>
                    </div>

                    {/* Максимальний радіус доставки */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-white">
                          Радіус доставки за місто
                        </span>
                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30 shrink-0">
                          від закладу
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="1"
                          max="50"
                          step="1"
                          value={mktMaxDeliveryKm}
                          onChange={(e) => setMktMaxDeliveryKm(Number(e.target.value))}
                          className="w-20 sm:w-24 bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-1.5 text-right text-sm text-white font-black focus:outline-none"
                        />
                        <span className="text-xs font-bold text-zinc-400">км</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/5 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const normalizedRadius = Math.max(1, Math.min(50, Math.round(Number(mktMaxDeliveryKm) || 12)));
                      const nextDelivery = {
                        cityFreeThreshold: Number(mktCityThreshold),
                        cityStandardFee: Number(mktCityFee),
                        suburb10kmFee: Number(mktSuburb10kmFee),
                        maxDeliveryKm: normalizedRadius,
                      };
                      setMktMaxDeliveryKm(normalizedRadius);
                      updateSettings(nextDelivery);
                      const ok = await saveStoreSettings(nextDelivery);
                      showToast(
                        ok
                          ? 'Тарифи та радіус доставки успішно збережено для всіх клієнтів!'
                          : 'Збережено локально (помилка синхронізації з базою)'
                      );
                    }}
                    style={{
                      clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                    }}
                    className="w-full sm:w-auto px-5 py-2 bg-[#e50914] hover:bg-[#f4222d] text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-[#e50914]/30 active:scale-98 flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>Зберегти тарифи доставки</span>
                  </button>
                </div>
              </div>

              {/* 2. Блок Акції "Рол у подарунок" */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
                    <div className="flex items-center gap-2.5">
                      <Gift className="w-5 h-5 text-amber-400" />
                      <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                        Акція: Рол у подарунок
                      </h3>
                    </div>

                    {/* Тумблер активності акції */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={mktGiftEnabled}
                        onClick={() => setMktGiftEnabled(!mktGiftEnabled)}
                        className={cn(
                          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none border border-white/15',
                          mktGiftEnabled
                            ? 'bg-emerald-500 shadow-sm shadow-emerald-500/40'
                            : 'bg-zinc-700'
                        )}
                      >
                        <span
                          className={cn(
                            'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 ease-in-out',
                            mktGiftEnabled ? 'translate-x-4' : 'translate-x-0'
                          )}
                        />
                      </button>
                      <span className="text-xs font-bold text-zinc-300 select-none">
                        {mktGiftEnabled ? 'Увімкнено' : 'Вимкнено'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {/* Мінімальна сума для подарунка */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-xs sm:text-sm font-bold text-white block">
                          Мінімальна сума для подарунка
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-tight">
                          Подарунковий рол автоматично додається за 0 zł
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="50"
                          step="10"
                          value={mktGiftMinAmount}
                          onChange={(e) => setMktGiftMinAmount(Number(e.target.value))}
                          className="w-20 sm:w-24 bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-1.5 text-right text-sm text-white font-black focus:outline-none"
                        />
                        <span className="text-xs font-bold text-zinc-400">zł</span>
                      </div>
                    </div>

                    {/* Вибір страви у подарунок */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs sm:text-sm font-bold text-white block">
                          Страва, що видається у подарунок
                        </label>
                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                          GRATIS (0 zł)
                        </span>
                      </div>
                      <select
                        value={mktGiftProductId}
                        onChange={(e) => setMktGiftProductId(e.target.value)}
                        className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-3 py-2 text-xs sm:text-sm text-white focus:outline-none cursor-pointer"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name.uk || p.name.pl} (код #{p.sku || (p as any).nutrition?.sku || '—'}) — {p.price} zł
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-zinc-400 leading-tight">
                        Обрана позиція додаватиметься в чеки для кухні з позначкою GRATIS.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/5 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const giftPromo = {
                        enabled: mktGiftEnabled,
                        minAmount: Number(mktGiftMinAmount),
                        productId: mktGiftProductId,
                      };
                      updateSettings({ giftPromo });
                      await saveStoreSettings({ giftPromo });
                      showToast('Налаштування подарункової акції збережено!');
                    }}
                    style={{
                      clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                    }}
                    className="w-full sm:w-auto px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-amber-500/25 active:scale-98 flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>Зберегти умови подарунка</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Нижній ряд: Знижка на перше замовлення та Сповіщення */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-stretch">
              {/* 3. Блок Акції "Знижка на перше замовлення" */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
                    <div className="flex items-center gap-2.5">
                      <Percent className="w-5 h-5 text-emerald-400" />
                      <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                        Знижка на 1-ше замовлення
                      </h3>
                    </div>

                    {/* Тумблер активності акції */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={mktFirstOrderEnabled}
                        onClick={() => setMktFirstOrderEnabled(!mktFirstOrderEnabled)}
                        className={cn(
                          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none border border-white/15',
                          mktFirstOrderEnabled
                            ? 'bg-emerald-500 shadow-sm shadow-emerald-500/40'
                            : 'bg-zinc-700'
                        )}
                      >
                        <span
                          className={cn(
                            'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 ease-in-out',
                            mktFirstOrderEnabled ? 'translate-x-4' : 'translate-x-0'
                          )}
                        />
                      </button>
                      <span className="text-xs font-bold text-zinc-300 select-none">
                        {mktFirstOrderEnabled ? 'Увімкнено' : 'Вимкнено'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {/* Розмір знижки у відсотках */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-xs sm:text-sm font-bold text-white block">
                          Розмір знижки на перше замовлення
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-tight">
                          Діє виключно для зареєстрованих клієнтів за їхнім номером телефону
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="1"
                          max="50"
                          step="1"
                          value={mktFirstOrderDiscount}
                          onChange={(e) => setMktFirstOrderDiscount(Number(e.target.value))}
                          className="w-20 sm:w-24 bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-1.5 text-right text-sm text-white font-black focus:outline-none"
                        />
                        <span className="text-xs font-bold text-zinc-400">%</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/5 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const promo = {
                        enabled: mktFirstOrderEnabled,
                        discountPercent: Number(mktFirstOrderDiscount) || 10,
                      };
                      updateSettings({ firstOrderPromo: promo });
                      await saveStoreSettings({ firstOrderPromo: promo });
                      showToast('Налаштування знижки на 1-ше замовлення збережено!');
                    }}
                    style={{
                      clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                    }}
                    className="w-full sm:w-auto px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-emerald-600/25 active:scale-98 flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>Зберегти знижку на 1-ше замовлення</span>
                  </button>
                </div>
              </div>

              {/* 3б. Блок Знижка на День народження (-10%) */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg">🎂</span>
                      <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                        Знижка на День народження
                      </h3>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={mktBirthdayEnabled}
                        onClick={() => setMktBirthdayEnabled(!mktBirthdayEnabled)}
                        className={cn(
                          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none border border-white/15',
                          mktBirthdayEnabled
                            ? 'bg-emerald-500 shadow-sm shadow-emerald-500/40'
                            : 'bg-zinc-700'
                        )}
                      >
                        <span
                          className={cn(
                            'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 ease-in-out',
                            mktBirthdayEnabled ? 'translate-x-4' : 'translate-x-0'
                          )}
                        />
                      </button>
                      <span className="text-xs font-bold text-zinc-300 select-none">
                        {mktBirthdayEnabled ? 'Увімкнено' : 'Вимкнено'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-xs sm:text-sm font-bold text-white block">
                          Розмір знижки імениннику
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-tight">
                          Чекбокс у кошику замовлення (не сумується із самовивозом -5%)
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="1"
                          max="50"
                          step="1"
                          value={mktBirthdayDiscount}
                          onChange={(e) => setMktBirthdayDiscount(Number(e.target.value))}
                          className="w-20 sm:w-24 bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-1.5 text-right text-sm text-white font-black focus:outline-none"
                        />
                        <span className="text-xs font-bold text-zinc-400">%</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/5 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const promo = {
                        enabled: mktBirthdayEnabled,
                        discountPercent: Number(mktBirthdayDiscount) || 10,
                      };
                      updateSettings({ birthdayPromo: promo });
                      await saveStoreSettings({ birthdayPromo: promo });
                      showToast('Налаштування знижки до Дня народження збережено!');
                    }}
                    style={{
                      clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                    }}
                    className="w-full sm:w-auto px-5 py-2 bg-[#e50914] hover:bg-[#f4222d] text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-[#e50914]/25 active:scale-98 flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>Зберегти знижку ДР</span>
                  </button>
                </div>
              </div>

              {/* 4. Блок сповіщень */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3.5">
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-white/10">
                    <BellRing className="w-5 h-5 text-emerald-400" />
                    <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                      Сповіщення про нові замовлення
                    </h3>
                  </div>

                  <div className="space-y-2.5">
                    {/* Звуковий сигнал */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                          <Volume2 className="w-4 h-4 text-[#e50914] shrink-0" />
                          Звуковий сигнал (дзвіночок)
                        </span>
                        <p className="text-[11px] text-zinc-400 leading-tight">
                          Ресторанний подвійний сигнал при надходженні нового замовлення
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            playOrderSound();
                            showToast('Звуковий сигнал перевірено! 🔔');
                          }}
                          title="Протестувати звук"
                          className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded text-xs font-bold cursor-pointer transition-colors"
                        >
                          🔔 Тест
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={mktSoundEnabled}
                          onClick={() => {
                            const next = !mktSoundEnabled;
                            setMktSoundEnabled(next);
                            updateSettings({ soundNotificationsEnabled: next });
                            showToast(next ? 'Звук замовлень увімкнено!' : 'Звук вимкнено');
                          }}
                          className={cn(
                            'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none border border-white/15',
                            mktSoundEnabled
                              ? 'bg-emerald-500 shadow-sm shadow-emerald-500/40'
                              : 'bg-zinc-700'
                          )}
                        >
                          <span
                            className={cn(
                              'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 ease-in-out',
                              mktSoundEnabled ? 'translate-x-4' : 'translate-x-0'
                            )}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Браузерні Push сповіщення */}
                    <div className="p-3 bg-[#141420] border border-white/5 rounded-xl flex items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                          <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                          Системні Push-сповіщення браузера
                        </span>
                        <p className="text-[11px] text-zinc-400 leading-tight">
                          {pushStatus === 'granted'
                            ? 'Статус: Активно! Працює навіть якщо вкладку згорнуто.'
                            : 'Дозвольте браузеру надсилати push-повідомлення.'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleRequestPush}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all shrink-0',
                          pushStatus === 'granted'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-[#e50914] text-white shadow-sm hover:bg-[#f4222d]'
                        )}
                      >
                        {pushStatus === 'granted' ? '✓ Активно' : 'Увімкнути Push'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. Резервне копіювання та відновлення (Supabase Бекап) */}
              <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <Database className="w-5 h-5 text-sky-400" />
                      <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                        Резервне копіювання бази
                      </h3>
                    </div>
                    <span className="text-[11px] text-zinc-400">
                      Страв: <strong className="text-white">{products.length}</strong> • Категорій: <strong className="text-white">{categories.length}</strong>
                    </span>
                  </div>

                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Збережіть бекап меню або всієї бази (разом із замовленнями та клієнтами) у JSON. За потреби всі таблиці можна відновити з файлу.
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBackupBusy}
                      onClick={() => handleDownloadBackup('menu')}
                      style={{
                        clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                      }}
                      className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Бекап меню</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBackupBusy}
                      onClick={() => handleDownloadBackup('full')}
                      style={{
                        clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                      }}
                      className="px-3.5 py-2 bg-[#1b1b2a] hover:bg-[#252538] border border-white/15 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <Database className="w-3.5 h-3.5 text-amber-400" />
                      <span>Уся база (JSON)</span>
                    </button>

                    <input
                      ref={backupRestoreInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleRestoreMenuFromFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isBackupBusy}
                      onClick={() => backupRestoreInputRef.current?.click()}
                      style={{
                        clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                      }}
                      className="px-3.5 py-2 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 disabled:opacity-50 text-emerald-300 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 ml-auto"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Відновити з файлу</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 5. РОЗДІЛ: НАЛАШТУВАННЯ */}
        {activeTab === 'settings' && (
          <div className="bg-[#0f0f17] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-lg font-black text-white uppercase tracking-wide">
                Налаштування системи
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Параметри підключення бази даних та закладу
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-white/10">
              <div className="p-4 bg-[#14141f] border border-white/10 rounded-xl">
                <span className="text-xs font-bold text-zinc-400 uppercase">Підключення Supabase</span>
                <p className="text-xs font-mono text-emerald-400 mt-1.5 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  czjqvocewhucknsrnese.supabase.co
                </p>
                <p className="text-[11px] text-zinc-500 mt-1">Статус: База даних активна, авторизація успішна.</p>
              </div>

              <div className="p-4 bg-[#14141f] border border-white/10 rounded-xl">
                <span className="text-xs font-bold text-zinc-400 uppercase">Обліковий запис</span>
                <p className="text-xs text-white font-semibold mt-1.5">
                  {session?.user?.email || email}
                </p>
                <p className="text-[11px] text-zinc-500 mt-1">Права доступу: Головний адміністратор</p>
              </div>
            </div>

            {/* Швидке скидання пароля клієнта в 1 клік */}
            <div className="pt-5 border-t border-white/10 space-y-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Скидання пароля клієнта</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Якщо клієнт забув пароль — введіть його номер телефону або e-mail, щоб миттєво видати тимчасовий пароль.
                </p>
              </div>

              <form onSubmit={handleAdminResetCustomerPassword} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={resetCustQuery}
                  onChange={(e) => {
                    setResetCustQuery(e.target.value);
                    if (resetCustError) setResetCustError('');
                  }}
                  placeholder="Напр.: 667014055 або client@email.com"
                  className="flex-1 bg-[#14141f] border border-white/10 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isResettingCustPass}
                  style={{
                    clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                  }}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shrink-0"
                >
                  {isResettingCustPass ? (
                    <span className="inline-block w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Скинути пароль</span>
                    </>
                  )}
                </button>
              </form>

              {resetCustError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{resetCustError}</span>
                </div>
              )}

              {resetCustResult && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-emerald-300 font-bold">
                      Пароль скинуто для: <span className="text-white">{resetCustResult.name}</span> ({resetCustResult.phone})
                    </div>
                    {resetCustResult.email && (
                      <span className="text-[11px] text-zinc-400">{resetCustResult.email}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-zinc-300">Новий тимчасовий пароль:</span>
                    <code className="px-3 py-1 rounded-lg bg-black/50 border border-emerald-500/40 text-emerald-300 font-mono font-black text-sm tracking-wider select-all">
                      {resetCustResult.tempPassword}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(resetCustResult.tempPassword);
                        setCopiedTempPass(true);
                        setTimeout(() => setCopiedTempPass(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 text-xs font-bold cursor-pointer transition-colors"
                    >
                      {copiedTempPass ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedTempPass ? 'Скопійовано!' : 'Копіювати'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Надішліть цей пароль клієнту (у Instagram / SMS). Після входу він зможе змінити його на свій у профілі.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* МОДАЛЬНЕ ВІКНО: СТВОРЕННЯ / РЕДАГУВАННЯ СТРАВИ */}
      {isModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md overflow-hidden overscroll-contain"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              clipPath: 'polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px)',
            }}
            className="relative w-full max-w-2xl max-h-[92dvh] bg-[#0e0e16] border border-white/20 shadow-2xl flex flex-col my-auto overscroll-contain"
          >
            {/* Фіксований заголовок */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0 bg-[#0e0e16]">
              <div>
                <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                  {editingProduct ? 'Редагувати страву' : 'Додати нову страву'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  ID: <span className="font-mono text-zinc-300">{formId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Скролабельний вміст форми */}
            <form id="product-form" onSubmit={handleSaveProduct} className="p-4 sm:p-6 overflow-y-auto overscroll-contain flex-1 space-y-4">
              {/* Блок категорії та фотографії страви (адаптивно: на комп'ютері в одному блоці праворуч від фото, на телефоні категорія зверху) */}
              <div className="bg-[#141420] border border-white/10 rounded-xl p-3 sm:p-4">
                <input
                  ref={modalFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleModalImageSelect}
                  className="hidden"
                />

                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                  {/* Колонка фото (з кнопками масштабу під ним): на комп'ютері ліворуч (sm:order-1), на мобілці під категорією (order-2) */}
                  <div className="order-2 sm:order-1 flex flex-col items-center shrink-0">
                    <div
                      onClick={() => modalFileInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsModalDragOver(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                        setIsModalDragOver(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsModalDragOver(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) {
                          if (!file.type.startsWith('image/')) {
                            setErrorMessage('Будь ласка, завантажуйте лише файли зображень (JPG, PNG, WEBP).');
                            return;
                          }
                          setFormImageFile(file);
                          const previewUrl = URL.createObjectURL(file);
                          setFormImagePreview(previewUrl);
                        }
                      }}
                      className={cn(
                        'relative group w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden shrink-0 flex items-center justify-center cursor-pointer transition-all border-2 border-dashed',
                        isModalDragOver
                          ? 'border-[#e50914] bg-[#e50914]/20 shadow-xl shadow-[#e50914]/25 scale-105'
                          : formImagePreview
                            ? 'border-white/20 hover:border-[#e50914] bg-[radial-gradient(circle_at_center,_rgba(255,255,255,0.08)_0%,_#07070b_70%)]'
                            : 'border-white/20 hover:border-[#e50914] bg-[#1a1a28] hover:bg-[#202032]'
                      )}
                      title="Натисніть для вибору або перетягніть нове фото"
                    >
                      {formImagePreview ? (
                        <>
                          <div
                            className="w-full h-full flex items-center justify-center transition-transform duration-200"
                            style={{ transform: `scale(${effectiveModalZoom})` }}
                          >
                            <img
                              src={formImagePreview}
                              alt="Прев'ю страви"
                              className="w-full h-full object-contain filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)] p-1.5"
                            />
                          </div>
                          {/* Оверлей при наведенні */}
                          <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 p-1 text-center">
                            <Upload className="w-4 h-4 text-white" />
                            <span className="text-[9px] font-bold text-white leading-tight">Змінити</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1 p-2 text-center">
                          <div className="w-7 h-7 rounded-full bg-white/5 flex items-center justify-center group-hover:bg-[#e50914]/20 group-hover:text-[#e50914] transition-colors text-zinc-400">
                            <ImageIcon className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-[10px] font-bold text-zinc-300 group-hover:text-white">
                            Додати фото
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Кнопки масштабу прямо під фото (+ - без показу значення) */}
                    <div className="flex items-center gap-1 mt-1.5 w-24 sm:w-28">
                      <button
                        type="button"
                        onClick={() => {
                          const cur = effectiveModalZoom;
                          const next = Math.max(0.6, Math.round((cur - 0.20) * 100) / 100);
                          setFormZoom(next);
                        }}
                        className="flex-1 h-7 rounded-md bg-[#1b1b2a] hover:bg-[#252538] text-white text-base font-bold font-mono border border-white/10 cursor-pointer active:scale-95 transition-all flex items-center justify-center select-none"
                        title="Зменшити масштаб"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cur = effectiveModalZoom;
                          const next = Math.min(2.6, Math.round((cur + 0.20) * 100) / 100);
                          setFormZoom(next);
                        }}
                        className="flex-1 h-7 rounded-md bg-[#1b1b2a] hover:bg-[#252538] text-white text-base font-bold font-mono border border-white/10 cursor-pointer active:scale-95 transition-all flex items-center justify-center select-none"
                        title="Збільшити масштаб"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Блок вибору категорії: на мобілці над фото (order-1), на комп'ютері праворуч від фото (sm:order-2) */}
                  <div className="order-1 sm:order-2 flex-1 w-full flex flex-col justify-center sm:self-center">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                        <FolderPlus className="w-3.5 h-3.5 text-[#e50914]" />
                        <span>Категорія меню *</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsAddCategoryModalOpen(true)}
                        className="text-[11px] text-[#e50914] hover:text-[#ff3344] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>+ Нова категорія</span>
                      </button>
                    </div>
                    <div className="relative z-30">
                      {/* Фірмова кнопка вибору категорії у стилі кнопки меню сайту */}
                      <button
                        type="button"
                        onClick={() => setIsFormCategoryDropdownOpen((prev) => !prev)}
                        style={{
                          clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                        }}
                        className={cn(
                          'w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer select-none active:scale-98 border shadow-sm',
                          isFormCategoryDropdownOpen
                            ? 'bg-[#181822] text-white border-[#e50914] shadow-md shadow-[#e50914]/25'
                            : 'bg-[#1b1b2a] hover:bg-[#222234] text-white border-white/15'
                        )}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <LayoutGrid className={cn('w-4 h-4 shrink-0 transition-transform duration-200', isFormCategoryDropdownOpen ? 'rotate-90 text-[#e50914]' : 'text-white')} />
                          <span className="truncate">
                            {categories.find((c) => c.id === formCategoryId)?.name.uk || categories.find((c) => c.id === formCategoryId)?.name.pl || 'Оберіть категорію'}
                          </span>
                          {categories.find((c) => c.id === formCategoryId) && (
                            <span className="text-[10px] text-zinc-400 font-mono">
                              ({products.filter((p) => p.categoryId === formCategoryId).length} поз.)
                            </span>
                          )}
                        </div>
                        <ChevronDown className={cn('w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200', isFormCategoryDropdownOpen ? 'rotate-180 text-white' : '')} />
                      </button>

                      {/* Прозорий бекдроп для закриття списку */}
                      {isFormCategoryDropdownOpen && (
                        <div
                          className="fixed inset-0 z-40 bg-transparent cursor-default"
                          onClick={() => setIsFormCategoryDropdownOpen(false)}
                        />
                      )}

                      {/* Фірмовий випадаючий самурайський список категорій: компактний, вміщується без скролу */}
                      {isFormCategoryDropdownOpen && (
                        <div
                          style={{
                            clipPath: 'polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px)',
                          }}
                          className="absolute left-0 right-0 top-full mt-1.5 p-[1px] bg-white/20 shadow-2xl shadow-black/95 z-50 animate-in fade-in zoom-in-95 duration-150"
                        >
                          <div
                            style={{
                              clipPath: 'polygon(15px 0, 100% 0, 100% calc(100% - 15px), calc(100% - 15px) 100%, 0 100%, 0 15px)',
                            }}
                            className="w-full bg-[#0d0d12] backdrop-blur-2xl p-2.5 flex flex-col"
                          >
                            <div className="px-2.5 py-1 border-b border-white/10 mb-1.5 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-zinc-400">
                              <span>Оберіть категорію меню</span>
                              <span className="bg-white/5 px-2 py-0.5 rounded-full font-bold">{categories.length} розділів</span>
                            </div>

                            {/* Сітка в 2 колонки на десктопі та компактний список на мобілці, щоб все вміщувалось без скролу */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-1.5">
                              {categories.map((c) => {
                                const isActive = formCategoryId === c.id;
                                const count = products.filter((p) => p.categoryId === c.id).length;
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => {
                                      setFormCategoryId(c.id);
                                      setIsFormCategoryDropdownOpen(false);
                                    }}
                                    style={{
                                      clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                                    }}
                                    className={cn(
                                      'w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-left transition-all cursor-pointer group select-none',
                                      isActive
                                        ? 'bg-gradient-to-r from-[#e50914]/25 to-[#e50914]/10 border-l-2 border-[#e50914] text-white font-black shadow-sm'
                                        : 'text-zinc-300 hover:text-white hover:bg-white/10'
                                    )}
                                  >
                                    <div className="flex items-center gap-1.5 truncate">
                                      <span className={cn('truncate text-xs font-bold', isActive ? 'text-white font-black' : 'text-zinc-300')}>
                                        {c.name.uk || c.name.pl}
                                      </span>
                                      {c.name.pl && c.name.uk && c.name.pl !== c.name.uk && (
                                        <span className="text-[10px] text-zinc-500 truncate hidden xs:inline">({c.name.pl})</span>
                                      )}
                                    </div>
                                    <span className="flex-1 border-b border-dotted border-white/15 min-w-2" />
                                    <span className={cn('text-[10px] sm:text-[11px] font-bold tracking-tight shrink-0', isActive ? 'text-red-300 font-black' : 'text-zinc-400')}>
                                      {count} поз.
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Блок двох мов (Перемикач вкладок Польська / Українська) */}
              <div className="bg-[#141420] border border-white/10 rounded-xl p-3 sm:p-4 space-y-3.5">
                <div className="flex items-center gap-1.5 p-1 bg-[#0e0e16] rounded-lg border border-white/10 w-fit">
                  <button
                    type="button"
                    onClick={() => setActiveLangTab('pl')}
                    className={cn(
                      'px-3.5 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                      activeLangTab === 'pl'
                        ? 'bg-[#252538] text-white shadow-sm border border-white/20'
                        : 'text-zinc-400 hover:text-white'
                    )}
                  >
                    <span>Польська</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLangTab('uk')}
                    className={cn(
                      'px-3.5 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                      activeLangTab === 'uk'
                        ? 'bg-[#252538] text-white shadow-sm border border-white/20'
                        : 'text-zinc-400 hover:text-white'
                    )}
                  >
                    <span>Українська</span>
                  </button>
                </div>

                {/* Вміст вкладки PL */}
                {activeLangTab === 'pl' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5 whitespace-nowrap">
                          Назва *
                        </label>
                        <input
                          type="text"
                          value={formNamePl}
                          onChange={(e) => setFormNamePl(e.target.value)}
                          placeholder="np. Philadelphia z Łososiem"
                          className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-3.5 py-2 text-sm text-white focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-1">
                        <label className="block text-xs font-bold text-amber-300 uppercase tracking-wider mb-1.5 whitespace-nowrap">
                          Код каси (PLU)
                        </label>
                        <input
                          type="text"
                          value={formSku}
                          onChange={(e) => setFormSku(e.target.value.replace(/[^\w\d-]/g, '').slice(0, 10))}
                          placeholder="напр. 97"
                          className="w-full bg-[#1b1b2a] border border-amber-400/40 focus:border-amber-400 rounded-lg px-3 py-2 text-sm text-amber-300 font-mono font-bold focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5">
                        Інгредієнти (через кому)
                      </label>
                      <input
                        type="text"
                        value={formIngredientsPl}
                        onChange={(e) => setFormIngredientsPl(e.target.value)}
                        placeholder="NORI, RYŻ, ŁOSOŚ, SER ŚMIETANKOWY, OGÓREK"
                        className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* Вміст вкладки UK */}
                {activeLangTab === 'uk' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5 whitespace-nowrap">
                          Назва *
                        </label>
                        <input
                          type="text"
                          value={formNameUk}
                          onChange={(e) => setFormNameUk(e.target.value)}
                          placeholder="напр. Філадельфія з Лососем (якщо порожньо — перекладеться автоматично)"
                          className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-3.5 py-2 text-sm text-white focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-1">
                        <label className="block text-xs font-bold text-amber-300 uppercase tracking-wider mb-1.5 whitespace-nowrap">
                          Код каси (PLU)
                        </label>
                        <input
                          type="text"
                          value={formSku}
                          onChange={(e) => setFormSku(e.target.value.replace(/[^\w\d-]/g, '').slice(0, 10))}
                          placeholder="напр. 97"
                          className="w-full bg-[#1b1b2a] border border-amber-400/40 focus:border-amber-400 rounded-lg px-3 py-2 text-sm text-amber-300 font-mono font-bold focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5">
                        Інгредієнти (через кому)
                      </label>
                      <input
                        type="text"
                        value={formIngredientsUk}
                        onChange={(e) => setFormIngredientsUk(e.target.value)}
                        placeholder="НОРІ, РИС, ЛОСОСЬ, КРЕМ-СИР, ОГІРОК"
                        className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Блок параметрів страви (Ціна, шматочки, бейдж) */}
              <div className="bg-[#141420] border border-white/10 rounded-xl p-3 sm:p-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5 whitespace-nowrap">
                      Ціна (PLN) *
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      required
                      value={formPrice}
                      onChange={(e) => setFormPrice(Number(e.target.value))}
                      className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-3 py-2 text-sm text-white focus:outline-none font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5 whitespace-nowrap">
                      Шматочки (шт)
                    </label>
                    <input
                      type="number"
                      value={formPieces}
                      onChange={(e) => setFormPieces(e.target.value)}
                      placeholder="8"
                      className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5 whitespace-nowrap">
                      Бейдж
                    </label>
                    <select
                      value={formBadge}
                      onChange={(e) => setFormBadge(e.target.value)}
                      className="w-full bg-[#1b1b2a] border border-white/10 focus:border-[#e50914] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none cursor-pointer"
                    >
                      <option value="">Без бейджа</option>
                      <option value="new">NEW — Новинка</option>
                      <option value="veg">VEGAN — Веган</option>
                      <option value="hit">HIT — Хіт продажів</option>
                    </select>
                  </div>
                </div>

                {/* Швидкий вибір акційної знижки в модалці */}
                <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                    Акційна знижка на страву:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormDiscountPercent(0)}
                      className={cn(
                        'px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer',
                        formDiscountPercent === 0
                          ? 'bg-white/20 text-white border-white/40'
                          : 'bg-[#1b1b2a] text-zinc-400 border-white/10 hover:text-white'
                      )}
                    >
                      Без знижки (0%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormDiscountPercent(10)}
                      className={cn(
                        'px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer',
                        formDiscountPercent === 10
                          ? 'bg-amber-500 text-black border-amber-400 shadow-md font-black'
                          : 'bg-[#1b1b2a] text-amber-400/80 border-white/10 hover:text-amber-400'
                      )}
                    >
                      -10%
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormDiscountPercent(15)}
                      className={cn(
                        'px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer',
                        formDiscountPercent === 15
                          ? 'bg-[#e50914] text-white border-red-400 shadow-md font-black'
                          : 'bg-[#1b1b2a] text-red-400/80 border-white/10 hover:text-red-400'
                      )}
                    >
                      -15%
                    </button>
                  </div>
                </div>

                {/* Додаткові опції */}
                <div className="mt-3 pt-3 border-t border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#1b1b2a]/40 p-3 rounded-lg border border-white/5">
                  <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider">
                    Додаткові опції:
                  </span>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-4 w-full sm:w-auto">
                    <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                      <label className="flex items-center gap-2 cursor-pointer select-none group">
                        <input
                          type="checkbox"
                          checked={formCanBeBaked}
                          onChange={(e) => setFormCanBeBaked(e.target.checked)}
                          className="w-4 h-4 accent-[#e50914] cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-zinc-300 group-hover:text-white transition-colors">
                          Печена риба
                        </span>
                      </label>
                      <div className="flex items-center gap-1 bg-[#12121a] px-2 py-1 rounded border border-white/10 ml-auto sm:ml-0">
                        <span className="text-zinc-500 text-xs font-bold">+</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={formBakedPrice}
                          onChange={(e) => setFormBakedPrice(Number(e.target.value) || 0)}
                          className="w-12 bg-transparent text-xs text-white font-medium focus:outline-none text-right"
                          title="Ціна опції Печена риба"
                        />
                        <span className="text-zinc-400 text-xs">zł</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                      <label className="flex items-center gap-2 cursor-pointer select-none group">
                        <input
                          type="checkbox"
                          checked={formCanBeTempura}
                          onChange={(e) => setFormCanBeTempura(e.target.checked)}
                          className="w-4 h-4 accent-[#e50914] cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-zinc-300 group-hover:text-white transition-colors">
                          У темпурі
                        </span>
                      </label>
                      <div className="flex items-center gap-1 bg-[#12121a] px-2 py-1 rounded border border-white/10 ml-auto sm:ml-0">
                        <span className="text-zinc-500 text-xs font-bold">+</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={formTempuraPrice}
                          onChange={(e) => setFormTempuraPrice(Number(e.target.value) || 0)}
                          className="w-12 bg-transparent text-xs text-white font-medium focus:outline-none text-right"
                          title="Ціна опції У темпурі"
                        />
                        <span className="text-zinc-400 text-xs">zł</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Алергени страви (без смайликів) */}
                <div className="mt-3 pt-3 border-t border-white/5 flex flex-col gap-2.5 bg-[#1b1b2a]/40 p-3 rounded-lg border border-white/5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider">
                        Алергени ({formAllergens.length}):
                      </span>
                      {formAllergens.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFormAllergens([])}
                          className="text-[11px] text-zinc-400 hover:text-red-400 transition-colors underline cursor-pointer"
                        >
                          Очистити
                        </button>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-400">
                      Оберіть алергени, які містить страва
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGENS.map((al) => {
                      const isSelected = formAllergens.includes(al.key);
                      return (
                        <button
                          key={al.key}
                          type="button"
                          onClick={() => {
                            setFormAllergens((prev) =>
                              isSelected ? prev.filter((k) => k !== al.key) : [...prev, al.key]
                            );
                          }}
                          className={cn(
                            'px-2.5 py-1 text-xs rounded border transition-all cursor-pointer font-medium select-none',
                            isSelected
                              ? 'bg-[#e50914] text-white border-red-500 shadow-sm font-semibold'
                              : 'bg-[#12121a] text-zinc-400 border-white/10 hover:text-white hover:border-white/20'
                          )}
                          title={`${al.name.pl} / ${al.name.uk}`}
                        >
                          {al.short.pl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </form>

            {/* Фіксований футер з кнопками */}
            <div className="px-5 py-3.5 border-t border-white/10 shrink-0 bg-[#0e0e16] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                form="product-form"
                disabled={isSavingProduct}
                style={{
                  clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
                }}
                className="px-6 py-2.5 bg-[#e50914] hover:bg-[#f4222d] text-white text-xs sm:text-sm font-black uppercase tracking-wider transition-all cursor-pointer shadow-lg shadow-[#e50914]/30 active:scale-95 disabled:opacity-50 flex items-center gap-2"
              >
                {isSavingProduct ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Збереження...</span>
                  </>
                ) : (
                  <span>Зберегти страву</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛЬНЕ ВІКНО: СТВОРЕННЯ НОВОЇ КАТЕГОРІЇ */}
      {isAddCategoryModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsAddCategoryModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-hidden overscroll-contain"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              clipPath: 'polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px)',
            }}
            className="relative w-full max-w-md bg-[#0e0e16] border border-white/20 p-5 sm:p-6 shadow-2xl overscroll-contain"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-[#e50914]" />
                <span>Нова категорія меню</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddCategoryModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5">
                  Назва польською *
                </label>
                <input
                  type="text"
                  required
                  value={newCatNamePl}
                  onChange={(e) => setNewCatNamePl(e.target.value)}
                  placeholder="np. Zupy, Desery, Wok"
                  className="w-full bg-[#141420] border border-white/15 focus:border-[#e50914] rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider mb-1.5">
                  Назва українською
                </label>
                <input
                  type="text"
                  value={newCatNameUk}
                  onChange={(e) => setNewCatNameUk(e.target.value)}
                  placeholder="напр. Супи, Десерти, Вок"
                  className="w-full bg-[#141420] border border-white/15 focus:border-[#e50914] rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                />
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddCategoryModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={isCreatingCategory}
                  style={{
                    clipPath: 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                  }}
                  className="px-5 py-2 bg-[#e50914] hover:bg-[#f4222d] text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-[#e50914]/25 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isCreatingCategory ? (
                    <>
                      <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Створення...</span>
                    </>
                  ) : (
                    <span>Створити</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Модальне вікно превʼю та PDF чека */}
      <ReceiptPreviewModal
        order={receiptModalOrder}
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        products={products}
      />
    </div>
  );
}
