import { copywriterBrand, copywriterPrompt } from '@metaontic/media-prompts'

// 独立挂载，避免媒体设置和凭证服务成为纯写作的启动条件。
export const inject = ['agentPresets']
const preset = {
  id: 'copywriter',
  name: copywriterBrand.displayName.zh,
  description: copywriterBrand.description.zh,
  plugins: [
    {
      id: 'persona',
      name: '@deepseek-ai/dsh-persona',
      config: {
        prefix: [
          copywriterBrand.roleIdentity,
          copywriterBrand.welcomeGuidance,
          copywriterBrand.welcomeMessage,
          copywriterPrompt,
        ].join('\n\n'),
      },
    },
  ],
}
type Unregister = () => Promise<void>
export async function apply(ctx: {
  agentPresets: { register(definition: typeof preset): Promise<Unregister> }
  effect(setup: () => Unregister): void
}) {
  const unregister = await ctx.agentPresets.register(preset)
  ctx.effect(() => unregister)
}
