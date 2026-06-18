/**
 * i18n ключи. В Phase 0 — только русский, но структура готова к мультиязычности.
 * Подключается в web через next-intl/i18next в Phase 4 (мобилка/EN).
 */

export const ru = {
  common: {
    save: 'Сохранить',
    cancel: 'Отмена',
    delete: 'Удалить',
    edit: 'Редактировать',
    create: 'Создать',
    publish: 'Опубликовать',
    back: 'Назад',
    next: 'Далее',
    loading: 'Загрузка…',
    error: 'Ошибка',
    success: 'Готово',
    confirm: 'Подтвердить',
    search: 'Поиск',
    yes: 'Да',
    no: 'Нет',
  },
  auth: {
    login: 'Войти',
    logout: 'Выйти',
    email: 'E-mail',
    password: 'Пароль',
    magicLink: 'Получить ссылку на почту',
    signInWithYandex: 'Войти через Яндекс',
    signInWithTelegram: 'Войти через Telegram',
  },
  nav: {
    dashboard: 'Главная',
    properties: 'Объекты',
    leads: 'Лиды',
    conversations: 'Диалоги',
    documents: 'Документы',
    analytics: 'Аналитика',
    settings: 'Настройки',
    billing: 'Подписка',
    team: 'Команда',
    platforms: 'Площадки',
  },
  property: {
    title: 'Объект недвижимости',
    create: 'Новый объект',
    price: 'Цена',
    area: 'Площадь',
    rooms: 'Комнаты',
    floor: 'Этаж',
    address: 'Адрес',
    description: 'Описание',
    photos: 'Фотографии',
    publish: 'Опубликовать на площадках',
  },
  lead: {
    stage: 'Стадия',
    score: 'Оценка',
    contact: 'Контакт',
    aiAssist: 'AI-ассистент',
    aiPaused: 'AI на паузе',
    takeOver: 'Взять диалог',
    resumeAi: 'Вернуть AI',
  },
  errors: {
    generic: 'Что-то пошло не так. Попробуйте позже.',
    validation: 'Проверьте правильность заполнения полей',
    unauthorized: 'Необходимо войти в систему',
    forbidden: 'Нет доступа к этому ресурсу',
    notFound: 'Не найдено',
    rateLimited: 'Слишком много запросов. Попробуйте через минуту.',
    aiQuotaExceeded: 'Исчерпан лимит AI-токенов по вашему тарифу',
  },
  privacy: {
    consentTitle: 'Согласие на обработку персональных данных (152-ФЗ)',
    consentText:
      'Я даю согласие ООО «АИ-Риелтор» на обработку персональных данных в соответствии с Федеральным законом №152-ФЗ «О персональных данных».',
    termsText: 'Принимаю условия использования и Политику конфиденциальности.',
  },
} as const;

export type Locale = 'ru' | 'en';
export type TranslationKey = keyof typeof ru;
export const translations = { ru } as const;
