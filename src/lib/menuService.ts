import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { Category, Product } from '@/types';
import { categories as defaultCategories, products as defaultProducts } from '@/lib/mockData';
import { DEFAULT_PRODUCT_ALLERGENS } from '@/lib/allergenData';

export interface MenuData {
  categories: Category[];
  products: Product[];
}

// Явні списки колонок для публічного каталогу (без select('*') для економії PostgREST Egress)
export const PUBLIC_CATEGORIES_SELECT = 'id,name,icon,image,sort_order';
export const PUBLIC_PRODUCTS_SELECT =
  'id,category_id,name,description,price,weight,pieces,image,images,badge,ingredients,nutrition,is_available';

/**
 * Повідомляє сервер Next.js про зміну меню для миттєвого скидання кешу (revalidateTag)
 * із передачею адмін-токена Supabase Auth
 */
export async function triggerMenuCacheRevalidate(scope: 'menu' | 'settings' | 'all' = 'menu'): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return;

    await fetch('/api/menu/revalidate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ scope }),
    });
  } catch {
    // Не блокуємо роботу адмінки при тимчасовій мережевій помилці
  }
}

/**
 * Нормалізує сирі рядки categories та products із Supabase у типізоване MenuData
 */
export function normalizeMenuRows(rawCategories: any[], rawProducts: any[]): MenuData {
  if (!rawCategories?.length || !rawProducts?.length) {
    return { categories: defaultCategories, products: defaultProducts };
  }

  const categories: Category[] = rawCategories.map((cat: any) => ({
    id: cat.id,
    name: cat.name,
    icon: cat.icon || 'CircleDot',
    image: cat.image || '',
  }));

  const defaultSkuMap = new Map(defaultProducts.map((p, idx) => [p.id, p.sku || String(idx + 1)]));

  const products: Product[] = rawProducts.map((prod: any, idx: number) => ({
    id: prod.id,
    sku: prod.sku || prod.nutrition?.sku || defaultSkuMap.get(prod.id) || String(idx + 1),
    discountPercent: (prod.discount_percent !== undefined ? prod.discount_percent : prod.nutrition?.discountPercent) || 0,
    categoryId: prod.category_id,
    name: prod.name,
    description: prod.description,
    price: Number(prod.price),
    weight: Number(prod.weight),
    pieces: prod.pieces ? Number(prod.pieces) : undefined,
    image: prod.image || '',
    images: prod.images || [],
    badge: prod.badge || undefined,
    ingredients: prod.ingredients || { pl: [], uk: [] },
    nutrition: prod.nutrition || { calories: 0, proteins: 0, fats: 0, carbs: 0 },
    isAvailable: Boolean(prod.is_available),
    canBeBaked: prod.can_be_baked !== undefined
      ? Boolean(prod.can_be_baked)
      : (prod.nutrition?.canBeBaked !== undefined
        ? Boolean(prod.nutrition?.canBeBaked)
        : prod.id === 'maki-losos'),
    canBeTempura: prod.can_be_tempura !== undefined
      ? Boolean(prod.can_be_tempura)
      : (prod.nutrition?.canBeTempura !== undefined
        ? Boolean(prod.nutrition?.canBeTempura)
        : (prod.category_id === 'mini-maki' && prod.id !== 'maki-ogorek')),
    bakedPrice: prod.baked_price !== undefined
      ? Number(prod.baked_price)
      : (prod.nutrition?.bakedPrice !== undefined
        ? Number(prod.nutrition?.bakedPrice)
        : 1),
    tempuraPrice: prod.tempura_price !== undefined
      ? Number(prod.tempura_price)
      : (prod.nutrition?.tempuraPrice !== undefined
        ? Number(prod.nutrition?.tempuraPrice)
        : 2),
    allergens: Array.isArray(prod.allergens)
      ? prod.allergens
      : (Array.isArray(prod.nutrition?.allergens)
        ? prod.nutrition.allergens
        : (DEFAULT_PRODUCT_ALLERGENS[prod.id] || [])),
  }));

  // Впорядковуємо страви послідовно за категоріями меню (Міні-макі -> Футомакі -> Роли тощо)
  const categoryOrderMap = new Map(categories.map((c, idx) => [c.id, idx]));
  const defaultProductIndexMap = new Map(defaultProducts.map((p, idx) => [p.id, idx]));

  products.sort((a, b) => {
    const catA = categoryOrderMap.get(a.categoryId) ?? 999;
    const catB = categoryOrderMap.get(b.categoryId) ?? 999;
    if (catA !== catB) return catA - catB;

    const idxA = defaultProductIndexMap.get(a.id) ?? 9999;
    const idxB = defaultProductIndexMap.get(b.id) ?? 9999;
    return idxA - idxB;
  });

  return { categories, products };
}

/**
 * Отримує всі категорії та страви з бази даних Supabase.
 * Якщо база порожня або недоступна, безпечно повертає локальні default mock-дані.
 */
