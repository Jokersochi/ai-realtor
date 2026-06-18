import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.info('[seed] Создаём тестовое агентство...');

  const agency = await prisma.agency.upsert({
    where: { slug: 'demo-realty' },
    update: {},
    create: {
      name: 'Демо-Риелти',
      slug: 'demo-realty',
      inn: '7707083893',
      contactEmail: 'demo@ai-realtor.ru',
      contactPhone: '+74951234567',
    },
  });

  const owner = await prisma.user.upsert({
    where: { email: 'owner@demo-realty.ru' },
    update: {},
    create: {
      email: 'owner@demo-realty.ru',
      fullName: 'Иван Петров',
      phone: '+79161234567',
    },
  });

  await prisma.membership.upsert({
    where: { agencyId_userId: { agencyId: agency.id, userId: owner.id } },
    update: {},
    create: { agencyId: agency.id, userId: owner.id, role: 'owner' },
  });

  console.info('[seed] Создаём тестовый объект...');
  const property = await prisma.property.create({
    data: {
      agencyId: agency.id,
      type: 'apartment',
      title: '2-комнатная квартира на Ленинском проспекте',
      description:
        'Уютная 2-комнатная квартира в кирпичном доме 1978 года. После качественного косметического ремонта. Все счётчики установлены. Документы готовы к сделке.',
      priceKopecks: BigInt(1_850_000_000), // 18 500 000 ₽
      address: {
        fullText: 'Москва, Ленинский проспект, 65, кв. 14',
        city: 'Москва',
        street: 'Ленинский проспект',
        house: '65',
        apartment: '14',
        lat: 55.68,
        lng: 37.56,
      },
      attributes: {
        totalArea: 58,
        livingArea: 36,
        kitchenArea: 9,
        rooms: 2,
        floor: 5,
        totalFloors: 12,
        buildYear: 1978,
        buildingType: 'brick',
        renovation: 'cosmetic',
        balcony: true,
        hasElevator: true,
      },
      photos: [
        { url: 'https://picsum.photos/seed/realty1/1200/800', order: 0 },
        { url: 'https://picsum.photos/seed/realty2/1200/800', order: 1 },
      ],
    },
  });

  console.info('[seed] Создаём Starter-подписку (trial)...');
  const periodStart = new Date();
  const periodEnd = new Date(periodStart);
  periodEnd.setDate(periodEnd.getDate() + 14);
  await prisma.subscription.create({
    data: {
      agencyId: agency.id,
      plan: 'starter',
      status: 'trialing',
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      trialEndsAt: periodEnd,
    },
  });

  console.info(`[seed] Готово. Agency=${agency.id} Property=${property.id}`);
}

main()
  .catch((err) => {
    console.error('[seed] Ошибка:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
