import { copywriterPrompt } from '@metaontic/media-prompts'

// 独立挂载，避免媒体设置和凭证服务成为纯写作的启动条件。
export const inject = ['agentPresets']
const preset = {
  id: 'copywriter',
  name: 'MetaOntic全能创作助手',
  description:
    '根据创作需求、产品信息或参考素材，完成推广软文、品牌宣传、文章改写、文章润色、多平台内容创作、配图设计与授权生图。',
  plugins: [
    {
      id: 'persona',
      name: '@deepseek-ai/dsh-persona',
      config: { prefix: copywriterPrompt },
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
