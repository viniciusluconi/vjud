import { View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Separator } from '@/ui/Card'
import { Tabs } from '@/ui/controls'
import { Select } from '@/ui/menus'
import { Text } from '@/ui/Text'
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
import { ValueField } from './ValueField'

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
            <View style={styles.connector}>
              <View style={styles.line} />
              <Tabs<Logic>
                fill
                value={tree.logic}
                onChange={(logic) => onChange({ ...tree, logic })}
                items={[
                  { value: 'AND', label: t('admin.automation.and') },
                  { value: 'OR', label: t('admin.automation.or') }
                ]}
                style={styles.logic}
              />
              <View style={styles.line} />
            </View>
          ) : null}
          <GroupCard
            group={group}
            checked={checked}
            onChange={(changed) => replace(group, changed)}
            onRemove={
              groups.length > 1 ? () => replace(group, { ...group, conditions: [] }) : undefined
            }
          />
        </View>
      ))}
      <Button
        size="sm"
        variant="outline"
        icon="add-rounded"
        label={t('filter.addGroup')}
        disabled={groups.length >= MAX_GROUPS}
        onPress={() => onChange({ ...tree, groups: [...groups, newGroup()] })}
        style={styles.start}
      />
    </View>
  )
}

function GroupCard({
  group,
  checked,
  onChange,
  onRemove
}: {
  group: Group
  checked: boolean
  onChange: (group: Group) => void
  onRemove?: () => void
}) {
  const styles = useStyles()
  const { conditions } = group
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text weight="medium" style={styles.fill}>
          {t('admin.automation.matchTheseRules')}
        </Text>
        {onRemove ? (
          <IconButton
            size="icon-xs"
            icon="delete-outline-rounded"
            label={t('filter.removeGroup')}
            color="mutedForeground"
            onPress={onRemove}
          />
        ) : null}
      </View>
      <Tabs<Logic>
        fill
        value={group.logic}
        onChange={(logic) => onChange({ ...group, logic })}
        items={[
          { value: 'AND', label: t('admin.automation.all') },
          { value: 'OR', label: t('admin.automation.any') }
        ]}
      />
      {conditions.map((condition) => (
        <View key={condition.key} style={styles.conditions}>
          <Separator />
          <ConditionFields
            condition={condition}
            checked={checked}
            onChange={(changed) =>
              onChange({
                ...group,
                conditions: conditions.map((item) => (item === condition ? changed : item))
              })
            }
            onRemove={() =>
              onChange({ ...group, conditions: conditions.filter((item) => item !== condition) })
            }
          />
        </View>
      ))}
      <Separator />
      <Button
        size="sm"
        variant="ghost"
        icon="add-rounded"
        label={t('actions.addCondition')}
        onPress={() => onChange({ ...group, conditions: [...conditions, newCondition()] })}
        style={styles.start}
      />
    </View>
  )
}

/** ConditionFields asks for a condition a step at a time: about what, how it compares and with what. */
function ConditionFields({
  condition,
  checked,
  onChange,
  onRemove
}: {
  condition: Condition
  checked: boolean
  onChange: (condition: Condition) => void
  onRemove: () => void
}) {
  const styles = useStyles()
  const kind = kindOf(condition.field)
  return (
    <View style={styles.condition}>
      <View style={styles.steps}>
        <Select
          title={t('placeholders.selectField')}
          placeholder={t('placeholders.selectField')}
          options={fieldOptions(condition.field)}
          value={condition.field}
          invalid={checked && !condition.field}
          onChange={(field) => onChange(withField(condition, field))}
        />
        {kind ? (
          <Select
            title={t('placeholders.selectOperator')}
            placeholder={t('placeholders.selectOperator')}
            options={operatorOptions(kind)}
            value={condition.operator || undefined}
            invalid={checked && !condition.operator}
            onChange={(operator) => onChange(withOperator(condition, operator))}
          />
        ) : null}
        <ValueField
          condition={condition}
          invalid={checked && !isComplete(condition)}
          onChange={(value) => onChange({ ...condition, value })}
        />
      </View>
      <IconButton
        size="icon-xs"
        icon="close-rounded"
        label={t('app.filter.remove')}
        color="mutedForeground"
        onPress={onRemove}
        style={styles.remove}
      />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  groups: { gap: space(3) },
  connector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2)
  },
  line: { width: 32, height: 1, backgroundColor: colors.border },
  logic: { width: 112 },
  card: {
    gap: space(3),
    padding: space(3),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: withAlpha(colors.muted, 0.3)
  },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 28, gap: space(3) },
  fill: { flex: 1 },
  conditions: { gap: space(3) },
  condition: { flexDirection: 'row', gap: space(2) },
  steps: { flex: 1, gap: space(2) },
  remove: { marginTop: 6 },
  start: { alignSelf: 'flex-start' }
}))
