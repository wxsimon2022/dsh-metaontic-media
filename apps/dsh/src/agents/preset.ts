import { getExpertProfile } from '@metaontic/media-prompts'

// 独立挂载，避免媒体设置和凭证服务成为纯写作的启动条件。
export const inject = ['agentPresets']
function createPreset(id: string) {
  const { definition, brand, prompt } = getExpertProfile(id)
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
export function createExpertApply(id: string) {
  return async (ctx: Context) => {
    const unregister = await ctx.agentPresets.register(createPreset(id))
    ctx.effect(() => unregister)
  }
}
