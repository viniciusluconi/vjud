import { clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const any = () => true

// The theme's own shadows, curves, animations and letter spacing (tailwind.config.cjs): without their names here,
// a component's class and the one meant to replace it would both stay.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      shadow: [{ shadow: ['menu', 'dialog', 'panel', 'tooltip', 'header', 'bubble', 'composer', 'float', 'field'] }],
      ease: [{ ease: [any] }],
      animate: [{ animate: [any] }],
      tracking: [{ tracking: ['label'] }]
    }
  }
})

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}
