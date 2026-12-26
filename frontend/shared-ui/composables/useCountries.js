import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { countriesIn } from '../constants/countries.js'

/** The countries as options of a picker, named in the app's language. */
export function useCountries () {
  const { locale } = useI18n()
  return computed(() => countriesIn(locale.value))
}
