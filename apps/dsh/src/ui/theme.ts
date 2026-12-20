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
    };

export const settingsCss = `
.mom-page { display: flex; flex-direction: column; gap: 24px; width: 100%; max-width: 960px; margin: 0 auto; padding: 0; color: ${TOKENS.text}; }
.mom-section { display: flex; flex-direction: column; gap: 16px; padding: 20px 0; border: 0; border-bottom: 1px solid ${TOKENS.border}; border-radius: 0; background: transparent; }
.mom-section:first-of-type { padding-top: 0; }
.mom-advanced { display: block; }
.mom-advanced-toggle { cursor: pointer; font-size: 14px; font-weight: 600; color: ${TOKENS.text}; }
.mom-advanced-toggle .mom-hint { display: block; margin: 4px 0 0; font-weight: 400; }
.mom-advanced-toggle:focus-visible { outline: 2px solid ${TOKENS.accent}; outline-offset: 5px; border-radius: 4px; }
.mom-advanced-body { display: flex; flex-direction: column; gap: 20px; border-top: 1px solid ${TOKENS.border}; margin-top: 16px; padding-top: 16px; }
.mom-advanced { container-type: inline-size; }
.mom-section-head { display: flex; align-items: center; gap: 16px; min-width: 0; }
.mom-section-head::after { content: ""; flex: 1 1 auto; height: 1px; background: ${TOKENS.border}; }
.mom-section-head > .mom-section-title { flex: 0 0 auto; }
.mom-section-head > .mom-section-title::after { display: none; }
.mom-section-title { display: flex; align-items: center; gap: 12px; font-size: 15px; font-weight: 600; line-height: 1.4; color: ${TOKENS.text}; }
.mom-section-title::after { content: ""; flex: 1 1 auto; height: 1px; background: ${TOKENS.border}; }
.mom-parameter-group { container-type: inline-size; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.mom-parameter-heading { font-size: 12px; font-weight: 600; color: ${TOKENS.muted}; }
.mom-field { display: flex; flex-direction: column; min-width: 0; }
.mom-model-settings { display: flex; flex-direction: column; gap: 16px; min-width: 0; padding: 16px; border: 1px solid ${TOKENS.border}; border-radius: 10px; background: var(--dsw-alias-settings-card-fill, transparent); }
.mom-label { display: block; font-size: 12px; color: ${TOKENS.muted}; margin-bottom: 4px; }
.mom-input { padding: 6px 10px; border-radius: 7px; border: .5px solid ${TOKENS.border}; background: ${TOKENS.controlFill}; color: ${TOKENS.text}; font: inherit; font-size: 13px; height: 32px; transition: border-color .14s ease, box-shadow .14s ease; }
.mom-key-control { display: flex; align-items: center; gap: 6px; min-width: 0; }
.mom-key-control .mom-input { flex: 1 1 0; width: 0; min-width: 0; }
.mom-key-eye { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 32px; height: 32px; padding: 0; border: 0; border-radius: 6px; color: ${TOKENS.muted}; background: transparent; cursor: pointer; }
.mom-key-eye:hover { color: ${TOKENS.text}; background: ${TOKENS.controlFill}; }
.mom-key-eye:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.mom-key-verify { flex: 0 0 auto; height: 32px; min-height: 32px; white-space: nowrap; }
.mom-input:focus, .mom-input:focus-visible { outline: none; border-color: ${TOKENS.accent}; box-shadow: 0 0 0 3px color-mix(in srgb, ${TOKENS.accent} 16%, transparent); }
.mom-card { display: flex; flex-direction: column; gap: 12px; padding: 20px 0 0; border: 0; border-top: 1px solid ${TOKENS.border}; border-radius: 0; background: transparent; }
.mom-current-version { display: inline-flex; align-items: center; gap: 6px; flex: 1 1 120px; }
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

.mom-input{box-sizing:border-box}.mom-status{font-size:12px}.mom-error{color:${TOKENS.error}}.mom-success{color:${TOKENS.success}}.mom-reset-row .mom-hint{flex:1 1 200px}.mom-key-control{container-type:inline-size}.mom-version-card code{overflow-wrap:anywhere}.mom-page summary{cursor:pointer}.mom-page p{margin:4px 0}.mom-page ul{padding-left:18px;margin:8px 0 0}.mom-advanced-body{gap:10px;overflow-wrap:anywhere}
`
