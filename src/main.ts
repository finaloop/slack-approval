import * as core from '@actions/core'
import { App, BlockAction, Logger, RespondFn } from '@slack/bolt'

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true
})
const channel_id: string = process.env.SLACK_CHANNEL_ID || ''

/**
 * The main function for the action.
 *
 * @returns Resolves when the action is complete.
 */
export async function run(): Promise<void> {
  try {
    if (!channel_id) {
      console.log(`Missing SLACK_CHANNEL_ID environment variable`)
      process.exit(1)
    }

    const github_server_url = process.env.GITHUB_SERVER_URL || ''
    const github_repos = process.env.GITHUB_REPOSITORY || ''
    const run_id = process.env.GITHUB_RUN_ID || ''
    const actionsUrl = `${github_server_url}/${github_repos}/actions/runs/${run_id}`
    const workflow = process.env.GITHUB_WORKFLOW || ''
    const runnerOS = process.env.RUNNER_OS || ''
    const actor = process.env.GITHUB_ACTOR || ''

    const prompt = await app.client.chat.postMessage({
      channel: channel_id,
      text: 'GitHub Actions Approval request',
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `GitHub Actions Approval Request`
          }
        },
        {
          type: 'section',
          fields: [
            {
              type: 'mrkdwn',
              text: `*GitHub Actor:*\n${actor}`
            },
            {
              type: 'mrkdwn',
              text: `*Repos:*\n${github_server_url}/${github_repos}`
            },
            {
              type: 'mrkdwn',
              text: `*Actions URL:*\n${actionsUrl}`
            },
            {
              type: 'mrkdwn',
              text: `*GITHUB_RUN_ID:*\n${run_id}`
            },
            {
              type: 'mrkdwn',
              text: `*Workflow:*\n${workflow}`
            },
            {
              type: 'mrkdwn',
              text: `*RunnerOS:*\n${runnerOS}`
            }
          ]
        },
        {
          type: 'actions',
          elements: [
            {
              type: 'button',
              text: {
                type: 'plain_text',
                emoji: true,
                text: 'Approve'
              },
              style: 'primary',
              value: 'approve',
              action_id: 'slack-approval-approve'
            },
            {
              type: 'button',
              text: {
                type: 'plain_text',
                emoji: true,
                text: 'Reject'
              },
              style: 'danger',
              value: 'reject',
              action_id: 'slack-approval-reject'
            }
          ]
        }
      ]
    })

    // Old prompts stay clickable, and Slack may send a click to any waiting run.
    const isOwnPrompt = (body: BlockAction): boolean =>
      !!prompt.ts &&
      !!prompt.channel &&
      body.message?.ts === prompt.ts &&
      body.channel?.id === prompt.channel

    app.action(
      'slack-approval-approve',
      async ({ ack, client, body, logger, respond }) => {
        await ack()
        if (!isOwnPrompt(<BlockAction>body)) {
          await tellClickNotCounted(respond, logger)
          return
        }
        try {
          const response_blocks = (<BlockAction>body).message?.blocks
          response_blocks.pop()
          response_blocks.push({
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `Approved by <@${body.user.id}> `
            }
          })

          await client.chat.update({
            channel: body.channel?.id || '',
            ts: (<BlockAction>body).message?.ts || '',
            blocks: response_blocks
          })
        } catch (error) {
          logger.error(error)
        }

        process.exit(0)
      }
    )

    app.action(
      'slack-approval-reject',
      async ({ ack, client, body, logger, respond }) => {
        await ack()
        if (!isOwnPrompt(<BlockAction>body)) {
          await tellClickNotCounted(respond, logger)
          return
        }
        try {
          const response_blocks = (<BlockAction>body).message?.blocks
          response_blocks.pop()
          response_blocks.push({
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `Rejected by <@${body.user.id}>`
            }
          })

          await client.chat.update({
            channel: body.channel?.id || '',
            ts: (<BlockAction>body).message?.ts || '',
            blocks: response_blocks
          })
        } catch (error) {
          logger.error(error)
        }

        process.exit(1)
      }
    )

    console.log('Waiting Approval reaction.....')
    await app.start(3000)
  } catch (error) {
    // Fail the workflow run if an error occurs
    if (error instanceof Error) core.setFailed(error.message)
  }
}

async function tellClickNotCounted(
  respond: RespondFn,
  logger: Logger
): Promise<void> {
  try {
    await respond({
      response_type: 'ephemeral',
      replace_original: false,
      text: 'Your click was not counted. The run behind this prompt is no longer waiting, or another waiting run received the click. If the run is still waiting, click again.'
    })
  } catch (error) {
    logger.error(error)
  }
}
