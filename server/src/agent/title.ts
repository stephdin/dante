import { generateText, type UIMessage } from "ai"
import type { Config } from "../config.ts"
import { messageText } from "./message-text.ts"
import { createModel } from "./model.ts"

/** Longest title accepted from the user; generated titles stay well below. */
export const MAX_TITLE_LENGTH = 200

const TITLE_SYSTEM =
  "You name chat conversations. Reply with a title of at most six words, " +
  "in the language of the message. No quotes, no punctuation at the end."

// Small models answer a bare question instead of naming it, so the message
// goes into tags with the instruction around it.
const titleRequest = (message: string) =>
  "Write a title for the chat message below. Do not answer or reply to " +
  "the message, only name its topic. Write the title in the same language " +
  "as the message: a German message gets a German title, an English " +
  "message an English title.\n\n" +
  `<message>\n${message}\n</message>`

/** Summarizes the first prompt as a title. Undefined if the model gives nothing. */
export async function generateTitle(
  prompt: string,
  modelId: string,
  config: Config
) {
  const { text } = await generateText({
    model: createModel(config, modelId),
    instructions: TITLE_SYSTEM,
    prompt: titleRequest(prompt.slice(0, 2000)),
    maxOutputTokens: 40,
    temperature: 0.2,
    // Reasoning models would spend the whole budget thinking; llama.cpp
    // passes this to the chat template.
    providerOptions: {
      dante: { chat_template_kwargs: { enable_thinking: false } },
    },
  })
  // Small models sometimes add reasoning or a second attempt, separated by
  // a line break or a stray <think> tag. The first piece is the title.
  const title = text
    .replace(/<think[\s\S]*?<\/think>/g, "")
    .split(/<\/?think>|\n/)
    .map((piece) => piece.replace(/^["'„“*#\s]+|["'“”*.\s]+$/g, ""))
    .find(Boolean)
  // A title that talks about "the title" is the model thinking out loud;
  // then the placeholder is the better title.
  if (!title || /\btitle\b/i.test(title)) return undefined
  return title.slice(0, 80)
}

/** A placeholder title from the first user message, until the model names it. */
export function titleFrom(messages: UIMessage[]) {
  const first = messages.find((m) => m.role === "user")
  const text = first && messageText(first).trim()
  if (!text) return "Neue Unterhaltung"
  return text.length > 60 ? `${text.slice(0, 60)}…` : text
}
