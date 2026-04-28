import { ResponsiveModal } from '@/shared/ui/responsive-modal'

/**
 * FormModal now delegates to ResponsiveModal which renders as
 * a bottom Drawer on mobile and a centered Dialog on desktop.
 */
export const FormModal = ResponsiveModal
