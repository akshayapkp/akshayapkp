/**
 * Pure chat-state rules for the Staff AI Chatbot panel.
 *
 * Owner direction (Irfan, 2026-12-31):
 * - No automatic suggestion chips/comments anywhere in the chat.
 * - The greeting shows only the first time the panel is opened in a
 *   browser session. It is never persisted as history, so it cannot
 *   resurrect after Clear Chat, reopen, or reload in that session.
 *   A brand-new browser session with empty history greets once again.
 * - Clear Chat empties everything: messages, greeting, and the
 *   persisted history. The panel is left completely blank.
 * - Messages are chronological top-to-bottom: a question is directly
 *   followed by its answer, newest at the bottom.
 */

export const CHAT_STORAGE_KEY = "staff_assistant_chat_v1";
export const CHAT_GREETED_SESSION_KEY = "staff_assistant_greeted_v1";
export const GREETING_ID = "greeting";

export type ChatMsgLike = { id: string; role: "user" | "assistant"; text: string };

/** Parse persisted history; anything malformed means a fresh chat. */
export function parseSavedMessages<T extends ChatMsgLike>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const saved = JSON.parse(raw) as unknown;
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (m): m is T =>
          !!m &&
          typeof m === "object" &&
          typeof (m as ChatMsgLike).id === "string" &&
          typeof (m as ChatMsgLike).text === "string" &&
          ((m as ChatMsgLike).role === "user" || (m as ChatMsgLike).role === "assistant"),
      )
      .slice(-40);
  } catch {
    return [];
  }
}

/**
 * Greeting is shown only on the first panel open of a browser session
 * and only when there is no history to show instead.
 */
export function shouldShowGreeting<T extends ChatMsgLike>(
  messages: T[],
  greetedThisSession: boolean,
): boolean {
  return messages.length === 0 && !greetedThisSession;
}

/** Messages after opening the panel: history as-is, or greeting once. */
export function messagesOnOpen<T extends ChatMsgLike>(
  messages: T[],
  greetedThisSession: boolean,
  greeting: T,
): T[] {
  return shouldShowGreeting(messages, greetedThisSession) ? [greeting] : messages;
}

/** Clear Chat: completely empty. No greeting, no suggestions. */
export function clearedMessages<T extends ChatMsgLike>(): T[] {
  return [];
}

/**
 * What may be persisted: real history only. The greeting is excluded
 * so clearing (or a new session) never brings it back as "history".
 */
export function persistedMessages<T extends ChatMsgLike>(messages: T[]): T[] {
  return messages.filter((m) => m.id !== GREETING_ID).slice(-40);
}

/** Chronological append: newest message goes at the bottom. */
export function appendMessage<T extends ChatMsgLike>(messages: T[], msg: T): T[] {
  return [...messages, msg];
}
