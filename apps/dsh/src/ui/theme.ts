// 与 MetaOntic Video 共用 DSH 主题变量，独立类名前缀避免同时安装时覆盖。
const TOKENS = {
  text: 'var(--dsw-alias-label-primary, #18181b)',
  muted: 'var(--dsw-alias-label-caption, #71717a)',
  border: 'var(--dsw-alias-border-l2, #e5e5e8)',
  cardFill: 'var(--dsw-alias-settings-card-fill, transparent)',
  controlFill: 'var(--dsw-specific-input-major, transparent)',
  primaryFill: 'var(--dsw-alias-button-primary-fill, #18181b)',
  accent: 'var(--dsw-alias-link, #2563eb)',
  error: 'var(--dsw-alias-state-error-primary, #d9534f)',
  success: 'var(--dsw-alias-state-success-primary, #2e9e5b)',
}

// 仅当宿主提供原生标题时收起操作栏的重复图标，不依赖宿主编译出的类名。
declare const __MEDIA_ICON__: string
const detail = '[data-plugin-detail="dsh-metaontic-media"]'
const heading = 'div > div:first-child > h3:first-child'
export const settingsCss = `
      ${detail} > [data-window-drag]:has(+ ${heading}) > div > span[aria-hidden="true"]:first-child { display:none; }
      ${detail} > [data-window-drag]:has(+ ${heading}) > div > div:last-child { margin-inline-start:auto; }
      ${detail} > [data-window-drag] + ${heading} { display:inline-flex; align-items:center; gap:10px; white-space:nowrap; }
      ${detail} > [data-window-drag] + ${heading}::before { content:""; flex:none; width:36px; height:36px; background: center / contain no-repeat url("${__MEDIA_ICON__}"); }
      div:has(> section[data-plugin-config] .mom-page) { margin-top: 12px; gap: 16px; }
      .mom-page { display: flex; flex-direction: column; gap: 24px; width: 100%; max-width: 960px; margin: 0 auto; padding: 0; color: ${TOKENS.text}; }
      .mom-section { display: flex; flex-direction: column; gap: 16px; padding: 20px 0; border: 0; border-bottom: 1px solid ${TOKENS.border}; border-radius: 0; background: transparent; }
      .mom-section:first-of-type { padding-top: 0; }
      .mom-interface { border-bottom: 0; padding-bottom: 0; }
      .mom-model-card { background: ${TOKENS.cardFill}; }
      .mom-advanced { display: block; }
      .mom-advanced-toggle { cursor: pointer; font-size: 14px; font-weight: 600; color: ${TOKENS.text}; }
      .mom-advanced-toggle .mom-hint { display: block; margin: 4px 0 0; font-weight: 400; }
      .mom-advanced-toggle:focus-visible { outline: 2px solid ${TOKENS.accent}; outline-offset: 5px; border-radius: 4px; }
      .mom-advanced-body { display: flex; flex-direction: column; gap: 20px; border-top: 1px solid ${TOKENS.border}; margin-top: 16px; padding-top: 16px; }
      .mom-advanced-body .mom-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 20px; align-items: start; }
      .mom-advanced-body .mom-field-wide { grid-column: auto; }
      .mom-advanced-group { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
      .mom-advanced-group + .mom-advanced-group { border-top: 1px solid ${TOKENS.border}; padding-top: 20px; }
      .mom-advanced-group .mom-label { min-height: 30px; display: flex; align-items: flex-end; }
      .mom-advanced-tools .mom-grid { grid-template-columns: minmax(0, 1fr); }
      .mom-advanced-tools .mom-label { min-height: 0; }
      .mom-interface .mom-grid,
      .mom-advanced-group[data-group="advancedPicture"] .mom-grid { grid-template-columns: minmax(0, 1fr); }

      @container (max-width: 480px) { .mom-advanced-body .mom-grid { grid-template-columns: minmax(0, 1fr); } .mom-advanced-group .mom-label { min-height: 0; } }
      .mom-advanced { container-type: inline-size; }
      .mom-section-head { display: flex; align-items: center; gap: 16px; min-width: 0; }
      .mom-section-head::after { content: ""; flex: 1 1 auto; height: 1px; background: ${TOKENS.border}; }
      .mom-section-head > .mom-section-title { flex: 0 0 auto; }
      .mom-section-head > .mom-section-title::after { display: none; }
      .mom-section-title { display: flex; align-items: center; gap: 12px; font-size: 15px; font-weight: 600; line-height: 1.4; color: ${TOKENS.text}; }
      .mom-section-title::after { content: ""; flex: 1 1 auto; height: 1px; background: ${TOKENS.border}; }
      .mom-parameter-group { container-type: inline-size; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
      .mom-parameter-group + .mom-parameter-group { border-top: 1px solid ${TOKENS.border}; padding-top: 16px; }
      .mom-parameter-heading { font-size: 12px; font-weight: 600; color: ${TOKENS.muted}; }
      .mom-parameter-group .mom-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
      @container (max-width: 480px) { .mom-parameter-group .mom-grid { grid-template-columns: minmax(0, 1fr); } }
      .mom-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: 16px 20px; }
      .mom-field { display: flex; flex-direction: column; min-width: 0; }
      .mom-model-settings { display: flex; flex-direction: column; gap: 16px; min-width: 0; padding: 16px; border: 1px solid ${TOKENS.border}; border-radius: 10px; background: var(--dsw-alias-settings-card-fill, transparent); }
      .mom-model-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
      .mom-model-grid-single { grid-template-columns: minmax(0, 1fr); }
      .mom-model-settings > .mom-model-grid { padding-top: 16px; border-top: 1px solid ${TOKENS.border}; }
      .mom-model-settings > .mom-model-card { padding-top: 16px; border-top: 1px solid ${TOKENS.border}; }
      .mom-model-card { display: flex; flex-direction: column; gap: 12px; padding: 0; border: 0; border-radius: 0; background: transparent; min-width: 0; }
      .mom-parameter-group > .mom-card { border: 0; padding: 0; background: transparent; }
      @container (max-width: 600px) { .mom-model-grid { grid-template-columns: minmax(0, 1fr); } }

      .mom-av-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; container-type: inline-size; }
      .mom-av-card { display: flex; flex-direction: column; min-width: 0; padding: 0; gap: 8px; border: 0; border-radius: 0; background: transparent; }
      .mom-av-card + .mom-av-card { border-left: 1px solid ${TOKENS.border}; padding-left: 24px; }
      .mom-av-card > .mom-label { margin-bottom: -2px; }
      .mom-av-card .mom-hint { margin-top: auto; }
      .mom-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 36px; padding: 0; border: 0; background: transparent; font-size: 13px; color: ${TOKENS.text}; cursor: pointer; }
      .mom-switch span { order: 0; }
      .mom-switch input { appearance: none; cursor: pointer; order: 1; flex: 0 0 36px; width: 36px; height: 20px; min-height: 20px; max-height: 20px; box-sizing: border-box; padding: 2px; margin: 0; border: 0; border-radius: 999px; corner-shape: round; background: var(--dsw-alias-border-l3, #8884); position: relative; }
      .mom-switch input::after { content: ''; position: absolute; width: 16px; height: 16px; left: 2px; top: 2px; border-radius: 50%; corner-shape: round; background: var(--dsw-alias-switch-thumb, #fff); transition: transform .12s ease; }
      .mom-switch input:checked { background: var(--dsw-alias-brand-primary, #18181b); }
      .mom-switch input:checked::after { transform: translateX(16px); background: var(--dsw-alias-label-primary-foreground, #fff); }
      .mom-switch input:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, ${TOKENS.accent})); outline-offset: 2px; }
      @container (max-width: 480px) { .mom-av-grid { grid-template-columns: minmax(0, 1fr); } .mom-av-card + .mom-av-card { border-left: 0; border-top: 1px solid ${TOKENS.border}; padding-left: 0; padding-top: 16px; } }
      @media (prefers-reduced-motion: reduce) { .mom-switch input, .mom-switch input::after { transition: none; } }

      .mom-field-switch { justify-content: flex-end; }
      .mom-field-wide { grid-column: 1 / -1; }
      .mom-label { display: block; font-size: 12px; color: ${TOKENS.muted}; margin-bottom: 4px; }
      .mom-input { padding: 6px 10px; border-radius: 7px; border: .5px solid ${TOKENS.border}; background: ${TOKENS.controlFill}; color: ${TOKENS.text}; font: inherit; font-size: 13px; height: 32px; transition: border-color .14s ease, box-shadow .14s ease; }
      .mom-key-control { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .mom-key-control .mom-input { flex: 1 1 0; width: 0; min-width: 0; }
      .mom-key-eye { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 32px; height: 32px; padding: 0; border: 0; border-radius: 6px; color: ${TOKENS.muted}; background: transparent; cursor: pointer; }
      .mom-key-eye:hover { color: ${TOKENS.text}; background: ${TOKENS.controlFill}; }
      .mom-key-eye:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      .mom-key-verify { flex: 0 0 auto; height: 32px; min-height: 32px; white-space: nowrap; }
      .mom-input:focus, .mom-input:focus-visible { outline: none; border-color: ${TOKENS.accent}; box-shadow: 0 0 0 3px color-mix(in srgb, ${TOKENS.accent} 16%, transparent); }
      .mom-mono { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; font-size: 12.5px; }
      .mom-card { display: flex; flex-direction: column; gap: 12px; padding: 20px 0 0; border: 0; border-top: 1px solid ${TOKENS.border}; border-radius: 0; background: transparent; }
      .mom-current-version { display: inline-flex; align-items: center; gap: 6px; flex: 1 1 120px; }
      .mom-update-bell { display: inline-flex; flex: 0 0 auto; color: ${TOKENS.text}; transform-origin: 50% 10%; animation: mom-bell-swing 1.6s ease-in-out infinite; }
      @keyframes mom-bell-swing { 0%, 60%, 100% { transform: rotate(0deg); } 10%, 30% { transform: rotate(-18deg); } 20%, 40% { transform: rotate(18deg); } 50% { transform: rotate(-8deg); } }
      @media (prefers-reduced-motion: reduce) { .mom-update-bell { animation: none; } }
      .mom-card-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .mom-card-title { font-size: 13px; font-weight: 600; color: ${TOKENS.text}; }
      .mom-hint { font-size: 12px; color: ${TOKENS.muted}; line-height: 1.5; }
      .mom-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; flex: 0 0 auto; width: auto; min-width: 80px; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 7px; border: .5px solid ${TOKENS.border}; background: transparent; color: ${TOKENS.text}; font: inherit; font-size: 13px; font-weight: 500; line-height: 1; text-align: center; cursor: pointer; white-space: nowrap; transition: background .14s ease, border-color .14s ease, color .14s ease, opacity .14s ease; }
      .mom-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, #f0f0f2); border-color: ${TOKENS.border}; color: ${TOKENS.text}; }
      .mom-btn:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active, #e9e9ec); }
      .mom-btn:focus-visible { outline: 2px solid ${TOKENS.accent}; outline-offset: 2px; }
      .mom-btn:disabled { opacity: .45; cursor: default; pointer-events: none; }
      .mom-btn-sm { height: 28px; min-height: 28px; padding: 0 10px; font-size: 12px; }
      .mom-btn-primary { height: 36px; min-height: 36px; padding: 0 14px; border-color: ${TOKENS.primaryFill}; background: ${TOKENS.primaryFill}; color: var(--dsw-alias-label-primary-inverted, #fff); font-weight: 500; }
      .mom-btn-primary:hover:not(:disabled) { background: ${TOKENS.primaryFill}; color: var(--dsw-alias-label-primary-inverted, #fff); opacity: .88; }
      .mom-btn-primary:active:not(:disabled) { background: ${TOKENS.primaryFill}; opacity: .78; }
      .mom-trailing { margin-left: auto; }
      .mom-foot-note { font-size: 11.5px; color: ${TOKENS.muted}; }
      .mom-footer { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 12px 2px 2px; border-top: 1px solid ${TOKENS.border}; }
      .mom-notice { margin: 0; font-size: 12px; color: ${TOKENS.muted}; line-height: 1.5; }
.mom-apply-key-wrap { position:relative; }
.mom-apply-key { display:inline-flex; align-items:center; gap:4px; width:fit-content; color:${TOKENS.accent || TOKENS.primaryFill}; font-size:13px; line-height:1.6; text-decoration:none; border-radius:4px; padding:3px 0; }
.mom-apply-key-tooltip { display:none; position:absolute; z-index:2; bottom:100%; left:0; width:max-content; max-width:210px; padding:6px 9px; border:1px solid ${TOKENS.border}; border-radius:6px; background:var(--dsw-alias-tooltip-fill, Canvas); color:${TOKENS.text}; font-size:12px; line-height:1.45; }
.mom-apply-key-wrap:hover .mom-apply-key-tooltip,
.mom-apply-key:focus-visible + .mom-apply-key-tooltip { display:block; }
.mom-apply-key:hover { text-decoration:underline; text-underline-offset:3px; }
.mom-apply-key:focus-visible { outline:2px solid ${TOKENS.accent || TOKENS.primaryFill}; outline-offset:4px; }
.mom-page .mom-version-card { gap:12px; padding:14px 16px; border:1px solid ${TOKENS.border}; border-radius:10px; background:${TOKENS.cardFill}; }
.mom-page .mom-version-card .mom-card-head { gap:8px 12px; }
.mom-page .mom-version-card .mom-card-title { font-size:14px; line-height:1.4; }
.mom-page .mom-version-identity { display:flex; flex-flow:row wrap; align-items:center; gap:4px 12px; min-width:0; }
.mom-page .mom-device-label { display:flex; align-items:center; flex-wrap:wrap; gap:4px 7px; font-size:12px; }
.mom-page .mom-device-label code { font:inherit; font-family:ui-monospace,monospace; user-select:all; -webkit-user-select:all; }
.mom-page .mom-device-label button { min-width:3.5em; font:inherit; color:${TOKENS.accent || TOKENS.primaryFill}; padding:2px; background:none; border:0; cursor:pointer; }
.mom-page .mom-device-label button:hover { text-decoration:underline; }
.mom-page .mom-version-card .mom-current-version { flex:0 1 auto; min-height:24px; padding:2px 8px; border-radius:999px; background:var(--dsw-alias-interactive-bg-hover, #f0f0f2); }
.mom-page .mom-version-card [data-field="releaseNotes"] { border-top:1px solid ${TOKENS.border}; padding-top:10px; }
.mom-page .mom-version-card [data-field="releaseNotes"] > summary { display:flex; align-items:center; gap:6px 10px; flex-wrap:wrap; }
.mom-page .mom-version-card [data-field="releaseNotes"] > summary .mom-card-title { font-size:12px; }

.mom-input{box-sizing:border-box}.mom-status{font-size:12px}.mom-error{color:${TOKENS.error}}.mom-success{color:${TOKENS.success}}.mom-reset-row .mom-hint{flex:1 1 200px}.mom-key-control{container-type:inline-size}.mom-version-card code{overflow-wrap:anywhere}.mom-page summary{cursor:pointer}.mom-page p{margin:4px 0}.mom-page ul{padding-left:18px;margin:8px 0 0}.mom-input{width:100%}.mom-page .mom-key-control .mom-input{width:0}.mom-hint{overflow-wrap:anywhere}
`
