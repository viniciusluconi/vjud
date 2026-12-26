import type { ReactElement } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, greyFill, space, type TextColor } from '@/theme'
import { Tabs } from '@/ui/controls'
import { Group as Block } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { ChoiceRow } from '../ChoiceRow'
import {
  fieldOptions,
  isComplete,
  kindOf,
  MAX_GROUPS,
  newCondition,
  newGroup,
  operatorOptions,
  withField,
  withOperator,
  type Condition,
  type FilterTree,
  type Group,
  type Logic
} from './filters'
import { valueRows } from './valueRows'

interface Props {
  tree: FilterTree
  onChange: (tree: FilterTree) => void
  /** Marks what is missing, once the person tried to save. */
  checked: boolean
}

/** FilterBuilder edits the filters of a view: groups of conditions, and how the groups go together. */
export function FilterBuilder({ tree, onChange, checked }: Props) {
  const styles = useStyles()
  const { groups } = tree
  /** A group without conditions leaves, but there is always one to start from. */
  const replace = (before: Group, after: Group) => {
    const rest = groups
      .map((group) => (group === before ? after : group))
      .filter((group) => group.conditions.length)
    onChange({ ...tree, groups: rest.length ? rest : [newGroup()] })
  }
  return (
    <View style={styles.groups}>
      {groups.map((group, index) => (
        <View key={group.key} style={styles.groups}>
          {index > 0 ? (
            <Tabs<Logic>
              fill
              value={tree.logic}
              onChange={(logic) => onChange({ ...tree, logic })}
              items={[
                { value: 'AND', label: t('admin.automation.and') },
                { value: 'OR', label: t('admin.automation.or') }
              ]}
              style={styles.between}
            />
          ) : null}
          <Block title={t('admin.automation.matchTheseRules')} icons>
            <Tabs<Logic>
              fill
              value={group.logic}
              onChange={(logic) => replace(group, { ...group, logic })}
              items={[
                { value: 'AND', label: t('admin.automation.all') },
                { value: 'OR', label: t('admin.automation.any') }
              ]}
              style={styles.logic}
            />
            {group.conditions.flatMap((condition) =>
              conditionRows(condition, checked, (changed) =>
                replace(group, {
                  ...group,
                  conditions: group.conditions.flatMap((item) =>
                    item === condition ? (changed ?? []) : item
                  )
                })
              )
            )}
            <ActionRow
              icon="add-circle-rounded"
              color="primaryText"
              label={t('actions.addCondition')}
              onPress={() =>
                replace(group, { ...group, conditions: [...group.conditions, newCondition()] })
              }
            />
            {groups.length > 1 ? (
              <ActionRow
                icon="delete-outline-rounded"
                color="destructive"
                label={t('filter.removeGroup')}
                onPress={() => replace(group, { ...group, conditions: [] })}
              />
            ) : null}
          </Block>
        </View>
      ))}
      {groups.length < MAX_GROUPS ? (
        <Block>
          <ActionRow
            icon="add-circle-rounded"
            color="primaryText"
            label={t('filter.addGroup')}
            onPress={() => onChange({ ...tree, groups: [...groups, newGroup()] })}
          />
        </Block>
      ) : null}
    </View>
  )
}

/**
 * conditionRows are the lines of a condition, a step at a time: about what, how it compares and with what. The first
 * has the button that takes it out, which gives `onChange` nothing.
 */
function conditionRows(
  condition: Condition,
  checked: boolean,
  onChange: (condition: Condition | null) => void
): ReactElement[] {
  const { key, field, operator } = condition
  const kind = kindOf(field)
  return [
    <Line key={key} onRemove={() => onChange(null)}>
      <ChoiceRow
        title={t('placeholders.selectField')}
        placeholder={t('placeholders.selectField')}
        options={fieldOptions(field)}
        value={field}
        invalid={checked && !field}
        onChange={(chosen) => onChange(withField(condition, chosen))}
      />
    </Line>,
    ...(kind
      ? [
          <ChoiceRow
            key="operator"
            title={t('placeholders.selectOperator')}
            placeholder={t('placeholders.selectOperator')}
            options={operatorOptions(kind)}
            value={operator || undefined}
            invalid={checked && !operator}
            onChange={(chosen) => onChange(withOperator(condition, chosen))}
          />,
          ...valueRows(condition, checked && !isComplete(condition), (value) =>
            onChange({ ...condition, value })
          )
        ].map((row) => <Line key={`${key} ${row.key}`}>{row}</Line>)
      : [])
  ]
}

/** Line leaves room before a row of a condition, where the first has the iPhone's red button that takes it out. */
function Line({ onRemove, children }: { onRemove?: () => void; children: ReactElement }) {
  const styles = useStyles()
  return (
    <View style={styles.line}>
      <View style={styles.start}>
        {onRemove ? (
          <Pressable
            onPress={onRemove}
            hitSlop={{ top: 11, bottom: 11, left: 16, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t('app.filter.remove')}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Icon name="do-not-disturb-on-rounded" size={ICON} color="destructive" />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.fill}>{children}</View>
    </View>
  )
}

/** ActionRow is a line that changes the block itself. */
function ActionRow({
  icon,
  color,
  label,
  onPress
}: {
  icon: IconName
  color: TextColor
  label: string
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.action, pressed && styles.filled]}
    >
      <Icon name={icon} size={ICON} color={color} />
      <Text size="base" color={color}>
        {label}
      </Text>
    </Pressable>
  )
}

// The text begins where the line of a group with icons does.
const ICON = 24
const GAP = space(4.5)

const useStyles = createStyles((colors) => ({
  groups: { gap: space(5) },
  between: { alignSelf: 'center', width: 160 },
  logic: { margin: space(3) },
  line: { flexDirection: 'row' },
  // The row after it has the same margin before its text.
  start: {
    width: space(5) + ICON,
    marginRight: GAP - space(5),
    alignItems: 'flex-end',
    justifyContent: 'center'
  },
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    minHeight: 52,
    paddingHorizontal: space(5)
  },
  filled: { backgroundColor: greyFill(colors) }
}))
