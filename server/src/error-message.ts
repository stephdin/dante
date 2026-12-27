/** The message of a thrown value, for logs and tool results. */
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}
