import { jest } from '@jest/globals'

type Handler = (args: Record<string, unknown>) => Promise<void>

export const handlers = new Map<string, Handler>()
export const postMessage = jest.fn<() => Promise<object>>()
export const update = jest.fn<(message: object) => Promise<object>>()
export const start = jest.fn<() => Promise<void>>()

/** Stands in for Bolt's App, so that nothing is sent to Slack. */
export class App {
  client = { chat: { postMessage, update } }
  start = start

  action(actionId: string, handler: Handler): void {
    handlers.set(actionId, handler)
  }
}
