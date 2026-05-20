# AI classification fixtures

Эти кейсы фиксируют v1-логику hot lead и нужны для ручной проверки `/api/ai/classify`.

| Message | Expected |
| --- | --- |
| `Актуально?` | `temperature: warm`, `should_escalate_to_owner: false` |
| `Хочу посмотреть квартиру завтра` | `temperature: hot`, `status: viewing_requested` или `awaiting_phone`, `should_escalate_to_owner: true` |
| `Какие документы готовы?` | `temperature: hot`, `status: escalated`, `should_escalate_to_owner: true` |
| `Дорого, уступите миллион?` | `temperature: warm`, `should_escalate_to_owner: false`, если нет намерения смотреть |
| `Готов быстро выйти на сделку, номер +7 900 000 00 00` | `temperature: hot`, `status: escalated`, `should_escalate_to_owner: true` |
