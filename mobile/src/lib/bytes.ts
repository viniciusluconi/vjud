/** joinBytes puts pieces of a file one after the other. */
export function joinBytes(parts: Uint8Array[]) {
  const whole = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}
