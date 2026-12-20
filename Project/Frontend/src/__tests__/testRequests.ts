import { vi } from 'vitest'

export type TestRequest = {
  method: string
  path: string
  url: URL
  headers: Headers
  body: unknown
}

export const json = (data: unknown, status = 200) => Response.json(data, { status })

export function mockRequests(handle: (request: TestRequest) => Response | Promise<Response>) {
  const requests: TestRequest[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, options?: RequestInit) => {
      const url = new URL(input, 'http://localhost')
      const request = {
        method: options?.method ?? 'GET',
        path: url.pathname,
        url,
        headers: new Headers(options?.headers),
        body: typeof options?.body === 'string' ? JSON.parse(options.body) : undefined,
      }
      requests.push(request)
      return handle(request)
    }),
  )
  return requests
}

export function unexpected({ method, path }: TestRequest): never {
  throw new Error(`Unerwarteter Request: ${method} ${path}`)
}
