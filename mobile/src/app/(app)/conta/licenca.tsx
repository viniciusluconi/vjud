import { useLocalSearchParams } from 'expo-router'

import { LicenceScreen } from '@/features/conta/LicencesScreen'

export default function Licence() {
  const { nome } = useLocalSearchParams<{ nome: string }>()
  return <LicenceScreen name={nome} />
}
