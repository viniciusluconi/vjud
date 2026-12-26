import { expect, it } from 'vitest'
import { countriesIn, countryCallingOptions } from './countries'

it('names the countries in the language, in its alphabetical order', () => {
  const countries = countriesIn('pt-BR')
  expect(countries).toHaveLength(countryCallingOptions.length)
  expect(countries.find((country) => country.value === 'BR')).toMatchObject({ label: 'Brasil', calling_code: '+55' })
  const labels = countries.map((country) => country.label)
  expect(labels.indexOf('África do Sul')).toBeLessThan(labels.indexOf('Brasil'))
})

it('keeps the names of the list for a language the browser does not know', () => {
  expect(countriesIn('not a language')).toBe(countryCallingOptions)
})
