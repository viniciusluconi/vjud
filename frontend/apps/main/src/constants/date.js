import { addDays, format } from 'date-fns'

// As the server names them.
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const A_MONDAY = new Date(2024, 0, 1)

/** The name of one of WEEKDAYS in the app's language. */
export const weekdayName = (day) => format(addDays(A_MONDAY, WEEKDAYS.indexOf(day)), 'EEEE')
