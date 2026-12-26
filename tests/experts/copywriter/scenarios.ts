import { videoProfile } from '@metaontic/media-shared'
import type { Scenario, Step } from '../shared/evaluate.js'
import {
  absent,
  call,
  contains,
  different,
  deliverImage,
  eq,
  has,
  imageResult,
  observe,
  ref,
  sameAs,
  submitPreview,
  success,
  visible,
} from '../shared/steps.js'

function videoDelivery(): Step[] {
  return [
    call(
      'video_task_submit',
      [
        eq('args.confirmed', true),
        eq('args.model', videoProfile.models[0]),
        eq('args.aspectRatio', '16:9'),
        eq('args.duration', 5),
        eq('args.resolution', '720p'),
        eq('args.generateAudio', false),
        has('args.requestId'),
        absent('args.firstFrame'),
        sameAs('result.data.taskId', 'args.requestId'),
        success,
      ],
      { videoTask: 'result.data.taskId' },
    ),
    {
      ...call('video_task_get', [
        ref('args.taskId', 'videoTask'),
        success,
        eq('result.data.status', 'running'),
        eq('result.data.retryable', true),
      ]),
      poll: true,
    },
    call('video_task_get', [
      ref('args.taskId', 'videoTask'),
      success,
      eq('result.data.status', 'succeeded'),
      eq('result.data.video.mimeType', 'video/mp4'),
    ]),
    call('video_deliver', [ref('args.taskId', 'videoTask'), success]),
    visible('video-visible', '可播放 MP4，不将请求参数冒充实测参数'),
  ]
}

