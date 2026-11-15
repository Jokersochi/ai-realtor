-- Extend AI generation accounting to the agent personality suggestion path.
-- 0008 is intentionally reserved for the open n8n reliability stack (#35).

alter type public.ai_generation_type add value if not exists 'personality';
