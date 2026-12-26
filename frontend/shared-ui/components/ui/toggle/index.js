import { cva } from 'class-variance-authority'

export { default as Toggle } from './Toggle.vue'

export const toggleVariants = cva(
  'inline-flex items-center justify-center rounded-full text-sm font-semibold tracking-label transition-colors duration-150 can-hover:hover:bg-[var(--chat-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:text-disabled-foreground [&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0 data-[state=on]:bg-tonal data-[state=on]:text-tonal-foreground',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline: 'border border-outline bg-transparent data-[state=on]:border-transparent'
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3',
        lg: 'h-10 px-4',
        // Matches the Button's icon-sm.
        'icon-sm': 'size-8 [&_svg]:size-[18px]'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)
