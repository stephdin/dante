# Tools

Tool ideas that are not implemented yet. Uncomment and build out when picked up.

- **Notizen (remember).** Persistent notes about the user, saved in the
  settings store and injected into the system prompt on every run. Complements
  `search_chats`: search finds what was said, notes keep what matters ("user is
  vegetarian", "project is called X"). Local only, so on by default. Input:
  `{ text: string }`, with list and delete as actions. Would live in
  `tools/remember.ts`.

- **Link lesen (read_url).** Read a link the user pastes. Fetch the URL
  (http/https only), strip HTML to plain text with `plain-text.ts` and
  truncate to a few thousand characters. Sends requests to an outside service,
  so off by default like tagesschau. Input: `{ url: string }`. Would live in
  `tools/read-url.ts`.

- **Datetime timezone.** Accept an optional `timezone` param ("what time is it
  in Tokyo") so the model doesn't need code mode for it, and catch the
  RangeError that `Intl` throws for invalid zone names.
