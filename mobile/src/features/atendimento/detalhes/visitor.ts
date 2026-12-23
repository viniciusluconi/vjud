const BROWSER = /(Chrome|Firefox|Safari|Edge|Opera|MSIE|Trident)[/\s](\d+)/i
const SYSTEM = /(Windows|Mac OS X|Linux|Android|iOS|iPhone|iPad)[\s/]?([0-9._]*)/i
const UNKNOWN_MAX = 60

/** visitorDevice names the browser and the system of who writes on the site's chat: "Chrome 120 / Windows". */
export function visitorDevice(userAgent: unknown): string {
  if (typeof userAgent !== 'string') return ''
  const browser = BROWSER.exec(userAgent)
  const system = SYSTEM.exec(userAgent)
  const known = [browser && `${browser[1]} ${browser[2]}`, system?.[1]].filter(Boolean).join(' / ')
  return known || userAgent.slice(0, UNKNOWN_MAX)
}
