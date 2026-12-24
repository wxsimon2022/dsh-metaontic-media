import {
  paidImageOperation,
  type PaidImageOperation,
} from '@metaontic/media-tools'

export interface LocalizedText {
  readonly en: string
  readonly [locale: string]: string
}

export type PreToolDecision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string; info?: unknown }
  | { kind: 'cancel' }
  | { kind: 'ask'; reason?: string; displayReason?: LocalizedText }

export interface ToolExecutionLike {
  readonly name: string
  readonly arguments?: unknown
  readonly agent?: unknown
}

export type ToolApprovalListener = (
  exec: ToolExecutionLike,
  next: () => Promise<PreToolDecision>,
) => Promise<PreToolDecision>

const approvals: Record<
  PaidImageOperation,
  { readonly reason: string; readonly displayReason: LocalizedText }
> = {
  generate: {
    reason:
      'image_generate may incur model charges; user confirmation required',
    displayReason: {
      en: 'Generate an image with the configured model? This may incur model charges.',
      zh: '使用当前模型生成图片可能产生费用，是否允许本次生成？',
    },
  },
  edit: {
    reason:
      'image_edit may upload reference images and incur model charges; user confirmation required',
    displayReason: {
      en: 'Edit with the configured model? Uploading reference images may incur model charges.',
      zh: '上传参考图并调用模型改图可能产生费用，是否允许本次编辑？',
    },
  },
  preview: {
    reason:
      'image_task_submit stage=preview may incur model charges; user confirmation required',
    displayReason: {
      en: 'Submit an image preview task? The model may incur charges.',
      zh: '提交图片预览任务可能产生模型费用，是否允许本次提交？',
    },
  },
  final: {
    reason:
      'image_task_submit stage=final generates a paid 2K image; user confirmation required',
    displayReason: {
      en: 'Generate the 2K high-resolution image? This incurs additional model charges.',
      zh: '生成 2K 高清图会产生额外模型费用，是否允许本次提交？',
    },
  },
}

export function imageApproval(
  name: string,
  input: unknown,
): { reason: string; displayReason: LocalizedText } | undefined {
  const operation = paidImageOperation(name, input)
  return operation ? approvals[operation] : undefined
}

export function createToolApprovalListener(): ToolApprovalListener {
  return async (exec, next) => {
    // 先让宿主既有策略完成判断，避免覆盖拒绝、取消或自动审批结果。
    // 无 Agent 的编程调用无法路由到用户确认，保持原决策。
    const decision = await next()
    if (decision.kind !== 'allow' || !exec.agent) return decision
    const approval =
      exec.name === 'video_task_submit'
        ? {
            reason:
              'video_task_submit may incur model charges; user confirmation required',
            displayReason: {
              en: 'Submit the approved video task? This may incur model charges and upload the reference image.',
              zh: '提交已确认的视频任务可能产生模型费用并上传参考图，是否允许？',
            },
          }
        : imageApproval(exec.name, exec.arguments)
    if (!approval) return decision
    return { kind: 'ask', ...approval }
  }
}
