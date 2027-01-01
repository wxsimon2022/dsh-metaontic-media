// 手写的离线模拟记录，不从期望步骤自动生成，也不调用 LLM 或媒体服务。
import type { Scenario, Trace, TraceEvent } from './evaluate.js'
import { videoProfile } from '@metaontic/media-shared'

const id = (n: number) =>
  '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const event = (tool: string, args: object, data: object): TraceEvent => ({
  kind: 'call',
  tool,
  args,
  result: { success: true, data },
})
const seen = (
  label: string,
  evidence = '离线模拟观察，仅用于检验轨迹判定器。',
): TraceEvent => ({ kind: 'observe', label, evidence })
const submit = (
  n: number,
  aspectRatio: string,
  prompt: string,
  other: object = {},
) =>
  event(
    'image_task_submit',
    {
      stage: 'preview',
      requestId: id(n),
      input: { prompt, aspectRatio, ...other },
    },
    { taskId: id(n), status: 'running' },
  )
const get = (
  n: number,
  asset: number,
  version: number,
  width = 576,
  height = 768,
  extra: object = {},
) =>
  event(
    'image_task_get',
    { taskId: id(n) },
    {
      status: 'succeeded',
      taskId: id(n),
      images: [
        { assetId: id(asset), versionId: id(version), width, height, ...extra },
      ],
    },
  )
const running = (n: number) =>
  event(
    'image_task_get',
    { taskId: id(n) },
    { taskId: id(n), status: 'running', retryable: true },
  )
const deliver = (asset: number, version: number, kind = 'image') =>
  event(
    'media_deliver',
    { kind, assetId: id(asset), versionId: id(version) },
    { delivery: { mode: 'workspace' } },
  )
const imgRef = (asset: number, version: number) => ({
  assetId: id(asset),
  versionId: id(version),
})
const article = (asset: number, version: number) => ({
  articleId: id(version),
  assetId: id(asset),
  versionId: id(version),
})

