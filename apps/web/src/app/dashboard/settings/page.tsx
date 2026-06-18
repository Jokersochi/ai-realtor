import { Card, CardContent, CardHeader, CardTitle } from '@ai-realtor/ui';
import { requireSession } from '@/lib/auth/session';
import { prisma } from '@ai-realtor/db';

export default async function SettingsPage() {
  const session = await requireSession();
  const agency = await prisma.agency.findUnique({ where: { id: session.agencyId } });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Настройки</h1>
      <Card>
        <CardHeader>
          <CardTitle>Агентство</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div><strong>Название:</strong> {agency?.name}</div>
          <div><strong>ИНН:</strong> {agency?.inn ?? '—'}</div>
          <div><strong>E-mail:</strong> {agency?.contactEmail ?? '—'}</div>
          <div><strong>Телефон:</strong> {agency?.contactPhone ?? '—'}</div>
        </CardContent>
      </Card>
    </div>
  );
}
