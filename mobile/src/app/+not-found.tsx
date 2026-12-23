import { Redirect } from 'expo-router'

/** An address that is not of any screen, such as an old link, opens the first one. */
export default function NotFound() {
  return <Redirect href="/" />
}
