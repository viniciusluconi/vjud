import * as Network from 'expo-network'
import { useEffect, useEffectEvent } from 'react'
import { create } from 'zustand'

interface NetworkState {
  /** The phone has a network. It says nothing about the server. */
  online: boolean
}

export const useNetwork = create<NetworkState>(() => ({ online: true }))

export const isOnline = () => useNetwork.getState().online

/** useBackOnline calls `again` when the phone finds a network, for what could not be shown without one. */
export function useBackOnline(again: () => void) {
  const online = useNetwork((state) => state.online)
  const call = useEffectEvent(again)
  useEffect(() => {
    if (online) call()
  }, [online])
}

const read = (state: Network.NetworkState) => {
  // `isInternetReachable` starts unknown and is false behind some office networks: only its absence counts.
  const online = state.isConnected !== false
  if (online !== isOnline()) useNetwork.setState({ online })
}

/** watchNetwork keeps the state up to date while the app lives. */
export function watchNetwork() {
  void Network.getNetworkStateAsync().then(read, () => undefined)
  const subscription = Network.addNetworkStateListener(read)
  return () => subscription.remove()
}
