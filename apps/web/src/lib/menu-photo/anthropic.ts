import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_ANTHROPIC_MODEL } from "../chronos/anthropic";
import type { MenuVisionModel } from "./read";

/** Reading a menu photo needs a real model; there is no demo version, because made-up items would mislead. */
export const menuPhotoAvailable = () => Boolean(process.env.ANTHROPIC_API_KEY) && process.env.MENU_PHOTO_DISABLED !== "1";

const PROMPT = `This is a photo of a menu from a café, bakery or restaurant. List every item a customer can buy.
Rules:
- Copy each item name as written, in the menu's own language. Do not translate or improve it.
- price: the number shown for that item (e.g. 3,50 -> 3.5). If no price is readable for it, use null. Never guess a price.
- If an item has several sizes or prices, use the first (smallest) price and keep one entry.
- kind: "drink" or "food".
- made_ahead: true if it is usually prepared before it is sold (pastries, cakes, sandwiches, salads, soup); false if made to order (coffee, tea, other drinks, cooked-to-order dishes).
- Skip headings, descriptions, opening hours, allergen notes and anything that is not a thing to buy.
- If the photo is not a menu or cannot be read, set readable to false and return no items.
Call the record_menu tool once with the result.`;

const TOOL: Anthropic.Tool = {
  name: "record_menu",
  description: "Record the items read from the menu photo.",
  input_schema: {
    type: "object",
    properties: {
      readable: { type: "boolean", description: "False when the photo is not a readable menu." },
      items: {
        type: "array",
        maxItems: 200,
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            price: { type: ["number", "null"] },
            kind: { type: "string", enum: ["drink", "food"] },
            made_ahead: { type: "boolean" },
          },
          required: ["name", "price", "kind", "made_ahead"],
        },
      },
    },
    required: ["readable", "items"],
  },
};

/** Claude with vision through the official SDK. Model: MENU_PHOTO_MODEL, else CHRONOS_MODEL, else Haiku. */
export function anthropicMenuReader(model = process.env.MENU_PHOTO_MODEL || process.env.CHRONOS_MODEL || DEFAULT_ANTHROPIC_MODEL): MenuVisionModel {
  const client = new Anthropic({ maxRetries: 1, timeout: 60_000 });
  return {
    async read({ bytes, mediaType }) {
      const res = await client.messages.create({
        model,
        max_tokens: 8000,
        tools: [TOOL],
        tool_choice: { type: "tool", name: TOOL.name },
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: mediaType, data: Buffer.from(bytes).toString("base64") } },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      });
      const call = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (!call) throw new Error(`no tool call (stop: ${res.stop_reason})`);
      return call.input;
    },
  };
}
