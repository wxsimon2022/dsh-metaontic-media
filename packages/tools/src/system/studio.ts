import type { ToolDefinition } from '@metaontic/media-contracts'
import {
  design,
  designRequest,
  profiles,
  profileRequest,
  projects,
  projectRequest,
  plan,
  planRequest,
  compare,
  compareRequest,
  exportKit,
  exportRequest,
} from '@metaontic/media-core'

export const studioTools = [
  {
    name: 'media_profile',
    description:
      '本地创作账号和品牌库。list 列出档案，get 默认读当前档案，activate 仅切换创作档案，save 传 data 保存，更新指定 profileId。写操作需明确同意并传最新 revision。品牌参考图固定作品版本，仅记录，不上传。',
    inputSchema: profileRequest,
    execute(input, ctx) {
      return profiles(ctx, profileRequest.parse(input))
    },
  },
  {
    name: 'media_project',
    description:
      '按 profileId 管理本地项目、收藏、平台稿、日历和指定版本素材。list 支持 query 与 favoritesOnly，get 指定 projectId，save 传 data 和最新 revision，更新时传 projectId，数组整组替换。仅用户明确同意时保存。',
    inputSchema: projectRequest,
    execute(input, ctx) {
      return projects(ctx, projectRequest.parse(input))
    },
  },
  {
    name: 'media_plan',
    description:
      '免费按起始日和候选选题排 1 至 31 天日历，可指定创作档案与历史去重。usage 为预计用量，rates 仅用用户提供的真实单价估算，不扣费、不保存、不发布。',
    inputSchema: planRequest,
    execute(input, ctx) {
      return plan(ctx, planRequest.parse(input))
    },
  },
  {
    name: 'media_compare',
    description:
      '按顺序读取 2 至 4 个指定图片版本，比较实测尺寸、格式和字节，返回可供宿主预览的图片，不恢复版本、不生成。',
    inputSchema: compareRequest,
    execute(input, ctx) {
      return compare(ctx, compareRequest.parse(input))
    },
  },
  {
    name: 'media_export',
    description:
      '免费在本地按平台导出素材 ZIP。传 items，或指定 profileId、projectId 和最新 revision 导出项目。仅接收文案、已保存的图片或图文版本、当前账户已完成的视频任务，不传路径。不发起创作或上传。',
    inputSchema: exportRequest,
    execute(input, ctx) {
      return exportKit(ctx, exportRequest.parse(input))
    },
  },
  {
    name: 'image_design',
    description:
      '免费本地视觉设计。review 提取主色、明暗、对比首图差异与品牌色，不识别语义或文字。compose 从固定版本叠加文字、矩形、Logo 或透明蒙版图片，新增多尺寸 PNG 或不含透明的 JPEG 版本。可将 layout 存入 media_project 的 designs。无字体时不替换或上传。',
    inputSchema: designRequest,
    execute(input, ctx) {
      return design(ctx, designRequest.parse(input))
    },
  },
] satisfies ToolDefinition[]
