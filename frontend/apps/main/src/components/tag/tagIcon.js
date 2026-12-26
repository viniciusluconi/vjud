import { h } from 'vue'
import TagIcon from './TagIcon.vue'

// tagIcon gives the icon of a tag as a component, for the lists that take one.
export const tagIcon = ({ color, icon }) => () => h(TagIcon, { color, icon })
