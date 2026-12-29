export const MAX_COMMAND_OUTPUT_CHARS = 30_000;

export interface ChatMessage {
  id: string;
  authorId: string;
  role: 'user' | 'assistant';
  text: string;
  /** Private chain-of-thought sealed strictly to the originating account. */
  sealedReasoning?: string;
  createdAt: string;
}

/**
 * Computes how many warm Stand By local AI processes to keep alive
 * based on PC RAM (between 2 and 5 warm sessions).
 */
export function computeStandbyPoolSize(ramGb: number): number {
  if (ramGb >= 32) return 5;
  if (ramGb >= 24) return 4;
  if (ramGb >= 16) return 3;
  return 2;
}

/** Cuts runaway command output at 30,000 characters while preserving head & tail context. */
export function limitCommandOutput(raw: string, maxChars = MAX_COMMAND_OUTPUT_CHARS): {
  output: string;
  truncated: boolean;
  originalChars: number;
} {
  if (raw.length <= maxChars) {
    return { output: raw, truncated: false, originalChars: raw.length };
  }
  const headSize = Math.floor(maxChars * 0.7);
  const tailSize = maxChars - headSize - 80;
  const omitted = raw.length - headSize - tailSize;
  const output =
    `${raw.slice(0, headSize)}\n` +
    `... [truncated ${omitted.toLocaleString()} chars] ...\n` +
    `${raw.slice(raw.length - tailSize)}`;
  return { output, truncated: true, originalChars: raw.length };
}

/**
 * "Giving a chat" — hands the full team conversation to another engineer
 * while stripping private sealed reasoning belonging to the original account.
 */
export function handOverChat(
  messages: ChatMessage[],
  toTeammateId: string,
): { recipientId: string; transferredMessages: ChatMessage[]; strippedReasoningCount: number } {
  let strippedReasoningCount = 0;
  const transferredMessages = messages.map((msg) => {
    if (msg.sealedReasoning) {
      strippedReasoningCount += 1;
    }
    const { sealedReasoning: _omitted, ...safe } = msg;
    return safe;
  });
  return { recipientId: toTeammateId, transferredMessages, strippedReasoningCount };
}

/**
 * Keeps the full human-readable chat untouched while compressing older turns
 * into a concise context summary for the local AI session.
 */
export function buildCompactContext(
  messages: ChatMessage[],
  keepRecentCount = 4,
): { summary: string; recent: ChatMessage[]; totalHumanMessages: number } {
  if (messages.length <= keepRecentCount) {
    return { summary: '', recent: messages, totalHumanMessages: messages.length };
  }
  const older = messages.slice(0, messages.length - keepRecentCount);
  const recent = messages.slice(messages.length - keepRecentCount);
  const summary =
    `Summary of ${older.length} earlier message(s): ` +
    older
      .map((m) => `${m.role}: ${m.text.slice(0, 80)}${m.text.length > 80 ? '…' : ''}`)
      .join(' | ');
  return { summary, recent, totalHumanMessages: messages.length };
}

/** Slim stream filter: keeps heavy tool lists & sealed reasoning off the wire. */
export function toSlimStreamEvent(msg: ChatMessage): Omit<ChatMessage, 'sealedReasoning'> {
  const { sealedReasoning: _omitted, ...safe } = msg;
  return safe;
}
