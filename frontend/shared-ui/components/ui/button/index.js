import { cva } from 'class-variance-authority'

export { default as Button } from './Button.vue'

// A send button with nothing to send yet: the arrow rests plain, where WhatsApp keeps its microphone.
export const EMPTY_SEND_CLASS =
  '[&:disabled:not([aria-busy])]:bg-transparent [&:disabled:not([aria-busy])]:text-muted-foreground'

const FILLED = ['default', 'destructive', 'secondary', 'outline', 'chip']
const TEXT = ['ghost', 'link']

// WhatsApp Web's buttons: pills with a 14px semibold label that shrink while pressed. Filled nearly black for the
// main action, in a warm grey (secondary) for the ones that invite, plain text (ghost) for the rest, and with a
// line around them (outline) where they stand alone. One that cannot be used yet turns grey instead of fading.
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold tracking-label transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-press motion-safe:[&:active:not(:focus-visible)]:scale-[0.92] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none [&:disabled:not([aria-busy])]:text-disabled-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground can-hover:hover:bg-[color-mix(in_srgb,hsl(var(--primary))_90%,#0A0A0A)] [&:disabled:not([aria-busy])]:bg-disabled',
        destructive:
          'bg-destructive text-destructive-foreground can-hover:hover:bg-[color-mix(in_srgb,hsl(var(--destructive))_90%,#0A0A0A)] [&:disabled:not([aria-busy])]:bg-disabled',
        // Sends a message.
        send: 'bg-chat-accent text-chat-accent-foreground can-hover:hover:bg-[color-mix(in_srgb,var(--chat-accent)_90%,#0A0A0A)] [&:disabled:not([aria-busy])]:bg-disabled',
        outline:
          'border border-outline bg-transparent text-primary can-hover:hover:bg-[var(--chat-hover)]',
        secondary:
          'bg-tonal text-tonal-foreground can-hover:hover:bg-[color-mix(in_srgb,hsl(var(--tonal))_90%,#0A0A0A)] [&:disabled:not([aria-busy])]:bg-disabled',
        // The circle stays while the button's menu is open, as in WhatsApp.
        ghost: 'can-hover:hover:bg-[var(--chat-hover)] data-[state=open]:bg-[var(--chat-hover)]',
        link: 'text-primary underline-offset-4 can-hover:hover:underline motion-safe:[&:active:not(:focus-visible)]:scale-100',
        // One of a row of filters: grey while it is on.
        chip: 'border border-outline bg-transparent text-muted-foreground can-hover:hover:bg-[var(--chat-hover)] aria-pressed:bg-tonal aria-pressed:text-tonal-foreground',
        // It opens a list or a calendar to fill a field, so it looks like the fields around it.
        field:
          'justify-between rounded-lg border border-input bg-transparent text-left text-base font-normal tracking-normal text-foreground sm:text-sm motion-safe:[&:active:not(:focus-visible)]:scale-100 focus-visible:border-primary focus-visible:shadow-field focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:border-primary data-[state=open]:shadow-field aria-[invalid=true]:border-destructive'
      },
      size: {
        default: 'h-10 [&_svg]:size-5',
        xs: 'h-7 text-xs [&_svg]:size-4',
        sm: 'h-8 [&_svg]:size-[18px]',
        lg: 'h-11 [&_svg]:size-5',
        // Icon-only buttons. Each size has one icon size, so no screen sizes icons on its own.
        'icon-lg': 'size-12 [&_svg]:size-6',
        icon: 'size-10 [&_svg]:size-6',
        'icon-sm': 'size-8 [&_svg]:size-5',
        'icon-xs': 'size-7 [&_svg]:size-[18px]'
      }
    },
    compoundVariants: [
      { variant: FILLED, size: 'default', class: 'px-6' },
      { variant: FILLED, size: 'xs', class: 'px-3' },
      { variant: FILLED, size: 'sm', class: 'px-4' },
      { variant: FILLED, size: 'lg', class: 'px-8' },
      { variant: TEXT, size: 'default', class: 'px-4 text-primary' },
      { variant: TEXT, size: 'xs', class: 'px-2.5 text-primary' },
      { variant: TEXT, size: 'sm', class: 'px-3 text-primary' },
      { variant: TEXT, size: 'lg', class: 'px-6 text-primary' },
      { variant: 'outline', size: ['icon-lg', 'icon', 'icon-sm', 'icon-xs'], class: 'text-foreground' },
      { variant: 'field', class: 'px-3' }
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)
