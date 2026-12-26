import { cva } from 'class-variance-authority'

export { default as Badge } from './Badge.vue'

export const badgeVariants = cva(
  'inline-flex items-center rounded-full border border-transparent px-2.5 py-0.5 text-xs font-semibold',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground',
        secondary: 'bg-secondary text-secondary-foreground',
        destructive: 'bg-destructive text-destructive-foreground',
        success: 'bg-tonal text-tonal-foreground',
        info: 'bg-[var(--avatar-cobalt-surface)] text-[var(--avatar-cobalt-content)]',
        // A state that asks for care, and one that went wrong.
        warning: 'bg-warning-soft text-warning',
        danger: 'bg-destructive-soft text-destructive',
        outline: 'border-outline text-foreground'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
)
