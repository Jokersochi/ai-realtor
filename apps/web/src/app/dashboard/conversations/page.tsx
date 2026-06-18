import { Card, CardContent } from '@ai-realtor/ui';

export default function ConversationsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Диалоги</h1>
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          Лента входящих и исходящих сообщений из Авито. UI — в следующем спринте.
        </CardContent>
      </Card>
    </div>
  );
}