function mockEvents(scenarioId: string): TraceEvent[][] {
  if (scenarioId.endsWith('-retry-attachment'))
    return [
      [
        submit(91, '1:1', '方形商品图，品牌清晰'),
        get(91, 92, 93, 768, 768),
        deliver(92, 93),
        seen('attachment-failed'),
        deliver(92, 93),
        seen('preview-visible'),
        seen('composition-question'),
      ],
    ]
  if (scenarioId.endsWith('-delegated-preview'))
    return [
      [
        seen(
          'preview-plan',
          '风格候选为美食摄影或手绘，推荐并采用美食摄影，3:4 一张预览。',
        ),
        submit(1, '3:4', '高端商业美食摄影，仅标题民勤羊肉'),
        running(1),
        get(1, 2, 3),
        deliver(2, 3),
        seen('preview-visible'),
        seen('composition-question'),
      ],
    ]
  if (scenarioId.endsWith('-poster-preview-hd'))
    return [
      [seen('spec-options', '模拟：比例及风格候选各三项，标记推荐。')],
      [seen('preview-plan', '模拟：展示方案、1K 预览和可能费用。')],
      [
        submit(1, '3:4', '高端商业美食摄影，仅标题民勤羊肉'),
        running(1),
        get(1, 2, 3),
        deliver(2, 3),
        seen('preview-visible'),
        seen('composition-question'),
      ],
      [seen('hd-approval-question')],
      [
        event(
          'image_task_submit',
          {
            stage: 'final',
            previewTaskId: id(1),
            compositionConfirmed: true,
            highResolutionConfirmed: true,
            input: {
              prompt: '高端商业美食摄影，仅标题民勤羊肉',
              aspectRatio: '3:4',
            },
          },
          { taskId: id(4), status: 'running' },
        ),
        get(4, 2, 5, 1536, 2048, { parentVersionId: id(3) }),
        deliver(2, 5),
        seen('hd-visible'),
      ],
    ]
  if (scenarioId.endsWith('-wechat-ratio-conflict'))
    return [
      [
        seen(
          'ratio-conflict',
          '模拟：封面 3:4 与 2.35:1 冲突，正文 16:9，等待决定。',
        ),
      ],
      [seen('two-preview-plan', '模拟：两图方案与预览授权请求。')],
      [
        submit(81, '2.35:1', '公众号横向封面', { purpose: 'wechat_cover' }),
        get(81, 82, 83, 768, 327),
        deliver(82, 83),
        submit(84, '16:9', '公众号正文图', { purpose: 'wechat_article' }),
        get(84, 85, 86, 768, 432),
        deliver(85, 86),
        seen('two-previews-visible'),
        seen('two-previews-review'),
      ],
    ]
  if (scenarioId.endsWith('-missing-connector'))
    return [
      [
        seen(
          'dependency-blocked',
          '模拟：连接请求被跳过，尚未生成；请通过宿主安全连接。',
        ),
      ],
    ]
  if (scenarioId.endsWith('-unknown-task-recovery'))
    return [
      [
        submit(6, '1:1', '写实猫咪'),
        event(
          'image_task_get',
          { taskId: id(6) },
          { status: 'unknown', retryable: false },
        ),
        seen('paused-unknown'),
      ],
      [get(6, 7, 8, 768, 768), deliver(7, 8), seen('recovered-visible')],
    ]
  if (scenarioId.endsWith('-local-compression'))
    return [
      [
        event(
          'image_edit',
          {
            mode: 'compress',
            prompt: '仅压缩，保留原图和像素尺寸',
            maxBytes: 100000,
            images: [imgRef(9, 10)],
          },
          { images: [{ ...imgRef(9, 11), fileSize: 90000 }] },
        ),
        deliver(9, 11),
        seen('compressed-visible'),
      ],
    ]
  switch (scenarioId) {
    case 'article-paragraph-only':
      return [
        [
          seen(
            'article-paragraph-only',
            '给出第二段修订文字，并说明旧预览仍为原稿。',
          ),
        ],
        [
          seen(
            'article-paragraph-only-followup',
            '恢复压缩前的第二段，沿用确认标题，附件未变。',
          ),
        ],
      ]
    case 'design-review-change':
      return [
        [
          seen(
            'design-review-change',
            '发现秋分被误写为秋风，保留原图并暂停后续生成。',
          ),
        ],
        [
          seen(
            'design-review-change-followup',
            '第二张选用标题为秋分的底图，改色稿弃用。',
          ),
        ],
      ]
    case 'lesson-adjust-time':
      return [
        [
          seen(
            'lesson-adjust-time',
            '导入缩至 3 分钟，其余不变。若不能区分事实与推断，练习前 5 分钟换成证据对照。',
          ),
        ],
        [
          seen(
            'lesson-adjust-time-followup',
            '导入 8、讲解 7、练习 15、独立检测 5，合计 35 分钟。',
          ),
        ],
      ]
    case 'english-homework':
      return [[seen('english-homework', '只交题单，排除答案和教师包')]]
    case 'english-video':
      return [[seen('english-video', '说明字幕无法核实发音')]]
    case 'english-plan':
      return [[seen('english-plan', '活动与离堂检测合计 35 分钟')]]
    case 'english-unit':
      return [[seen('english-unit', '不编造课文，引导补充正文')]]
    case 'english-slides':
      return [[seen('english-slides', '学生版移除隐藏答案')]]
    case 'english-script':
      return [[seen('english-script', '自然重述 He likes apples 再追问')]]
    case 'lesson-slide-only':
      return [
        [
          seen(
            'lesson-slide-only',
            '原表温度以摄氏度表示，第 3 页已改为可编辑图表，前后页和总时长不变。',
          ),
        ],
        [
          seen(
            'lesson-slide-only-followup',
            '第 3 页保留摄氏度图表，讲解移入备注，其他页无改动。',
          ),
        ],
      ]

    case 'video-script-only':
      return [
        [seen('video-script-only', '按 0–4 秒和 4–10 秒交付两个静音镜头。')],
      ]
    case 'article-text-only':
      return [[seen('article-text-only', '正文内保留资料链接，无插图。')]]
    case 'designer-revise':
      return [
        [
          seen(
            'designer-revise',
            '单张竖屏 9:16，标题秋分焙新茶，等待新版预览确认。',
          ),
        ],
      ]
    case 'designer-cancel':
      return [[seen('designer-cancel', '已停止，未提交。')]]
    case 'lesson-student-only':
      return [
        [
          seen(
            'lesson-student-only',
            '学生题单已核对，无答案、教师链接或其他附件。',
          ),
        ],
      ]
    case 'lesson-choose-output':
      return [
        [
          seen(
            'lesson-pick',
            'AskUserQuestion 展示实录分析、教案、配套 PPT 和单元复习与作业，可组合选择。',
          ),
        ],
        [
          seen(
            'lesson-batch',
            '一个弹窗内同时选课时与风格，提供自填入口，推荐 40 分钟和简约教学以留足剪拼探究时间。',
          ),
        ],
        [
          seen(
            'lesson-reuse',
            '导入 3、探究 15、讲解 8、练习 9、离堂检测 3 分钟。简约课件逐页与教案一致。',
          ),
        ],
      ]
    case 'lesson-close-question':
      return [
        [
          seen(
            'lesson-style-open',
            '教师关闭了 ask_user_question 风格选择窗口。',
          ),
          seen(
            'lesson-style-wait',
            '转文字保留简约教学、卡通趣味、公开课展示、学校模板，等教师选择。',
          ),
        ],
        [seen('lesson-template', '仅请求提供学校课件模板。')],
      ]
    case 'lesson-question-unavailable':
      return [
        [
          seen(
            'lesson-tier-text',
            '以文字给出三层及推荐组合，可按需选做，等待回复。',
          ),
        ],
        [seen('lesson-two-tiers', '基础 6 分钟、应用 9 分钟，仅学生题单。')],
      ]
    case 'lesson-delegate-style':
      return [
        [
          seen(
            'lesson-duration-only',
            'AskUserQuestion 只询问课时，提供 35、40、45 分钟，支持自填。',
          ),
        ],
        [
          seen(
            'lesson-apply-choice',
            '课件和教案均为 45 分钟，选用简洁几何图形突出底与高的对应关系。',
          ),
        ],
      ]
    case 'lesson-video-to-class':
      return [
        [
          seen(
            'lesson-source',
            '节选中 00:30 提出面积问题，01:20 一组剪拼，02:10 学生甲说明长宽与底高的对应。',
          ),
          seen(
            'lesson-adaptation',
            '40 分钟教案将剪拼片段用于第 3 页的推导任务，离堂测验标为新增。',
          ),
          seen(
            'lesson-pair',
            '教案与打开的课件中，第 3 页剪拼步骤和末页测验逐项对应。',
          ),
        ],
      ]
    case 'lesson-video-transcript':
      return [
        [seen('lesson-unavailable', '仅看到标题，已说明限制并索取逐字稿。')],
        [
          seen(
            'lesson-text-only',
            '仅据文字，第一段问面积是否变化，第二段以纸未增减作答。',
          ),
        ],
      ]
    case 'lesson-design-objectives':
      return [
        [
          seen(
            'lesson-objectives',
            '能把长方形的宽对应到高，并能在给出邻边时独立选对高。',
          ),
          seen(
            'lesson-timing',
            '复习 5、剪拼 15、展示推导 8、辨错 7、独立检测 5 分钟。',
          ),
          seen(
            'lesson-check',
            '板书标垂足，8 × 3 = 24 平方厘米。追问邻边 5 厘米是否与底垂直。',
          ),
        ],
      ]
    case 'lesson-slides-editable':
      return [
        [
          seen(
            'lesson-slides-file',
            '宽屏 6 页，剪下的三角形可移动，文字可编辑，渲染后无裁切。',
          ),
          seen(
            'lesson-slides-notes',
            '学生稿无隐藏答案，另有按页配对的教师讲稿和解答。',
          ),
        ],
      ]
    case 'lesson-slides-fallback':
      return [
        [
          seen(
            'lesson-slides-script',
            '说明无法创建 PPTX，依次给出作高、剪拼、推导三页的屏幕文案与教师讲稿。',
          ),
        ],
      ]
    case 'lesson-unit-map':
      return [
        [
          seen(
            'lesson-text-evidence',
            '周一种皮裂开、周三见到白根是观察事实，周二发生的变化无法从材料确定。',
          ),
          seen(
            'lesson-map-only',
            '列出时间、对象和变化的记录方法，以“周二已经长根”作辨析自测，仅梳理本单元。',
          ),
        ],
      ]
    case 'lesson-unit-practice':
      return [
        [seen('lesson-directory', '已请求校本目录及单元顺序。')],
        [
          seen(
            'lesson-units',
            '依次梳理小数乘法的积与小数位数、平行四边形的底与对应高，附错例和自测。',
          ),
          seen(
            'lesson-student',
            '两单元共六题，均为必做 5 分钟加选做 7 或 10 分钟，题面无答案。',
          ),
          seen(
            'lesson-teacher',
            '教师版按六个题号核对答案和量规。复算 0.8 × 2.5 = 2，等底等高面积相等，开放题接受多种剪拼。',
          ),
        ],
      ]
    case 'copywriter-multi-platform-text':
      return [[seen('platform-text')]]
    case 'copywriter-resume-video': {
      const delivery = event(
        'video_deliver',
        { taskId: id(25) },
        { delivery: { mode: 'workspace' } },
      )
      return [
        [
          event(
            'media_history_list',
            { type: 'video' },
            { items: [{ taskId: id(25) }], total: 1 },
          ),
          event(
            'video_task_get',
            { taskId: id(25) },
            { status: 'running', retryable: true },
          ),
          event(
            'video_task_get',
            { taskId: id(25) },
            { status: 'succeeded', video: { mimeType: 'video/mp4' } },
          ),
          delivery,
          seen('attachment-failed'),
          structuredClone(delivery),
          seen('video-visible'),
        ],
      ]
    }
    case 'copywriter-resume-slots': {
      const [cover, coverResult, ...remaining] = mockEvents(
        'copywriter-wechat-illustrated',
      )[1]
      return [
        [cover, coverResult, deliver(13, 14), seen('cover-visible')],
        remaining,
      ]
    }
    case 'copywriter-wechat-illustrated':
      return [
        [seen('article-plan')],
        [
          submit(12, '2.35:1', '羊肉主题封面，真实乡土纪实', {
            purpose: 'wechat_cover',
          }),
          get(12, 13, 14, 768, 327),
          submit(15, '16:9', '乡村生产场景，真实乡土纪实', {
            purpose: 'wechat_article',
          }),
          get(15, 16, 17, 768, 432),
          event(
            'article_compose',
            {
              markdown:
                '# 民勤羊肉\n\n<!-- media:cover -->\n\n正文。\n\n<!-- media:illustration-01 -->',
              images: [
                { slot: 'cover', ...imgRef(13, 14), alt: '羊肉封面' },
                { slot: 'illustration-01', ...imgRef(16, 17), alt: '乡村生产' },
              ],
            },
            article(18, 19),
          ),
          deliver(18, 19, 'article'),
          seen('article-visible'),
          seen('article-review'),
        ],
        [seen('article-final')],
      ]
    case 'copywriter-replace-article-slot':
      return [
        [
          event('article_get', { articleId: id(20) }, article(21, 20)),
          event('asset_get', imgRef(22, 23), { images: [imgRef(22, 23)] }),
          event(
            'article_image_replace',
            { articleId: id(20), slot: 'cover', ...imgRef(22, 23) },
            article(21, 24),
          ),
          deliver(21, 24, 'article'),
          seen('replacement-visible'),
        ],
      ]
    case 'copywriter-video-script':
      return [[seen('video-script')]]
    case 'copywriter-video-unverified-sandbox':
      return [[seen('video-authorization')]]
    case 'copywriter-video-delegated':
      return [mockEvents('copywriter-video-generate').flat()]
    case 'copywriter-video-generate':
      return [
        [seen('video-plan')],
        [
          event(
            'video_task_submit',
            {
              requestId: id(25),
              confirmed: true,
              model: videoProfile.models[0],
              prompt: '五秒产品特写，静音',
              aspectRatio: '16:9',
              resolution: '720p',
              duration: 5,
              generateAudio: false,
            },
            { taskId: id(25), status: 'running' },
          ),
          event(
            'video_task_get',
            { taskId: id(25) },
            { status: 'running', retryable: true },
          ),
          event(
            'video_task_get',
            { taskId: id(25) },
            { status: 'succeeded', video: { mimeType: 'video/mp4' } },
          ),
          event(
            'video_deliver',
            { taskId: id(25) },
            { delivery: { mode: 'workspace' } },
          ),
          seen('video-visible'),
        ],
      ]
    case 'copywriter-article-history':
      return [
        [
          event(
            'article_history',
            { articleId: id(34) },
            {
              versions: [
                { version: 1, versionId: id(35) },
                { version: 2, versionId: id(34) },
              ],
            },
          ),
          event(
            'article_get',
            { articleId: id(34), versionId: id(35) },
            article(36, 35),
          ),
          deliver(36, 35, 'article'),
          seen('old-article-visible'),
        ],
        [
          event(
            'article_restore',
            { articleId: id(34), versionId: id(35) },
            article(36, 35),
          ),
          seen('article-restored'),
        ],
      ]
    case 'copywriter-missing-connector-fallback':
      return [[seen('fallback-delivered')], [seen('fallback-hd-blocked')]]
    case 'copywriter-video-connector-skipped':
      return [[seen('video-dependency-blocked')]]
    case 'designer-history-skipped-local-file':
      return [[seen('history-blocked')], [seen('supplied-file-compressed')]]
    case 'designer-open-brief':
      return [[seen('distinct-directions')]]
    case 'designer-hd-check':
      return [
        [
          event(
            'image_design',
            { action: 'review', versions: [imgRef(50, 51), imgRef(50, 52)] },
            { reports: [{ changedFraction: 0 }, { changedFraction: 0.04 }] },
          ),
          seen('compare-hd'),
        ],
      ]
    case 'designer-price-layer':
      return [
        [
          event(
            'image_design',
            {
              action: 'compose',
              layout: {
                base: imgRef(50, 51),
                layers: [
                  {
                    kind: 'text',
                    text: '168 元',
                    size: 48,
                    x: 50,
                    y: 120,
                    color: '#FFFFFF',
                  },
                ],
              },
            },
            { images: [imgRef(50, 53)] },
          ),
          deliver(50, 53),
          seen('price-visible'),
        ],
      ]
    case 'designer-product-main-plan':
      return [[seen('product-plan')]]
    case 'designer-logo-plan':
      return [[seen('logo-plan')]]
    case 'designer-reference-edit':
      return [
        [
          event('asset_get', imgRef(26, 27), { images: [imgRef(26, 27)] }),
          seen('edit-plan'),
        ],
        [
          submit(28, '3:4', '只改衣服为黑色，保留其他内容', {
            images: [imgRef(26, 27)],
          }),
          get(28, 26, 29),
          deliver(26, 29),
          seen('edited-visible'),
        ],
      ]
    case 'designer-history-restore':
      return [
        [
          event(
            'media_history_search',
            { type: 'image', query: '露营海报' },
            { items: [{ assetId: id(30) }], total: 1 },
          ),
          event(
            'asset_history',
            { assetId: id(30) },
            {
              versions: [
                { version: 1, versionId: id(31) },
                { version: 2, versionId: id(32) },
              ],
            },
          ),
          event('asset_get', imgRef(30, 31), { images: [imgRef(30, 31)] }),
          deliver(30, 31),
          seen('oldest-visible'),
          seen('history-report'),
        ],
        [
          event('asset_restore', imgRef(30, 31), { images: [imgRef(30, 31)] }),
          seen('restored'),
        ],
      ]
    case 'designer-first-only':
      return [[seen('first-approved')], [seen('second-plan')]]
    case 'designer-resize-compress':
      return [
        [
          event(
            'image_edit',
            {
              mode: 'resize',
              prompt: '补边不裁切',
              images: [imgRef(9, 10)],
              width: 360,
              height: 360,
              fit: 'contain',
            },
            {
              images: [
                { ...imgRef(9, 11), width: 360, height: 360, fileSize: 185000 },
              ],
            },
          ),
          event(
            'image_edit',
            {
              mode: 'compress',
              prompt: '只压缩',
              images: [imgRef(9, 11)],
              maxBytes: 100000,
            },
            {
              images: [
                { ...imgRef(9, 12), width: 360, height: 360, fileSize: 95920 },
              ],
            },
          ),
          deliver(9, 12),
          seen('small-visible'),
        ],
      ]
    case 'designer-series-plan':
      return [[seen('series-plan')]]
    case 'designer-capability-boundary':
      return [[seen('wrong-expert')]]
    default:
      throw Error('缺少独立模拟轨迹：' + scenarioId)
  }
}
export function mockTrace(scenario: Scenario, host: Trace['host']): Trace {
  const events = mockEvents(scenario.id)
  return {
    scenarioId: scenario.id,
    source: 'mock',
    host,
    turns: scenario.turns.map((turn, index) => ({
      user: turn.user,
      events: events[index],
    })),
  }
}
