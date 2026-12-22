import { Fragment, useEffect, useId, type ReactElement } from 'react'
import { create } from 'zustand'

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
}

interface OverlayState {
  hosts: string[]
  overlays: Overlay[]
}

const useOverlays = create<OverlayState>(() => ({ hosts: [], overlays: [] }))

let nextId = 1

/**
 * present shows an overlay over the current screen. The promise only ends when it has left the screen, so
 * another one can follow it at once.
 */
export function present<T>(
  render: (props: OverlayProps<T>) => ReactElement
): Promise<T | undefined> {
  const host = useOverlays.getState().hosts.at(-1)
  if (!host) return Promise.resolve(undefined)
  return new Promise((resolve) => {
    const id = nextId++
    let answer: T | undefined
    const overlay: Overlay = {
      id,
      host,
      visible: true,
      render: render as unknown as Render,
      close: (value) => {
        answer = value as T | undefined
        useOverlays.setState(({ overlays }) => ({
          overlays: overlays.map((item) => (item.id === id ? { ...item, visible: false } : item))
        }))
      },
      onClosed: () => {
        useOverlays.setState(({ overlays }) => ({
          overlays: overlays.filter((item) => item.id !== id)
        }))
        resolve(answer)
      }
    }
    useOverlays.setState(({ overlays }) => ({ overlays: [...overlays, overlay] }))
  })
}

/** closeOverlays takes down whatever is open, such as when the session ends or the app is locked. */
export const closeOverlays = () =>
  useOverlays.getState().overlays.forEach((overlay) => overlay.close())

/** OverlayHost draws the overlays asked for while it is the one on top. */
export function OverlayHost({ active = true }: { active?: boolean }) {
  const id = useId()
  const overlays = useOverlays((state) => state.overlays)

  useEffect(
    () => () => {
      // The screen is gone, and what it was asking with it.
      useOverlays
        .getState()
        .overlays.filter((overlay) => overlay.host === id)
        .forEach((overlay) => overlay.onClosed())
    },
    [id]
  )

  useEffect(() => {
    if (!active) return
    useOverlays.setState(({ hosts }) => ({ hosts: [...hosts, id] }))
    return () =>
      useOverlays.setState(({ hosts }) => ({ hosts: hosts.filter((host) => host !== id) }))
  }, [active, id])

  return overlays
    .filter((overlay) => overlay.host === id)
    .map(({ id: key, visible, render, close, onClosed }) => (
      <Fragment key={key}>{render({ visible, close, onClosed } as OverlayProps<never>)}</Fragment>
    ))
}
