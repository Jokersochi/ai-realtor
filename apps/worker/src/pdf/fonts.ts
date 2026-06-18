import path from 'node:path';

/**
 * Путь к TTF-шрифту с поддержкой кириллицы.
 * Скрипт infra/fonts/download.sh скачивает DejaVu Sans (свободная лицензия) в этот каталог.
 * Встроенные шрифты PDFKit (Helvetica, Times) НЕ поддерживают кириллицу.
 */
export const FONT_REGULAR = path.resolve(
  process.cwd(),
  'infra/fonts/DejaVuSans.ttf',
);
export const FONT_BOLD = path.resolve(
  process.cwd(),
  'infra/fonts/DejaVuSans-Bold.ttf',
);