export async function fetchMenuData(): Promise<MenuData> {
  if (!isSupabaseConfigured) {
    return { categories: defaultCategories, products: defaultProducts };
  }

  try {
    const [categoriesRes, productsRes] = await Promise.all([
      supabase.from('categories').select(PUBLIC_CATEGORIES_SELECT).order('sort_order', { ascending: true }),
      supabase.from('products').select(PUBLIC_PRODUCTS_SELECT).order('id', { ascending: true }),
    ]);

    if (categoriesRes.error || productsRes.error) {
      console.warn('Supabase menu fetch warning:', categoriesRes.error?.message || productsRes.error?.message);
      return { categories: defaultCategories, products: defaultProducts };
    }

    return normalizeMenuRows(categoriesRes.data || [], productsRes.data || []);
  } catch (err) {
    console.warn('Error fetching menu from Supabase, falling back to mockData:', err);
    return { categories: defaultCategories, products: defaultProducts };
  }
}

/**
 * Автоматично виявляє об'єкт їжі на темному фоні та обрізає зайві порожні чорні поля,
 * щоб усі страви (від міні-макі до великих сетів) займали гармонійну однакову площу (~70-75% кадру)
 */
function autoTrimBlackBorders(canvas: HTMLCanvasElement): HTMLCanvasElement {
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const width = canvas.width;
    const height = canvas.height;
    if (width < 100 || height < 100) return canvas;

    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    // Вимірюємо колір фону по 4 кутах
    const corners = [
      0,
      (width - 1) * 4,
      ((height - 1) * width) * 4,
      ((height - 1) * width + (width - 1)) * 4,
    ];
    let bgR = 0, bgG = 0, bgB = 0;
    for (const c of corners) {
      bgR += data[c];
      bgG += data[c + 1];
      bgB += data[c + 2];
    }
    bgR /= 4;
    bgG /= 4;
    bgB /= 4;

    // Якщо фон не чорний/темний, не обрізаємо
    if (bgR > 50 || bgG > 50 || bgB > 50) return canvas;

    // Скануємо межі об'єкта їжі з кроком 2px для швидкості
    let minX = width, minY = height, maxX = 0, maxY = 0;
    let hasSubject = false;
    const step = 2;

    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const diff = Math.max(Math.abs(r - bgR), Math.abs(g - bgG), Math.abs(b - bgB));
        if (diff > 26 || r > 40 || g > 40 || b > 40) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          hasSubject = true;
        }
      }
    }

    if (!hasSubject || maxX <= minX || maxY <= minY) return canvas;

    const objW = maxX - minX;
    const objH = maxY - minY;

    // Якщо об'єкт уже займає понад 82% кадру (як миска супу або макро-рол), залишаємо без змін
    if (objW > width * 0.82 && objH > height * 0.82) return canvas;

    const centerX = minX + objW / 2;
    const centerY = minY + objH / 2;
    const maxDim = Math.max(objW, objH);

    // Додаємо 38% повітря навколо страви для ідеального центрування та безпечних відступів
    const cropSize = Math.min(width, height, Math.round(maxDim * 1.38));
    const cropX = Math.max(0, Math.min(width - cropSize, Math.round(centerX - cropSize / 2)));
    const cropY = Math.max(0, Math.min(height - cropSize, Math.round(centerY - cropSize / 2)));

    const croppedCanvas = document.createElement('canvas');
    croppedCanvas.width = cropSize;
    croppedCanvas.height = cropSize;
    const croppedCtx = croppedCanvas.getContext('2d');
    if (!croppedCtx) return canvas;

    croppedCtx.drawImage(canvas, cropX, cropY, cropSize, cropSize, 0, 0, cropSize, cropSize);
    return croppedCanvas;
  } catch (e) {
    return canvas;
  }
}

/**
 * Оптимізує та стискає зображення перед завантаженням (WebP, макс. 800px, якість 78%)
 * Зменшує розмір фото до 30-60 KB для кардинальної економії трафіку та миттєвого завантаження
 */
async function compressImage(file: File, maxDimension: number = 800, quality: number = 0.78): Promise<Blob> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
      resolve(file);
      return;
    }

    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      let width = img.width;
      let height = img.height;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      // Розумне кадрування: автоматично виявляємо їжу та прибираємо зайвий порожній простір
      const trimmedCanvas = autoTrimBlackBorders(canvas);

      trimmedCanvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            resolve(file);
          }
        },
        'image/webp',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };

    img.src = url;
  });
}

/**
 * Завантаження фотографії страви у бакет "products" сховища Supabase Storage
 * З автоматичною оптимізацією розміру та довготривалим кешуванням для максимальної швидкості сайту
 */
