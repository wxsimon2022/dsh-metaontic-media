import type { getExpertProfile } from '@metaontic/media-prompts'

// 独立挂载，避免媒体设置和凭证服务成为写作或备课的启动条件。
export const inject = ['agentPresets']
type ExpertProfile = ReturnType<typeof getExpertProfile>
function createPreset({ definition, brand, prompt }: ExpertProfile) {
  return {
    id: definition.id,
    name: brand.displayName.zh,
    description: brand.description.zh,
    plugins: [
      {
        id: 'persona',
        name: '@deepseek-ai/dsh-persona',
        config: {
          prefix: [
            brand.roleIdentity,
            brand.welcomeGuidance,
            brand.welcomeMessage,
            prompt,
          ].join('\n\n'),
        },
      },
    ],
  }
}
type Unregister = () => Promise<void>
type Context = {
  agentPresets: {
    register(definition: ReturnType<typeof createPreset>): Promise<Unregister>
  }
  effect(setup: () => Unregister): void
}
export function createProfileApply(profile: ExpertProfile) {
  return async (ctx: Context) => {
    const unregister = await ctx.agentPresets.register(createPreset(profile))
    ctx.effect(() => unregister)
  }
}
