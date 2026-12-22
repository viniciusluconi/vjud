/** The browser version only serves the preview used while developing. */
export async function readBytes(uri: string): Promise<Uint8Array> {
  const answer = await globalThis['fetch'](uri)
  return new Uint8Array(await answer.arrayBuffer())
}
