import { Fragment, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'

import { readWhatsAppText } from '@/features/atendimento/conversa/whatsappFormat'
import { Runs } from '@/features/atendimento/conversa/WhatsAppText'
import { createStyles, space } from '@/theme'
import { Glass } from '@/ui/Glass'
import { Text } from '@/ui/Text'

const LINES = 3
/** How much of the screen a long one may take. */
const MOST = 0.4

/** MediaCaption is what was written with the photo, with WhatsApp's formatting. A touch shows the whole of a long one. */
export function MediaCaption({ text }: { text: string }) {
  const styles = useStyles()
  const { height } = useWindowDimensions()
  const [whole, setWhole] = useState(false)
  return (
    <Glass style={styles.caption}>
      <ScrollView
        style={{ maxHeight: height * MOST }}
        scrollEnabled={whole}
        alwaysBounceVertical={false}
      >
        {/* VoiceOver reads the whole text and reaches its links, which a button around them would hide. */}
        <Pressable accessible={false} onPress={() => setWhole(!whole)} style={styles.text}>
          <Text numberOfLines={whole ? undefined : LINES}>
            {readWhatsAppText(text).map(({ runs }, index) => (
              <Fragment key={index}>
                {index ? '\n' : null}
                <Runs runs={runs} />
              </Fragment>
            ))}
          </Text>
        </Pressable>
      </ScrollView>
    </Glass>
  )
}

const useStyles = createStyles(() => ({
  caption: {
    alignSelf: 'center',
    marginHorizontal: space(4),
    marginBottom: space(2),
    borderRadius: 22
  },
  text: { paddingHorizontal: space(4), paddingVertical: space(3) }
}))
