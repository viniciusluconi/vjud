import { cva } from 'class-variance-authority'

export { default as Button } from './Button.vue'

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out motion-safe:[&:active:not(:focus-visible)]:scale-[0.97] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground can-hover:hover:bg-primary/90',
        destructive:
          'bg-destructive text-destructive-foreground can-hover:hover:bg-destructive/90',
        outline:
          'border border-input bg-transparent can-hover:hover:bg-[var(--chat-hover)] can-hover:hover:text-foreground',
        secondary:
          'bg-secondary text-secondary-foreground can-hover:hover:bg-secondary/80',
        // The circle stays while the button's menu is open, as in WhatsApp.
        ghost:
          'can-hover:hover:bg-[var(--chat-hover)] can-hover:hover:text-foreground data-[state=open]:bg-[var(--chat-hover)]',
        link: 'text-muted-foreground underline underline-offset-4 can-hover:hover:text-foreground active:scale-100'
      },
      size: {
        default: 'h-10 px-5 py-2',
        xs: 'h-7 px-2.5',
        sm: 'h-8 px-3.5 text-xs',
        lg: 'h-11 px-8',
        // Icon-only buttons. Each size has one icon size, so no screen sizes icons on its own.
        'icon-lg': 'size-12 [&_svg]:size-6',
        icon: 'size-10 [&_svg]:size-6',
        'icon-sm': 'size-8 [&_svg]:size-[18px]',
        'icon-xs': 'size-7 [&_svg]:size-4'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)
