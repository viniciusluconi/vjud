<template>
    <form>
        <FormField v-slot="{ componentField }" name="name">
            <FormItem>
                <FormLabel>{{$t('globals.terms.name')}}</FormLabel>
                <FormControl>
                    <Input maxlength="140" type="text" :placeholder="$t('tag.namePlaceholder')" v-bind="componentField" />
                </FormControl>
                <FormDescription></FormDescription>
                <FormMessage />
            </FormItem>
        </FormField>
        <FormField v-slot="{ value, handleChange }" name="color">
            <FormItem>
                <FormLabel>{{ $t('tag.color') }}</FormLabel>
                <div class="flex items-center gap-3">
                    <FormControl>
                        <Input
                            type="color"
                            class="h-9 w-16 cursor-pointer p-1"
                            :model-value="value || STARTING_COLOR"
                            @update:model-value="handleChange"
                        />
                    </FormControl>
                    <span class="text-sm tabular-nums text-muted-foreground">{{ value ? value.toUpperCase() : $t('tag.noColor') }}</span>
                    <Button v-if="value" type="button" variant="ghost" size="sm" @click="handleChange('')">
                        {{ $t('tag.removeColor') }}
                    </Button>
                </div>
                <FormMessage />
            </FormItem>
        </FormField>
        <FormField v-slot="{ value, handleChange }" name="icon">
            <FormItem class="pt-5" role="radiogroup" :aria-label="$t('globals.terms.icon', 1)">
                <Label as="span">{{ $t('globals.terms.icon', 1) }}</Label>
                <div class="grid grid-cols-9 gap-1">
                    <label
                        v-for="name in Object.keys(TAG_ICONS)"
                        :key="name"
                        class="relative flex aspect-square cursor-pointer items-center justify-center rounded-lg can-hover:hover:bg-accent has-[:checked]:bg-accent has-[:checked]:ring-2 has-[:checked]:ring-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                        :title="$t(`tag.icons.${camelCase(name)}`)"
                    >
                        <input
                            type="radio"
                            name="tag-icon"
                            class="sr-only"
                            :value="name"
                            :checked="name === (value || DEFAULT_TAG_ICON)"
                            :aria-label="$t(`tag.icons.${camelCase(name)}`)"
                            @change="handleChange(name)"
                        />
                        <TagIcon :color="color" :icon="name" class="size-5" />
                    </label>
                </div>
                <FormMessage />
            </FormItem>
        </FormField>
        <!-- Form submit button slot -->
        <slot name="footer" ></slot>
    </form>
</template>

<script setup>
import { useFieldValue } from 'vee-validate'
import TagIcon from '@main/components/tag/TagIcon.vue'
import { DEFAULT_TAG_ICON, TAG_ICONS } from '@main/components/tag/tagIcons'
import { Button } from '@shared-ui/components/ui/button'
import {
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage
} from '@shared-ui/components/ui/form'
import { Input } from '@shared-ui/components/ui/input'
import { Label } from '@shared-ui/components/ui/label'

// Where the palette opens for a tag that has no color yet.
const STARTING_COLOR = '#1daa61'

const color = useFieldValue('color')

const camelCase = (name) => name.replace(/-(.)/g, (_, letter) => letter.toUpperCase())
</script>