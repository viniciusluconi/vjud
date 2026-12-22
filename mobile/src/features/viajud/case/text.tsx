import type { ReactNode } from 'react'

import { Text, type TextProps } from '@/ui/Text'

/** Paragraph is a long text of the case, with more air between its lines. A long touch copies it. */
export const Paragraph = (props: TextProps) => <Text selectable relaxed {...props} />

/** Strong is the part of a paragraph that says what it is about. */
export const Strong = ({ children }: { children: ReactNode }) => (
  <Text weight="semibold">{children}</Text>
)
