import type { Message } from '@/api/types/atendimento'

/**
 * mergeMessage puts a message into its conversation's thread: a new one goes to its place, and a known one
 * (same `uuid`, or same `meta.echo_id` while it was being sent) is updated.
 */
export function mergeMessage(_conversation: string, _message: Message) {
  // To be written.
}
