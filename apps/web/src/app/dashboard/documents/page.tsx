import { Card, CardContent } from '@ai-realtor/ui';
import { prisma } from '@ai-realtor/db';
import { DOCUMENT_TYPE_LABELS, formatDateRu } from '@ai-realtor/shared';
import { requireSession } from '@/lib/auth/session';

export default async function DocumentsPage() {
  const session = await requireSession();
  const docs = await prisma.document.findMany({
    where: { agencyId: session.agencyId },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Документы</h1>
      <Card>
        <CardContent className="p-0">
          {docs.length === 0 ? (
            <p className="py-12 text-center text-muted-foreground">
              Документы создаются автоматически при достижении сделки стадии «Аванс внесён».
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left">
                <tr>
                  <th className="p-3">Тип</th>
                  <th className="p-3">Заголовок</th>
                  <th className="p-3">Создан</th>
                  <th className="p-3">PDF</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id} className="border-b">
                    <td className="p-3">{DOCUMENT_TYPE_LABELS[d.type]}</td>
                    <td className="p-3">{d.title}</td>
                    <td className="p-3 text-xs text-muted-foreground">{formatDateRu(d.createdAt)}</td>
                    <td className="p-3">
                      <a href={d.pdfUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                        Открыть
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
