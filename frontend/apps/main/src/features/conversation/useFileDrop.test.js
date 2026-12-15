import { describe, expect, it, vi } from 'vitest'
import { createFileDropZone, isFileDrag } from './useFileDrop'

const zoneEl = { contains: (el) => el?.inside === true }
const inside = { inside: true }
const outside = { inside: false }

const dragEvent = ({ types = ['Files'], files = [], relatedTarget = null, target = null } = {}) => ({
  dataTransfer: { types, files, dropEffect: 'none' },
  currentTarget: zoneEl,
  relatedTarget,
  target,
  defaultPrevented: false,
  preventDefault: vi.fn(function () {
    this.defaultPrevented = true
  })
})

describe('isFileDrag', () => {
  it('tells files from text dragged across the page', () => {
    expect(isFileDrag(dragEvent())).toBe(true)
    expect(isFileDrag(dragEvent({ types: ['text/plain'] }))).toBe(false)
    expect(isFileDrag({})).toBe(false)
  })
})

describe('createFileDropZone', () => {
  it('shows while files are over the zone and hands them over on drop', () => {
    const onDrop = vi.fn()
    const zone = createFileDropZone({ onDrop })
    const file = { name: 'boleto.pdf' }

    zone.handlers.dragenter(dragEvent())
    expect(zone.isDragging.value).toBe(true)

    const over = dragEvent()
    zone.handlers.dragover(over)
    expect(over.preventDefault).toHaveBeenCalled()
    expect(over.dataTransfer.dropEffect).toBe('copy')

    const drop = dragEvent({ files: [file] })
    zone.handlers.drop(drop)
    expect(drop.preventDefault).toHaveBeenCalled()
    expect(onDrop).toHaveBeenCalledWith([file])
    expect(zone.isDragging.value).toBe(false)
  })

  it('stays up while the drag moves between the zone own elements', () => {
    const zone = createFileDropZone({ onDrop: vi.fn() })
    zone.handlers.dragenter(dragEvent())
    // The browser enters the next element before leaving the previous one.
    zone.handlers.dragenter(dragEvent())
    zone.handlers.dragleave(dragEvent({ relatedTarget: inside }))
    expect(zone.isDragging.value).toBe(true)
    zone.handlers.dragleave(dragEvent())
    expect(zone.isDragging.value).toBe(false)
  })

  it('ends as soon as the drag leaves for somewhere outside the zone', () => {
    const zone = createFileDropZone({ onDrop: vi.fn() })
    zone.handlers.dragenter(dragEvent())
    zone.handlers.dragenter(dragEvent())
    zone.handlers.dragleave(dragEvent({ relatedTarget: outside }))
    expect(zone.isDragging.value).toBe(false)
  })

  it('ignores text drags and a disabled zone', () => {
    const zone = createFileDropZone({ onDrop: vi.fn() })
    zone.handlers.dragenter(dragEvent({ types: ['text/plain'] }))
    expect(zone.isDragging.value).toBe(false)

    const off = createFileDropZone({ enabled: () => false, onDrop: vi.fn() })
    off.handlers.dragenter(dragEvent())
    expect(off.isDragging.value).toBe(false)
  })

  it('refuses a file dropped elsewhere on the page, but not on a file input', () => {
    const zone = createFileDropZone({ onDrop: vi.fn() })
    const stray = dragEvent({ target: { closest: () => null } })
    zone.guardPage(stray)
    expect(stray.preventDefault).toHaveBeenCalled()
    expect(stray.dataTransfer.dropEffect).toBe('none')

    const input = dragEvent({ target: { closest: () => ({}) } })
    zone.guardPage(input)
    expect(input.preventDefault).not.toHaveBeenCalled()

    const handled = dragEvent({ target: { closest: () => null } })
    handled.defaultPrevented = true
    zone.guardPage(handled)
    expect(handled.preventDefault).not.toHaveBeenCalled()
  })
})
