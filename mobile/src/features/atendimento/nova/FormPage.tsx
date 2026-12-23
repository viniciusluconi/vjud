import { createContext, use, useLayoutEffect, useState, type ReactNode } from 'react'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { Footer, Screen } from '@/ui/Screen'
import { Text } from '@/ui/Text'

const FooterSlot = createContext<(footer: ReactNode) => void>(() => undefined)

/** FormPage is a screen whose form, wherever it is in it, says by `FormFooter` which buttons float at the end. */
export function FormPage({ header, children }: { header: ReactNode; children: ReactNode }) {
  const [footer, setFooter] = useState<ReactNode>(null)
  return (
    <FooterSlot value={setFooter}>
      <Screen header={header} footer={footer ? <Footer>{footer}</Footer> : null}>
        {children}
      </Screen>
    </FooterSlot>
  )
}

export function FormFooter({ children }: { children: ReactNode }) {
  const show = use(FooterSlot)
  useLayoutEffect(() => show(children), [show, children])
  useLayoutEffect(() => () => show(null), [show])
  return null
}

/** DoubtNote says that nobody knows whether the last message went, and looks for it. */
export function DoubtNote({ busy, onCheck }: { busy: boolean; onCheck: () => void }) {
  const styles = useStyles()
  return (
    <NoteBox tone="warning" style={styles.note}>
      <Text>{t('app.newConversation.doubt')}</Text>
      <Button
        size="sm"
        variant="outline"
        label={t('app.newConversation.check')}
        disabled={busy}
        onPress={onCheck}
      />
    </NoteBox>
  )
}

const useStyles = createStyles(() => ({ note: { marginHorizontal: space(4) } }))
