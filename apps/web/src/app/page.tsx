import Link from 'next/link';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ai-realtor/ui';
import { SUBSCRIPTION_PLAN_DETAILS } from '@ai-realtor/shared';
import { formatRub } from '@ai-realtor/shared/formatters';

export default function LandingPage() {
  const plans = (['starter', 'pro', 'agency'] as const).map((key) => ({ key, ...SUBSCRIPTION_PLAN_DETAILS[key] }));

  return (
    <div className="container mx-auto px-4 py-12">
      <header className="flex items-center justify-between py-4">
        <h1 className="text-2xl font-bold">AI-Риелтор</h1>
        <nav className="flex items-center gap-4">
          <Link href="/login" className="text-sm hover:underline">
            Войти
          </Link>
          <Button asChild size="sm">
            <Link href="/signup">Начать бесплатно</Link>
          </Button>
        </nav>
      </header>

      <section className="py-20 text-center">
        <h2 className="text-5xl font-bold tracking-tight">
          Ваш AI-ассистент на Авито, ЦИАН и ДомКлик
        </h2>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          Отвечает покупателям 24/7, квалифицирует лиды, назначает просмотры, генерирует договоры. Вы занимаетесь
          только сделками.
        </p>
        <div className="mt-8 flex justify-center gap-4">
          <Button asChild size="lg">
            <Link href="/signup">14 дней бесплатно</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="#pricing">Тарифы</Link>
          </Button>
        </div>
      </section>

      <section id="pricing" className="py-16">
        <h3 className="mb-8 text-center text-3xl font-bold">Тарифы</h3>
        <div className="grid gap-6 md:grid-cols-3">
          {plans.map((plan) => (
            <Card key={plan.key}>
              <CardHeader>
                <CardTitle>{plan.name}</CardTitle>
                <CardDescription>
                  {formatRub(plan.priceRub * 100)} / мес
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm">
                  <li>До {plan.propertiesLimit} объектов</li>
                  <li>{(plan.aiTokensLimit / 1_000_000).toFixed(1)}M AI-токенов/мес</li>
                  <li>{plan.seats} сотрудник(ов)</li>
                  <li>Площадки: {plan.platforms.length}</li>
                </ul>
                <Button asChild className="mt-6 w-full">
                  <Link href={`/signup?plan=${plan.key}`}>Выбрать</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <footer className="mt-16 border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} AI-Риелтор. Обработка персональных данных в соответствии с 152-ФЗ.
      </footer>
    </div>
  );
}
