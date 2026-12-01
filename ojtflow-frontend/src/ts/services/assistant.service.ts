import {
  getAssistantContext,
  getChatbotReply,
  getFreeTextReply,
} from '../mocks/chatbot.mock';

import type { Portal } from '../types/user.types';
import type { AssistantPrompt } from '../types/chat.types';

export async function getPageAssistantContext(
  portal: Portal,
  pageKey: string,
) {
  return getAssistantContext(portal, pageKey);
}

export async function getAssistantPromptReply(
  prompt: AssistantPrompt,
  portal: Portal,
) {
  return getChatbotReply(prompt, portal);
}

export async function getAssistantFreeTextReply(
  message: string,
  portal: Portal,
) {
  return getFreeTextReply(message, portal);
}
