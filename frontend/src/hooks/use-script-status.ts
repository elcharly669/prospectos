import { useQuery } from '@tanstack/react-query'
import { fetchScriptStatus } from '../lib/api'
import { queryKeys } from '../lib/query-keys'
import type { ScriptStatus } from '../types/api'

interface UseScriptStatusOptions {
  runningIntervalMs?: number
  idleIntervalMs?: number
}

export function useScriptStatus(options?: UseScriptStatusOptions) {
  const runningIntervalMs = options?.runningIntervalMs ?? 5_000
  const idleIntervalMs = options?.idleIntervalMs ?? 30_000

  return useQuery<ScriptStatus>({
    queryKey: queryKeys.scriptStatus,
    queryFn: fetchScriptStatus,
    refetchInterval: (query) => {
      const data = query.state.data
      return data?.running ? runningIntervalMs : idleIntervalMs
    },
  })
}
