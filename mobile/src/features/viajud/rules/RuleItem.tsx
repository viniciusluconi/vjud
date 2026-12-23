import { useState } from 'react'
import { View } from 'react-native'

import { tellFailure } from '@/api/failure'
import type { Rule, RuleChange } from '@/api/types/calculo'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Switch } from '@/ui/controls'
import { Input } from '@/ui/Input'
import { confirm, showMenu } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { when } from '../format'
import { reloadRules } from './writing'

/** send makes one change on the server and shows how the rules are now. True when it was done. */
async function send(request: () => Promise<unknown>) {
  try {
    await request()
    await reloadRules()
    return true
  } catch (error) {
    tellFailure(error, reloadRules)
    return false
  }
}

async function remove(rule: Rule) {
  const sure = await confirm({
    title: t('viajud.rules.delete.title'),
    description: t('viajud.rules.delete.description'),
    action: t('globals.messages.delete'),
    variant: 'destructive'
  })
  if (sure) await send(() => viajudApi.deleteRule(rule.id))
}

const BEGINNING = 60
const beginningOf = (text: string) =>
  text.length > BEGINNING ? `${text.slice(0, BEGINNING).trimEnd()}…` : text

interface Props {
  rule: Rule
  canWrite: boolean
  /** Just written by the AI. */
  isNew: boolean
  first: boolean
}

/** RuleItem is one rule of the office: whether it is in use, where it applies, its text and who made it. */
export function RuleItem({ rule, canWrite, isNew, first }: Props) {
  const styles = useStyles()
  // What the switch goes to while the server answers.
  const [turning, setTurning] = useState<boolean | null>(null)
  const [editing, setEditing] = useState(false)
  const save = (change: RuleChange) => send(() => viajudApi.updateRule(rule.id, change))
  return (
    <View style={[styles.item, first ? styles.first : styles.line, isNew && styles.new]}>
      <View style={styles.switch}>
        <Switch
          checked={turning ?? rule.ativo}
          disabled={!canWrite || turning !== null}
          // The whole rule is read right after it.
          label={t('viajud.rules.activate', { text: beginningOf(rule.texto) })}
          onChange={async (ativo) => {
            setTurning(ativo)
            await save({ ativo })
            setTurning(null)
          }}
        />
      </View>
      <View style={styles.body}>
        {/* The label of the other screens, but a long name of where the rule applies wraps, not cut. */}
        <View style={[styles.scope, rule.ativo && styles.scopeInUse]}>
          <Text size="xs" weight="medium" color={rule.ativo ? 'primary' : 'mutedForeground'}>
            {rule.escopo || t('viajud.rules.general')}
          </Text>
        </View>
        {editing ? (
          <RuleForm
            text={rule.texto}
            onSave={async (texto) => {
              if (!(await save({ texto }))) return
              setEditing(false)
              toast.success(t('viajud.rules.updated'))
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <Text
            selectable
            color={rule.ativo ? 'foreground' : 'mutedForeground'}
            style={styles.relaxed}
          >
            {rule.texto}
          </Text>
        )}
        <Text size="xs" color="mutedForeground">
          {[rule.origem, rule.autor, when(rule.criado_em)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {canWrite && !editing ? (
        <IconButton
          size="icon-sm"
          icon="more-vert-rounded"
          label={t('globals.messages.moreActions')}
          style={styles.menu}
          onPress={() =>
            void showMenu({
              items: [
                {
                  label: t('globals.messages.edit'),
                  icon: 'edit-outline-rounded',
                  onPress: () => setEditing(true)
                },
                {
                  label: t('globals.messages.delete'),
                  icon: 'delete-outline-rounded',
                  destructive: true,
                  onPress: () => void remove(rule)
                }
              ]
            })
          }
        />
      ) : null}
    </View>
  )
}

function RuleForm({
  text: initial,
  onSave,
  onCancel
}: {
  text: string
  onSave: (text: string) => Promise<void>
  onCancel: () => void
}) {
  const styles = useStyles()
  const [text, setText] = useState(initial)
  const [saving, setSaving] = useState(false)
  return (
    <View style={styles.form}>
      <Input
        multiline
        lines={5}
        autoFocus
        value={text}
        onChangeText={setText}
        accessibilityLabel={t('viajud.rules.text')}
      />
      <View style={styles.buttons}>
        <Button
          size="sm"
          label={t('globals.messages.save')}
          loading={saving}
          disabled={!text.trim()}
          onPress={async () => {
            setSaving(true)
            await onSave(text)
            setSaving(false)
          }}
        />
        <Button
          size="sm"
          variant="ghost"
          label={t('globals.messages.cancel')}
          disabled={saving}
          onPress={onCancel}
        />
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(3),
    paddingVertical: space(4)
  },
  first: { paddingTop: space(2) },
  line: { borderTopWidth: 1, borderTopColor: withAlpha(colors.border, 0.6) },
  new: {
    borderTopWidth: 0,
    paddingTop: space(4),
    marginHorizontal: -space(2),
    paddingHorizontal: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.accent
  },
  switch: { marginTop: 2 },
  body: { flex: 1, gap: space(1.5) },
  scope: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 22,
    paddingHorizontal: space(2.5),
    paddingVertical: 2,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border
  },
  scopeInUse: {
    borderColor: withAlpha(colors.primary, 0.3),
    backgroundColor: withAlpha(colors.primary, 0.1)
  },
  relaxed: { lineHeight: 22 },
  // The drawing has its own air around it, which the text can use.
  menu: { marginTop: -space(1), marginHorizontal: -space(2) },
  form: { gap: space(2) },
  buttons: { flexDirection: 'row', gap: space(2) }
}))
