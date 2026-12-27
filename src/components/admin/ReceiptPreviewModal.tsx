'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Download,
  Share2,
  Printer,
  Check,
  FileText,
  Loader2,
  Maximize2
} from 'lucide-react';
import { AdminOrder } from '@/app/admin/page';
import { Product, getSauceChoiceLabel } from '@/types';
import { products as defaultProducts } from '@/lib/mockData';

interface ReceiptSettings {
  widthMm: number;
  paddingMm: number;
  fontSizePx: number;
}

const DEFAULT_SETTINGS: ReceiptSettings = {
  widthMm: 58,
  paddingMm: 2,
  fontSizePx: 12,
};

interface ReceiptPreviewModalProps {
  order: AdminOrder | null;
  isOpen: boolean;
  onClose: () => void;
  products?: Product[];
}

export function ReceiptPreviewModal({
  order,
  isOpen,
  onClose,
  products = [],
}: ReceiptPreviewModalProps) {
  const receiptRef = useRef<HTMLDivElement>(null);

  const [settings, setSettings] = useState<ReceiptSettings>(DEFAULT_SETTINGS);
  const [isSaved, setIsSaved] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Завантаження збережених налаштувань ширини з localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('max-sushi-receipt-settings');
        if (saved) {
          const parsed = JSON.parse(saved);
          setSettings({
            widthMm: Number(parsed.widthMm) || DEFAULT_SETTINGS.widthMm,
            paddingMm: typeof parsed.paddingMm === 'number' ? Number(parsed.paddingMm) : DEFAULT_SETTINGS.paddingMm,
            fontSizePx: Number(parsed.fontSizePx) || DEFAULT_SETTINGS.fontSizePx,
          });
        }
      } catch { }
    }
  }, [isOpen]);

  if (!isOpen || !order) return null;

  const isPickup = order.delivery_method === 'pickup' || order.deliveryMethod === 'pickup';
  const scheduled = order.scheduled_time || order.scheduledTime;
  const isScheduled = (order.timing_type === 'scheduled' || order.timingType === 'scheduled') && Boolean(scheduled);

  const formatScheduledBadgeTime = () => {
    if (!scheduled) return '';
    const timeMatch = scheduled.match(/(\d{1,2}):(\d{2})/);
    if (!timeMatch) return scheduled;
    const timeStr = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2].padStart(2, '0')}`;
    const rawSchedDate = order.scheduled_date || order.scheduledDate;

    if (rawSchedDate && /^\d{4}-\d{2}-\d{2}$/.test(rawSchedDate)) {
      const [, m, d] = rawSchedDate.split('-');
      return `${Number(d)}.${m}, ${timeStr}`;
    }

    const isTomorrow =
      rawSchedDate === 'tomorrow' ||
      /завтра|jutro|tomorrow/i.test(scheduled);

    const targetDate = new Date(order.created_at);
    if (isNaN(targetDate.getTime())) return scheduled;
    if (isTomorrow) targetDate.setDate(targetDate.getDate() + 1);

    const dateStr = `${targetDate.getDate()}.${String(targetDate.getMonth() + 1).padStart(2, '0')}`;
    return `${dateStr}, ${timeStr}`;
  };

  const timingBadge = isScheduled ? `NA GODZINĘ: ${formatScheduledBadgeTime()}` : 'JAK NAJSZYBCIEJ';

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

  // Збереження обраної ширини як замовчування
  const handleSaveSettings = () => {
    try {
      localStorage.setItem('max-sushi-receipt-settings', JSON.stringify(settings));
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2500);
    } catch { }
  };

  // Генерація PDF файлу (Blob)
  const generatePdfBlob = async (): Promise<{ blob: Blob; filename: string } | null> => {
    if (!receiptRef.current) return null;
    setIsGeneratingPdf(true);
    setStatusMessage('Формування PDF...');

    try {
      const { default: html2canvas } = await import('html2canvas');
      const { default: jsPDF } = await import('jspdf');

      const el = receiptRef.current;

      const canvas = await html2canvas(el, {
        scale: 2.5,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/png');
      const imgWidthMm = settings.widthMm;
      const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;

      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'mm',
        format: [imgWidthMm, Math.max(50, imgHeightMm + 2)],
      });

      pdf.addImage(imgData, 'PNG', 0, 1, imgWidthMm, imgHeightMm);
      const blob = pdf.output('blob');
      const filename = `Paragon-MS-${order.id}.pdf`;

      return { blob, filename };
    } catch (e: any) {
      console.error('PDF generation error:', e);
      alert('Помилка при формуванні PDF: ' + (e?.message || 'невідома помилка'));
      return null;
    } finally {
      setIsGeneratingPdf(false);
      setStatusMessage(null);
    }
  };

  // 1. Поділитися / надіслати в додаток на телефоні
  const handleShareToApp = async () => {
    const res = await generatePdfBlob();
    if (!res) return;

    const { blob, filename } = res;
    const file = new File([blob], filename, { type: 'application/pdf' });

    if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Paragon #${order.id} - Maks Sushi`,
          text: `Чек замовлення #${order.id}`,
        });
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.warn('Share error, fallback to download:', err);
      }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // 2. Пряме завантаження PDF
  const handleDownloadPdf = async () => {
    const res = await generatePdfBlob();
    if (!res) return;

    const { blob, filename } = res;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // 3. Звичайний швидкий друк у браузері з цією точною шириною
  const handleDirectPrint = () => {
    if (!receiptRef.current) return;
    const printWindow = window.open('', '_blank', 'width=420,height=650');
    if (!printWindow) {
      alert('Zezwól na wyskakujące okienka w przeglądarce, aby wydrukować paragon.');
      return;
    }

    const contentHtml = receiptRef.current.innerHTML;

    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Paragon #${order.id} - Maks Sushi</title>
          <style>
            @page {
              size: ${settings.widthMm}mm auto;
              margin: 0;
            }
            * { box-sizing: border-box; }
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
              width: ${settings.widthMm}mm;
              margin: 0 auto;
              padding: 2mm ${settings.paddingMm}mm;
              color: #000;
              background: #fff;
              font-size: ${settings.fontSizePx}px;
              line-height: 1.35;
            }
            @media print {
              body { width: 100%; margin: 0; padding: 1mm ${settings.paddingMm}mm; }
            }
          </style>
        </head>
        <body>
          ${contentHtml}
          <script>
            window.onload = function() {
              window.focus();
              setTimeout(function() {
                window.print();
                setTimeout(function() { window.close(); }, 700);
              }, 250);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-2xl max-h-[95vh] bg-[#0d0d14] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Шапка модалки */}
        <div className="flex items-center justify-between px-3 sm:px-5 py-2.5 border-b border-white/10 bg-[#12121c] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider truncate">
                Чек #{order.id}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-zinc-400">
              Ширина: <strong className="text-rose-400">{settings.widthMm} мм</strong>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 1. ВЕРХНЯ ЧАСТИНА: ЖИВЕ ПРЕВʼЮ ЧЕКУ (займає верхню половину з окремим внутрішнім скролом) */}
        <div className="h-[40vh] sm:h-[45vh] bg-[#07070b] overflow-y-auto p-3 sm:p-4 flex flex-col items-center justify-start border-b border-white/10 select-none">
          <div className="w-full flex items-center justify-between pb-1.5 text-[10px] text-zinc-500 max-w-[420px]">
            <span className="flex items-center gap-1 font-medium">
              <Maximize2 className="w-3 h-3 text-zinc-500" />
              Превʼю чеку
            </span>
            <span className="font-mono text-rose-400 font-bold">
              {settings.widthMm} мм
            </span>
          </div>

          {/* Паперовий чек (БЕЗ minWidth — вільно звужується до 40мм і розширюється до 80мм) */}
          <div
            className="bg-white text-black shadow-2xl rounded-sm transition-all duration-100 overflow-hidden border border-zinc-400"
            style={{
              width: `${settings.widthMm}mm`,
              maxWidth: '100%',
              boxSizing: 'border-box',
              padding: `3mm ${settings.paddingMm}mm`,
              fontSize: `${settings.fontSizePx}px`,
              lineHeight: 1.3,
              fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
              wordBreak: 'break-word',
              overflowWrap: 'break-word',
            }}
            ref={receiptRef}
          >
            {/* Шапка чеку */}
            <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '4px', marginBottom: '6px' }}>
              <div style={{ fontSize: `${Math.round(settings.fontSizePx * 1.35)}px`, fontWeight: 900, letterSpacing: '0.8px' }}>
                MAKS SUSHI
              </div>
              <div style={{ fontSize: `${Math.round(settings.fontSizePx * 1.25)}px`, fontWeight: 900, margin: '2px 0 1px 0' }}>
                #{order.id}
              </div>
              <div style={{ fontSize: `${Math.max(9, settings.fontSizePx - 2)}px`, color: '#444' }}>
                {formatReceiptDate(order.created_at)}
              </div>
            </div>

            {/* Плашка часу */}
            <div
              style={{
                background: '#000',
                color: '#fff',
                fontSize: `${Math.max(10, settings.fontSizePx)}px`,
                fontWeight: 900,
                padding: '4px 2px',
                margin: '5px 0',
                textAlign: 'center',
                borderRadius: '3px',
                letterSpacing: '0.3px',
                lineHeight: 1.2,
              }}
            >
              {timingBadge}
            </div>

            {/* Інформація про замовлення */}
            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '2px 0', fontSize: `${Math.max(9.5, settings.fontSizePx - 1)}px` }}>
              <span style={{ fontWeight: 'bold' }}>Sposób:</span>
              <span style={{ fontWeight: 'bold' }}>{isPickup ? 'ODBIÓR OSOBISTY' : 'DOSTAWA KURIEREM'}</span>
            </div>
            {!isPickup && (
              <div style={{ fontSize: `${Math.max(9.5, settings.fontSizePx - 1)}px`, margin: '2px 0 4px 0' }}>
                <strong>Adres:</strong> {addressStr}
              </div>
            )}
            {(!isPickup && zoneStr) && (
              <div style={{ fontSize: `${Math.max(9, settings.fontSizePx - 2)}px`, margin: '-1px 0 4px 0', fontWeight: 'bold', color: '#222' }}>
                📍 Strefa: {zoneStr}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '1px 0', fontSize: `${Math.max(9.5, settings.fontSizePx - 1.5)}px` }}>
              <span>Klient:</span>
              <span style={{ fontWeight: 'bold' }}>{order.customer_name || order.name || 'Klient'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '1px 0', fontSize: `${Math.max(9.5, settings.fontSizePx - 1.5)}px` }}>
              <span>Telefon:</span>
              <span style={{ fontWeight: 'bold' }}>{order.phone}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '1px 0', fontSize: `${Math.max(9.5, settings.fontSizePx - 1.5)}px` }}>
              <span>Pałeczki:</span>
              <span style={{ fontWeight: 'bold' }}>
                {order.personsCount === 0 ? 'Bez pałeczek (0)' : `${order.personsCount ?? 1} szt.`}
              </span>
            </div>

            {/* Коментар / Uwagi */}
            {(order as any).isBirthday && (
              <div style={{ border: '2px solid #000', padding: '3px 5px', margin: '5px 0', fontSize: `${Math.max(9.5, settings.fontSizePx - 1)}px`, borderRadius: '3px', fontWeight: 900, textAlign: 'center', textTransform: 'uppercase' }}>
                🎂 URODZINY (-10%) • SPRAWDZIĆ DOKUMENT!
              </div>
            )}
            {order.comment && (
              <div style={{ border: '2px solid #000', padding: '3px 5px', margin: '5px 0', fontSize: `${Math.max(9, settings.fontSizePx - 1.5)}px`, borderRadius: '3px' }}>
                <strong style={{ textTransform: 'uppercase' }}>Uwagi:</strong> {order.comment}
              </div>
            )}

            <div style={{ borderTop: '1px dashed #000', margin: '5px 0' }}></div>
            <div style={{ fontWeight: 'bold', fontSize: `${Math.max(10, settings.fontSizePx - 0.5)}px`, marginBottom: '2px' }}>
              POZYCJE ({order.items.reduce((s, i) => s + (i.quantity || 1), 0)} szt.):
            </div>

            {/* Таблиця страв (fluid layout) */}
            <table style={{ width: '100%', borderCollapse: 'collapse', margin: '3px 0', tableLayout: 'auto' }}>
              <tbody>
                {order.items.map((item, idx) => {
                  const prod = item.product || {};
                  const title = typeof prod.name === 'object' ? (prod.name.pl || prod.name.uk || 'Pozycja') : (prod.name || 'Pozycja');
                  const rawBasePrice = Number(prod.price || 0);
                  const discPct = Math.max(0, Number((prod as any).discountPercent ?? (prod as any).nutrition?.discountPercent ?? 0));
                  const effectiveBase = discPct > 0 ? Math.round(rawBasePrice * (1 - discPct / 100)) : rawBasePrice;
                  const extraOptsPrice =
                    (item.selectedOptions?.baked ? Number(prod.bakedPrice ?? (prod as any).nutrition?.bakedPrice ?? 1) : 0) +
                    (item.selectedOptions?.tempura ? Number(prod.tempuraPrice ?? (prod as any).nutrition?.tempuraPrice ?? 2) : 0);
                  const price = effectiveBase + extraOptsPrice;

                  const matchedProduct = products.find(
                    (p) =>
                      (prod.id && p.id === prod.id) ||
                      (typeof prod.name === 'object' && ((prod.name.pl && p.name.pl === prod.name.pl) || (prod.name.uk && p.name.uk === prod.name.uk))) ||
                      (typeof prod.name === 'string' && (p.name.pl === prod.name || p.name.uk === prod.name))
                  );
                  const defaultMatched = (defaultProducts as any[]).find(
                    (p: any) =>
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
                  const displayPrice = isGift ? '0 zł' : `${price * item.quantity} zł`;

                  return (
                    <tr key={idx} style={{ borderBottom: '1px dashed #777' }}>
                      <td style={{ padding: '3px 0', fontSize: `${Math.round(settings.fontSizePx * 1.15)}px`, fontWeight: 900, width: '22px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                        {item.quantity}×
                      </td>
                      <td style={{ padding: '3px 2px', fontSize: `${settings.fontSizePx}px`, fontWeight: 'bold', verticalAlign: 'top', wordBreak: 'break-word', overflowWrap: 'break-word' }}>
                        <div>
                          {title}{skuText}
                          {isGift && (
                            <span style={{ fontSize: `${Math.max(8, settings.fontSizePx - 3)}px`, fontWeight: 900, background: '#000', color: '#fff', padding: '1px 3px', borderRadius: '2px', marginLeft: '3px' }}>
                              GRATIS
                            </span>
                          )}
                        </div>
                        {opts.length > 0 && (
                          <div style={{ fontSize: `${Math.max(8.5, settings.fontSizePx - 2.5)}px`, fontWeight: 900, color: '#000', marginTop: '1px' }}>
                            ➔ {opts.join(', ')}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '3px 0', fontSize: `${settings.fontSizePx}px`, textAlign: 'right', verticalAlign: 'top', whiteSpace: 'nowrap', paddingLeft: '4px' }}>
                        {displayPrice}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Знижка якщо є */}
            {(order as any).birthdayDiscount ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0 1px 0', fontWeight: 'bold', fontSize: `${Math.max(9.5, settings.fontSizePx - 1)}px` }}>
                <span>Rabat urodzinowy (-10%):</span>
                <span>-{(order as any).birthdayDiscount} zł</span>
              </div>
            ) : null}
            {(order.firstOrderDiscount || order.first_order_discount) ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0 1px 0', fontWeight: 'bold', fontSize: `${Math.max(9.5, settings.fontSizePx - 1)}px` }}>
                <span>Zniżka na 1. zamówienie:</span>
                <span>-{order.firstOrderDiscount || order.first_order_discount} zł</span>
              </div>
            ) : null}

            {/* Разом */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: `${Math.round(settings.fontSizePx * 1.25)}px`,
                fontWeight: 900,
                marginTop: '4px',
                paddingTop: '4px',
                borderTop: '2px solid #000',
              }}
            >
              <span>RAZEM:</span>
              <span>{order.total} zł</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px', fontSize: `${Math.max(9.5, settings.fontSizePx - 1.5)}px` }}>
              <span>Płatność:</span>
              <span style={{ fontWeight: 'bold' }}>
                {order.payment_method === 'cash' || order.paymentMethod === 'cash' ? 'Gotówka' : 'BLIK / Karta'}
              </span>
            </div>
            {(order.changeFrom || (order as any).change_from) && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: `${Math.max(9, settings.fontSizePx - 2)}px` }}>
                <span>Reszta z:</span>
                <span style={{ fontWeight: 'bold' }}>{order.changeFrom || (order as any).change_from}</span>
              </div>
            )}

            <div style={{ borderTop: '1px dashed #000', marginTop: '6px' }}></div>
            <div style={{ textAlign: 'center', fontSize: `${Math.max(8.5, settings.fontSizePx - 2.5)}px`, marginTop: '4px', color: '#555' }}>
              Maks Sushi • Smacznego!
            </div>
          </div>
        </div>

        {/* 2. НИЖНЯ ЧАСТИНА: КОМПАКТНІ ПОВЗУНКИ (Ширина, Відступи, Шрифт, Пресети) */}
        <div className="p-3 sm:p-4 bg-[#11111a] space-y-2.5 overflow-y-auto shrink-0">

          {/* Повзунок 1: Ширина стрічки (від 40мм до 80мм) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-zinc-300">1. Ширина стрічки:</span>
              <span className="font-mono font-black text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20 text-xs">
                {settings.widthMm} мм
              </span>
            </div>
            <input
              type="range"
              min="40"
              max="80"
              step="1"
              value={settings.widthMm}
              onChange={(e) => setSettings((s) => ({ ...s, widthMm: Number(e.target.value) }))}
              className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-rose-500"
            />
          </div>

          {/* Повзунок 2: Відступи (поля) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-zinc-300">2. Бічні відступи (поля):</span>
              <span className="font-mono font-black text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 text-xs">
                {settings.paddingMm} мм
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="6"
              step="1"
              value={settings.paddingMm}
              onChange={(e) => setSettings((s) => ({ ...s, paddingMm: Number(e.target.value) }))}
              className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
          </div>

          {/* Повзунок 3: Розмір шрифту */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-zinc-300">3. Розмір шрифту:</span>
              <span className="font-mono font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 text-xs">
                {settings.fontSizePx} px
              </span>
            </div>
            <input
              type="range"
              min="10"
              max="14"
              step="1"
              value={settings.fontSizePx}
              onChange={(e) => setSettings((s) => ({ ...s, fontSizePx: Number(e.target.value) }))}
              className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
            />
          </div>

          {/* В самому низу: 3 пресети + кнопка «Запамʼятати» */}
          <div className="pt-1 flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
            {[
              { label: '50 мм', width: 50 },
              { label: '58 мм', width: 58 },
              { label: '80 мм', width: 80 },
            ].map((p) => {
              const isActive = settings.widthMm === p.width;
              return (
                <button
                  key={p.width}
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, widthMm: p.width }))}
                  className={`flex-1 py-1.5 px-2 rounded-lg border text-xs font-black transition-all cursor-pointer text-center ${isActive
                      ? 'bg-rose-500/25 border-rose-500 text-white shadow-sm'
                      : 'bg-[#1b1b2a] border-white/10 text-zinc-300 hover:border-white/25 active:scale-95'
                    }`}
                >
                  {p.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={handleSaveSettings}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 shrink-0 ${isSaved
                  ? 'bg-emerald-500 text-white'
                  : 'bg-white/10 hover:bg-white/15 text-zinc-200 border border-white/10 active:scale-95'
                }`}
              title="Запамʼятати як замовчування для всіх чеків"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaved ? '✓ Збережено' : 'Запамʼятати'}</span>
            </button>
          </div>
        </div>

        {/* 3. ФІКСОВАНА НИЖНЯ ПАНЕЛЬ ДІЙ */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-t border-white/10 bg-[#0c0c14] shrink-0">
          {statusMessage ? (
            <span className="text-amber-400 font-bold text-xs flex items-center gap-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {statusMessage}
            </span>
          ) : (
            <span className="text-[11px] text-zinc-500 hidden sm:inline">
              Формат: <strong>{settings.widthMm}×auto мм</strong>
            </span>
          )}

          <div className="flex items-center gap-1.5 w-full sm:w-auto justify-end">
            {/* Кнопка 1: Поділитися / В додаток (нативна для телефону) */}
            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={handleShareToApp}
              className="flex-1 sm:flex-none px-3.5 py-2 bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 text-white font-black text-xs uppercase tracking-wider rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-md shadow-rose-600/30 active:scale-95 cursor-pointer disabled:opacity-50"
              title="Надіслати в додаток друку через меню телефону"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span>В додаток</span>
            </button>

            {/* Кнопка 2: Зберегти PDF */}
            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={handleDownloadPdf}
              className="px-2.5 sm:px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs uppercase tracking-wider rounded-lg flex items-center justify-center gap-1 transition-all border border-white/10 active:scale-95 cursor-pointer disabled:opacity-50"
              title="Завантажити файл PDF"
            >
              <Download className="w-3.5 h-3.5 text-rose-400" />
              <span className="hidden xs:inline">PDF</span>
            </button>

            {/* Кнопка 3: Швидкий друк */}
            <button
              type="button"
              onClick={handleDirectPrint}
              className="px-2.5 sm:px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs uppercase tracking-wider rounded-lg flex items-center justify-center gap-1 transition-all border border-white/10 active:scale-95 cursor-pointer"
              title="Друк через браузер"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden xs:inline">Друк</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
