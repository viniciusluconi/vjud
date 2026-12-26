import { useEffect, useRef } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { ModalFrame } from './ModalFrame'
import { SheetFrame, type SheetProps } from './SheetFrame'

/** The iPhone's sheet as the browser of the preview shows it. */
export const Sheet = ({ visible, onClosed, ...props }: SheetProps) => (
  <ModalFrame active={visible} onRequestClose={props.onRequestClose} onClosed={onClosed}>
    {(onGone) => <Content {...props} visible={visible} onGone={onGone} />}
  </ModalFrame>
)

function Content({
  visible,
  onGone,
  ...props
}: Omit<SheetProps, 'onClosed'> & { onGone: () => void }) {
  const styles = useStyles()
  const { tall, onRequestClose } = props
  const gone = useRef(onGone)
  useEffect(() => {
    if (!visible) gone.current()
  }, [visible])
  return (
    <View style={styles.page}>
      <Pressable
        style={styles.veil}
        onPress={props.locked ? undefined : onRequestClose}
        accessible={false}
      />
      <View style={[styles.sheet, tall ? styles.tall : styles.floating]}>
        <SheetFrame {...props} bottom={space(5)} />
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  page: { flex: 1, justifyContent: 'flex-end' },
  veil: { ...StyleSheet.absoluteFill, backgroundColor: colors.dimmer },
  sheet: { overflow: 'hidden', backgroundColor: colors.popover, boxShadow: shadows.large },
  floating: { maxHeight: '85%', margin: 6, borderRadius: 40 },
  tall: { flex: 1, marginTop: space(4), borderTopLeftRadius: 38, borderTopRightRadius: 38 }
}))
