export function formNotice(messages: Record<string, string>, notice: unknown) {
  return typeof notice === 'string' && Object.hasOwn(messages, notice) ? messages[notice] : undefined
}
