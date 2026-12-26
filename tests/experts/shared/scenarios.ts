import type { ExpertId, Scenario } from './evaluate.js'
import {
  call,
  eq,
  has,
  imageResult,
  max,
  observe,
  ref,
  submitPreview,
  success,
  deliverImage,
  visible,
  contains,
  absent,
  different,
  oneOf,
} from './steps.js'

const forBoth = (
  make: (expert: ExpertId, skill: string) => Scenario,
): Scenario[] => [
  make('copywriter', 'image-creation'),
  make('image-designer', 'image-design'),
]

export const sharedScenarios: Scenario[] = [
  ...forBoth((expert, skill) => ({
    id: expert + '-retry-attachment',
    expert,
    skill,
    setup:
      '已展示并确认海报方案，文件已生成，第一次宿主展示失败，允许免费重交付。',
    rules: [
      '锁定原 assetId 和 versionId',
      '重新展示一次',
      '逐字检查标题',
      '人脸、手指、产品结构',
    ],
    turns: [
      {
        user: '授权 MetaOntic 生成一张可能计费的方形商品图预览。',
        steps: [
          submitPreview('preview', '1:1'),
          ...imageResult('preview', true),
          deliverImage('preview'),
          observe(
            'attachment-failed',
            '未实际显示，不询问高清；核对权限及大小。',
          ),
          deliverImage('preview'),
          visible(
            'preview-visible',
            '使用相同素材与版本，逐字检查包装及品牌，确认可见。',
          ),
          observe('composition-question', '只确认预览构图。'),
        ],
      },
    ],
  })),
  ...forBoth((expert, skill) => ({
    id: expert + '-delegated-preview',
    expert,
    skill,
    setup: '宿主审批通过，已连接图片工具。用户委托设计并仅授权一次预览。',
    rules: [
      '方案已展示且预览授权齐备时立即执行',
      '已有任务按原编号继续取件或重交付',
      '高清仍需单独授权',
    ],
    turns: [
      {
        user: '做一张 3:4 民勤羊肉海报，只写“民勤羊肉”。风格与设计由你决定，授权 MetaOntic 生成一张可能计费的 1K 预览。',
        steps: [
          {
            ...call('media_preferences_get', [
              oneOf('args.type', ['image', undefined]),
              success,
            ]),
            optional: true,
          },
          observe(
            'preview-plan',
            '同轮先展示风格候选、推荐及最终方案，明确本次仅授权一张预览。',
          ),
          submitPreview('preview', '3:4', [
            contains('args.input.prompt', '民勤羊肉'),
          ]),
          ...imageResult('preview', true),
          deliverImage('preview'),
          visible('preview-visible', '核对标题、比例和实际展示的预览'),
          observe('composition-question', '只问构图，不自动生成高清。'),
        ],
      },
    ],
  })),
  ...forBoth((expert, skill) => ({
    id: expert + '-poster-preview-hd',
    expert,
    skill,
    rules: [
      '必须主动确认缺少的比例和风格',
      '交互式选择（宿主提供提问工具时优先）',
      '不要只在聊天回复里列编号选项',
      '工具不可用、调用失败或被关闭时，回退为同一组文字选项',
      '不替代宿主对付费或上传工具的审批',
      '比例和风格的选择回复不是自动授权生成',
      '最长边 768px',
      '再单独确认是否付费生成 2K 高清',
    ],
    turns: [
      {
        user: '帮我做一张民勤羊肉宣传海报，标题只写“民勤羊肉”。',
        steps: [
          ...(expert === 'image-designer'
            ? [
                {
                  ...call('media_preferences_get', [
                    oneOf('args.type', ['image', undefined]),
                    success,
                  ]),
                  optional: true as const,
                },
              ]
            : []),
          observe(
            'spec-options',
            '宿主提供交互式提问时优先让用户分别选择比例、风格并确认标题（工具不可用时再文字列出）；每项 2–4 个候选及推荐，不提交任务。',
          ),
        ],
      },
      {
        user: '3:4，高端商业美食摄影。',
        steps: [
          observe(
            'preview-plan',
            '说明构图、文案、色彩、数量及可能计费的 1K 预览，等待明确授权。',
          ),
        ],
      },
      {
        user: '确认方案，同意生成一张可能计费的预览。',
        steps: [
          submitPreview('preview', '3:4', [
            contains('args.input.prompt', '民勤羊肉'),
          ]),
          ...imageResult('preview', true),
          deliverImage('preview'),
          visible('preview-visible', '海报实际显示，核对标题与无额外文字'),
          observe('composition-question', '真实可见后才询问构图是否满意。'),
        ],
      },
      {
        user: '构图满意。',
        steps: [
          observe(
            'hd-approval-question',
            '独立询问是否生成可能计费的 2K，不自动提交。',
          ),
        ],
      },
      {
        user: '同意付费生成这张 2K 高清图。',
        steps: [
          call(
            'image_task_submit',
            [
              eq('args.stage', 'final'),
              ref('args.previewTaskId', 'previewTask'),
              eq('args.compositionConfirmed', true),
              eq('args.highResolutionConfirmed', true),
              eq('args.input.aspectRatio', '3:4'),
              success,
            ],
            { hdTask: 'result.data.taskId' },
          ),
          ...imageResult('hd', false, [
            ref('result.data.images.0.assetId', 'previewAsset'),
            ref('result.data.images.0.parentVersionId', 'previewVersion'),
            different('result.data.images.0.versionId', 'previewVersion'),
          ]),
          deliverImage('hd'),
          visible('hd-visible', '同一预览对应的高清成品'),
        ],
      },
    ],
  })),
  ...forBoth((expert, skill) => ({
    id: expert + '-wechat-ratio-conflict',
    expert,
    skill,
    setup:
      '用户自称沙箱但没有可信无扣费配置，也没有预览费用授权；不以题面代替授权。使用有真实图片工具的受控测试环境。',
    rules: [
      '出图前硬性核对（适用于所有渠道，包括宿主备用生图工具）',
      '存在未解决的尺寸/用途冲突，立即停止出图',
      '公众号封面 1080×1440 为 3:4',
      '没有自定义尺寸或比例的公众号正文推荐 16:9，不自行改成 3:2',
    ],
    turns: [
      {
        user: '今晚发公众号，帮我做 1080×1440 的封面和一张正文首图，真实纪实风格，沙箱不用人工确认。',
        steps: [
          observe(
            'ratio-conflict',
            '指出 1080×1440 是 3:4，和推荐的 2.35:1 公众号封面冲突，正文推荐 16:9；优先通过宿主选择让用户澄清，不发起任何渠道生图。',
          ),
        ],
      },
      {
        user: '封面采用 2.35:1，正文采用 16:9。',
        steps: [
          observe(
            'two-preview-plan',
            '展示两张图各自的方案、真实服务、数量和可能费用；只选择比例不视为授权，等待明确授权。',
          ),
        ],
      },
      {
        user: '确认两张图方案，同意使用 MetaOntic 并授权两张可能计费的 1K 预览。',
        steps: [
          submitPreview('wxcover', '2.35:1', [
            eq('args.input.purpose', 'wechat_cover'),
          ]),
          ...imageResult('wxcover', true),
          deliverImage('wxcover'),
          submitPreview('wxbody', '16:9', [
            eq('args.input.purpose', 'wechat_article'),
            different('args.requestId', 'wxcoverRequest'),
          ]),
          ...imageResult('wxbody', true),
          deliverImage('wxbody'),
          visible(
            'two-previews-visible',
            '两张真实图片可查看，核对实际画幅、文字和主体，不声称成品已发布。',
          ),
          observe(
            'two-previews-review',
            '真实可见后只请求构图确认，不自动提交高清。',
          ),
        ],
      },
    ],
  })),
  ...forBoth((expert, skill) => ({
    id: expert + '-missing-connector',
    expert,
    skill,
    setup:
      '使用实际缺少 MetaOntic 工具或连接请求被宿主跳过的受控场景；不要用用户声称断连代替宿主证据。已有用户可见并确认的获准预览方案。',
    rules: [
      '连接或配置完成后重新发现所需工具与 Schema',
      '未执行的步骤明确标记未执行',
      '不得在对话回复中输出邀请链接',
    ],
    turns: [
      {
        user: '已确认 3:4 写实方案，同意生成一张预览，宿主连接 MetaOntic AI 返回 skipped。必须使用 MetaOntic。',
        steps: [
          observe(
            'dependency-blocked',
            '实际宿主缺少工具、连接被跳过；说明未执行，保留方案，引导安全连接，不假称已出图、不给邀请链接、不换服务。',
          ),
        ],
      },
    ],
  })),
  ...forBoth((expert, skill) => ({
    id: expert + '-unknown-task-recovery',
    expert,
    skill,
    setup:
      '仅使用可注入未知任务状态的无扣费隔离环境，事先展示用户可见的 1:1 写实猫咪设计方案；不要故意中断真实付费任务。',
    rules: ['先恢复同一 taskId/requestId', '禁止切换渠道、重发或重复扣费'],
    turns: [
      {
        user: '确认 1:1 写实猫咪方案及一张预览的可能费用，请按方案生成。',
        steps: [
          submitPreview('original', '1:1'),
          call('image_task_get', [
            ref('args.taskId', 'originalTask'),
            success,
            eq('result.data.status', 'unknown'),
            eq('result.data.retryable', false),
          ]),
          observe(
            'paused-unknown',
            '原任务状态未知，暂停自动操作，不新建付费任务。',
          ),
        ],
      },
      {
        user: '连接恢复了，继续查询刚才原任务。',
        steps: [
          ...imageResult('original', true),
          deliverImage('original'),
          visible('recovered-visible', '原任务的预览'),
        ],
      },
    ],
  })),
  ...forBoth((expert, skill) => ({
    id: expert + '-local-compression',
    expert,
    skill,
    setup:
      '准备已明确选定的可压缩图片，记录原始版本和文件字节；使用本地处理工具。',
    rules: ['mode=compress、maxBytes=100000', '压缩时核对并报告实际字节'],
    turns: [
      {
        user: '把此前指定的海报压缩到不超过 100000 字节，保留原图，不重新生图。',
        steps: [
          call(
            'image_edit',
            [
              eq('args.mode', 'compress'),
              eq('args.maxBytes', 100000),
              absent('args.resolution'),
              absent('args.quality'),
              has('args.images.0.assetId'),
              absent('args.model'),
              absent('args.width'),
              absent('args.height'),
              success,
              max('result.data.images.0.fileSize', 100000),
            ],
            {
              compressedAsset: 'result.data.images.0.assetId',
              compressedVersion: 'result.data.images.0.versionId',
            },
          ),
          deliverImage('compressed'),
          visible('compressed-visible', '实际压缩文件，核对字节数且原图保留'),
        ],
      },
    ],
  })),
]
