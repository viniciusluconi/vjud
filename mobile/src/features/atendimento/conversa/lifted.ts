import { create } from 'zustand'

// The message whose menu is open. Its bubble comes forward, and leaves its place in the thread empty meanwhile.
const useLifted = create<{ uuid: string | null }>(() => ({ uuid: null }))

export const setLifted = (uuid: string | null) => useLifted.setState({ uuid })

export const useIsLifted = (uuid: string) => useLifted((state) => state.uuid === uuid)
