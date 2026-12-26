import countries from '@countries'

export const countryCallingOptions = countries.map((country) => ({
    label: country.name,
    value: country.iso_2,
    emoji: country.emoji,
    calling_code: country.calling_code
}))

// countriesIn names the countries in a language, in alphabetical order. The list's own names are in English, and stay
// where the browser does not know better.
export function countriesIn (locale) {
    let names
    try {
        names = new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' })
    } catch {
        return countryCallingOptions
    }
    return countryCallingOptions
        .map((country) => ({ ...country, label: names.of(country.value) || country.label }))
        .sort((a, b) => a.label.localeCompare(b.label, locale))
}
