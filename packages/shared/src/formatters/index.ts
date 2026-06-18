/**
 * Форматирование суммы в рублях (вход — копейки).
 * Использует Intl с ru-RU и группировкой неразрывными пробелами.
 */
export function formatRub(kopecks: number, options?: { withCurrency?: boolean }): string {
  const rubles = kopecks / 100;
  return new Intl.NumberFormat('ru-RU', {
    style: options?.withCurrency === false ? 'decimal' : 'currency',
    currency: 'RUB',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(rubles);
}

/**
 * Форматирование площади.
 */
export function formatArea(sqm: number): string {
  return `${sqm.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} м²`;
}

/**
 * Форматирование даты в ru-RU.
 */
export function formatDateRu(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeRu(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/**
 * Склонение числительных.
 * Пример: pluralRu(5, ['комната','комнаты','комнат']) → 'комнат'.
 */
export function pluralRu(
  n: number,
  forms: readonly [one: string, few: string, many: string],
): string {
  const abs = Math.abs(n) % 100;
  const n1 = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (n1 > 1 && n1 < 5) return forms[1];
  if (n1 === 1) return forms[0];
  return forms[2];
}

/**
 * Маска телефона: +7 (XXX) XXX-XX-XX.
 */
export function formatPhoneRu(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length !== 11) return phone;
  const [, a, b, c, d, e] = digits.match(/^(\d)(\d{3})(\d{3})(\d{2})(\d{2})$/) ?? [];
  return `+${a} (${b}) ${c}-${d}-${e}`;
}

/**
 * ЦИАН/Авито всегда пишут «1-комн.», «2-комн.». Генерируем отсюда же.
 */
export function formatRoomsShort(rooms: number | null | undefined): string {
  if (rooms == null) return 'Студия';
  if (rooms === 0) return 'Студия';
  return `${rooms}-комн.`;
}
