import { Fragment, useEffect, useId, type ReactElement } from 'react'
import { create } from 'zustand'

import { closeMenu, hasMenus, hasNativeViews, whenMenusLeave } from '../../modules/visualizador'

// Dialogs, menus and pickers are asked for by a function and answer with a promise:
// `if (await confirm({ … })) …`. Each screen and each open sheet has a host that draws them, because iOS
// only presents something over what is on top.

export interface OverlayProps<T> {
  visible: boolean
  /** Starts closing, with the answer. */
  close: (value?: T) => void
  /** Called by the overlay when it is no longer on the screen. */
  onClosed: () => void
}

type Render = (props: OverlayProps<never>) => ReactElement

interface Overlay {
  id: number
  host: string
  visible: boolean
  render: Render
  close: (value?: unknown) => void
  onClosed: () => void
  /** Ends when it has left the screen. */
  gone: Promise<unknown>
}

interface OverlayState {
  hosts: string[]
  overlays: Overlay[]
  /** How many of the iPhone's own menus are open. */
  menus: number
}

const useOverlays = create<OverlayState>(() => ({ hosts: [], overlays: [], menus: 0 }))

let nextId = 1

// Longer than any of them takes to leave. If iOS never tells that one left, the next opens anyway.
const LEAVING_MS = 1500

/** leaving ends when nothing that was closing is still over the screen, because iOS refuses to open two. */
export function leaving() {
  const closing = useOverlays
    .getState()
    .overlays.filter((overlay) => !overlay.visible)
    .map((overlay) => overlay.gone)
  if (hasNativeViews) closing.push(whenMenusLeave())
  if (!closing.length) return undefined
  return Promise.race([
    Promise.all(closing),
    new Promise((resolve) => setTimeout(resolve, LEAVING_MS))
  ])
}

/**
 * present shows an overlay over the current screen. The promise only ends when it has left the screen, so
 * another one can follow it at once.
 */
export async function present<T>(
  render: (props: OverlayProps<T>) => ReactElement
): Promise<T | undefined> {
  await leaving()
  const host = useOverlays.getState().hosts.at(-1)
  if (!host) return undefined
  const id = nextId++
  let answer: T | undefined
  let left: () => void = () => undefined
  const overlay: Overlay = {
    id,
    host,
    visible: true,
    render: render as unknown as Render,
    gone: new Promise<void>((resolve) => (left = resolve)),
    close: (value) => {
      const current = useOverlays.getState().overlays.find((item) => item.id === id)
      // The first answer counts: a second touch while it closes changes nothing.
      if (!current?.visible) return
      answer = value as T | undefined
      useOverlays.setState(({ overlays }) => ({
        overlays: overlays.map((item) => (item.id === id ? { ...item, visible: false } : item))
      }))
    },
    onClosed: () => {
      useOverlays.setState(({ overlays }) => ({
        overlays: overlays.filter((item) => item.id !== id)
      }))
      left()
    }
  }
  useOverlays.setState(({ overlays }) => ({ overlays: [...overlays, overlay] }))
  await overlay.gone
  return answer
}

/** whileOpen counts a menu that the iPhone itself opened over the screens, until it answers. */
export async function whileOpen<T>(answer: Promise<T>) {
  const count = (more: number) => useOverlays.setState(({ menus }) => ({ menus: menus + more }))
  count(1)
  try {
    return await answer
  } finally {
    count(-1)
  }
}

/** useHasOverlay tells that something is over the screens, until it has left. */
export const useHasOverlay = () => useOverlays(({ overlays, menus }) => overlays.length + menus > 0)

const takeDown = (chosen: (overlay: Overlay) => boolean) =>
  useOverlays
    .getState()
    .overlays.filter(chosen)
    .forEach((overlay) => overlay.onClosed())

/** closeOverlays takes down at once whatever is open, such as when the session ends. */
export function closeOverlays() {
  if (hasMenus) void closeMenu()
  takeDown(() => true)
}

/** OverlayHost draws the overlays asked for while it is the one on top. */
export function OverlayHost({ active = true }: { active?: boolean }) {
  const id = useId()
  const overlays = useOverlays((state) => state.overlays)

  useEffect(() => {
    if (!active) return
    useOverlays.setState(({ hosts }) => ({ hosts: [...hosts, id] }))
    return () => {
      useOverlays.setState(({ hosts }) => ({ hosts: hosts.filter((host) => host !== id) }))
      // The screen is gone or covered, and what it was asking with it: iOS takes it away by itself.
      takeDown((overlay) => overlay.host === id)
    }
  }, [active, id])

  return overlays
    .filter((overlay) => overlay.host === id)
    .map(({ id: key, visible, render, close, onClosed }) => (
      <Fragment key={key}>{render({ visible, close, onClosed } as OverlayProps<never>)}</Fragment>
    ))
}
