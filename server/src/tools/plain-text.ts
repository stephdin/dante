/** Strips HTML tags and the few entities the news and wiki APIs send. */
export function plainText(html: string) {
  return (
    html
      // Keep list items and line breaks apart before the tags go.
      .replace(/<li[^>]*>/g, "\n- ")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
      .replace(/&amp;/g, "&")
      .trim()
  )
}
