// Package stylesheet.
    const CSS = `
.dsa-pill-main{display:inline-flex;align-items:center;gap:6px;min-width:14px;max-width:100%;overflow:hidden;flex:0 1 auto;padding:0;border:0;background:0 0;font:inherit;color:inherit;cursor:pointer}
.dsa-pill-main:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:var(--dsw-radius-sm)}
.dsa-pill-main svg{flex:none;width:14px;height:14px}
.dsa-pill-slot{flex:none;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;margin-inline-start:0}
.dsa-pill-stop{flex:none;width:18px;height:18px;padding:0;border:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:0 0;color:var(--dsw-alias-state-warn-primary);cursor:pointer;transition:background-color .12s ease,color .12s ease}
.dsa-pill-stop:hover{background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-bg-layer-1)}
.dsa-pill-stop:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-pill-stop svg{width:9px;height:9px}
.dsa-pill{box-sizing:border-box;border-radius:var(--dsw-radius-sm);max-width:100%;min-width:0;flex:0 1 auto;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));font-variant-numeric:tabular-nums;white-space:nowrap;background:0 0;border:none;align-items:center;gap:6px;padding:1px 8px;display:inline-flex;cursor:pointer}
.dsa-pill[data-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
@media (hover:hover){.dsa-pill:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
.dsa-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-pill > svg{flex:none;width:14px;height:14px}
/* The state label is the least important thing in the dock: the moon glyph
   already identifies the pill and the tone dot already carries the state. It
   is hidden by DEFAULT and only revealed when the dock has room to spare, so
   the cost figures (credits / amount) keep their space.
   There is NO hiding rule of any kind: not an attribute, not a viewport media
   query. The label is short (~80px) and the dock centres its children, so
   keeping it costs almost nothing, while every attempt to hide it conditionally
   left the text invisible on a wide window and made the feature look broken. */
/* The label must NOT be the thing that gives way.
   The shrink chain was: the pill (flex 0 1 auto), then pill-main with
   min-width 0, then the label with min-width 0 plus overflow hidden. Any dock
   pressure collapsed the label to zero width and overflow hidden clipped the
   text away — while the moon glyph stayed visible because an svg is flex none.
   That is exactly "I can see the moon but not the words".
   flex none opts the label out of shrinking, so it either fits or the row
   wraps; it can no longer be silently truncated to nothing. */
/* The state label ELLIPSIZES when the dock is tight — it must never be hidden
   and must never collapse to zero width (a zero-width box cannot even draw the
   ellipsis). The min-width keeps room for the ellipsis; the max-width stops a
   long locale from pushing the cost pill out of the dock.
   NOTE: no backticks in this block — it lives inside a JS template literal. */
.dsa-label{display:inline-block;flex:1 1 auto;min-width:0;max-width:12em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start}
/* NO hiding rule. The state label is always rendered.
   Four attempts to hide it "when there is no room" all ended the same way: on
   a wide window the text was invisible and the feature looked broken, because
   any measurement chain (slot wrapper → dock → slack → threshold) can fail
   silently in ways the user cannot diagnose. The label is ~80px and the dock
   wraps/centres, so keeping it costs almost nothing; hiding it cost far more.
   The moon glyph and tone dot remain for the compact case. */
.dsa-dot{width:5px;height:5px;border-radius:50%;flex:none}
/* Narrow docks: the host activity/usage pills truncate first; collapse our
   state label (the moon + state dot stay) and tighten both plugin pills so the
   cost amount keeps its full value instead of adding to the squeeze. */
@media (max-width:1180px){.dsa-pill{gap:4px;padding-inline:6px;flex:0 1 auto}.dsa-label{max-width:5em}.dsa-pill-slot{margin-inline-start:0}.dsc-pill{margin-inline:2px 4px}.dsc-pill .dsc-trigger{gap:4px;padding-inline:6px}.dsc-count{display:none}}
@media (max-width:900px){.dsc-pill{margin-inline:0 2px}.dsc-pill .dsc-trigger{gap:4px;padding-inline:4px}.dsa-label{max-width:3.5em}.dsc-figures.dsc-figures-split{display:none}.dsc-figures.dsc-figures-total{display:inline-block}}
/* Extreme squeeze: show the ICON ONLY, whole. "Half a logo" is worse than no
   label, and a clipped glyph reads as a rendering bug. The stop slot goes too,
   because reserved space is what forced the clip in the first place. */
@media (max-width:760px){.dsa-label{display:none}.dsa-pill-slot{display:none}}
.dsa-panel{position:fixed;z-index:1100;box-sizing:border-box;height:fit-content;min-height:0;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);width:max-content;min-width:min(300px,100vw - 24px);max-width:min(440px,100vw - 24px);max-height:calc(100dvh - 24px);overflow:hidden auto;margin:0;padding:16px;font-size:12px;line-height:18px;cursor:default;pointer-events:auto;text-align:start;visibility:hidden}
.dsa-panel[data-positioned="true"]{visibility:visible}
.dsa-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:8px;color:var(--dsw-alias-label-primary);font-weight:500}
.dsa-head-label{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-head-label svg{flex:none;width:14px;height:14px}
.dsa-head-value{display:inline-flex;align-items:center;gap:8px;color:var(--dsw-alias-label-primary);font-weight:400;flex:none}
.dsa-state{font-variant-numeric:tabular-nums}


.dsa-rule{border-top:.5px solid var(--dsw-alias-border-l2);margin:0 0 10px}
.dsa-grid{display:grid;grid-template-columns:minmax(76px,auto) minmax(0,1fr);gap:6px 16px;margin:0}
.dsa-key{color:var(--dsw-alias-label-tertiary);margin:0;min-width:0}
.dsa-val{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;text-align:end;margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-section{margin-top:14px}
.dsa-row{display:flex;align-items:center;gap:12px;min-height:24px}
.dsa-row+.dsa-row{margin-top:6px}
.dsa-grow{flex:1 1 auto;min-width:0}
.dsa-row-label{display:inline-flex;align-items:center;gap:6px;min-width:0}
.dsa-row-label svg{flex:none;color:var(--dsw-alias-label-tertiary)}
.dsa-sub{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dsa-switch{flex:0 0 auto;width:34px;height:18px;border-radius:9px;border:0;background:var(--dsw-alias-state-idle-primary);position:relative;cursor:pointer;padding:0;transition:background .15s ease}
.dsa-switch::after{content:'';position:absolute;top:3px;left:3px;width:12px;height:12px;border-radius:50%;background:var(--dsw-alias-bg-base);transition:transform .15s ease}
.dsa-switch[aria-checked="true"]{background:var(--dsw-alias-state-success-primary)}
.dsa-switch[aria-checked="true"]::after{transform:translateX(16px)}
.dsa-switch:disabled{opacity:.5;cursor:default}
.dsa-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.dsa-button{border:0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:var(--dsw-radius-sm);padding:4px 10px;cursor:pointer;font:inherit;line-height:16px}
.dsa-button:active:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsa-select{flex:0 1 auto;max-width:190px;min-width:0;border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:16px;padding:2px 6px;cursor:pointer}
.dsa-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-select:disabled{opacity:.5;cursor:default}
.dsa-choices{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);flex:none}
.dsa-choice{border:0;background:0 0;border-radius:calc(var(--dsw-radius-sm) - 1px);padding:2px 6px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:14px;cursor:pointer}
@media (hover:hover){.dsa-choice:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
.dsa-choice:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-choice:disabled{opacity:.5;cursor:default}
.dsa-button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsa-button:disabled{opacity:.5;cursor:default}
.dsa-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-note{color:var(--dsw-alias-label-tertiary);margin-top:8px}
/* The hint stays in flow (it decides the panel width) and the transient notice
   is layered on top of it: swapping the text instead resized the fit-content
   panel, first in height, then in width. */
.dsa-status{position:relative;overflow:hidden}
.dsa-status-hint,.dsa-status-note{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-status-hint{transition:opacity .14s ease}
.dsa-status-hint[data-hidden="true"]{opacity:0}
.dsa-status-note{position:absolute;inset:0;opacity:0;transform:translateY(2px);transition:opacity .16s ease,transform .16s ease;pointer-events:none}
.dsa-status-note[data-visible="true"]{opacity:1;transform:none}
.dsa-ok{color:var(--dsw-alias-label-secondary)}
@media (prefers-reduced-motion:reduce){.dsa-status-hint,.dsa-status-note{transition:none}}
.dsa-error{color:var(--dsw-alias-state-error-primary)}
.dsa-foot{display:flex;gap:10px;align-items:center;margin-top:14px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dsa-foot .dsa-grow{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-icon-link{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:0 0;font:inherit;color:var(--dsw-alias-label-tertiary);border-radius:var(--dsw-radius-sm);text-decoration:none;flex:none;cursor:pointer;-webkit-appearance:none;appearance:none}
.dsa-icon-link:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.dsa-icon-link:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-version{color:var(--dsw-alias-label-tertiary);text-decoration:none;flex:none;font-variant-numeric:tabular-nums}
.dsa-version:hover{color:var(--dsw-alias-label-secondary);text-decoration:underline}
.dsa-tip{position:relative}
.dsa-tip::after{content:attr(data-tip);position:absolute;inset-inline-start:50%;bottom:calc(100% + 6px);transform:translateX(-50%);z-index:1200;background:var(--dsw-specific-menu);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;padding:2px 6px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s ease}
.dsa-tip:hover::after,.dsa-tip:focus-visible::after{opacity:1}
@media (prefers-reduced-motion:reduce){.dsa-tip::after{transition:none}}
.dsa-support-hint{color:var(--dsw-alias-label-tertiary);margin:0 0 8px}
.dsa-sounds-view{width:380px;max-width:calc(100vw - 24px);box-sizing:border-box}
.dsa-sound-row{display:flex;align-items:center;gap:8px;padding:7px 0;min-width:0}
.dsa-sound-row + .dsa-sound-row{border-top:.5px solid var(--dsw-alias-border-l2)}
.dsa-sound-info{display:flex;flex-direction:column;gap:2px;flex:1 1 0;min-width:0;max-width:100%}
.dsa-sound-label{font-size:12px;color:var(--dsw-alias-label-primary)}
.dsa-sound-name{font-size:11px;line-height:15px;height:30px;color:var(--dsw-alias-label-tertiary);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-all}
.dsa-playing{color:var(--dsw-alias-brand-primary)}
.dsa-sound-actions{display:flex;gap:4px;flex:none;flex-wrap:wrap;justify-content:flex-end}
.dsa-schedule{display:block;padding:10px 0 0;margin-top:2px;border-top:.5px solid var(--dsw-alias-border-l2)}
.dsa-schedule-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:22px}
/* The form is always mounted so toggling the switch never changes the card
   height; it is a disabled fieldset while the feature is off. Labels stay on
   the left and every control is right-aligned. */
.dsa-schedule-form{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;margin:0;padding:8px 0 0;border:0}
.dsa-schedule-form[disabled]{opacity:.5}
.dsa-field{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.dsa-field-label{flex:0 0 auto;min-width:0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;text-align:start}
.dsa-field-value{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex:1 1 auto;min-width:0}
.dsa-time{flex:0 0 auto;border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:16px;padding:2px 6px;color-scheme:light dark}
.dsa-time:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-time-sep{color:var(--dsw-alias-label-tertiary)}
.dsa-field-group{display:flex;flex-direction:column;gap:0;min-width:0}
.dsa-days-collapse{display:grid;grid-template-rows:0fr;opacity:0;margin-top:0;transition:grid-template-rows .18s ease,opacity .14s ease,margin-top .18s ease}
.dsa-days-collapse.is-open{grid-template-rows:1fr;opacity:1;margin-top:6px}
.dsa-days{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;min-height:0;overflow:hidden}
@media (prefers-reduced-motion:reduce){.dsa-days-collapse,.dsa-days-collapse.is-open{transition:none}}
.dsa-day{border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;padding:2px 7px;cursor:pointer}
.dsa-day[aria-pressed="true"],.dsa-choice[aria-pressed="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsa-day:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-zone{display:flex;flex-direction:column;gap:6px;min-width:0}
.dsa-zone-trigger{display:inline-flex;align-items:center;gap:6px;justify-content:flex-end;max-width:230px;text-align:end}
.dsa-zone-current{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dsa-zone-offset{flex:none;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.dsa-zone-caret{flex:none;color:var(--dsw-alias-label-tertiary);font-size:10px}
.dsa-zone-pop{position:fixed;z-index:1300;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:8px;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;overflow:hidden;overscroll-behavior:contain;text-align:start}
.dsa-zone-search{flex:none;width:100%;box-sizing:border-box;border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:16px;padding:4px 6px}
.dsa-zone-search:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-zone-search::placeholder{color:var(--dsw-alias-label-tertiary)}
.dsa-zone-hint{flex:none;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px}
.dsa-zone-list{display:flex;flex:1 1 auto;flex-direction:column;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.dsa-zone-option{display:flex;align-items:center;justify-content:space-between;gap:8px;border:0;background:0 0;border-radius:calc(var(--dsw-radius-sm) - 1px);padding:3px 6px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;cursor:pointer;text-align:start}
.dsa-zone-option:hover,.dsa-zone-option.is-active{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsa-zone-option[aria-selected="true"]{color:var(--dsw-alias-brand-primary)}
.dsa-zone-option:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
.dsa-zone-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-zone-empty{color:var(--dsw-alias-label-tertiary);padding:4px 6px}
.dsa-sound-stop-row{min-height:36px;display:flex;align-items:center;justify-content:center;margin-top:8px}
.dsa-sound-stop-btn{display:inline-flex;align-items:center;gap:6px;padding:5px 14px;border:0;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer;transition:background-color .12s ease,color .12s ease}
.dsa-sound-stop-btn:hover{background:var(--dsw-alias-label-secondary);color:var(--dsw-alias-bg-layer-1)}
.dsa-sound-stop-btn svg{color:var(--dsw-alias-state-warn-primary)}
.dsa-sound-stop-btn:hover svg{color:inherit}
.dsa-sound-stop-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-tabs{display:flex;flex-wrap:nowrap;gap:4px;margin:0 0 8px;min-height:22px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-ms-overflow-style:none}
.dsa-tabs::-webkit-scrollbar{display:none}
.dsa-tab{flex:none;white-space:nowrap;border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;padding:2px 8px;cursor:pointer;transition:background-color .16s ease,color .16s ease}
.dsa-tab[aria-selected="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsa-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-qr-wrap{display:flex;justify-content:center;align-items:center;margin:0 0 4px;padding:0;border:0;background:0 0;cursor:zoom-in;text-decoration:none;-webkit-appearance:none;appearance:none}
.dsa-zoom{position:fixed;inset:0;z-index:1300;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(8,10,14,.72);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.dsa-zoom-img{max-width:min(88vw,640px);max-height:82vh;width:auto;height:auto;border-radius:var(--dsw-radius-lg);background:#fff;box-shadow:var(--dsw-elevation-prominent)}
.dsa-zoom-bar{position:absolute;inset-inline:0;bottom:max(20px,env(safe-area-inset-bottom,20px));display:flex;justify-content:center;gap:10px}
.dsa-zoom-btn{border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;padding:5px 12px;cursor:pointer;text-decoration:none}
.dsa-zoom-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsa-zoom-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
@media (prefers-reduced-motion:no-preference){.dsa-zoom-img{animation:dsa-zoom-in .14s ease-out}}
@keyframes dsa-zoom-in{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:scale(1)}}
.dsa-view{animation-duration:.18s;animation-timing-function:cubic-bezier(.2,.7,.3,1);animation-fill-mode:both}
.dsa-view-forward{animation-name:dsa-view-forward}
.dsa-view-back{animation-name:dsa-view-back}
.dsa-panel[dir="rtl"].dsa-view-forward{animation-name:dsa-view-forward-rtl}
.dsa-panel[dir="rtl"].dsa-view-back{animation-name:dsa-view-back-rtl}
@keyframes dsa-view-forward{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}
@keyframes dsa-view-back{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes dsa-view-forward-rtl{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes dsa-view-back-rtl{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.dsa-view{animation:none}}
.dsa-qr-box{display:flex;align-items:center;justify-content:center;width:196px;height:250px;border-radius:var(--dsw-radius-md);background:#fff;overflow:hidden}
.dsa-qr{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:var(--dsw-radius-sm);background:#fff}
.dsa-qr-swap{animation:dsa-qr-in .18s ease-out}
@keyframes dsa-qr-in{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.dsa-tab{transition:none}.dsa-qr-swap{animation:none}}
.dsa-support-fallback{display:inline-block;color:var(--dsw-alias-label-secondary);text-decoration:underline;cursor:pointer;padding:12px 0}
.dsc-root{display:inline-flex;align-items:center;min-height:20px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dsc-trigger{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%;overflow:hidden;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:inherit;font:inherit;padding:1px 4px;cursor:pointer;white-space:nowrap;text-decoration:underline dotted transparent;text-underline-offset:3px}
.dsc-trigger:hover,.dsc-trigger:focus-visible{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);text-decoration-color:currentColor;outline:none}
.dsc-amount{font-variant-numeric:tabular-nums}
.dsc-gift-badge{display:inline-flex;align-items:center;height:16px;padding:0 4px;border-radius:3px;background:var(--dsw-alias-bg-tint);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;white-space:nowrap}
/* The credit figure and its unit are SEPARATE nodes: the number is what the
   amount animations rewrite, so the unit must not live inside that text node.
   The flex gap keeps them tight without a space inside the figure. */
.dsc-points{display:inline-flex;align-items:baseline;gap:2px;white-space:nowrap}
.dsc-unit{color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap}
.dsc-approx{color:var(--dsw-alias-label-secondary);font-size:11px}
.dsc-unit-sep{color:var(--dsw-alias-label-secondary);white-space:nowrap}
/* Responsive amount reading. Two amounts + a credit count do not fit a narrow
   dock, and clipping a number is unreadable — so a merged single amount is
   rendered alongside and the stylesheet swaps them. No numeric glyph is ever
   truncated; parts are dropped in order of importance instead:
     wide      ¥7.0645 + 免 ≈¥4.7161 (269 积分)
     <=1180px  ¥7.0645 + 免 ≈¥4.7161        (count dropped)
     <=900px   ¥11.7806                      (merged total)
   The hidden twin is display:none, so it leaves the accessibility tree too. */
.dsc-figures{display:inline-block;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}
.dsc-figures-total{display:none}
/* The credit count annotation beside the converted amount, e.g. (100 credits).
   It is a sibling of the animated figure, so it never re-renders mid-chase.
   NOTE: no backticks in this file's comments — the CSS lives in a template literal. */
.dsc-count{color:var(--dsw-alias-label-tertiary);font-size:11px;white-space:nowrap;margin-inline-start:2px}
.dsc-select{border:1px solid var(--dsw-alias-border-subtle);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;padding:1px 4px;cursor:pointer}
.dsc-roll-amount{display:inline-flex;align-items:center;position:relative;font-variant-numeric:tabular-nums}
.dsc-smooth-amount{display:inline-flex;align-items:center;white-space:nowrap;font-variant-numeric:tabular-nums}
.dsc-smooth-figure{display:inline-block;white-space:nowrap}
.dsc-roll-visual{display:inline-flex;align-items:center;height:1.25em;line-height:1;overflow:hidden}
.dsc-roll-fixed{display:inline-flex;align-items:center;white-space:pre;line-height:1.25em}
.dsc-roll-digit{display:inline-block;position:relative;width:1ch;height:1.25em;overflow:hidden;clip-path:inset(0);vertical-align:middle}
.dsc-roll-strip{display:block;position:absolute;inset-inline-start:0;top:0}
.dsc-roll-cell{display:flex;align-items:center;justify-content:center;height:1.25em;line-height:1}
.dsc-roll-sep{display:inline-flex;align-items:center;width:.34em;text-align:center;line-height:1.25em}
.dsc-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (prefers-reduced-motion:reduce){.dsc-roll-strip{transition:none}}
.dsc-badge{font-size:10px;line-height:14px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary)}
/* The composer cost pill mirrors the host StatsPills geometry (same font,
   line-height, 1px 8px padding, 6px gap, tertiary color and hover surface). */
.dsc-pill{display:inline-flex;align-items:center;flex:0 0 auto;min-width:0;white-space:nowrap;margin-inline-start:8px;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}
.dsc-pill .dsc-trigger{box-sizing:border-box;flex:none;border-radius:var(--dsw-radius-sm);max-width:100%;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap;background:0 0;border:none;align-items:center;gap:6px;padding:1px 8px;display:inline-flex;cursor:pointer;text-decoration:none}
.dsc-pill .dsc-trigger:hover,.dsc-pill .dsc-trigger:focus-visible,.dsc-pill .dsc-trigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);text-decoration:none;outline:none}
@media (hover:hover){.dsc-pill .dsc-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
.dsc-inline-slot{display:inline-flex;align-items:center;margin-inline-start:8px}
.dsc-tip,.dsc-panel{position:fixed;z-index:1100;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.dsc-tip{padding:8px 10px;min-width:150px;max-width:280px;pointer-events:auto;cursor:default;user-select:text}
.dsc-tip::before{content:'';position:absolute;left:0;right:0;height:4px;pointer-events:auto}
.dsc-tip[data-side="above"]::before{bottom:-4px}
.dsc-tip[data-side="below"]::before{top:-4px}
.dsc-panel{padding:12px;width:min(360px,calc(100vw - 24px));max-height:min(560px,calc(100vh - 24px));overflow:auto}
.dsc-anchored{position-anchor:--dsh-dsc-anchor;top:max(12px,calc(anchor(bottom) + 4px));left:max(12px,anchor(left));right:auto;bottom:auto;max-height:calc(100dvh - 24px);position-try-fallbacks:--dsh-dsc-above,--dsh-dsc-wide}
@position-try --dsh-dsc-above{top:auto;bottom:max(12px,calc(100dvh - anchor(top) + 8px));left:max(12px,anchor(left))}
@position-try --dsh-dsc-wide{left:auto;right:12px;top:max(12px,calc(anchor(bottom) + 4px));bottom:auto}
.dsc-tip-row,.dsc-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.dsc-tip-row{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.dsc-tip-row strong{color:var(--dsw-alias-label-primary);font-weight:600}
.dsc-title{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:600;font-size:13px;line-height:20px;margin-bottom:6px}
.dsc-close{border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:2px 4px;border-radius:var(--dsw-radius-sm)}
.dsc-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsc-rule{border:0;border-top:1px solid var(--dsw-alias-border-l1);margin:8px 0}
.dsc-muted{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dsc-section{margin:8px 0}
.dsc-section-title{font-size:11px;color:var(--dsw-alias-label-tertiary);margin-bottom:4px}
.dsc-setting{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 0}
.dsc-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);overflow:hidden}
.dsc-seg button{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:1px 8px;cursor:pointer}
.dsc-seg button[data-active="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font-weight:600}
.dsc-switch{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:1px 8px;cursor:pointer}
.dsc-switch[data-on="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsc-attempt{display:grid;grid-template-columns:1fr auto;gap:2px 8px;padding:5px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsc-attempt:last-child{border-bottom:0}
.dsc-attempt-main{font-size:11px;line-height:16px}
.dsc-attempt-sub{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:15px}
.dsc-error{color:var(--dsw-alias-label-error)}
.dsc-link{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:1px 4px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.dsc-action{display:inline-flex;align-items:center;gap:4px;height:calc(24px + var(--dsh-content-font-delta,0px));padding:0 4px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11px;line-height:16px;cursor:pointer;font-variant-numeric:tabular-nums}
.dsc-action:hover,.dsc-action:focus-visible{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);outline:none}
.dsc-inline-slot{display:inline-flex;align-items:center}
.dsc-model{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px}
.dsc-first-notice{position:fixed;right:16px;bottom:64px;z-index:1101;max-width:320px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;display:flex;flex-direction:column;gap:6px}
.dsc-first-notice button{align-self:flex-end;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;text-decoration:underline}
/* The dock's real available width, measured into data-dsa-fit on the host
   dock, is the layout axis. A wide screen with a narrow chat pane is compact;
   a narrow screen whose dock still has room keeps the full reading.
   The cost pill never shrinks (rule above), so flex pressure can only shorten
   the optional state label and the host pills, never a monetary figure.
   Compact also gives back the wasted gutter before the moon, collapses the
   split reading to its single total, and stops reserving an empty stop slot.
   These rules come last so they override the viewport fallbacks above. */
[data-composer-dock][data-dsa-fit="wide"]{gap:12px}
[data-dsa-fit="wide"] .dsc-pill{margin-inline:8px 0}
[data-dsa-fit="wide"] .dsc-pill .dsc-trigger{padding:1px 8px;gap:6px}
[data-dsa-fit="wide"] .dsa-pill{padding:1px 8px;gap:6px}
[data-dsa-fit="wide"] .dsa-label{display:inline-block;max-width:12em}
[data-dsa-fit="wide"] .dsa-pill-slot{display:inline-flex;width:20px;height:20px}
[data-dsa-fit="wide"] .dsc-count{display:inline}
[data-dsa-fit="wide"] .dsc-figures.dsc-figures-split{display:inline-block}
[data-dsa-fit="wide"] .dsc-figures.dsc-figures-total{display:none}
[data-composer-dock][data-dsa-fit="compact"],[data-composer-dock][data-dsa-fit="tight"],[data-composer-dock][data-dsa-fit="icon"]{gap:6px}
[data-dsa-fit="compact"] .dsc-pill,[data-dsa-fit="tight"] .dsc-pill,[data-dsa-fit="icon"] .dsc-pill{margin-inline:0}
[data-dsa-fit="compact"] .dsc-pill .dsc-trigger,[data-dsa-fit="tight"] .dsc-pill .dsc-trigger,[data-dsa-fit="icon"] .dsc-pill .dsc-trigger{padding:1px 5px;gap:4px}
[data-dsa-fit="compact"] .dsa-pill,[data-dsa-fit="tight"] .dsa-pill,[data-dsa-fit="icon"] .dsa-pill{padding:1px 5px;gap:4px}
[data-dsa-fit="compact"] .dsa-pill{min-width:37px}
[data-dsa-fit="tight"] .dsa-pill{min-width:35px}
[data-dsa-fit="icon"] .dsa-pill{min-width:31px}
[data-dsa-fit="compact"] .dsa-label,[data-dsa-fit="tight"] .dsa-label{display:inline-block;max-width:5em}
[data-dsa-fit="compact"] .dsa-pill-slot,[data-dsa-fit="tight"] .dsa-pill-slot,[data-dsa-fit="icon"] .dsa-pill-slot{display:inline-flex}
[data-dsa-fit="compact"] .dsa-pill-slot:empty,[data-dsa-fit="tight"] .dsa-pill-slot:empty,[data-dsa-fit="icon"] .dsa-pill-slot:empty{display:none}
[data-dsa-fit="compact"] .dsc-count,[data-dsa-fit="tight"] .dsc-count,[data-dsa-fit="icon"] .dsc-count{display:none}
[data-dsa-fit="compact"] .dsc-figures.dsc-figures-split,[data-dsa-fit="tight"] .dsc-figures.dsc-figures-split,[data-dsa-fit="icon"] .dsc-figures.dsc-figures-split{display:none}
[data-dsa-fit="compact"] .dsc-figures.dsc-figures-total,[data-dsa-fit="tight"] .dsc-figures.dsc-figures-total,[data-dsa-fit="icon"] .dsc-figures.dsc-figures-total{display:inline-block}
[data-dsa-fit="tight"] .dsc-pill .dsc-trigger,[data-dsa-fit="icon"] .dsc-pill .dsc-trigger{padding-inline:4px}
[data-dsa-fit="tight"] .dsa-pill,[data-dsa-fit="icon"] .dsa-pill{padding-inline:4px}
[data-dsa-fit="tight"] .dsa-label{max-width:3.5em}
[data-composer-dock][data-dsa-fit="icon"]{gap:4px}
[data-dsa-fit="icon"] .dsa-label{display:none}
`
