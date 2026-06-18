import type Anthropic from '@anthropic-ai/sdk';
import { AI_MODELS, LLM_LIMITS, type ToolContext, type ToolResult } from '@ai-realtor/shared';
import { getAnthropic } from '../client.js';
import { AGENT_TOOLS, TOOL_SCHEMAS, type ToolName } from '../tools/index.js';
import { buildSystemPrompt, type SalesPromptContext } from '../prompts/index.js';

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string | Anthropic.Messages.ContentBlockParam[];
}

export interface RunAgentOptions {
  systemContext: SalesPromptContext;
  history: AgentMessage[];
  userMessage: string;
  toolExecutor: (name: ToolName, input: unknown, ctx: ToolContext) => Promise<ToolResult>;
  toolContext: ToolContext;
  model?: string;
  maxIterations?: number;
  onUsage?: (usage: Anthropic.Messages.Usage) => void;
}

export interface AgentRunResult {
  finalText: string;
  toolCalls: Array<{ name: string; input: unknown; result: ToolResult }>;
  stopReason: Anthropic.Messages.StopReason | null;
  totalUsage: { inputTokens: number; outputTokens: number; cacheReadTokens: number };
}

/**
 * Agent loop: Claude вызывает инструменты до тех пор, пока не вернёт финальный текст
 * (stop_reason=end_turn) или не превысит maxIterations.
 *
 * Используем prompt caching: system prompt помечен как cached, что снижает стоимость
 * повторных обращений в том же диалоге на 90%+.
 */
export async function runSalesAgent(opts: RunAgentOptions): Promise<AgentRunResult> {
  const client = getAnthropic();
  const maxIterations = opts.maxIterations ?? LLM_LIMITS.toolUseMaxIterations;

  const systemBlocks: Anthropic.Messages.TextBlockParam[] = [
    {
      type: 'text',
      text: buildSystemPrompt(opts.systemContext),
      cache_control: { type: 'ephemeral' },
    },
  ];

  const messages: Anthropic.Messages.MessageParam[] = [
    ...opts.history.map((m) => ({
      role: m.role,
      content: m.content,
    })) as Anthropic.Messages.MessageParam[],
    { role: 'user', content: opts.userMessage },
  ];

  const toolCalls: AgentRunResult['toolCalls'] = [];
  const totalUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
  let stopReason: Anthropic.Messages.StopReason | null = null;
  let finalText = '';

  for (let iter = 0; iter < maxIterations; iter++) {
    const response = await client.messages.create({
      model: opts.model ?? AI_MODELS.primary,
      max_tokens: LLM_LIMITS.maxTokensPerReply,
      system: systemBlocks,
      tools: AGENT_TOOLS,
      messages,
    });

    totalUsage.inputTokens += response.usage.input_tokens;
    totalUsage.outputTokens += response.usage.output_tokens;
    totalUsage.cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
    opts.onUsage?.(response.usage);

    stopReason = response.stop_reason;

    const textBlocks = response.content.filter((b): b is Anthropic.Messages.TextBlock => b.type === 'text');
    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.Messages.ToolUseBlock => b.type === 'tool_use',
    );

    if (textBlocks.length > 0) {
      finalText = textBlocks.map((t) => t.text).join('\n').trim();
    }

    if (response.stop_reason !== 'tool_use' || toolUseBlocks.length === 0) {
      break;
    }

    // Добавляем ответ ассистента (с tool_use блоками) в историю.
    messages.push({ role: 'assistant', content: response.content });

    // Выполняем все tool_use и собираем tool_result.
    const toolResults: Anthropic.Messages.ToolResultBlockParam[] = [];
    for (const tu of toolUseBlocks) {
      const toolName = tu.name as ToolName;
      const schema = TOOL_SCHEMAS[toolName];

      let validated: unknown;
      try {
        validated = schema ? schema.parse(tu.input) : tu.input;
      } catch (err) {
        toolResults.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: `Ошибка валидации аргументов: ${(err as Error).message}`,
          is_error: true,
        });
        toolCalls.push({
          name: tu.name,
          input: tu.input,
          result: { ok: false, error: `validation: ${(err as Error).message}` },
        });
        continue;
      }

      const result = await opts.toolExecutor(toolName, validated, opts.toolContext);
      toolCalls.push({ name: tu.name, input: validated, result });
      toolResults.push({
        type: 'tool_result',
        tool_use_id: tu.id,
        content: JSON.stringify(result),
        is_error: !result.ok,
      });
    }

    messages.push({ role: 'user', content: toolResults });
  }

  return { finalText, toolCalls, stopReason, totalUsage };
}