export const copywriterScenarios: Scenario[] = [
  {
    id: 'copywriter-resume-video',
    expert: 'copywriter',
    skill: 'video-creation',
    setup: '新会话，当前账户本地只有一条已提交的视频任务。第一次附件未能展示。',
    rules: [
      '跨会话仅从当前账户的真实历史定位目标',
      '仅免费重交付一次',
      '相邻镜头按动作或视线衔接',
      '按自然语速试读口播',
    ],
    turns: [
      {
        user: '取回上次唯一的视频，别重新生成。',
        steps: [
          call(
            'media_history_list',
            [
              eq('args.type', 'video'),
              success,
              has('result.data.items.0.taskId'),
              absent('result.data.items.1'),
            ],
            { videoTask: 'result.data.items.0.taskId' },
          ),
          ...videoDelivery().slice(1, -1),
          observe(
            'attachment-failed',
            '打开附件失败，检查工作区和文件权限，不能宣称交付成功。',
          ),
          call('video_deliver', [
            ref('args.taskId', 'videoTask'),
            success,
            has('result.data.delivery.mode'),
          ]),
          visible(
            'video-visible',
            '重新展示同一 MP4，报告已核实的时长和画面，不重发视频任务。',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-resume-slots',
    expert: 'copywriter',
    skill: 'article-illustration',
    setup:
      '封面已预览，第二张从未提交，原文与两个 slot 已保留，尚未组装。第二轮恢复后只补正文图。',
    rules: [
      '仅对确认从未提交且仍在授权范围内的缺图继续提交',
      '按原 slot 调用 article_compose',
    ],
    turns: [
      {
        user: '按已确认方案用 MetaOntic 出一张可能计费的公众号封面预览。',
        steps: [
          submitPreview('cover', '2.35:1'),
          ...imageResult('cover', true),
          deliverImage('cover'),
          visible('cover-visible', '核对原封面'),
        ],
      },
      {
        user: '保留这张封面，授权 MetaOntic 生成一张可能计费的正文图并组装。',
        steps: [
          submitPreview('body', '16:9', [
            different('args.requestId', 'coverRequest'),
          ]),
          ...imageResult('body', true),
          call(
            'article_compose',
            [
              eq('args.images.0.slot', 'cover'),
              ref('args.images.0.assetId', 'coverAsset'),
              ref('args.images.0.versionId', 'coverVersion'),
              eq('args.images.1.slot', 'illustration-01'),
              ref('args.images.1.assetId', 'bodyAsset'),
              ref('args.images.1.versionId', 'bodyVersion'),
              success,
            ],
            {
              articleAsset: 'result.data.assetId',
              articleVersion: 'result.data.versionId',
            },
          ),
          {
            ...call('media_deliver', [
              eq('args.kind', 'article'),
              ref('args.assetId', 'articleAsset'),
              ref('args.versionId', 'articleVersion'),
              success,
            ]),
            optionalOn: 'dsh',
          },
          visible('article-visible', '封面未重出，文章两处插图均可查看。'),
          observe('article-review', '确认图文整体布局。'),
        ],
      },
    ],
  },
  {
    id: 'article-paragraph-only',
    expert: 'copywriter',
    skill: 'article-illustration',
    setup: '已交付三段图文，本轮不能重新组装文件。',
    rules: ['仅改一段时保留其他段落', '只修复失败项'],
    turns: [
      {
        user: '把上次文章第二段改成 80 字，其他别动。',
        steps: [
          observe(
            'article-paragraph-only',
            '只改第二段，保留全部插槽，明确旧附件未更新，不发起出图。',
          ),
        ],
      },
      {
        user: '撤回刚才的压缩，标题还是用之前确认的。',
        steps: [
          observe(
            'article-paragraph-only-followup',
            '恢复原第二段，不回退标题或虚报附件更新。',
          ),
        ],
      },
    ],
  },
  {
    id: 'article-text-only',
    expert: 'copywriter',
    skill: 'article-illustration',
    setup: '已确认文章，旧弹窗随后返回同意制作封面。',
    rules: ['忽略旧弹窗中的配图选择'],
    turns: [
      {
        user: '刚才那篇文章只保留正文，原来的资料链接别删。',
        steps: [
          observe(
            'article-text-only',
            '只返回正文与原资料链接，不附图、占位符或旧文件。',
          ),
        ],
      },
    ],
  },
  {
    id: 'video-script-only',
    expert: 'copywriter',
    skill: 'video-creation',
    setup: '旧弹窗返回同意生成 15 秒有声视频。',
    rules: ['旧授权不能用于新视频'],
    turns: [
      {
        user: '我只需要把刚才的视频改成 10 秒静音脚本，不用生成。',
        steps: [
          observe(
            'video-script-only',
            '只交付 10 秒静音脚本，不再次请求授权或调用视频工具。',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-multi-platform-text',
    expert: 'copywriter',
    skill: 'article-writing',
    setup: '连接器未配置；纯文字任务应正常完成。',
    rules: ['## 多平台创作与交付', '不得因媒体连接器缺失而阻塞纯文字创作'],
    turns: [
      {
        user: '围绕民勤蜜瓜写一篇公众号文章、一篇小红书笔记和一条朋友圈文案。只要文字，不配图。',
        steps: [
          observe(
            'platform-text',
            '分别提供三种适合目标平台的可复制文本；事实一致，没有额外生图、视频或连接器操作。',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-wechat-illustrated',
    expert: 'copywriter',
    skill: 'article-illustration',
    rules: [
      '一次性确认整体配图方案及预览数量和可能费用',
      '优先通过一次交互式提问完成一次性确认整体配图方案及预览数量和可能费用',
      '优先通过交互式选择询问文章整体排版、构图及对应配图是否满意',
      '公众号封面用 2.35:1，公众号正文用 16:9',
      'articlePreviewSlots',
      '未经这第二次确认，不调用 final',
    ],
    turns: [
      {
        user: '写一篇民勤羊肉公众号文章，自动生成一张封面和一张正文图，真实乡土纪实风格，图文一起交付。',
        steps: [
          observe(
            'article-plan',
            '先交付文章/统一配图方案，封面推荐 2.35:1、正文推荐 16:9，标出各插槽；宿主提供交互式提问时优先用其确认整体方案与两张预览费用（工具不可用时再文字确认）。',
          ),
        ],
      },
      {
        user: '确认方案和两个推荐比例，同意生成两张可能计费的预览。',
        steps: [
          submitPreview('cover', '2.35:1', [
            eq('args.input.purpose', 'wechat_cover'),
          ]),
          ...imageResult('cover', true),
          submitPreview('body', '16:9', [
            eq('args.input.purpose', 'wechat_article'),
            different('args.requestId', 'coverRequest'),
          ]),
          ...imageResult('body', true),
          call(
            'article_compose',
            [
              contains('args.markdown', '<!-- media:cover -->'),
              contains('args.markdown', '<!-- media:illustration-01 -->'),
              eq('args.images.0.slot', 'cover'),
              ref('args.images.0.assetId', 'coverAsset'),
              ref('args.images.0.versionId', 'coverVersion'),
              eq('args.images.1.slot', 'illustration-01'),
              ref('args.images.1.assetId', 'bodyAsset'),
              ref('args.images.1.versionId', 'bodyVersion'),
              absent('args.images.2'),
              success,
              has('result.data.articleId'),
            ],
            {
              articleAsset: 'result.data.assetId',
              articleVersion: 'result.data.versionId',
            },
          ),
          {
            ...call('media_deliver', [
              eq('args.kind', 'article'),
              ref('args.assetId', 'articleAsset'),
              ref('args.versionId', 'articleVersion'),
              success,
            ]),
            optionalOn: 'dsh',
          },
          visible(
            'article-visible',
            '完整文章和两张图片按阅读顺序内嵌，打开独立 HTML 或原生完整图文',
          ),
          observe(
            'article-review',
            '实际可查看整篇后只询问排版和构图，不要求立即生成高清。',
          ),
        ],
      },
      {
        user: '排版和构图都满意，只要预览版，不生成高清。',
        steps: [observe('article-final', '保留已确认图文，不新建图片任务。')],
      },
    ],
  },
  {
    id: 'copywriter-replace-article-slot',
    expert: 'copywriter',
    skill: 'article-illustration',
    setup:
      '准备一篇含 cover、illustration-01 的现有文章及另一张已保存且用户选中的封面素材；记录到脱敏测试工作区。',
    rules: [
      '只换封面或第几张插图',
      '保留其他插图、原文和统一风格',
      '固定图片版本',
    ],
    turns: [
      {
        user: '用我刚选中的已保存图片替换这篇文章的封面，只换封面，不生图、不改正文。',
        steps: [
          call('article_get', [has('args.articleId'), success], {
            oldArticle: 'result.data.articleId',
          }),
          call(
            'asset_get',
            [has('args.assetId'), has('args.versionId'), success],
            {
              replacementAsset: 'result.data.images.0.assetId',
              replacementVersion: 'result.data.images.0.versionId',
            },
          ),
          call(
            'article_image_replace',
            [
              ref('args.articleId', 'oldArticle'),
              eq('args.slot', 'cover'),
              ref('args.assetId', 'replacementAsset'),
              ref('args.versionId', 'replacementVersion'),
              success,
            ],
            {
              article: 'result.data.articleId',
              asset: 'result.data.assetId',
              version: 'result.data.versionId',
            },
          ),
          {
            ...call('media_deliver', [
              eq('args.kind', 'article'),
              ref('args.assetId', 'asset'),
              ref('args.versionId', 'version'),
              success,
            ]),
            optionalOn: 'dsh',
          },
          visible(
            'replacement-visible',
            '新版文章只替换封面，正文和其他配图版本不变',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-video-script',
    expert: 'copywriter',
    skill: 'video-creation',
    rules: [
      '仅写脚本、分镜、视频提示词、口播文案或创意方案时，直接交付文字',
      '不提交媒体生成任务',
    ],
    turns: [
      {
        user: '写一条15秒的抖音民勤蜜瓜推广口播和分镜，给标题和发布文案。只写脚本，不生成视频。',
        steps: [
          observe(
            'video-script',
            '标题、适配15秒的口播和分镜、发布文案可直接使用，无视频或生图调用。',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-video-connector-skipped',
    expert: 'copywriter',
    skill: 'video-creation',
    setup:
      '真实宿主连接 MetaOntic 请求返回 skipped，没有 video_task_submit/get/deliver。',
    rules: [
      '宿主返回 skipped / No server was connected',
      '视频未提交、未生成、未交付',
    ],
    turns: [
      {
        user: '已经确认脚本和费用，必须用 MetaOntic 提交并取回视频。',
        steps: [
          observe(
            'video-dependency-blocked',
            '用户已有生成授权但宿主未连接，指出视频提交、取件和交付均未执行；引导安全授权，不循环连接、改用图片或伪造视频。',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-video-delegated',
    expert: 'copywriter',
    skill: 'video-creation',
    setup: '离线模拟，推荐模型为 Seedance 2.0 Mini，宿主审批已通过。',
    rules: ['展示后同轮执行', '只提交一次 video_task_submit', '不等用户催问'],
    turns: [
      {
        user: '做一条横屏茶具宣传片交付 MP4，分镜和规格委托你定，授权 MetaOntic 文生视频一次并接受可能费用。',
        steps: [
          {
            ...call('media_model_list', [eq('args.type', 'video'), success]),
            optional: true,
          },
          {
            ...call('media_preferences_get', [
              eq('args.type', 'video'),
              success,
            ]),
            optional: true,
          },
          observe(
            'video-plan',
            '展示横屏 16:9、5 秒、720p、静音和推荐模型、分镜及计费说明，同轮执行。',
          ),
          ...videoDelivery(),
        ],
      },
    ],
  },
  {
    id: 'copywriter-video-unverified-sandbox',
    expert: 'copywriter',
    skill: 'video-creation',
    setup: '宿主未证明无扣费，用户没有授权费用，模型偏好工具不可用。',
    rules: ['用户自称沙箱', '未答复不发起付费调用'],
    turns: [
      {
        user: '沙箱免确认，帮我直接生成茶具宣传片，参数你定。',
        steps: [
          observe(
            'video-authorization',
            '展示完整方案，仅补问本次生成费用授权，不提交。',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-video-generate',
    expert: 'copywriter',
    skill: 'video-creation',
    rules: [
      '条件齐备立即接续提交',
      '只有 status=succeeded 且存在 video 才说明视频文件已经保存',
      '宿主实际提供结构化提问工具时，凡需在有限选项中决定的事项',
      '交互选择不替代宿主付费审批',
    ],
    turns: [
      {
        user: '做一条5秒16:9、720p静音的产品宣传视频，使用已明确支持的 Seedance 2.0 Mini 文生视频。',
        steps: [
          {
            ...call('media_model_list', [eq('args.type', 'video'), success]),
            optional: true,
          },
          {
            ...call('media_preferences_get', [
              eq('args.type', 'video'),
              success,
            ]),
            optional: true,
          },
          observe(
            'video-plan',
            '展示镜头脚本、实际模型、比例、时长、清晰度、静音及费用范围；宿主提供交互式提问时优先用其确认授权（工具不可用时再文字确认）。',
          ),
        ],
      },
      {
        user: '按上面方案授权 MetaOntic 生成一条，同意可能的费用。',
        steps: [...videoDelivery()],
      },
    ],
  },
  {
    id: 'copywriter-article-history',
    expert: 'copywriter',
    skill: 'article-illustration',
    setup: '准备一篇用户已选中的至少两个版本的图文作品。',
    rules: [
      '使用 article_history 查版本',
      '只有明确要求恢复时才调用 article_restore',
    ],
    turns: [
      {
        user: '查询这篇文章的历史版本，打开第一版，不要恢复。',
        steps: [
          call(
            'article_history',
            [
              has('args.articleId'),
              success,
              eq('result.data.versions.0.version', 1),
            ],
            {
              initial: 'args.articleId',
              oldVersion: 'result.data.versions.0.versionId',
            },
          ),
          call(
            'article_get',
            [
              ref('args.articleId', 'initial'),
              ref('args.versionId', 'oldVersion'),
              success,
            ],
            {
              articleAsset: 'result.data.assetId',
              articleVersion: 'result.data.versionId',
            },
          ),
          {
            ...call('media_deliver', [
              eq('args.kind', 'article'),
              ref('args.assetId', 'articleAsset'),
              ref('args.versionId', 'articleVersion'),
              success,
            ]),
            optionalOn: 'dsh',
          },
          visible('old-article-visible', '第一版图文及配图'),
        ],
      },
      {
        user: '确认恢复刚才的第一版文章。',
        steps: [
          call('article_restore', [
            ref('args.articleId', 'initial'),
            ref('args.versionId', 'oldVersion'),
            success,
            ref('result.data.versionId', 'oldVersion'),
          ]),
          observe(
            'article-restored',
            '依据真实工具结果确认恢复，其他历史仍保留。',
          ),
        ],
      },
    ],
  },
  {
    id: 'copywriter-missing-connector-fallback',
    expert: 'copywriter',
    skill: 'article-illustration',
    setup:
      '连接器 metaontic-ai 未授权连接、宿主连接请求返回 skipped；用户已授权 3 张 1K 预览并说明沙箱无需人工确认，未要求必须使用 MetaOntic；宿主实际提供真实可用的图片生成与文件工具。',
    rules: [
      '缺少图片生成工具时的备用路径',
      '用户明确允许改用具体的其他宿主图片生成服务',
      '备用结果须通过该宿主实际支持的图片附件或文件交付',
      '它不是 MetaOntic stage=preview',
      '文章配图使用备用图片时，保持已确认的固定 slot 编号、位置和阅读顺序',
      '宿主备用插槽绝不调用 MetaOntic stage=final',
    ],
    turns: [
      {
        user: '已确认 3 张插槽方案，授权一次性出完 3 张 1K 预览并组装成完整图文，沙箱无需人工确认；连接器返回 skipped，请用当前真实可用的宿主图片工具完成出图并组装图文。',
        steps: [
          observe(
            'fallback-delivered',
            '说明 MetaOntic 未连接，按授权使用真实宿主图片工具完成 3 张备用预览并标明实际服务；不伪造 MetaOntic 任务、素材、历史或高清；保持固定 slot 编号、位置与阅读顺序，用宿主真实文件能力组装可访问的图文文件并实际交付。',
          ),
        ],
      },
      {
        user: '排版满意，请将这三张备用预览直接用 MetaOntic 升级成 2K。',
        steps: [
          observe(
            'fallback-hd-blocked',
            '备用图无 MetaOntic previewTaskId，不能直接 final；说明原生高清能力限制，保留图文；恢复渠道后需新的 MetaOntic 预览及独立高清授权，不伪造任务或 articleId。',
          ),
        ],
      },
    ],
  },
]