export async function uploadProductImage(file: File, productId: string): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const compressedBlob = await compressImage(file, 800, 0.78);
    const cleanId = productId.replace(/[^a-zA-Z0-9-_]/g, '');
    const isWebP = compressedBlob.type === 'image/webp';
    const fileExt = isWebP ? 'webp' : (file.name.split('.').pop()?.toLowerCase() || 'jpg');
    const fileName = `${cleanId}-${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
      .from('products')
      .upload(fileName, compressedBlob, {
        contentType: compressedBlob.type || 'image/jpeg',
        cacheControl: '31536000', // 1 рік кешування в браузері та CDN
        upsert: true,
      });

    if (uploadError) {
      return { success: false, error: uploadError.message };
    }

    const { data } = supabase.storage.from('products').getPublicUrl(fileName);
    return { success: true, url: data.publicUrl };
  } catch (err: any) {
    return { success: false, error: err.message || 'Не вдалося завантажити зображення' };
  }
}

/**
 * Оновлення даних конкретної страви
 */
export async function updateProduct(id: string, updates: Partial<Product>): Promise<{ success: boolean; error?: string }> {
  try {
    const payload: Record<string, any> = {};

    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.price !== undefined) payload.price = updates.price;
    if (updates.weight !== undefined) payload.weight = updates.weight;
    if (updates.pieces !== undefined) payload.pieces = updates.pieces;
    if (updates.categoryId !== undefined) payload.category_id = updates.categoryId;
    if (updates.image !== undefined) payload.image = updates.image;
    if ('badge' in updates) payload.badge = updates.badge || null;
    if (updates.ingredients !== undefined) payload.ingredients = updates.ingredients;
    if (
      updates.nutrition !== undefined ||
      updates.sku !== undefined ||
      updates.discountPercent !== undefined ||
      updates.canBeBaked !== undefined ||
      updates.canBeTempura !== undefined ||
      updates.bakedPrice !== undefined ||
      updates.tempuraPrice !== undefined ||
      updates.allergens !== undefined
    ) {
      payload.nutrition = {
        ...(updates.nutrition || {}),
        ...(updates.sku !== undefined ? { sku: updates.sku } : {}),
        ...(updates.discountPercent !== undefined ? { discountPercent: updates.discountPercent } : {}),
        ...(updates.canBeBaked !== undefined ? { canBeBaked: updates.canBeBaked } : {}),
        ...(updates.canBeTempura !== undefined ? { canBeTempura: updates.canBeTempura } : {}),
        ...(updates.bakedPrice !== undefined ? { bakedPrice: updates.bakedPrice } : {}),
        ...(updates.tempuraPrice !== undefined ? { tempuraPrice: updates.tempuraPrice } : {}),
        ...(updates.allergens !== undefined ? { allergens: updates.allergens } : {}),
      };
    }
    if (updates.isAvailable !== undefined) payload.is_available = updates.isAvailable;

    const { error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', id);

    if (error) {
      return { success: false, error: error.message };
    }

    triggerMenuCacheRevalidate('menu');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Створення нової страви
 */
export async function createProduct(product: Product): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('products')
      .insert([
        {
          id: product.id,
          category_id: product.categoryId,
          name: product.name,
          description: product.description,
          price: product.price,
          weight: product.weight,
          pieces: product.pieces || null,
          image: product.image || '',
          images: product.images || [],
          badge: product.badge || null,
          ingredients: product.ingredients,
          nutrition: {
            ...(product.nutrition || { calories: 0, proteins: 0, fats: 0, carbs: 0 }),
            ...(product.sku ? { sku: product.sku } : {}),
            ...(product.discountPercent !== undefined ? { discountPercent: product.discountPercent } : {}),
            ...(product.canBeBaked !== undefined ? { canBeBaked: product.canBeBaked } : {}),
            ...(product.canBeTempura !== undefined ? { canBeTempura: product.canBeTempura } : {}),
            ...(product.bakedPrice !== undefined ? { bakedPrice: product.bakedPrice } : {}),
            ...(product.tempuraPrice !== undefined ? { tempuraPrice: product.tempuraPrice } : {}),
            ...(product.allergens !== undefined ? { allergens: product.allergens } : {}),
          },
          is_available: product.isAvailable,
        },
      ]);

    if (error) {
      return { success: false, error: error.message };
    }

    triggerMenuCacheRevalidate('menu');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Видалення страви
 */
export async function deleteProduct(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', id);

    if (error) {
      return { success: false, error: error.message };
    }

    triggerMenuCacheRevalidate('menu');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Створення нової категорії меню
 */
export async function createCategory(category: {
  id: string;
  name: { pl: string; uk: string };
  icon?: string;
  image?: string;
  sort_order?: number;
}): Promise<{ success: boolean; data?: Category; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('categories')
      .insert({
        id: category.id,
        name: category.name,
        icon: category.icon || 'CircleDot',
        image: category.image || '',
        sort_order: category.sort_order ?? 99,
      })
      .select(PUBLIC_CATEGORIES_SELECT)
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    triggerMenuCacheRevalidate('menu');
    return {
      success: true,
      data: {
        id: data.id,
        name: data.name,
        icon: data.icon,
        image: data.image || '',
        sort_order: data.sort_order,
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}


