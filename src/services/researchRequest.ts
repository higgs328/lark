// Retry once after a short delay, unless the user has moved on.
export async function researchRequest<T>(
  signal: AbortSignal,
  timeout: number,
  request: (attempt: AbortSignal) => Promise<T>,
  retrying: () => void,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    if (!navigator.onLine) throw new Error('No connection. Reconnect and try again.')
    const deadline = AbortSignal.timeout(timeout)
    try {
      return await request(AbortSignal.any([signal, deadline]))
    } catch (error) {
      signal.throwIfAborted()
      if (!navigator.onLine) throw new Error('No connection. Reconnect and try again.')
      if (attempt || error instanceof ServiceError) {
        if (deadline.aborted) throw new Error('The map service timed out.')
        if (error instanceof ServiceError) throw error
        throw new Error('Could not load data from the map service.')
      }
      retrying()
      await new Promise<void>((resolve) => setTimeout(resolve, 1000))
    }
  }
}

export class ServiceError extends Error {}
