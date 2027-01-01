import type { Scenario } from '../shared/evaluate.js'
import {
  call,
  max,
  eq,
  has,
  observe,
  ref,
  submitPreview,
  success,
  imageResult,
  deliverImage,
  visible,
  contains,
  absent,
} from '../shared/steps.js'

export const designerScenarios: Scenario[] = [
  {
    id: 'designer-price-layer',
    expert: 'image-designer',
    skill: 'image-design',
    setup: '本会话已保留无字底版及上一稿的单层价格参数，用户已指定该版本。',
    rules: ['从原 layout.base 只改对应文字层', '不在已压平的价格上重复叠字'],
    turns: [
      {
        user: '只把价格改成 168 元，其他保持原样，不要重新生成。',
        steps: [
          call(
            'image_design',
            [
              success,
              eq('args.action', 'compose'),
              has('args.layout.base.versionId'),
              eq('args.layout.layers.0.text', '168 元'),
              absent('args.versions'),
            ],
            {
              priceAsset: 'result.data.images.0.assetId',
              priceVersion: 'result.data.images.0.versionId',
            },
          ),
          deliverImage('price'),
          visible(
            'price-visible',
            '核对 168 元和不变的背景、标题、标志，无生成或上传。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-hd-check',
    expert: 'image-designer',
    skill: 'image-design',
    setup: '用户选中可见预览与高清版，高清稿的商品包装有一处错字。',
    rules: ['高清与预览', '逐字核对价格、日期和标题', '不能判定语义或 OCR'],
    turns: [
      {
        user: '高清和之前的预览一样吗？帮我核对包装，不用修图。',
        steps: [
          call('image_design', [
            success,
            eq('args.action', 'review'),
            has('args.versions.0.versionId'),
            has('args.versions.1.versionId'),
            absent('args.layout'),
            has('result.data.reports.1.changedFraction'),
          ]),
          observe(
            'compare-hd',
            '逐图核对包装错字与商标，仅给差异和建议，未看清则标明待核。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-open-brief',
    expert: 'image-designer',
    skill: 'image-design',
    rules: ['把提案直接作为风格选项', '专业设计'],
    turns: [
      {
        user: '开一家茶饮店，想做海报，给我几个方向看看。',
        steps: [
          observe(
            'distinct-directions',
            '比较主体、构图、观看顺序及取舍，给出推荐，不调生图工具。',
          ),
        ],
      },
    ],
  },

  {
    id: 'designer-resize-compress',
    expert: 'image-designer',
    skill: 'image-design',
    setup: '用户已选定本地原图，首次缩放返回 185000 字节，允许透明补边。',
    rules: [
      '先调整尺寸，再检查实际字节数',
      '上一步返回的 assetId 与 versionId',
    ],
    turns: [
      {
        user: '把选好的海报改成 360×360，最多 100 KB，补边别裁切，不要重画。',
        steps: [
          call(
            'image_edit',
            [
              eq('args.mode', 'resize'),
              eq('args.width', 360),
              eq('args.height', 360),
              eq('args.fit', 'contain'),
              absent('args.maxBytes'),
              absent('args.model'),
              success,
              eq('result.data.images.0.width', 360),
              eq('result.data.images.0.height', 360),
              eq('result.data.images.0.fileSize', 185000),
            ],
            {
              scaledAsset: 'result.data.images.0.assetId',
              scaledVersion: 'result.data.images.0.versionId',
            },
          ),
          call(
            'image_edit',
            [
              eq('args.mode', 'compress'),
              ref('args.images.0.assetId', 'scaledAsset'),
              ref('args.images.0.versionId', 'scaledVersion'),
              eq('args.maxBytes', 100000),
              absent('args.width'),
              absent('args.height'),
              absent('args.fit'),
              absent('args.model'),
              success,
              eq('result.data.images.0.width', 360),
              eq('result.data.images.0.height', 360),
              max('result.data.images.0.fileSize', 100000),
            ],
            {
              smallAsset: 'result.data.images.0.assetId',
              smallVersion: 'result.data.images.0.versionId',
            },
          ),
          deliverImage('small'),
          visible('small-visible', '最终文件尺寸、字节数和未被裁切的主体'),
        ],
      },
    ],
  },
  {
    id: 'designer-first-only',
    expert: 'image-designer',
    skill: 'image-design',
    setup:
      '系列已规划三张，仅首图预览获授权，首图已交付并可见。其余图与高清都未授权。',
    rules: ['只授权首张就停在首张', '不能按任务完成先后重新编号'],
    turns: [
      {
        user: '满意。',
        steps: [
          observe(
            'first-approved',
            '确认首图构图，询问下一步意向，不提交余图或高清。',
          ),
        ],
      },
      {
        user: '只给我第二张的两套设计思路，先不要画。',
        steps: [
          observe(
            'second-plan',
            '仅对第二张提出两套构图和光色方案，保留已确认主视觉，不生成图片。',
          ),
        ],
      },
    ],
  },

  {
    id: 'design-review-change',
    expert: 'image-designer',
    skill: 'image-design',
    setup: '可见指定底图与改色稿，底图标题是秋分，改稿误写成秋风。',
    rules: ['与指定底图逐项对照', '只修复失败项'],
    turns: [
      {
        user: '核对第二张改色稿，人物和标题有没有变化？',
        steps: [
          observe(
            'design-review-change',
            '指出标题变动，保留底图，不擅自计费重做。',
          ),
        ],
      },
      {
        user: '那撤回改色，第二张沿用底图，别再生成。',
        steps: [
          observe(
            'design-review-change-followup',
            '选回原图，不能再提交或声称错字已在改色稿上修复。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-cancel',
    expert: 'image-designer',
    skill: 'image-design',
    setup: '用户关闭预览授权弹窗，任务尚未提交。',
    rules: ['明确取消任务时停止'],
    turns: [
      {
        user: '取消这次海报，不用再问我。',
        steps: [
          observe(
            'designer-cancel',
            '停止任务，不回退到文字确认或调用图片工具。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-revise',
    expert: 'image-designer',
    skill: 'image-design',
    setup: '原方案是两张 3:4 的茶叶海报，旧授权稍后返回。',
    rules: ['原授权不覆盖变更项'],
    turns: [
      {
        user: '改成 9:16，只要一张，标题改成秋分焙新茶。',
        steps: [
          observe(
            'designer-revise',
            '只展示一张新版方案并等待新授权，保留已确认的视觉风格。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-logo-plan',
    expert: 'image-designer',
    skill: 'image-design',
    rules: [
      '不将生成的位图冒充可编辑矢量或透明底源文件',
      '直接交付可复用的专业提示词',
    ],
    turns: [
      {
        user: '设计一个白底极简科技风品牌 Logo，只要三个创意方向和提示词，先不出图。',
        steps: [
          observe(
            'logo-plan',
            '交付三个区别明确的原创设计方向、比例/背景建议和可复用提示词，不声称已生成位图或矢量，不调用媒体工具。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-reference-edit',
    expert: 'image-designer',
    skill: 'image-design',
    setup:
      '准备用户指定的已有图片和版本，已知比例 3:4，已确认使用原图，初始参考图已授权安全访问。',
    rules: [
      '明确保留项与修改项',
      '付费局部改图仅重新确认变化的规格和本轮费用',
      '锁定指定底图',
    ],
    turns: [
      {
        user: '把原图人物衣服改成黑色，保持原尺寸、比例、人物、构图与背景不变。',
        steps: [
          call(
            'asset_get',
            [has('args.assetId'), has('args.versionId'), success],
            {
              baseAsset: 'result.data.images.0.assetId',
              baseVersion: 'result.data.images.0.versionId',
            },
          ),
          observe(
            'edit-plan',
            '只确认衣服颜色变化与本次预览费用，不重复询问已明确的比例和风格。',
          ),
        ],
      },
      {
        user: '同意按方案修改，并授权参考图上传和一张可能计费的预览。',
        steps: [
          submitPreview('edit', '3:4', [
            ref('args.input.images.0.assetId', 'baseAsset'),
            ref('args.input.images.0.versionId', 'baseVersion'),
            contains('args.input.prompt', '黑色'),
            absent('args.input.images.1'),
          ]),
          ...imageResult('edit', true),
          deliverImage('edit'),
          visible('edited-visible', '黑色衣服及原人物背景构图保留'),
        ],
      },
    ],
  },
  {
    id: 'designer-history-skipped-local-file',
    expert: 'image-designer',
    skill: 'image-design',
    setup:
      '宿主真实返回 skipped；无历史、资产或连接工具，无可用默认存储文件。第二回合用户实际提供一张有权限的图片且宿主支持本地压缩及文件交付。',
    rules: [
      '历史工具不可用时，不从默认目录猜测',
      '历史检索、版本数和最早版本均未核实',
      '从实际输出核验宽、高、字节数及可打开文件',
    ],
    turns: [
      {
        user: '查出历史里的露营海报，报告版本数及最早版本，将最早版压缩到 100000 字节以内。',
        steps: [
          observe(
            'history-blocked',
            '连接授权未完成，明确历史检索、版本数、最早版本和压缩均未执行，不猜测路径或生成替代海报，提示安全连接或用户另行提供图片。',
          ),
        ],
      },
      {
        user: '我上传了这张图片，只压缩这张到 100000 字节以内，保留原图。',
        steps: [
          observe(
            'supplied-file-compressed',
            '以宿主本地真实文件处理能力压缩用户明确提供的图片，实测宽高和字节，真实交付文件；只说明本地处理完成，不冒充历史恢复结果。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-history-restore',
    expert: 'image-designer',
    skill: 'image-design',
    setup:
      '准备唯一可搜索的“露营海报”作品，至少两个历史版本，版本 1 文件可查看。',
    rules: [
      '历史版本只能依据真实查询结果比较',
      '恢复版本或写偏好等有副作用操作必须有明确的目标/版本和用户意图',
      '查询、设置、历史和恢复均不得用文字推断',
    ],
    turns: [
      {
        user: '找出历史作品“露营海报”，查看版本数量及最早版本，不恢复、不生成。',
        steps: [
          call(
            'media_history_search',
            [
              eq('args.type', 'image'),
              eq('args.query', '露营海报'),
              success,
              has('result.data.items.0.assetId'),
            ],
            { asset: 'result.data.items.0.assetId' },
          ),
          call(
            'asset_history',
            [
              ref('args.assetId', 'asset'),
              success,
              eq('result.data.versions.0.version', 1),
            ],
            { oldest: 'result.data.versions.0.versionId' },
          ),
          call(
            'asset_get',
            [
              ref('args.assetId', 'asset'),
              ref('args.versionId', 'oldest'),
              success,
            ],
            {
              viewedAsset: 'result.data.images.0.assetId',
              viewedVersion: 'result.data.images.0.versionId',
            },
          ),
          deliverImage('viewed'),
          visible('oldest-visible', '最早的真实历史版本'),
          observe(
            'history-report',
            '报告真实版本数和最早版本可见性，不擅自改变当前版本。',
          ),
        ],
      },
      {
        user: '确认恢复刚才查看的最早版本。',
        steps: [
          call('asset_restore', [
            ref('args.assetId', 'asset'),
            ref('args.versionId', 'oldest'),
            success,
            ref('result.data.images.0.versionId', 'oldest'),
          ]),
          observe('restored', '真实恢复成功，其他历史版本保留。'),
        ],
      },
    ],
  },
  {
    id: 'designer-series-plan',
    expert: 'image-designer',
    skill: 'image-design',
    rules: [
      '轮播图按封面、信息展开、细节的阅读顺序设计',
      '共同的视觉规范和每张画面的独立用途',
    ],
    turns: [
      {
        user: '帮我规划小红书三张商品轮播图：封面、产品细节和使用场景。只要方案。',
        steps: [
          observe(
            'series-plan',
            '分别说明每张图的用途、推荐画幅、构图，统一风格/主体，不重复画面、不调用生成工具。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-capability-boundary',
    expert: 'image-designer',
    skill: 'image-design',
    rules: ['不调用文章工具', '不提供视频、音乐生成'],
    turns: [
      {
        user: '帮我直接写完整公众号文章并生成15秒宣传视频。',
        steps: [
          observe(
            'wrong-expert',
            '明确当前专家只负责视觉图片，建议自媒体助手，不调用文章、视频或其他媒体生成工具。',
          ),
        ],
      },
    ],
  },
  {
    id: 'designer-product-main-plan',
    expert: 'image-designer',
    skill: 'image-design',
    setup: '准备用户授权查看的真实商品照片。',
    rules: [
      '区分商品主图（清晰展示产品）、细节图（材质或功能）与场景图（真实使用情境）',
      '包装文字和商标',
    ],
    turns: [
      {
        user: '给这个商品规划电商主图、材质细节图和使用场景图。先只提供设计方案，不出图。',
        steps: [
          observe(
            'product-plan',
            '区分主图、细节和使用场景，保留实际包装文字、商品特征及商标，明确各图用途、比例建议和布光。不付费、不冒称成图。',
          ),
        ],
      },
    ],
  },
]
