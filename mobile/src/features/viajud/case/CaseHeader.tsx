import { View } from 'react-native'

import type { CaseDetail } from '@/api/types/viajud'
import { t } from '@/i18n'
import { caseState, type CaseActions } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Header, HeaderAction } from '@/ui/Header'
import { copyText } from '@/ui/rows'
import { Text, type TextProps } from '@/ui/Text'
import { ACTION_ICONS, actionName } from '../actions'
import { CaseStateBadge } from '../components/badges'
import { CaseMenuButton, CaseOwner, isRunning, type CaseActionState } from '../components/case'

/** CaseHeader has the number of a case and the menu of what can be done with it. */
export function CaseHeader({
  item,
  actions: { primary, others },
  state,
  compact
}: {
  item: CaseDetail
  actions: CaseActions
  state: CaseActionState
  /** The summary is out of view: how the case is and its next step come to the header. */
  compact: boolean
}) {
  const next = compact ? primary : null
  const hasMenu = next !== null || others.length > 0
  const button = next && {
    icon: ACTION_ICONS[next.action],
    label: actionName(next, item.numero),
    loading: isRunning(state, next),
    disabled: state.running !== null,
    onPress: () => void state.run(next)
  }
  const isMain = next?.action !== 'cancelar'
  return (
    <Header
      leave="back"
      title={
        compact ? <Situation item={item} /> : <CaseNumber number={item.numero} centred={!hasMenu} />
      }
      actions={
        hasMenu ? (
          <>
            {button && !isMain ? <IconButton header {...button} /> : null}
            <CaseMenuButton header item={item} primary={next} actions={others} state={state} />
          </>
        ) : null
      }
      main={button && isMain ? <HeaderAction {...button} /> : null}
    />
  )
}

/** CaseNumber is the title of the page of a case, with the button that copies it. */
export function CaseNumber({
  number,
  centred
}: {
  number: string
  /** Nothing is at the end of the header to balance the button that goes back. */
  centred?: boolean
}) {
  const styles = useStyles()
  return (
    <View style={[styles.title, styles.number, centred && styles.balanced]}>
      <Digits style={styles.digits}>{number}</Digits>
      <IconButton
        size="icon-xs"
        icon="content-copy-outline-rounded"
        color="mutedForeground"
        label={t('viajud.case.copyNumber')}
        onPress={() => void copyText(number, t('viajud.toast.numberCopied'))}
      />
    </View>
  )
}

/** Situation is the number of the case, how it is and who has it. */
function Situation({ item }: { item: CaseDetail }) {
  const styles = useStyles()
  return (
    <View style={[styles.title, styles.situation]}>
      {/* With large letters the two lines would be taller than the header. */}
      <Digits size="xs" maxFontSizeMultiplier={1.2} style={styles.whole}>
        {item.numero}
      </Digits>
      <View style={styles.state}>
        <View>
          <CaseStateBadge state={caseState(item)} />
        </View>
        {item.bloqueado_por ? <CaseOwner item={item} /> : null}
      </View>
    </View>
  )
}

/** Digits is the number of a case, which gets smaller before it is cut. */
const Digits = (props: TextProps) => (
  <Text
    weight="semibold"
    tabular
    numberOfLines={1}
    adjustsFontSizeToFit
    accessibilityRole="header"
    {...props}
  />
)

const BUTTON = 44

const useStyles = createStyles(() => ({
  // As tall as the buttons beside it, whatever it has: what changed the header's height would move the page.
  title: { height: BUTTON },
  number: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(1) },
  balanced: { paddingRight: BUTTON + space(2) },
  digits: { flexShrink: 1 },
  whole: { flexShrink: 0 },
  situation: { justifyContent: 'center' },
  state: { flexDirection: 'row', alignItems: 'center', gap: space(2) }
}))
