const GROUP_WINDOW_MS = 60_000

const isOwn = (message) => ['contact', 'visitor'].includes(message.author?.type)
const time = (item) => new Date(item.created_at).getTime()

const canGroup = (a, b) => {
  if (!a || !b) return false
  if (a.meta?.is_csat || b.meta?.is_csat) return false
  if (a.status === 'failed' || b.status === 'failed') return false
  if (!a.author?.id || a.author.id !== b.author?.id) return false
  // A teammate's ID can match the visitor's.
  if (isOwn(a) !== isOwn(b)) return false
  return Math.floor(time(a) / GROUP_WINDOW_MS) === Math.floor(time(b) / GROUP_WINDOW_MS)
}

// The chat's rows, oldest first: each message, with the assignment lines where they happened.
export function messageTimeline (messages, assignments = []) {
  const pending = (assignments || []).map((assignment, index) => ({
    assignment,
    key: `assignment-${index}-${assignment.type}`
  }))
  const rows = []
  for (const message of messages) {
    while (pending.length && time(pending[0].assignment) <= time(message)) rows.push(pending.shift())
    rows.push({ message, key: message.uuid })
  }
  rows.push(...pending)
  return rows.map((row, index) =>
    row.message
      ? {
          ...row,
          groupWithPrev: canGroup(rows[index - 1]?.message, row.message),
          groupWithNext: canGroup(row.message, rows[index + 1]?.message)
        }
      : row
  )
}
