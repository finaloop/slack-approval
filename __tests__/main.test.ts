import { jest } from '@jest/globals'
import * as bolt from '../__fixtures__/bolt.js'

describe('a click on the prompt this run posted', () => {
  it.each([
    ['slack-approval-approve', 0, 'Approved by <@U1>'],
    ['slack-approval-reject', 1, 'Rejected by <@U1>']
  ])('%s exits %i and shows who clicked', async (actionId, code, text) => {
    await waitForApproval()

    await click(actionId, OWN_PROMPT)

    expect(exit.mock.calls).toEqual([[code]])
    expect(bolt.update).toHaveBeenCalledTimes(1)
    expect(bolt.update.mock.calls[0][0]).toMatchObject({
      channel: 'C1',
      ts: '200.2',
      blocks: [
        { type: 'section' },
        { text: { text: expect.stringContaining(text) } }
      ]
    })
    expect(respond).not.toHaveBeenCalled()
  })
})

describe.each(['slack-approval-approve', 'slack-approval-reject'])(
  '%s on any other prompt',
  (actionId) => {
    it.each([
      ['an older prompt', { channel: 'C1', ts: '100.1' }],
      ['the same ts in another channel', { channel: 'C2', ts: '200.2' }],
      ['a click with no message ts', { channel: 'C1', ts: undefined }]
    ])('does nothing but tell the person: %s', async (_name, clicked) => {
      await waitForApproval()

      await click(actionId, clicked)

      expect(exit).not.toHaveBeenCalled()
      expectOnlyToldNotCounted()
    })

    it('does nothing when neither Slack reply nor click has a ts', async () => {
      await waitForApproval({ channel: 'C1', ts: undefined })

      await click(actionId, { channel: 'C1', ts: undefined })

      expect(exit).not.toHaveBeenCalled()
      expectOnlyToldNotCounted()
    })

    it('keeps waiting when the person cannot be told', async () => {
      await waitForApproval()
      respond.mockRejectedValueOnce(new Error('expired_url'))

      await click(actionId, { channel: 'C1', ts: '100.1' })
      expect(exit).not.toHaveBeenCalled()

      await click('slack-approval-approve', OWN_PROMPT)
      expect(exit.mock.calls).toEqual([[0]])
    })
  }
)

it('registers both handlers before it starts listening', async () => {
  let registered: string[] = []
  bolt.start.mockImplementationOnce(async () => {
    registered = [...bolt.handlers.keys()]
  })

  await waitForApproval()

  expect(registered).toEqual([
    'slack-approval-approve',
    'slack-approval-reject'
  ])
})

// Fixtures and helpers

type Prompt = { channel: string; ts: string | undefined }

const OWN_PROMPT: Prompt = { channel: 'C1', ts: '200.2' }

const respond = jest.fn<(message: object) => Promise<void>>()
const exit = jest.spyOn(process, 'exit')

beforeEach(() => {
  jest.resetModules()
  bolt.handlers.clear()
  exit.mockImplementation(() => undefined as never)
  jest.spyOn(console, 'log').mockImplementation(() => {})
  process.env.SLACK_CHANNEL_ID = 'C1'
})

async function waitForApproval(posted: Prompt = OWN_PROMPT): Promise<void> {
  bolt.postMessage.mockResolvedValueOnce({ ok: true, ...posted })
  jest.unstable_mockModule('@slack/bolt', () => ({ App: bolt.App }))
  const { run } = await import('../src/main.js')
  await run()
}

async function click(actionId: string, { channel, ts }: Prompt): Promise<void> {
  await bolt.handlers.get(actionId)!({
    ack: async () => {},
    client: { chat: { update: bolt.update } },
    body: {
      user: { id: 'U1' },
      channel: { id: channel },
      message: { ts, blocks: [{ type: 'section' }, { type: 'actions' }] }
    },
    logger: { error: () => {} },
    respond
  })
}

function expectOnlyToldNotCounted(): void {
  expect(bolt.update).not.toHaveBeenCalled()
  expect(respond).toHaveBeenCalledTimes(1)
  expect(respond.mock.calls[0][0]).toMatchObject({
    response_type: 'ephemeral',
    replace_original: false
  })
}
