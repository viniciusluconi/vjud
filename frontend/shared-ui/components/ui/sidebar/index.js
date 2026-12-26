import { cva } from 'class-variance-authority';

export { default as Sidebar } from './Sidebar.vue';
export { default as SidebarContent } from './SidebarContent.vue';
export { default as SidebarFooter } from './SidebarFooter.vue';
export { default as SidebarGroup } from './SidebarGroup.vue';
export { default as SidebarGroupAction } from './SidebarGroupAction.vue';
export { default as SidebarGroupContent } from './SidebarGroupContent.vue';
export { default as SidebarGroupLabel } from './SidebarGroupLabel.vue';
export { default as SidebarHeader } from './SidebarHeader.vue';
export { default as SidebarInput } from './SidebarInput.vue';
export { default as SidebarInset } from './SidebarInset.vue';
export { default as SidebarMenu } from './SidebarMenu.vue';
export { default as SidebarMenuAction } from './SidebarMenuAction.vue';
export { default as SidebarMenuBadge } from './SidebarMenuBadge.vue';
export { default as SidebarMenuButton } from './SidebarMenuButton.vue';
export { default as SidebarMenuItem } from './SidebarMenuItem.vue';
export { default as SidebarMenuSkeleton } from './SidebarMenuSkeleton.vue';
export { default as SidebarMenuSub } from './SidebarMenuSub.vue';
export { default as SidebarMenuSubButton } from './SidebarMenuSubButton.vue';
export { default as SidebarMenuSubItem } from './SidebarMenuSubItem.vue';
export { default as SidebarProvider } from './SidebarProvider.vue';
export { default as SidebarRail } from './SidebarRail.vue';
export { default as SidebarSeparator } from './SidebarSeparator.vue';
export { default as SidebarTrigger } from './SidebarTrigger.vue';

export { useSidebar } from './utils';

// WhatsApp Web's settings column: 48px rows with rounded corners, a soft 24px icon and 16px text. The pages inside a
// group are 40px, with smaller text that starts where the group's own does.
export const sidebarMenuButtonVariants = cva(
  'peer/menu-button flex w-full items-center overflow-hidden rounded-lg text-left text-foreground outline-none ring-inset ring-sidebar-ring transition-colors duration-150 can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 disabled:pointer-events-none disabled:text-disabled-foreground aria-disabled:pointer-events-none aria-disabled:text-disabled-foreground data-[active=true]:bg-[var(--chat-selected)] [&>span:last-child]:truncate [&>svg]:size-6 [&>svg]:shrink-0 [&>svg]:text-muted-foreground',
  {
    variants: {
      size: {
        default: 'min-h-12 gap-4 px-3 py-2 text-base leading-6',
        sm: 'min-h-10 gap-2 py-2 pl-[52px] pr-3 text-sm',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
);
