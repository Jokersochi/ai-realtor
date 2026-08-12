import { z } from "zod";

export const agentStatusSchema = z.enum(["idle", "active", "negotiating", "paused"]);

export const agentCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  specialization: z.string().trim().min(1).max(240),
  personality: z.string().trim().min(1).max(1200),
});

export const agentPersonalitySuggestionSchema = z.object({
  name: z.string().trim().max(120).optional(),
  specialization: z.string().trim().min(1).max(240),
  current_personality: z.string().trim().max(1200).optional(),
});

export type AgentStatus = z.infer<typeof agentStatusSchema>;
export type AgentCreate = z.infer<typeof agentCreateSchema>;
export type AgentPersonalitySuggestion = z.infer<typeof agentPersonalitySuggestionSchema>;

export type Agent = AgentCreate & {
  id: string;
  owner_id: string;
  status: AgentStatus;
  listings_count: number;
  deals_closed: number;
  created_at: string;
  updated_at: string;
};
