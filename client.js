// dsh-noname-kit 浏览器界面：工坊、任务列表、历史和工具结果。
// 使用宿主模块加载器和 React.createElement，无需单独构建。
// 工坊页签注册到 conversation.view，与官方轨迹页共用插槽。
window.__ModuleLoader__.load({
  id: 'dsh-noname-kit',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
    var React = require('react');

    function WorkshopIcon(props) {
      var size = props && props.size || 20;
      return React.createElement('img', { src: '/noname-kit-api/icon.png', width: size, height: size, className: 'nnk-brand-icon', alt: '', 'aria-hidden': true, draggable: false });
    }

    // ── 样式(令牌取自 DSH 界面变量,自动适配亮/暗;间距/圆角/过渡走 --nnk-* 设计令牌) ──
    var CSS = [
      '.nnk-wrap{--nnk-gap:12px;--nnk-r:12px;--nnk-rs:8px;--nnk-t:.15s ease;padding:12px;max-width:860px;margin:0 auto;overflow:auto;height:100%}',
      '.nnk-tabs{display:flex;flex-wrap:wrap;gap:2px;margin-bottom:14px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:1px}',
      '.nnk-tab{border:0;white-space:nowrap;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;padding:6px 12px;cursor:pointer;font:inherit;font-size:13px;transition:color var(--ds-transition-duration,.2s) var(--ds-ease-in-out,ease-in-out),background var(--ds-transition-duration,.2s) var(--ds-ease-in-out,ease-in-out)}',
      '.nnk-tab:hover{color:var(--dsw-alias-label-primary)}',
      '.nnk-tab.nnk-active{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1));font-weight:600}',
      '.nnk-card{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-r);padding:14px 16px;background:var(--dsw-alias-bg-layer-1);margin-bottom:var(--nnk-gap)}',
      '.nnk-group{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-r);padding:12px 14px;margin-bottom:var(--nnk-gap);background:var(--dsw-alias-bg-layer-1)}',
      '.nnk-group-title{font-size:12px;font-weight:600;color:var(--dsw-alias-brand-primary);letter-spacing:.06em;margin-bottom:8px}',
      '.nnk-label{display:block;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary);margin:10px 0 4px}',
      '.nnk-input,.nnk-textarea{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:var(--nnk-rs);padding:8px 10px;font:inherit;font-size:13px;transition:border-color var(--nnk-t),box-shadow var(--nnk-t)}',
      '.nnk-input:focus,.nnk-textarea:focus{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px rgba(0,0,0,.06)}',
      '.nnk-textarea{min-height:88px;resize:vertical;font-family:inherit}',
      '.nnk-code{font-family:Consolas,monospace;font-size:12px;min-height:140px;white-space:pre;overflow:auto}',
      '.nnk-modal-mask{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px}',
      '.nnk-modal{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-r);box-shadow:0 12px 48px rgba(0,0,0,.35);width:580px;max-width:100%;max-height:88vh;overflow:auto;padding:18px 20px}',
      '.nnk-modal-title{font-size:16px;font-weight:700;margin-bottom:4px}',
      '.nnk-import-row{display:flex;align-items:center;gap:10px;margin:8px 0;flex-wrap:wrap}',
      '.nnk-import-row select.nnk-input{flex:1;min-width:105px}',
      '.nnk-import-list{max-height:45vh;overflow:auto;margin-top:8px}',
      '.nnk-import-list .nnk-import-row{padding:6px 2px;border-bottom:1px solid var(--dsw-alias-border-l2)}',
      '.nnk-import-thumb{display:inline-grid;place-items:center;position:relative;flex:none;width:44px;height:54px;overflow:hidden;border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:17px}',
      '.nnk-import-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 22%;background:var(--dsw-alias-bg-layer-2);visibility:hidden}',
      '.nnk-modal-actions{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}',
      '.nnk-dash{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px;align-items:start}',
      '.nnk-dash .nnk-card{margin-bottom:0}',
      '.nnk-col{display:flex;flex-direction:column;gap:12px;min-width:0}',
      '.nnk-dash .nnk-log{max-height:280px}',
      '.nnk-dash-full{grid-column:1/-1}',
      '.nnk-fold-head{cursor:pointer;user-select:none;font-size:14px}',
      '.nnk-radio{display:inline-flex;align-items:center;gap:6px;margin:0;padding:6px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:13px;cursor:pointer;transition:border-color var(--nnk-t),color var(--nnk-t),background var(--nnk-t);user-select:none}',
      '.nnk-radio:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}',
      '.nnk-radio.nnk-radio-on{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1))}',
      
      '.nnk-radios{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
      '.nnk-radio input[type=radio]{accent-color:var(--dsw-alias-brand-primary);margin:0}',
      '.nnk-submit{border:none;border-radius:var(--nnk-rs);padding:10px 26px;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1));cursor:pointer;font:inherit;font-size:14px;font-weight:600;margin-top:14px;transition:filter var(--nnk-t),opacity var(--nnk-t)}',
      '.nnk-submit:hover:not(:disabled){filter:brightness(1.12)}',
      '.nnk-submit:disabled{opacity:.5;cursor:default}',
      '.nnk-hint{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:10px;line-height:1.6;overflow-wrap:anywhere}',
      '.nnk-err{color:var(--dsw-alias-state-error-primary);font-size:13px;margin-top:8px;overflow-wrap:anywhere}',
      '.nnk-ok{color:var(--dsw-alias-state-success-primary);font-size:13px;margin-top:8px;overflow-wrap:anywhere}',
      '.nnk-taskrow{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-rs);padding:10px 12px;margin-bottom:8px;font-size:13px;transition:border-color var(--nnk-t)}',
      '.nnk-taskrow:hover{border-color:var(--dsw-alias-border-l1)}',
      '.nnk-taskmeta{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:4px;overflow-wrap:anywhere}',
      '.nnk-task-title b,.nnk-task-description{overflow-wrap:anywhere;white-space:pre-wrap}',
      '.nnk-note{background:var(--dsw-alias-bg-layer-2);border-radius:6px;padding:6px 10px;font-size:12px;margin:4px 0;color:var(--dsw-alias-label-primary)}',
      '.nnk-copy{border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:4px 12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit;font-size:12px;margin-top:8px;transition:border-color var(--nnk-t)}',
      '.nnk-copy:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}',
      '.nnk-copy:disabled{opacity:.45;cursor:default}',
      '.nnk-copy.nnk-danger{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}',
      '.nnk-copy.nnk-danger:hover:not(:disabled){border-color:var(--dsw-alias-state-error-primary);filter:brightness(1.15)}',
      '.nnk-badge{display:inline-block;border-radius:6px;padding:1px 8px;font-size:11px;margin-right:8px;border:1px solid var(--dsw-alias-border-l2)}',
      '.nnk-panel{position:fixed;width:380px;max-height:560px;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);z-index:60}',
      '.nnk-panel-head{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l2);cursor:move;user-select:none}',
      '.nnk-panel-title{font-weight:600;font-size:13px;color:var(--dsw-alias-label-primary)}',
      '.nnk-help-open{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);background:transparent;border:0;border-radius:6px;cursor:pointer;white-space:nowrap;padding:5px 7px}',
      '.nnk-help-open:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}',
      '.nnk-panel-head>.nnk-help-open{margin-left:auto;margin-right:6px}',
      '.nnk-appearancebar:has(>.nnk-help-open){flex-wrap:wrap}',
      'dialog.nnk-guide{box-sizing:border-box;inset:0;margin:auto;padding:0;width:min(1020px,96vw);height:min(820px,92vh);border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 20px 70px #0003;cursor:auto;user-select:text;font:14px/1.65 "Segoe UI","Microsoft YaHei UI",sans-serif;text-align:left;white-space:normal}',
      'dialog.nnk-guide::backdrop{background:#0b132160}',
      '.nnk-guide-loading{display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;padding:32px 18px}',
      '.nnk-brand-icon{display:block;flex-shrink:0;object-fit:contain}',
      '.nnk-brand-label,.nnk-modern .nnk-identity.nnk-brand-label{display:inline-flex;align-items:center;gap:6px}',
      '.nnk-panel-close{border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:16px;line-height:1;padding:2px 6px}',
      '.nnk-panel-close:hover{color:var(--dsw-alias-state-error-primary)}',
      '.nnk-panel-body{padding:10px 12px;overflow-y:auto;flex:1}',
      '.nnk-status-open{color:var(--dsw-alias-state-warn-primary)}',
      '.nnk-status-written{color:var(--dsw-alias-state-warn-primary)}',
      '.nnk-status-done{color:var(--dsw-alias-state-success-primary)}',
      '.nnk-mini{width:100%;box-sizing:border-box;min-height:56px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:6px 8px;resize:vertical;margin-top:6px}',
      '.nnk-smallbtn{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:3px 10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit;font-size:11px;margin:4px 6px 0 0;transition:border-color var(--nnk-t),color var(--nnk-t)}',
      '.nnk-path-row{display:flex;align-items:stretch;gap:8px;min-width:0;flex-wrap:wrap}',
      '.nnk-path-row .nnk-input{flex:1 1 125px;min-width:0;width:auto}',
      '.nnk-path-row .nnk-smallbtn{flex:none;white-space:nowrap;margin:0;min-height:34px}',
      '.nnk-skill-fields .nnk-path-field{margin-top:4px}',
      '.nnk-skill-copy{display:grid;gap:5px;margin:8px 0 10px;min-width:0}',
      '.nnk-skill-copy label{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px;font-size:13px;font-weight:600;color:inherit;cursor:text}',
      '.nnk-skill-copy label:not(:first-child){margin-top:5px}',
      '.nnk-skill-copy .nnk-hint{margin:0;font-weight:400}',
      '.nnk-skill-copy .nnk-textarea{width:100%;min-height:60px;box-sizing:border-box;resize:vertical}',
      '.nnk-path-summary{overflow-wrap:anywhere;font-size:12px;line-height:1.5;margin-top:4px}',
      '.nnk-smallbtn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}',
      '.nnk-fbrow{border-left:3px solid var(--dsw-alias-border-l2);padding:2px 8px;margin:4px 0;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.nnk-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-warn-primary);margin-left:5px;vertical-align:middle}',
      '.nnk-cmd{font-family:Consolas,monospace;font-size:12px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:4px 8px;margin-top:6px;display:inline-block;user-select:all}',
      '.nnk-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}',
      '.nnk-log{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-2);padding:6px 10px;font-size:12px;max-height:130px;overflow:auto;color:var(--dsw-alias-label-secondary);line-height:1.6}',
      '.nnk-online-events .nnk-online-title{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.nnk-log-row{display:grid;grid-template-columns:7.5ch minmax(0,1fr);gap:10px;padding:6px 0;line-height:1.6}',
      '.nnk-log-row+.nnk-log-row{border-top:1px solid var(--dsw-alias-border-l2)}',
      '.nnk-log-row .nnk-break{word-break:normal}',
      '.nnk-log-time{font-variant-numeric:tabular-nums;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}',
      '.nnk-log-time span,.nnk-log-time strong{display:block}.nnk-log-time strong{color:var(--dsw-alias-state-error-primary)}',
      '.nnk-log-row summary{cursor:pointer}',
      '.nnk-online-report{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:10px 12px;margin:8px 0;user-select:text}',
      '.nnk-online-report .nnk-row{margin:6px 0;gap:6px;align-items:center}.nnk-online-report summary{cursor:pointer}',
      '.nnk-phaseline{font-size:13px;margin-top:8px}',
      '.nnk-break{overflow-wrap:anywhere;word-break:break-all}',
      /* 房间大厅弹窗:房号牌 + 座位网格 */
      '.nnk-rm-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.nnk-rm-head .nnk-badge{margin-right:0}',
      '.nnk-rm-code{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-rs);background:var(--dsw-alias-bg-layer-2)}',
      '.nnk-rm-code .nnk-rm-codelabel{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.nnk-rm-code .nnk-rm-codeval{font-family:Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:3px;color:var(--dsw-alias-label-primary);user-select:all}',
      '.nnk-rm-code .nnk-copy{margin-top:0}',
      '.nnk-rm-seats,.nnk-rm-queue{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin-top:8px}',
      '.nnk-seat{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 6px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-rs);background:var(--dsw-alias-bg-layer-2);min-width:0;text-align:center}',
      '.nnk-seat-avatar{width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:600;color:#fff;flex:none}',
      '.nnk-seat-name{font-size:12px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}',
      '.nnk-seat-state{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.nnk-seat-host .nnk-seat-avatar{box-shadow:0 0 0 2px var(--dsw-alias-brand-primary)}',
      '.nnk-seat-empty{border-style:dashed;background:transparent;opacity:.65}',
      '.nnk-seat-empty .nnk-seat-avatar{background:transparent!important;font-size:20px}',
      '.nnk-seat-queued{border-style:dashed}',
      '.nnk-rm-ops{margin-top:12px;padding-top:4px;border-top:1px solid var(--dsw-alias-border-l2)}',
      '.nnk-rm-ops .nnk-submit{width:100%;margin-top:10px}',
      /* 邀请码列表(一客一张):每行自带状态与操作,回执码入口常驻 */
      '.nnk-inv-box{margin-top:10px}',
      '.nnk-inv-row{margin-top:6px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-rs);background:var(--dsw-alias-bg-layer-2)}',
      '.nnk-inv-head{display:flex;align-items:center;gap:4px;flex-wrap:wrap}',
      '.nnk-inv-head .nnk-smallbtn{margin:0 0 0 4px}',
      '.nnk-inv-id{font-family:Consolas,monospace;font-size:12px;font-weight:700;color:var(--dsw-alias-brand-primary);flex:none}',
      '.nnk-inv-state{font-size:12px;color:var(--dsw-alias-label-secondary);margin-right:auto;min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.nnk-inv-ans{margin-top:6px}',
      '.nnk-inv-ans .nnk-label{margin-top:4px}'
    ].join('\n');
    CSS += '\n' + ".nnk-scope{display:contents}\n.nnk-glyph-modern,.nnk-modern-only,.nnk-tab-pill,.nnk-skill-toggle{display:none}\n.nnk-glyph{display:inline}\n.nnk-modern .nnk-glyph-classic{display:none}\n.nnk-modern .nnk-glyph-modern{display:inline-block;width:16px;height:16px;vertical-align:-3px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}\n.nnk-scope button:focus-visible,.nnk-scope input:focus-visible,.nnk-scope textarea:focus-visible,.nnk-scope select:focus-visible,.nnk-scope [tabindex]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}\n.nnk-appearancebar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;min-height:30px}\n.nnk-identity{font-size:12px;font-weight:650;letter-spacing:1.3px;color:var(--dsw-alias-label-secondary)}\n.nnk-appearance-switch{display:inline-flex;gap:2px;margin-left:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:2px;background:var(--dsw-alias-bg-layer-1);flex:none}\n.nnk-appearance-switch button{border:0;border-radius:5px;padding:4px 10px;font:inherit;font-size:11px;line-height:1.5;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .18s,color .18s}\n.nnk-appearance-switch button[aria-pressed=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}\n.nnk-scope .nnk-wrap{box-sizing:border-box;overflow-anchor:none;transition:none}\n.nnk-scope .nnk-panel{max-width:calc(100vw - 24px)}\n.nnk-modern .nnk-modern-only{display:block}\n.nnk-modern .nnk-wrap{--nnk-r:14px;--nnk-rs:9px;--nnk-gap:16px;--nnk-t:.18s ease;max-width:940px;padding:20px 24px 28px;color:var(--dsw-alias-label-primary);line-height:1.65}\n.nnk-modern .nnk-appearancebar{margin-bottom:18px}\n.nnk-modern .nnk-tabs{position:relative;isolation:isolate;display:flex;flex-wrap:nowrap;gap:4px;overflow-x:auto;scrollbar-width:thin;margin-bottom:20px;padding:6px;border-radius:12px;background:var(--dsw-alias-bg-layer-1)}\n.nnk-modern .nnk-tab{position:relative;z-index:1;flex:none;display:inline-flex;align-items:center;gap:7px;padding:8px 13px;border-radius:9px;font-size:12px}\n.nnk-modern .nnk-tab.nnk-active{background:transparent;color:var(--dsw-alias-label-primary);font-weight:600}\n.nnk-modern .nnk-tab-pill{display:block;position:absolute;top:6px;left:0;height:calc(100% - 12px);border:1px solid var(--dsw-alias-border-l2);box-sizing:border-box;border-radius:9px;background:var(--dsw-alias-bg-layer-2);opacity:0;pointer-events:none;transition:transform .28s cubic-bezier(.22,1,.36,1),width .28s cubic-bezier(.22,1,.36,1)}\n.nnk-modern .nnk-card,.nnk-modern .nnk-group{padding:22px 24px;border-color:var(--dsw-alias-border-l2);box-shadow:none}\n.nnk-modern .nnk-label{font-size:12px;line-height:1.65;font-weight:550;color:var(--dsw-alias-label-primary);margin:20px 0 8px;overflow-wrap:anywhere}\n.nnk-modern .nnk-input,.nnk-modern .nnk-textarea{padding:10px 12px;font-size:12px;line-height:1.8;background:var(--dsw-alias-bg-layer-2);border-radius:8px}\n.nnk-modern .nnk-textarea{min-height:48px}\n.nnk-modern .nnk-code{min-height:140px}\n.nnk-modern .nnk-input:focus,.nnk-modern .nnk-textarea:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:none}\n.nnk-modern .nnk-input::placeholder,.nnk-modern .nnk-textarea::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}\n.nnk-modern .nnk-radios{gap:7px}\n.nnk-modern .nnk-radio{border-radius:8px;padding:8px 12px;font-size:12px;line-height:1.6;background:var(--dsw-alias-bg-layer-1)}\n.nnk-modern .nnk-radio.nnk-radio-on{color:var(--dsw-alias-brand-primary);border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-1))}\n.nnk-modern .nnk-hint{font-size:11px;line-height:1.8}\n.nnk-modern .nnk-submit{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:11px 20px;font-size:12px;border-radius:9px;margin-top:22px;transition:filter .18s,opacity .18s,transform .18s}\n.nnk-modern .nnk-smallbtn,.nnk-modern .nnk-copy{padding:6px 10px;font-size:11px;line-height:1.6;border-radius:7px;transition:background .18s,border-color .18s,color .18s}\n.nnk-modern .nnk-smallbtn:hover:not(:disabled),.nnk-modern .nnk-copy:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}\n.nnk-modern button:active:not(:disabled){transform:scale(.98)}\n.nnk-modern .nnk-taskrow{padding:16px;border-radius:11px}\n.nnk-modern .nnk-taskmeta{line-height:1.8}\n.nnk-modern .nnk-dash{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px}\n.nnk-modern .nnk-dash .nnk-card{padding:18px}\n.nnk-modern .nnk-modal{padding:22px 24px;border-radius:16px}\n.nnk-modern .nnk-modal-mask{padding:12px}\n.nnk-modern .nnk-panel-head{padding:10px 12px}\n.nnk-modern .nnk-panel-body{overflow-anchor:none}\n.nnk-modern .nnk-page{animation:none}\n.nnk-skill-head{display:flex;gap:6px;align-items:center;margin-bottom:4px}\n.nnk-skill-fields{min-width:0}\n.nnk-modern .nnk-skill{padding:0!important;margin:12px 0!important;overflow:hidden;border-radius:11px;box-shadow:none}\n.nnk-modern .nnk-skill-head{padding:10px 12px;margin-bottom:0;gap:5px}\n.nnk-modern .nnk-skill-head>b{display:none}\n.nnk-modern .nnk-skill-head .nnk-smallbtn{display:inline-flex;align-items:center;justify-content:center;min-width:28px;padding:4px 6px;margin:0}\n.nnk-modern .nnk-skill-toggle{display:flex;align-items:center;gap:9px;flex:1;min-width:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);padding:4px 2px;font:inherit;font-size:12px;text-align:left;cursor:pointer}\n.nnk-skill-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.nnk-skill-number{font-size:10px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);flex:none}\n.nnk-skill-chevron{display:block;width:6px;height:6px;border-right:1.65px solid currentColor;border-top:1.65px solid currentColor;transform:rotate(45deg);margin:0 4px;transition:transform .3s cubic-bezier(.22,1,.36,1);flex:none}\n.nnk-skill-toggle[aria-expanded=true] .nnk-skill-chevron{transform:rotate(135deg)}\n.nnk-modern .nnk-skill-body{display:block;height:auto;overflow:hidden;opacity:1;transition:none}\n.nnk-modern .nnk-skill-body.nnk-skill-closed{height:0;opacity:0;visibility:hidden;transition:none}\n.nnk-modern .nnk-skill-inner{overflow:hidden;min-height:0}\n.nnk-modern .nnk-skill-fields{padding:4px 14px 14px}\n.nnk-modern .nnk-skill-fields .nnk-textarea{background:var(--dsw-alias-bg-layer-1)}\n.nnk-modern .nnk-skill-fields .nnk-input{background:var(--dsw-alias-bg-layer-1)}\n.nnk-modern .nnk-skill-fields .nnk-input:last-child{background:var(--dsw-alias-bg-layer-2);font-size:11px}\n@media(max-width:650px){.nnk-modern .nnk-wrap{padding:12px 10px 20px}.nnk-modern .nnk-host-frame{padding-left:12px!important}.nnk-modern .nnk-tabs{padding:5px;gap:2px}.nnk-modern .nnk-tab{padding:7px 9px;font-size:11px}.nnk-modern .nnk-tab-pill{top:5px;height:calc(100% - 10px)}.nnk-modern .nnk-card,.nnk-modern .nnk-group{padding:18px 14px}.nnk-modern .nnk-modal{padding:18px 14px}.nnk-modern .nnk-modal-mask{padding:10px}.nnk-modern .nnk-identity{font-size:11px;letter-spacing:1px}.nnk-modern .nnk-appearancebar{gap:8px;margin-bottom:12px}.nnk-modern .nnk-skill-head{padding:8px}.nnk-modern .nnk-skill-toggle{gap:5px}}\n@media(prefers-reduced-motion:reduce){.nnk-scope *,.nnk-scope *::before,.nnk-scope *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}\n@media(max-width:650px){.nnk-classic .nnk-dash{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))}}\n\n.nnk-motion-snapshot,.nnk-motion-snapshot *{pointer-events:none!important;animation:none!important;transition:none!important}\n";
    CSS += '\n' + ".nnk-form-fields,.nnk-submit-area,.nnk-description-head,.nnk-description-body,.nnk-description-editor{display:contents}\n.nnk-description-toggle,.nnk-description-summary,.nnk-skill-excerpt{display:none}\n.nnk-modern .nnk-wrap{max-width:960px;padding:24px 24px 36px;font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif;font-size:13px;line-height:1.65}\n.nnk-modern .nnk-appearancebar{margin-bottom:20px;min-height:34px}\n.nnk-modern .nnk-identity{font-size:14px;font-weight:650;letter-spacing:1.4px;color:var(--dsw-alias-label-primary)}\n.nnk-modern .nnk-tabs{padding:10px 14px;margin-bottom:0;border-radius:16px 16px 0 0;gap:4px}\n.nnk-modern .nnk-tab{padding:8px 14px;font-size:13px}\n.nnk-modern .nnk-tab-pill{top:10px;height:calc(100% - 20px)}\n.nnk-modern .nnk-page{border:1px solid var(--dsw-alias-border-l2);border-top:0;border-radius:0 0 16px 16px;background:var(--dsw-alias-bg-layer-1);padding:28px 30px 30px;min-width:0}\n.nnk-modern .nnk-task-form{padding:0;border:0;box-shadow:none;margin:0;border-radius:0;background:transparent}\n.nnk-modern .nnk-task-heading{margin-bottom:26px}\n.nnk-modern .nnk-task-heading>b{display:block;font-size:22px;line-height:1.4;font-weight:600;letter-spacing:-.3px}\n.nnk-modern .nnk-task-heading>.nnk-hint{display:block;font-size:12px;line-height:1.8;margin-top:8px}\n.nnk-modern .nnk-form-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:22px 20px;align-items:start}\n.nnk-modern .nnk-form-fields>*{grid-column:1/-1;min-width:0}\n.nnk-modern .nnk-form-fields>.nnk-field-compact{grid-column:auto;display:flex;flex-direction:column;align-self:stretch}\n.nnk-modern .nnk-task-form .nnk-label{font-size:13px;line-height:1.65;font-weight:550;margin:0 0 8px;color:var(--dsw-alias-label-primary)}\n.nnk-modern .nnk-label-detail{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary);margin-left:6px;letter-spacing:0}\n.nnk-modern .nnk-field-compact .nnk-label-detail{display:block;margin-left:0;font-size:11px;line-height:1.65}\n.nnk-modern .nnk-field-compact>.nnk-label{margin-bottom:8px}\n.nnk-modern .nnk-textarea,.nnk-modern .nnk-input{font-size:13px;line-height:1.75;padding:10px 12px;border-radius:8px}\n.nnk-modern .nnk-field-compact>.nnk-textarea{display:block;height:46px;min-height:46px;resize:vertical;margin-top:auto}\n.nnk-modern .nnk-description-editor>.nnk-textarea{display:block;min-height:108px}\n.nnk-modern .nnk-description-editor>.nnk-code{min-height:150px}\n.nnk-modern .nnk-radio{position:relative;font-size:12px;padding:8px 12px}\n.nnk-modern .nnk-radio-input{position:absolute;left:12px;top:50%;transform:translateY(-50%);width:1px;height:1px;opacity:0;clip-path:inset(50%)}\n.nnk-modern .nnk-radio:has(.nnk-radio-input:focus-visible){outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}\n.nnk-modern .nnk-choices[data-nnk-choice=\"类型\"],.nnk-modern .nnk-choices[data-nnk-choice=\"写法版本\"],.nnk-modern .nnk-choices[data-nnk-choice=\"写入方式\"]{padding-top:23px;border-top:1px solid var(--dsw-alias-border-l2);margin-top:2px}\n.nnk-modern .nnk-form-fields>.nnk-label{margin-bottom:-14px}\n.nnk-modern .nnk-form-fields>.nnk-hint{margin-top:-10px;font-size:12px}\n.nnk-modern .nnk-description-head{display:flex;align-items:flex-start;gap:12px;margin-bottom:8px}\n.nnk-modern .nnk-description-head>.nnk-label{margin:0;flex:1;min-width:0;cursor:pointer}\n.nnk-modern .nnk-description-toggle{display:flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);padding:0;cursor:pointer}\n.nnk-modern .nnk-description-toggle:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}\n.nnk-description-toggle[aria-expanded=true] .nnk-skill-chevron{transform:rotate(135deg)}\n.nnk-modern .nnk-description-body{position:relative;display:block;height:auto;overflow:hidden;opacity:1;visibility:visible}\n.nnk-modern .nnk-description-editor{display:block;opacity:1;transition:opacity .16s ease}\n.nnk-modern .nnk-description-summary{display:flex;align-items:center;position:absolute;inset:0 0 auto;height:60px;box-sizing:border-box;padding:9px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.7;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .16s ease;overflow:hidden}\n.nnk-modern .nnk-description-excerpt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere}\n.nnk-modern .nnk-description-body.nnk-skill-closed{height:60px;opacity:1;visibility:visible}\n.nnk-modern .nnk-description-body.nnk-skill-closed>.nnk-description-editor{opacity:0;pointer-events:none}\n.nnk-modern .nnk-description-body.nnk-skill-closed>.nnk-description-summary{opacity:1;visibility:visible}\n.nnk-modern .nnk-skill{margin:0!important;border-radius:11px}\n.nnk-modern .nnk-skill-head{padding:12px 14px;gap:7px}\n.nnk-modern .nnk-skill-toggle{font-size:13px;align-items:center;gap:10px}\n.nnk-modern .nnk-skill-caption{display:block;min-width:0;flex:1}\n.nnk-modern .nnk-skill-title{display:block;font-weight:550}\n.nnk-modern .nnk-skill-excerpt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;line-height:1.7;font-weight:400;color:var(--dsw-alias-label-secondary);margin-top:3px}\n.nnk-modern .nnk-skill-fields{padding:4px 16px 16px}\n.nnk-modern .nnk-skill-fields>.nnk-input:first-child{margin-bottom:10px!important}\n.nnk-modern .nnk-skill-fields>.nnk-textarea{min-height:112px!important}\n.nnk-modern .nnk-skill-fields>.nnk-input:last-child{margin-top:10px!important;font-size:12px}\n.nnk-modern .nnk-form-fields>.nnk-smallbtn{justify-self:start;margin:0}\n.nnk-modern .nnk-submit-area{display:flex;flex-wrap:wrap;align-items:center;gap:16px 24px;margin-top:28px;padding-top:22px;border-top:1px solid var(--dsw-alias-border-l2)}\n.nnk-modern .nnk-submit-area>.nnk-submit{margin:0;padding:12px 22px;font-size:13px;order:2;margin-left:auto}\n.nnk-modern .nnk-submit-area>.nnk-hint{flex:1 1 290px;margin:0;font-size:11px;line-height:1.8;order:1}\n.nnk-modern .nnk-submit-area>.nnk-err{flex-basis:100%;margin:0;order:0}\n.nnk-modern .nnk-taskrow{font-size:13px}\n.nnk-modern .nnk-page>.nnk-card:not(.nnk-task-form){box-shadow:none}\n@media(max-width:650px){.nnk-modern .nnk-wrap{padding:14px 10px 24px}.nnk-modern .nnk-appearancebar{padding:0 6px;margin-bottom:14px}.nnk-modern .nnk-tabs{padding:8px 7px;border-radius:13px 13px 0 0}.nnk-modern .nnk-tab{font-size:12px;padding:8px 10px;gap:5px}.nnk-modern .nnk-tab-pill{top:8px;height:calc(100% - 16px)}.nnk-modern .nnk-page{padding:22px 18px 24px;border-radius:0 0 13px 13px}.nnk-modern .nnk-task-heading>b{font-size:20px}.nnk-modern .nnk-form-fields{gap:20px 16px}.nnk-modern .nnk-field-compact>.nnk-label{min-height:0}.nnk-modern .nnk-label-detail{font-size:11px}.nnk-modern .nnk-submit-area>.nnk-submit{flex:1 1 100%;width:100%}.nnk-modern .nnk-skill-head{padding:10px;gap:3px}}\n@media(prefers-reduced-motion:reduce){.nnk-description-editor,.nnk-description-summary{transition:none!important}}\n";
    CSS += '\n' + "/* Shared presentation styles; classic wrappers do not alter layout. */\n.nnk-settings-section,.nnk-task-skills{display:contents}\n.nnk-modal:focus{outline:none}\n.nnk-scope .nnk-panel{max-height:min(var(--nnk-panel-limit,560px),calc(100vh - var(--nnk-panel-y,8px) - 12px))!important}\n.nnk-scope .nnk-panel-body{box-sizing:border-box;min-height:0}\n.nnk-modern .nnk-card,.nnk-modern .nnk-group{box-shadow:none}\n.nnk-modern .nnk-hint{font-size:12px;line-height:1.75}\n.nnk-modern .nnk-smallbtn,.nnk-modern .nnk-copy{font-size:12px;line-height:1.55}\n.nnk-modern .nnk-smallbtn:disabled{opacity:.45;cursor:default}\n.nnk-modern .nnk-badge{font-size:11px;line-height:1.6;padding:3px 8px;border-radius:6px;white-space:normal}\n.nnk-modern .nnk-mini{min-height:100px;font-size:13px;line-height:1.75;padding:12px;border-radius:8px}\n.nnk-modern .nnk-mini:focus{border-color:var(--dsw-alias-brand-primary)}\n.nnk-modern .nnk-note{padding:10px 12px;line-height:1.75;overflow-wrap:anywhere}\n.nnk-modern .nnk-cmd{max-width:100%;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8;padding:12px}\n.nnk-modern .nnk-online-dashboard{display:flex;flex-direction:column;align-items:stretch;gap:18px;min-width:0}\n.nnk-modern .nnk-online-dashboard>.nnk-card{margin:0}\n.nnk-modern .nnk-online-notice{padding:14px 18px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.7}\n.nnk-modern .nnk-online-notice .nnk-hint{margin-top:5px}\n.nnk-modern .nnk-online-status{padding:18px 20px}\n.nnk-modern .nnk-online-title{font-size:14px;font-weight:600;margin-bottom:10px}\n.nnk-modern .nnk-online-runtime{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:center}\n.nnk-modern .nnk-online-runtime>*{grid-column:1/-1;margin-top:0}\n.nnk-modern .nnk-online-runtime>:first-child{grid-column:1;grid-row:1}\n.nnk-modern .nnk-online-runtime>.nnk-row{grid-column:2;grid-row:1;margin:0}\n.nnk-modern .nnk-online-runtime>.nnk-row button{margin:0}\n.nnk-modern .nnk-online-runtime>.nnk-phaseline{font-size:12px}\n.nnk-modern .nnk-online-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px}\n.nnk-modern .nnk-online-actions>.nnk-card{margin:0;padding:20px;min-width:0}\n.nnk-modern .nnk-online-primary>.nnk-hint{margin:10px 0 14px}\n.nnk-modern .nnk-online-primary>.nnk-row{gap:8px;margin-top:14px}\n.nnk-modern .nnk-online-primary .nnk-submit{font-size:12px;padding:10px 16px}\n.nnk-modern .nnk-online-primary>.nnk-input{font-variant-numeric:tabular-nums}\n.nnk-modern .nnk-online-primary>.nnk-copy{margin-right:6px}\n.nnk-modern .nnk-online-primary .nnk-danger{margin-left:auto}\n.nnk-modern .nnk-online-diagnostics{gap:16px}\n.nnk-modern .nnk-online-diagnostics>.nnk-card{margin:0;padding:20px;min-width:0}\n.nnk-modern .nnk-online-events .nnk-log{margin-top:12px;max-height:200px;padding:10px 12px;font-size:12px;line-height:1.9}\n.nnk-modern .nnk-online-events .nnk-log>.nnk-hint{margin:0}\n.nnk-modern .nnk-fold-head{display:flex;align-items:center;min-height:24px;font-size:13px;line-height:1.7;border-radius:4px}\n.nnk-modern .nnk-fold-head>b{display:flex;align-items:center;gap:5px}\n.nnk-modern .nnk-settings{padding:0;border:0;background:transparent}\n.nnk-modern .nnk-settings-section{display:block;padding:22px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;margin:0 0 16px;background:var(--dsw-alias-bg-layer-1);min-width:0}\n.nnk-modern .nnk-settings-section:last-child{margin-bottom:0}\n.nnk-modern .nnk-settings-heading{margin-top:0!important;line-height:1.7}\n.nnk-modern .nnk-settings-heading>b{display:block;font-size:15px;font-weight:600}\n.nnk-modern .nnk-settings-heading>.nnk-hint{display:block;margin:6px 0 14px}\n.nnk-modern .nnk-settings-section>.nnk-input{margin-top:12px}\n.nnk-modern .nnk-settings-section>.nnk-hint{margin-top:10px}\n.nnk-modern .nnk-settings-section>.nnk-radio{margin-top:8px!important;padding:12px}\n.nnk-modern .nnk-settings-section>.nnk-radio input{margin-right:6px;vertical-align:middle}\n.nnk-modern .nnk-settings-section>.nnk-radio .nnk-break{overflow-wrap:anywhere;word-break:normal}\n.nnk-modern .nnk-maintenance-row{padding-top:16px;margin-top:14px;border-top:1px solid var(--dsw-alias-border-l2)}\n.nnk-modern .nnk-settings-section>.nnk-maintenance-row:first-of-type{margin-top:0}\n.nnk-modern .nnk-maintenance-row>div:first-child{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}\n.nnk-modern .nnk-maintenance-row>div:first-child>.nnk-hint{margin:0}\n.nnk-modern .nnk-settings-about{padding:4px 0 0;border:0;background:transparent}\n.nnk-modern .nnk-settings>.nnk-err,.nnk-modern .nnk-settings>.nnk-ok{margin:0 0 16px}\n.nnk-modern .nnk-task-list{min-width:0}\n.nnk-modern .nnk-task-list>.nnk-hint:first-child{margin:0 0 18px}\n.nnk-modern .nnk-task-list>.nnk-label{margin:24px 0 12px}\n.nnk-modern .nnk-task-list .nnk-taskrow{padding:20px;border-radius:12px;margin-bottom:16px;overflow-wrap:anywhere}\n.nnk-modern .nnk-task-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}\n.nnk-modern .nnk-task-title>.nnk-badge{margin:0}\n.nnk-modern .nnk-task-title>b{font-size:15px;overflow-wrap:anywhere}\n.nnk-modern .nnk-task-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin-top:14px}\n.nnk-modern .nnk-task-actions>.nnk-smallbtn{margin:0}\n.nnk-modern .nnk-task-actions>.nnk-danger{margin-left:auto}\n.nnk-modern .nnk-smallbtn.nnk-danger{color:var(--dsw-alias-state-error-primary)}\n.nnk-modern .nnk-task-skills{display:block;margin:20px 0 0 7px;padding-left:19px;border-left:1px solid var(--dsw-alias-border-l2)}\n.nnk-modern .nnk-task-skill{position:relative;padding:14px!important;margin:0 0 10px!important;border-radius:9px;background:var(--dsw-alias-bg-layer-2)}\n.nnk-modern .nnk-task-skill:before{content:\"\";position:absolute;left:-20px;top:27px;width:19px;height:1px;background:var(--dsw-alias-border-l2);pointer-events:none}\n.nnk-modern .nnk-task-skill-head{flex-wrap:wrap;row-gap:8px!important}\n.nnk-modern .nnk-task-skill-head>b{font-size:13px!important;overflow-wrap:anywhere}\n.nnk-modern .nnk-task-skill-head>.nnk-badge{margin-right:2px}\n.nnk-modern .nnk-task-skill-head>.nnk-smallbtn{margin:0}\n.nnk-modern .nnk-task-skill>.nnk-hint{margin-top:10px}\n.nnk-modern .nnk-task-skill .nnk-fbrow{padding:6px 10px;margin-top:8px;line-height:1.7;border-left-width:2px}\n.nnk-modern .nnk-task-feedback{margin-top:16px;padding-top:14px;border-top:1px solid var(--dsw-alias-border-l2)}\n.nnk-modern .nnk-task-feedback>.nnk-hint{margin-top:0}\n.nnk-modern .nnk-task-feedback>.nnk-smallbtn{margin-top:10px}\n.nnk-modern .nnk-history-overview{padding:0;border:0;background:transparent}\n.nnk-modern .nnk-history-overview>b{display:block;font-size:17px;margin-bottom:16px}\n.nnk-modern .nnk-history-overview .nnk-taskrow{margin:0 0 14px;padding:18px 20px}\n.nnk-modern .nnk-history-heading{display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n.nnk-modern .nnk-history-heading>b{font-size:14px;overflow-wrap:anywhere}\n.nnk-modern .nnk-history-heading>.nnk-badge{margin:0!important}\n.nnk-modern .nnk-history-detail{padding:20px;background:var(--dsw-alias-bg-layer-2)}\n.nnk-modern .nnk-history-detail>b{display:block;font-size:15px;overflow-wrap:anywhere}\n.nnk-modern .nnk-history-note{align-items:center!important}\n.nnk-modern .nnk-history-note>.nnk-note{flex:1;min-width:0}\n.nnk-modern .nnk-tool-result{padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;line-height:1.75;min-width:0}\n.nnk-modern .nnk-tool-result>.nnk-note{margin-top:12px;font-size:12px}\n.nnk-modern .nnk-modal-mask{box-sizing:border-box;padding:24px;overscroll-behavior:contain}\n.nnk-modern .nnk-modal{position:relative;box-sizing:border-box;width:680px;max-width:100%;max-height:calc(100dvh - 48px);padding:26px 28px;border-radius:16px;box-shadow:none;overscroll-behavior:contain;scrollbar-gutter:stable}\n.nnk-modern .nnk-modal-close{display:flex;align-items:center;justify-content:center;position:absolute;right:20px;top:20px;width:28px;height:28px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit}\n.nnk-modern .nnk-modal-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}\n.nnk-modern .nnk-modal>.nnk-modal-title,.nnk-modern .nnk-modal>.nnk-rm-head{padding-right:34px}\n.nnk-modern .nnk-modal-title{font-size:18px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}\n.nnk-modern .nnk-modal>.nnk-modal-title{padding-bottom:18px;margin-bottom:0;border-bottom:1px solid var(--dsw-alias-border-l2)}\n.nnk-modern .nnk-modal-body{padding-top:8px}\n.nnk-modern .nnk-modal .nnk-label{margin:18px 0 8px}\n.nnk-modern .nnk-modal .nnk-code{white-space:pre-wrap;overflow-wrap:anywhere;min-height:110px;font-size:12px}\n.nnk-modern .nnk-modal-actions{gap:10px;margin-top:22px;padding-top:16px;border-top:1px solid var(--dsw-alias-border-l2)}\n.nnk-modern .nnk-modal-actions>.nnk-copy{margin-top:0}\n.nnk-modern .nnk-modal-actions>.nnk-copy:last-child{margin-left:auto}\n.nnk-modern .nnk-rm-head{gap:12px;align-items:flex-start}\n.nnk-modern .nnk-rm-head>.nnk-modal-title{margin:0}\n.nnk-modern .nnk-rm-code{margin-top:20px;padding:15px 16px;border-radius:10px;gap:12px}\n.nnk-modern .nnk-rm-codeval{font-size:26px;letter-spacing:4px}\n.nnk-modern .nnk-rm-code>.nnk-copy{margin-left:auto}\n.nnk-modern .nnk-rm-seats,.nnk-modern .nnk-rm-queue{grid-template-columns:repeat(auto-fit,minmax(min(100%,128px),1fr));gap:10px;margin-top:16px}\n.nnk-modern .nnk-rm-queue{grid-template-columns:repeat(auto-fill,minmax(min(100%,128px),1fr))}\n.nnk-modern .nnk-seat{padding:14px 8px;gap:8px;border-radius:10px}\n.nnk-modern .nnk-seat-avatar{width:38px;height:38px;font-size:15px}\n.nnk-modern .nnk-seat-name{font-size:12px;font-weight:550}\n.nnk-modern .nnk-rm-ops{margin-top:22px;padding-top:4px}\n.nnk-modern .nnk-rm-ops>.nnk-hint{padding:12px 0}\n.nnk-modern .nnk-rm-ops .nnk-radios{gap:8px}\n.nnk-modern .nnk-rm-ops .nnk-radio{font-size:12px}\n.nnk-modern .nnk-inv-box{margin-top:20px}\n.nnk-modern .nnk-inv-row{padding:14px;margin-top:10px;border-radius:10px}\n.nnk-modern .nnk-inv-head{gap:8px}\n.nnk-modern .nnk-inv-head .nnk-smallbtn{margin:0}\n.nnk-modern .nnk-inv-state{white-space:normal;overflow-wrap:anywhere}\n.nnk-modern .nnk-panel{box-sizing:border-box;border-radius:14px;box-shadow:none}\n.nnk-modern .nnk-panel-head{padding:12px 14px;gap:12px;flex-shrink:0}\n.nnk-modern .nnk-panel-title{font-size:13px;line-height:1.6}\n.nnk-modern .nnk-panel-close{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:6px;flex-shrink:0}\n.nnk-modern .nnk-panel-close:hover{background:var(--dsw-alias-bg-layer-2)}\n.nnk-modern .nnk-panel-body{padding:16px;min-height:0;overscroll-behavior:contain}\n.nnk-modern .nnk-panel .nnk-wrap{padding:0!important;height:auto}\n.nnk-modern .nnk-panel .nnk-page{padding:18px 14px}\n.nnk-modern .nnk-panel .nnk-tabs{padding:10px 6px}\n.nnk-modern .nnk-panel .nnk-tab{padding:7px 9px;font-size:12px}\n.nnk-modern .nnk-panel .nnk-appearancebar{margin-bottom:14px}\n.nnk-modern .nnk-panel .nnk-online-actions{grid-template-columns:minmax(0,1fr)}\n.nnk-modern .nnk-panel .nnk-settings-section,.nnk-modern .nnk-panel .nnk-online-actions>.nnk-card,.nnk-modern .nnk-panel .nnk-online-diagnostics>.nnk-card{padding:16px}\n.nnk-modern .nnk-panel .nnk-task-list .nnk-taskrow{padding:14px}\n.nnk-modern .nnk-panel .nnk-task-skills{padding-left:12px;margin-left:3px}\n.nnk-modern .nnk-panel .nnk-task-skill:before{left:-13px;width:12px}\n@media(max-width:650px){\n.nnk-modern .nnk-settings-section{padding:18px 16px}\n.nnk-modern .nnk-online-notice{padding:12px 14px}\n.nnk-modern .nnk-online-status,.nnk-modern .nnk-online-actions>.nnk-card,.nnk-modern .nnk-online-diagnostics>.nnk-card{padding:16px}\n.nnk-modern .nnk-online-runtime{column-gap:8px}\n.nnk-modern .nnk-task-list .nnk-taskrow{padding:16px}\n.nnk-modern .nnk-task-skills{padding-left:12px;margin-left:3px}\n.nnk-modern .nnk-task-skill{padding:12px!important}\n.nnk-modern .nnk-task-skill:before{left:-13px;width:12px}\n.nnk-modern .nnk-modal-mask{padding:12px}\n.nnk-modern .nnk-modal{padding:20px 16px;max-height:calc(100dvh - 24px);border-radius:12px}\n.nnk-modern .nnk-modal-title{font-size:16px}\n.nnk-modern .nnk-modal-actions>.nnk-copy{max-width:100%;text-align:left}\n.nnk-modern .nnk-rm-codeval{font-size:22px}\n.nnk-modern .nnk-rm-seats,.nnk-modern .nnk-rm-queue{grid-template-columns:repeat(auto-fit,minmax(min(100%,116px),1fr))}\n.nnk-modern .nnk-rm-queue{grid-template-columns:repeat(auto-fill,minmax(min(100%,116px),1fr))}\n.nnk-modern .nnk-modal-close{top:16px;right:12px}\n.nnk-modern .nnk-seat{padding:12px 6px}\n.nnk-modern .nnk-inv-row{padding:12px}\n}\n\n";
    CSS += '\n.nnk-scope .nnk-online-runtime>.nnk-row{flex-wrap:wrap}\n@media(max-width:650px){.nnk-modern .nnk-online-runtime{grid-template-columns:minmax(0,1fr)}.nnk-modern .nnk-online-runtime>.nnk-row{grid-column:1;grid-row:auto}}\n';
    CSS += '\n' + [
      '.nnk-history-detail{--history-line:var(--nnp-line,var(--dsw-alias-border-l2));--history-fill:var(--nnp-field,var(--dsw-alias-bg-layer-1));--history-tint:var(--nnp-raised,var(--dsw-alias-bg-layer-2));--history-sub:var(--nnp-muted,var(--dsw-alias-label-secondary));--history-primary:var(--nnp-accent,var(--dsw-alias-brand-primary));--history-text:var(--nnp-strong,var(--dsw-alias-label-primary));min-width:0;scroll-margin:12px;overflow-wrap:anywhere;font-size:14px;line-height:1.65}',
      '.nnk-history-line,.nnk-history-filters,.nnk-history-tabs{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0}',
      '.nnk-history-line>strong{font-size:17px;color:var(--history-text)}',
      '.nnk-history-title .nnk-history-muted,.nnk-history-actions{margin-left:auto}',
      '.nnk-history-actions{display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.nnk-history-detail .nnk-history-actions .nnk-history-check{color:var(--history-primary)}',
      '.nnk-history-actions .nnk-history-check:hover{text-decoration:underline}',
      '.nnk-history-muted,.nnk-history-path,.nnk-history-time{font-size:12px;color:var(--history-sub)}',
      '.nnk-history-tabs{gap:20px;margin:12px 0 10px;border-bottom:1px solid var(--history-line)}',
      '.nnk-history-detail .nnk-history-tabs button,.nnk-history-detail .nnk-history-actions button{display:inline-flex;align-items:center;gap:6px;padding:7px 0;background:none;color:var(--history-sub);font:inherit;cursor:pointer;border:0;border-radius:0}',
      '.nnk-history-detail .nnk-history-tabs button{margin-bottom:-1px;border-bottom:2px solid transparent}',
      '.nnk-history-detail .nnk-history-tabs button[aria-pressed=true]{color:var(--history-primary);border-color:currentColor;font-weight:600}',
      '.nnk-history-tabs span,.nnk-history-version{background:var(--history-tint);font-size:12px;font-variant-numeric:tabular-nums;border-radius:5px;padding:1px 7px;color:var(--history-sub)}',
      '.nnk-history-version[data-match]{background:var(--nnp-selected,color-mix(in srgb,var(--history-primary) 10%,transparent));color:var(--nnp-selected-ink,var(--history-primary))}',
      '.nnk-history-filters{margin-top:12px}',
      '.nnk-history-filters :is(input,select){min-width:0;max-width:100%;height:34px;padding:5px 9px;color:var(--history-text);background:var(--history-fill);border:1px solid var(--history-line);border-radius:6px;font:inherit;font-size:13px}',
      '.nnk-history-filters input{flex:1 1 155px}',
      '.nnk-history-filters select{flex:0 1 118px}',
      '.nnk-history-detail :is(button,input,select):focus-visible{outline:2px solid var(--history-primary);outline-offset:2px}',
      '.nnk-history-detail button:disabled{opacity:.5;cursor:default}',
      '.nnk-history-count{margin:9px 0;min-height:28px}',
      '.nnk-history-count>span{margin-right:auto;font-variant-numeric:tabular-nums}',
      '.nnk-history-detail .nnk-history-list{list-style:none;margin:0;padding:0;border:1px solid var(--history-line);border-radius:8px;background:var(--history-fill)}',
      '.nnk-history-list .nnk-history-item{display:block;padding:12px 14px;margin:0;min-width:0}',
      '.nnk-history-list .nnk-history-item+.nnk-history-item{border-top:1px solid var(--history-line)}',
      '.nnk-history-text{margin-top:6px;white-space:pre-wrap;font-size:14px;line-height:1.7}',
      '.nnk-history-detail .nnk-history-actions button{font-size:12px;padding:3px 5px}',
      '.nnk-history-detail .nnk-history-remove:hover{color:var(--dsw-alias-danger-primary,#ce4646);text-decoration:underline}',
      '.nnk-history-list .nnk-history-file{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px}',
      '.nnk-history-time{display:inline-block;font-variant-numeric:tabular-nums}',
      '.nnk-history-file-heading{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px}',
      '.nnk-history-path{font-family:Consolas,monospace;overflow-wrap:anywhere;margin-top:4px}',
      '.nnk-history-empty{padding:30px 8px;color:var(--history-sub);text-align:center}',
      '.nnk-history-prune{margin-top:14px}',
      '.nnk-character-option{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--nnk-rs);padding:12px 14px;margin-top:14px;background:var(--dsw-alias-bg-layer-1);min-width:0}',
      '.nnk-character-option .nnk-option-toggle{display:flex;align-items:center;gap:9px;min-height:28px;font-size:14px;color:var(--dsw-alias-label-primary);cursor:pointer}',
      '.nnk-character-option .nnk-option-toggle input{width:17px;height:17px;flex:none;accent-color:var(--dsw-alias-brand-primary);margin:0}',
      '.nnk-character-option .nnk-input{min-height:44px;font-size:14px}',
      '.nnk-character-option .nnk-option-fields{min-width:0}',
      '.nnk-faction-color{display:flex;align-items:center;gap:10px;margin:6px 0 0 26px}',
      '.nnk-faction-color input{width:56px;height:34px;padding:3px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-2);cursor:pointer}',
      '.nnk-character-option .nnk-hint{margin-top:8px}',
      '.nnk-session-choice{display:flex;flex-wrap:wrap;align-items:center;gap:5px 12px;flex-basis:100%;margin:14px 0 8px;cursor:pointer;font-size:13px}',
      '.nnk-modern .nnk-session-choice{margin:0}',
      '.nnk-session-choice .nnk-hint{margin:0;font-size:12px}',
      '.nnk-session-choice .nnk-switch{display:inline-flex;align-items:center;gap:8px;font-weight:500}',
      '.nnk-character-option .nnk-switch{justify-content:space-between;font-weight:500}',
      '@media(prefers-reduced-motion:no-preference){.nnk-switch [role=switch]{transition:background-color .16s ease}.nnk-switch [role=switch]:before{transition:transform .16s ease}}',
      '.nnk-switch [role=switch]{appearance:none;box-sizing:border-box;display:block;flex:none;width:32px;height:18px;min-width:0;min-height:0;box-shadow:none;margin:0;border:1px solid transparent;border-radius:10px;padding:2px;background:#79818c;cursor:pointer}',
      '.nnk-switch [role=switch]:is(:checked,[aria-checked=true]){background:var(--nnp-blue,var(--dsw-alias-brand-primary,#3474bc))}',
      '.nnk-switch [role=switch]:before{display:block;content:"";width:12px;height:12px;background:#fff;border-radius:50%}',
      '.nnk-switch [role=switch]:is(:checked,[aria-checked=true]):before{transform:translateX(14px)}',
      '.nnk-switch [role=switch]:focus-visible{outline:2px solid var(--nnp-blue,#3474bc);outline-offset:2px}'
    ].join('\n');
    // DSH Go 会给宿主按钮和系统栏预留空间。浮窗、弹窗共用同一块可见区域。
    CSS += `
      @media (max-width:1100px) and ((pointer:coarse) or (hover:none)) {
        .nnk-scope :is(.nnk-panel,.nnk-modal-mask),dialog.nnk-guide,.nnk-guide dialog.ng-zoom {
          inset:var(--dsh-app-inset-top,env(safe-area-inset-top,0px))
                var(--dsh-app-inset-right,env(safe-area-inset-right,0px))
                max(var(--nnk-bottom,0px),var(--dsh-app-inset-bottom,env(safe-area-inset-bottom,0px)))
                var(--dsh-app-inset-left,env(safe-area-inset-left,0px))!important;
          box-sizing:border-box;max-height:none!important
        }
        dialog.nnk-guide,.nnk-guide dialog.ng-zoom { width:auto;height:auto;max-width:1020px }
        .nnk-scope .nnk-panel { width:auto!important;max-width:760px;margin-inline:auto;border-radius:0 }
        .nnk-scope .nnk-panel-head { flex:none;cursor:default;gap:4px;padding:2px 6px 2px 12px }
        .nnk-scope .nnk-panel-body { min-height:0;padding:8px;overscroll-behavior:contain }
        .nnk-scope .nnk-panel .nnk-wrap { height:auto;padding:0;overflow:visible }
        .nnk-scope .nnk-host-frame { padding-left:0!important }
        .nnk-scope .nnk-wrap { padding:8px;overflow-wrap:anywhere;overscroll-behavior:contain }
        .nnk-scope .nnk-panel .nnk-appearancebar { margin-bottom:8px }
        .nnk-scope .nnk-appearancebar { gap:6px;flex-wrap:wrap }
        .nnk-scope .nnk-appearancebar .nnk-identity { display:none }
        .nnk-scope .nnk-wrap .nnk-tabs { gap:2px;padding:4px;flex-wrap:nowrap;overflow-x:auto }
        .nnk-scope .nnk-wrap .nnk-tab { flex:1 0 auto;justify-content:center;padding:6px 4px;min-height:40px }
        .nnk-scope .nnk-tabs .nnk-glyph { display:none }
        .nnk-scope .nnk-wrap .nnk-tab-pill { top:4px;height:calc(100% - 8px) }
        .nnk-modern .nnk-panel .nnk-page { padding:12px 10px }
        .nnk-scope .nnk-modal-mask { padding:8px }
        .nnk-scope .nnk-modal-mask .nnk-modal { box-sizing:border-box;max-height:100%;padding:12px;overscroll-behavior:contain }
        .nnk-scope .nnk-modal .nnk-modal-title { padding-bottom:10px }
        .nnk-scope .nnk-modal .nnk-modal-close { top:4px;right:4px }
        .nnk-scope .nnk-modal-actions { margin-top:10px;padding-top:10px }
        .nnk-scope .nnk-import-row { gap:6px }
        .nnk-scope .nnk-import-row select.nnk-input { min-width:0 }
        .nnk-scope :is(.nnk-panel-close,.nnk-modal-close,.nnk-skill-head .nnk-smallbtn) { min-width:40px;min-height:40px }
        .nnk-scope :is(.nnk-smallbtn,.nnk-appearance-switch button,.nnk-submit,.nnk-copy,.nnk-help-open,.nnk-input) { min-height:40px }
        .nnk-scope .nnk-task-actions { flex-wrap:wrap;gap:6px }
        .nnk-scope .nnk-taskrow { min-width:0;overflow-wrap:anywhere }
        .nnk-scope :is(.nnk-modal,.nnk-wrap,.nnk-panel-body) { scroll-padding-block:12px }
      }
    `;
    if (typeof document !== 'undefined') {
      // 桌面版热更新时会保留上个版本的样式节点。
      var tag = document.querySelector('style[data-plugin-css="dsh-noname-kit/ui"]');
      if (!tag) {
        tag = document.createElement('style');
        tag.dataset.plugin = 'dsh-noname-kit';
        tag.dataset.pluginCss = 'dsh-noname-kit/ui';
        document.head.appendChild(tag);
      }
      if (tag.textContent !== CSS) tag.textContent = CSS;
    }

    // 动效只作用于现有展示节点；没有第二套 React/表单/联机实例。
    var motionEase = 'cubic-bezier(.22,1,.36,1)';
    var motionPreference = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    var appearanceMotion = [];
    var skillMotion = new Map();
    var motionInteractionBound = false;

    function endMotionForInteraction(ev) {
      if (ev.type === 'pointermove' && !ev.buttons) return;
      if (ev.target && ev.target.closest && ev.target.closest('.nnk-appearance-switch')) return;
      appearanceMotion.slice().forEach(finishAppearanceMotion);
    }

    function bindMotionInteraction() {
      if (motionInteractionBound) return;
      motionInteractionBound = true;
      ['pointerdown','pointermove','wheel','keydown','beforeinput'].forEach(function (name) { document.addEventListener(name, endMotionForInteraction, { capture: true, passive: true }) });
    }

    function motionAllowed() {
      return typeof document !== 'undefined' && typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function' && !(motionPreference && motionPreference.matches);
    }

    function finishAppearanceMotion(entry) {
      if (entry.observer) entry.observer.disconnect();
      if (entry.fade) entry.fade.cancel();
      if (entry.live) entry.live.cancel();
      entry.layer.remove();
      appearanceMotion = appearanceMotion.filter(function (item) { return item !== entry });
      if (!appearanceMotion.length && motionInteractionBound) {
        ['pointerdown','pointermove','wheel','keydown','beforeinput'].forEach(function (name) { document.removeEventListener(name, endMotionForInteraction, true) });
        motionInteractionBound = false;
      }
    }

    function prepareAppearanceMotion(target) {
      if (!motionAllowed()) return;
      var returned = [];
      appearanceMotion.slice().forEach(function (entry) {
        if (!entry.root.isConnected || entry.look === target) { returned.push(entry.root); finishAppearanceMotion(entry) }
      });
      Array.prototype.forEach.call(document.querySelectorAll('.nnk-scope .nnk-wrap'), function (root) {
        if (root.closest('.nnk-motion-snapshot') || returned.indexOf(root) >= 0 || root.querySelector('.nnk-modal-mask')) return;
        var rect = root.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= innerHeight) return;
        var covered = Array.prototype.some.call(document.querySelectorAll('.nnk-panel,.nnk-modal-mask,[role="dialog"],[role="menu"],[role="tooltip"]'), function (overlay) {
          if (overlay.contains(root) || overlay.closest('.nnk-motion-snapshot')) return false;
          var bounds = overlay.getBoundingClientRect();
          return bounds.width > 0 && bounds.height > 0 && bounds.left < rect.right && bounds.right > rect.left && bounds.top < rect.bottom && bounds.bottom > rect.top;
        });
        // 独立浮窗/宿主菜单优先；不以旧画面盖住仍可操作的上层控件。
        if (covered) return;
        // 连续反向共用当前快照，不堆叠动画或反复复制 DOM。
        if (appearanceMotion.some(function (entry) { return entry.root === root })) return;
        var scope = root.closest('.nnk-scope'), style = getComputedStyle(root);
        var clip = { left: Math.max(0, rect.left), top: Math.max(0, rect.top), right: Math.min(innerWidth, rect.right), bottom: Math.min(innerHeight, rect.bottom) };
        for (var ancestor = root.parentElement; ancestor; ancestor = ancestor.parentElement) {
          var bounds = ancestor.getBoundingClientRect(), overflow = getComputedStyle(ancestor);
          if (/(auto|scroll|hidden|clip)/.test(overflow.overflowX)) { clip.left = Math.max(clip.left, bounds.left + ancestor.clientLeft); clip.right = Math.min(clip.right, bounds.left + ancestor.clientLeft + ancestor.clientWidth) }
          if (/(auto|scroll|hidden|clip)/.test(overflow.overflowY)) { clip.top = Math.max(clip.top, bounds.top + ancestor.clientTop); clip.bottom = Math.min(clip.bottom, bounds.top + ancestor.clientTop + ancestor.clientHeight) }
        }
        if (clip.right <= clip.left || clip.bottom <= clip.top) return;
        var layer = document.createElement('div');
        layer.className = 'nnk-scope nnk-motion-snapshot ' + (scope.classList.contains('nnk-classic') ? 'nnk-classic' : 'nnk-modern');
        layer.setAttribute('aria-hidden', 'true'); layer.setAttribute('inert', '');
        Object.assign(layer.style, { display: 'block', position: 'fixed', left: clip.left + 'px', top: clip.top + 'px', width: (clip.right - clip.left) + 'px', height: (clip.bottom - clip.top) + 'px', overflow: 'hidden', pointerEvents: 'none', zIndex: '99999', margin: '0' });
        ['fontFamily','fontSize','fontWeight','lineHeight','color'].forEach(function (name) { layer.style[name] = style[name] });
        for (var i = 0; i < style.length; i++) { var variable = style[i]; if (variable.indexOf('--ds') === 0 || variable.indexOf('--nnk-') === 0) layer.style.setProperty(variable, style.getPropertyValue(variable)); }
        var clone = root.cloneNode(true);
        var originals = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
        var copies = [clone].concat(Array.prototype.slice.call(clone.querySelectorAll('*')));
        copies.forEach(function (node, index) {
          // 特别移除 name：惯性或 disabled 不能隔离原生 radio 的同名分组。
          ['id','name','form','autofocus','tabindex','contenteditable','for','aria-controls','aria-labelledby','aria-describedby'].forEach(function (name) { node.removeAttribute(name) });
          Array.prototype.slice.call(node.attributes).forEach(function (attr) { if (/^on/i.test(attr.name)) node.removeAttribute(attr.name) });
          if (node.tagName === 'BUTTON') node.type = 'button';
          if ('value' in node) node.value = originals[index].value;
          if ('checked' in node) node.checked = originals[index].checked;
          if ('selected' in node) node.selected = originals[index].selected;
          node.style.animation = 'none'; node.style.transition = 'none';
          if (originals[index].matches('.nnk-tab-pill,.nnk-skill-body,.nnk-skill-chevron')) {
            var visible = getComputedStyle(originals[index]);
            ['height','opacity','visibility','transform'].forEach(function (name) { node.style[name] = visible[name] });
          }
        });
        Object.assign(clone.style, { position: 'absolute', left: (rect.left - clip.left) + 'px', top: (rect.top - clip.top) + 'px', width: rect.width + 'px', maxWidth: 'none', height: rect.height + 'px', margin: '0', opacity: '1' });
        layer.appendChild(clone); document.body.appendChild(layer);
        copies.forEach(function (node, index) { node.scrollTop = originals[index].scrollTop; node.scrollLeft = originals[index].scrollLeft });
        var entry = { root: root, layer: layer, live: null, fade: null, look: scope.classList.contains('nnk-classic') ? 'classic' : 'modern' };
        appearanceMotion.push(entry);
        // 真实异步弹窗在过渡中的任意一帧到达，都立即优先展示原控件。
        if (typeof MutationObserver !== 'undefined') {
          entry.observer = new MutationObserver(function () { if (root.querySelector('.nnk-modal-mask')) finishAppearanceMotion(entry) });
          entry.observer.observe(root, { childList: true, subtree: true });
        }
        bindMotionInteraction();
        entry.fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: motionEase, fill: 'forwards' });
        entry.fade.finished.then(function () { finishAppearanceMotion(entry) }, function () {});
      });
    }

    function playAppearanceMotion() {
      if (!motionAllowed()) { appearanceMotion.slice().forEach(finishAppearanceMotion); return }
      appearanceMotion.forEach(function (entry) {
        if (!entry.root.isConnected || entry.root.querySelector('.nnk-modal-mask')) { finishAppearanceMotion(entry); return }
        var opacity = entry.live ? getComputedStyle(entry.root).opacity : .65;
        if (entry.live) entry.live.cancel();
        entry.live = entry.root.animate([{ opacity: opacity }, { opacity: 1 }], { duration: 180, easing: motionEase });
      });
    }

    function finishSkillMotion(body, entry) {
      if (skillMotion.get(body) !== entry) return;
      if (entry.frame !== null) cancelAnimationFrame(entry.frame);
      if (entry.animation) entry.animation.cancel();
      ['height','opacity','visibility','overflow'].forEach(function (name) { body.style[name] = '' });
      if (skillMotion.get(body) === entry) skillMotion.delete(body);
    }

    function prepareSkillMotion(id) {
      if (!motionAllowed()) return;
      var body = document.getElementById(id);
      if (!body || !body.closest('.nnk-modern')) return;
      var from = body.getBoundingClientRect().height, opacity = getComputedStyle(body).opacity;
      var previous = skillMotion.get(body);
      if (previous) finishSkillMotion(body, previous);
      Object.assign(body.style, { height: from + 'px', opacity: opacity, visibility: 'visible', overflow: 'hidden' });
      var entry = { frame: null, animation: null };
      skillMotion.set(body, entry);
      entry.frame = requestAnimationFrame(function () {
        entry.frame = null;
        if (!body.isConnected || !body.closest('.nnk-modern') || !motionAllowed()) { finishSkillMotion(body, entry); return }
        var open = !body.classList.contains('nnk-skill-closed');
        var description = body.hasAttribute('data-nnk-description');
        var to = open ? body.firstElementChild.scrollHeight : (description ? 60 : 0);
        entry.animation = body.animate([{ height: from + 'px', opacity: opacity }, { height: to + 'px', opacity: open || description ? 1 : 0 }], { duration: 300, easing: motionEase, fill: 'forwards' });
        entry.animation.finished.then(function () { finishSkillMotion(body, entry) }, function () {});
      });
    }

    // 入场动效仅跟随栏目操作，切换外观时保持页面内容连续显示。
    function WorkshopPage(props) {
      var root = React.useRef(null), previous = React.useRef(props.active);
      React.useLayoutEffect(function () {
        if (previous.current === props.active) return;
        previous.current = props.active;
        var node = root.current;
        if (!node || !node.closest('.nnk-modern') || !motionAllowed()) return;
        node.getAnimations().forEach(function (animation) { animation.cancel() });
        node.animate([{ opacity: .92 }, { opacity: 1 }], { duration: 160, easing: motionEase });
      }, [props.active]);
      return h('div', { ref: root, className: 'nnk-page', id: props.id + '-page-' + props.active, role: 'tabpanel', 'aria-labelledby': props.id + '-tab-' + props.active }, props.children);
    }

    // Android WebView 弹键盘时 DSH Go 只抬高 #root 的下沿，普通浏览器则缩小可视视口。
    function phoneLayout() {
      return typeof window !== 'undefined' && window.matchMedia?.('(max-width:1100px) and ((pointer:coarse) or (hover:none))').matches
        && !document.documentElement.hasAttribute('data-platform');
    }
    function mountPhoneViewport() {
      if (!phoneLayout()) return;
      var root = document.getElementById('root');
      if (!root) return;
      var viewport = window.visualViewport;
      function resize() {
        var bounds = root.getBoundingClientRect();
        var bottom = viewport ? Math.min(bounds.bottom, viewport.offsetTop + viewport.height) : bounds.bottom;
        root.style.setProperty('--nnk-bottom', Math.max(0, window.innerHeight - bottom) + 'px');
        root.style.setProperty('--nnk-root-top', bounds.top + 'px');
        // 宿主先处理键盘，浮窗在这里才缩小。横屏时保持当前输入框可见。
        var field = document.activeElement;
        if (field?.matches(':is(.nnk-panel,.nnk-modal) :is(input,textarea)')) field.scrollIntoView({ block: 'nearest' });
      }
      var observer = new ResizeObserver(resize);
      observer.observe(root);
      viewport?.addEventListener('resize', resize);
      return function () {
        observer.disconnect();
        viewport?.removeEventListener('resize', resize);
        root.style.removeProperty('--nnk-bottom');
        root.style.removeProperty('--nnk-root-top');
      };
    }

    function mountMotionLifecycle() {
      var onPreferenceChange = function (ev) {
        if (!ev.matches) return;
        appearanceMotion.slice().forEach(finishAppearanceMotion);
        skillMotion.forEach(function (entry, body) { finishSkillMotion(body, entry) });
      };
      if (motionPreference && motionPreference.addEventListener) motionPreference.addEventListener('change', onPreferenceChange);
      return function () {
        if (motionPreference && motionPreference.removeEventListener) motionPreference.removeEventListener('change', onPreferenceChange);
        appearanceMotion.slice().forEach(finishAppearanceMotion);
        skillMotion.forEach(function (entry, body) { finishSkillMotion(body, entry) });
        if (appearanceBus.frame !== null) cancelAnimationFrame(appearanceBus.frame);
        appearanceBus.frame = null;
        appearanceBus.revision++;
      };
    }


    // 外观层独立于业务；只更新作用域 class，不重建表单或联机组件。
    var appearanceBus = {
      value: (function () { try { return localStorage.getItem('dsh-noname-kit.appearance') === 'classic' ? 'classic' : 'modern' } catch (err) { return 'modern' } })(),
      subs: [], revision: 0, frame: null, positions: {},
      sub: function (fn) { this.subs.push(fn); var self = this; return function () { self.subs = self.subs.filter(function (item) { return item !== fn }) } },
      capture: function () {
        if (typeof document === 'undefined') return null;
        var active = document.activeElement;
        var scroll = Array.prototype.slice.call(document.querySelectorAll('.nnk-scope .nnk-wrap,.nnk-scope .nnk-panel-body,.nnk-scope .nnk-modal,.nnk-scope textarea,.nnk-scope .nnk-log'));
        scroll = scroll.filter(function (node) { return !node.closest('.nnk-motion-snapshot') });
        for (var parent = active; parent; parent = parent.parentElement) if (scroll.indexOf(parent) < 0) scroll.push(parent);
        var snapshot = { active: active, scroll: scroll.map(function (node) {
          var panel = node.closest('[role="tabpanel"]') || node.querySelector('[role="tabpanel"]');
          return { node: node, context: panel && panel.id || '', top: node.scrollTop, left: node.scrollLeft };
        }) };
        try { snapshot.start = active.selectionStart; snapshot.end = active.selectionEnd; snapshot.direction = active.selectionDirection } catch (err) {}
        return snapshot;
      },
      set: function (value, snapshot) {
        if (value === this.value) return;
        var self = this, revision = ++this.revision;
        this.positions[this.value] = snapshot && snapshot.scroll;
        var previous = this.positions[value] || [];
        var positions = (snapshot && snapshot.scroll || []).map(function (item) {
          // 同一滚动节点可能承载不同栏目，缓存只在同一栏目里恢复。
          return previous.filter(function (saved) { return saved.node === item.node && saved.context === item.context })[0] || item;
        });
        prepareAppearanceMotion(value);
        skillMotion.forEach(function (entry, body) { finishSkillMotion(body, entry) });
        this.value = value;
        this.focusTarget = snapshot && snapshot.active;
        try { localStorage.setItem('dsh-noname-kit.appearance', value) } catch (err) {}
        this.subs.slice().forEach(function (fn) { fn(value) });
        if (this.frame !== null) cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(function () {
          if (self.revision !== revision) return;
          self.frame = null;
          if (snapshot && snapshot.active && snapshot.active.isConnected) {
            snapshot.active.focus({ preventScroll: true });
            try { if (typeof snapshot.start === 'number') snapshot.active.setSelectionRange(snapshot.start, snapshot.end, snapshot.direction) } catch (err) {}
          }
          positions.forEach(function (item) { if (item.node.isConnected) { item.node.scrollTop = item.top; item.node.scrollLeft = item.left } });
          playAppearanceMotion();
        });
      }
    };

    function useAppearance() {
      var state = React.useState(appearanceBus.value);
      React.useEffect(function () { return appearanceBus.sub(state[1]) }, []);
      return state[0];
    }

    var skillScopeSerial = 0;

    function AppearanceScope(props) {
      var appearance = useAppearance();
      return h('div', { className: 'nnk-scope nnk-' + appearance, 'data-nnk-appearance': appearance, 'data-dsh-adapt': 'off' }, props.children);
    }

    function AppearanceSwitch() {
      var appearance = useAppearance();
      return h('div', { className: 'nnk-appearance-switch', role: 'group', 'aria-label': '工坊外观' },
        ['modern', 'classic'].map(function (value) {
          return h('button', {
            key: value, type: 'button', 'aria-pressed': appearance === value,
            onPointerDown: function (ev) {
              var active = document.activeElement;
              if (ev.button === 0 && active && (active.matches('input,textarea,select') || active.isContentEditable)) ev.preventDefault();
            },
            onClick: function () {
              appearanceBus.set(value, appearanceBus.capture());
            }
          }, value === 'modern' ? '新版' : '经典');
        })
      );
    }

    // 图标仅改变显示节点；原始文案、输入值、占位提示、业务消息均原样保留。
    function visualIcons(child) {
      if (Array.isArray(child)) return child.map(visualIcons);
      if (typeof child !== 'string') return child;
      if (!/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF\u21A9\u21BA\u21BB\u2191\u2193\u23E9-\u23F3]/u.test(child)) return child;
      var cache = visualIcons.cache || (visualIcons.cache = new Map());
      if (cache.has(child)) return cache.get(child);
      var paths = {
        tools: 'M14 6a4 4 0 0 0-5 5L3 17l4 4 6-6a4 4 0 0 0 5-5l-3 3-4-4 3-3M15 3l6 6M18 6l-3 3',
        list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
        history: 'M3 10a9 9 0 1 1 0 5M3 4v6h6M12 7v5l3 2',
        globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18',
        settings: 'M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1 1-3M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
        plus: 'M12 5v14M5 12h14',
        folder: 'M3 7V4h7l2 3h9v13H3V7',
        sword: 'M5 20 19 6l1-3-3 1L3 18M4 14l6 6M3 21l2-2',
        card: 'M4 3h16v18H4V3M12 7l4 5-4 5-4-5 4-5',
        dice: 'M4 4h16v16H4V4M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01',
        edit: 'M4 20l4-1L20 7l-3-3L5 16l-1 4M14 7l3 3',
        check: 'M5 12l4 4L19 6',
        close: 'M6 6l12 12M6 18 18 6',
        warning: 'M12 3 2 21h20L12 3M12 9v5M12 17h.01',
        refresh: 'M20 8a8 8 0 0 0-14-2L3 9M3 3v6h6M4 16a8 8 0 0 0 14 2l3-3M21 21v-6h-6',
        image: 'M3 3h18v18H3V3M3 17l6-6 4 4 3-3 5 5M9 7h.01',
        audio: 'M3 9h4l5-5v16l-5-5H3V9M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14',
        trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
        user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',
        signal: 'M4 9a12 12 0 0 1 16 0M7 12a8 8 0 0 1 10 0M10 15a3 3 0 0 1 4 0M12 19h.01',
        book: 'M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15',
        file: 'M5 3h9l5 5v13H5V3M14 3v6h5M8 13h8M8 17h6',
        link: 'M10 13l4-4M8 15l-2 2a3 3 0 0 1-4-4l5-5a3 3 0 0 1 4 0M16 9l2-2a3 3 0 0 1 4 4l-5 5a3 3 0 0 1-4 0',
        lock: 'M5 10h14v11H5V10M8 10V7a4 4 0 0 1 8 0v3',
        play: 'M7 3v18l14-9L7 3',
        search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
        clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
        up: 'M12 20V4M5 11l7-7 7 7',
        down: 'M12 4v16M5 13l7 7 7-7',
        send: 'M3 3l18 9-18 9 4-9-4-9M7 12h14',
        bolt: 'M13 2 4 14h7l-1 8 10-13h-7V2',
        dot: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'
      };
      var glyphs = { '🛠':'tools','📋':'list','📜':'history','🌐':'globe','⚙':'settings','🆕':'plus','📂':'folder','⚔':'sword','🃏':'card','🎲':'dice','✨':'plus','✏':'edit','✅':'check','❌':'close','⚠':'warning','🔨':'tools','➕':'plus','♻':'refresh','🔁':'refresh','📷':'image','🔊':'audio','🗑':'trash','👤':'user','📡':'signal','📖':'book','📦':'folder','🔗':'link','🔒':'lock','🔓':'lock','▶':'play','🚀':'send','🔍':'search','🔎':'search','⏳':'clock','💡':'bolt','🟡':'dot','🟠':'dot','🟢':'dot','🔴':'dot','✕':'close','↑':'up','↓':'down','💾':'file','📄':'file','📁':'folder','🧩':'card','🎯':'check','🧪':'dice','🔧':'tools','📝':'edit','📥':'down','📤':'up','⏸':'clock','⏹':'close','🔄':'refresh','🕒':'clock','💬':'file','🎮':'dice','🏠':'folder','🚪':'folder','🧹':'trash','🔑':'lock','📌':'link','💻':'card','🌟':'plus','☑':'check','⛔':'close','🛑':'close','📚':'book','🧑':'user','🎵':'audio','🖼':'image','🪑':'user','🏁':'check','🎉':'check','🏛':'folder','👑':'user','📨':'send','🔌':'link','🔵':'dot','🤝':'link','🚏':'clock','🚫':'close','🛡':'lock','🛰':'signal','⚪':'dot','☐':'card','✖':'close','⏪':'history','⬆':'up','↩':'refresh','↺':'refresh','✓':'check' };
      var expression = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF\u21A9\u21BA\u21BB\u2191\u2193\u23E9-\u23F3]\uFE0F?/gu;
      var pieces = [], index = 0, match;
      while ((match = expression.exec(child))) {
        var glyph = match[0], name = glyphs[glyph.replace(/\uFE0F/g, '')];
        if (!name) continue;
        if (match.index > index) pieces.push(child.slice(index, match.index));
        pieces.push(React.createElement('span', { key: 'icon-' + match.index, className: 'nnk-glyph', 'aria-hidden': true },
          React.createElement('span', { className: 'nnk-glyph-classic' }, glyph),
          React.createElement('svg', { className: 'nnk-glyph-modern', viewBox: '0 0 24 24', focusable: 'false' }, React.createElement('path', { d: paths[name] }))));
        index = match.index + glyph.length;
      }
      if (!pieces.length) return child;
      if (index < child.length) pieces.push(child.slice(index));
      if (cache.size >= 256) cache.clear();
      cache.set(child, pieces);
      return pieces;
    }

    function WorkshopTabs(props) {
      var nav = React.useRef(null), pill = React.useRef(null), measureRef = React.useRef(null);
      var appearance = useAppearance();
      var tabs = [['new','🛠 任务'],['tasklist','📋 任务列表'],['history','📜 历史'],['online','🌐 联机'],['settings','⚙ 设置']];
      React.useLayoutEffect(function () {
        var node = nav.current;
        function measure() {
          var selected = node && node.querySelector('[aria-selected="true"]');
          if (!selected || !pill.current) return;
          pill.current.style.width = selected.offsetWidth + 'px';
          pill.current.style.transform = 'translateX(' + selected.offsetLeft + 'px)';
          pill.current.style.opacity = '1';
        }
        measureRef.current = measure;
        measure();
        var observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        if (observer && node) { observer.observe(node); Array.prototype.forEach.call(node.querySelectorAll('button'), function (button) { observer.observe(button) }) }
        return function () { if (observer) observer.disconnect() };
      }, []);
      React.useLayoutEffect(function () { if (measureRef.current) measureRef.current() }, [props.active, appearance]);
      return h('div', { className: 'nnk-tabs', ref: nav, role: 'tablist', 'aria-label': '无名杀工坊栏目' },
        h('span', { className: 'nnk-tab-pill', ref: pill, 'aria-hidden': true }),
        tabs.map(function (tab, index) {
          return h('button', {
            key: tab[0], type: 'button', role: 'tab', id: props.id + '-tab-' + tab[0],
            'aria-selected': props.active === tab[0], 'aria-controls': props.id + '-page-' + tab[0],
            tabIndex: props.active === tab[0] ? 0 : -1,
            className: 'nnk-tab' + (props.active === tab[0] ? ' nnk-active' : ''),
            onClick: function () { props.setActive(tab[0]) },
            onKeyDown: function (ev) {
              var next = ev.key === 'ArrowRight' ? (index + 1) % tabs.length : ev.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : -1;
              if (next < 0) return;
              ev.preventDefault(); props.setActive(tabs[next][0]);
              nav.current.querySelectorAll('button')[next].focus();
            }
          }, tab[1]);
        })
      );
    }


    function h(type, props) {
      var children = Array.prototype.slice.call(arguments, 2);
      var className = props && props.className || '';
      if (typeof className !== 'string') className = '';
      var iconLabel = children.length === 1 && typeof children[0] === 'string' ? children[0] : '';
      if (type === 'button' && /^(?:↑|↓|✕|📋|🗑)$/u.test(iconLabel) && !(props && props['aria-label'])) {
        props = Object.assign({}, props, { 'aria-label': props && props.title || ({ '↑': '上移技能', '↓': '下移技能', '✕': '关闭', '📋': '任务列表', '🗑': '删除注意点' })[iconLabel] });
      }
      /* 只装饰界面文字，控件属性及代码、日志和用户原文保持原值。 */
      var decorate = type === 'button' || type === 'label' || /(?:^| )nnk-(?:tab|label|hint|err|ok|panel-title|group-title|modal-title|badge|seat-state|ui-text)(?: |$)/.test(className);
      if (decorate && !(props && props['data-nnk-literal']) && typeof visualIcons === 'function') children = children.map(visualIcons);
      return React.createElement.apply(React, [type, props].concat(children));
    }
    function e(tag, className) {
      /* e 以字符串 className 为参数。收到属性对象时转交 h，避免把对象传成子节点。 */
      var kids = Array.prototype.slice.call(arguments, 2);
      if (kids.length && kids[0] && typeof kids[0] === 'object' && !Array.isArray(kids[0]) && !kids[0].$$typeof) {
        console.error('[联机助手] e() 手滑:第 3 个参数是对象,已按 props 处理(该用 h)——', tag, className, Object.keys(kids[0]), new Error('e').stack);
        var shifted = Object.assign({ className: className }, kids[0]);
        return h.apply(null, [tag, shifted].concat(kids.slice(1)));
      }
      var props = className ? { className: className } : {};
      return h.apply(null, [tag, props].concat(kids));
    }

    // 仅展示层：输入节点常驻，折叠状态不进入表单数据或提交文本。
    function fieldLabelParts(label) {
      if (typeof label !== 'string') return label;
      var at = label.search(/[（(]/);
      if (at < 0) return label;
      return [label.slice(0, at), h('span', { key: 'detail', className: 'nnk-label-detail' }, label.slice(at))];
    }

    function splitAudioPaths(value) {
      // 资源管理器选中的文件名也可能含有分隔符，带引号的路径按一条处理。
      return (String(value || '').match(/"[^"]*"|[^,，;；\r\n"]+/g) || [])
        .map(function (s) { return s.trim().replace(/^"(.*)"$/, '$1') }).filter(Boolean).slice(0, 10);
    }

    function PathInput(props) {
      var id = 'nnk-path-' + React.useId();
      var state = React.useState({}), info = state[0], setInfo = state[1];
      var pending = React.useRef(null), latest = React.useRef(props);
      latest.current = props;
      React.useEffect(function () {
        return function () { if (pending.current) pending.current.abort() };
      }, []);
      var directory = props.kind === 'directory', multi = props.kind === 'audios';
      var button = directory ? '选择文件夹' : '选择文件';
      var touch = phoneLayout();
      var browse = touch && directory && props.renderFactorySlot && window.__DSH_DIRECTORY_PICKER_BACKEND__?.kind === 'browse';
      var media = touch && !directory;
      var hint = directory ? '填写游戏目录' : multi ? 'MP3 可多选，最多 10 段' : '也可填写完整路径';
      if (media) button = props.kind === 'image' ? '选择图片' : props.kind === 'video' ? '选择视频' : '选择配音';
      var paths = multi ? splitAudioPaths(props.value) : [String(props.value || '').trim()];
      var names = paths.map(function (path) {
        return path.replace(/^"|"$/g, '').replace(/[\\/]+$/, '').split(/[\\/]/).pop();
      }).filter(Boolean);
      var choose = async function (files) {
        if (pending.current || props.disabled) return;
        if (browse) return setInfo({ browsing: true });
        if (media && !files) {
          var picker = document.getElementById(id + '-file');
          picker.value = '';
          return picker.click();
        }
        if (files && !files.length) return;
        if (files && files.length > 10) return setInfo({ error: '一次最多选择 10 段配音，请重新选择。' });
        var request = new AbortController();
        pending.current = request;
        setInfo({ busy: true });
        try {
          // 手机逐个传给本机引擎，整组选完才改表单。桌面端由原生对话框一次返回路径。
          var selected = [];
          for (var file of files || [null]) {
            var query = file ? '?' + new URLSearchParams({ kind: props.kind, name: file.name }) : '';
            var response = await fetch('/noname-kit-api/pick-path' + query, {
              method: 'POST', signal: request.signal,
              headers: { 'content-type': file ? 'application/octet-stream' : 'application/json' },
              body: file || JSON.stringify({ kind: props.kind }),
            });
            var result = await response.json();
            if (request.signal.aborted) return;
            if (!result.ok || !Array.isArray(result.paths)) {
              setInfo({ error: result.error || '无法选择，请手动填写完整路径。' });
              return;
            }
            selected.push(...result.paths);
          }
          if (selected.length && !latest.current.disabled && latest.current.value === props.value) {
            var value = multi ? selected.map(function (path) {
              return /[,，;；]/.test(path) ? '"' + path + '"' : path;
            }).join(', ') : selected[0];
            latest.current.onValue(value);
          }
          setInfo({});
        } catch (error) {
          if (!request.signal.aborted) setInfo({ error: media ? '无法读取所选文件，请重新选择或填写完整路径。' : '无法打开选择窗口，请重试或手动填写完整路径。' });
        } finally {
          pending.current = null;
        }
      };
      return h('div', { className: props.label ? 'nnk-field' : 'nnk-path-field', 'data-nnk-field': props.fieldKey },
        props.label ? h('label', { className: 'nnk-label', htmlFor: id }, fieldLabelParts(props.label)) : null,
        h('div', { className: 'nnk-path-row', 'aria-busy': media && info.busy || undefined },
          h('input', { id: id, type: 'text', className: 'nnk-input', value: props.value, placeholder: touch ? hint : props.placeholder, title: props.value || undefined,
            'aria-label': props.name || props.label, maxLength: props.maxLength, disabled: props.disabled || info.busy, autoFocus: props.autoFocus && !media,
            onChange: function (ev) { if (info.error) setInfo({}); props.onValue(ev.target.value) } }),
          media ? h('input', { id: id + '-file', type: 'file', hidden: true, multiple: multi,
            accept: props.kind === 'image' ? 'image/jpeg,image/png,image/gif,image/webp' : props.kind === 'video' ? '.mp4,.webm,.m4v,.mov,.ogv' : 'audio/mpeg',
            onChange: function (ev) { return choose(Array.from(ev.target.files)) } }) : null,
          touch && directory && !browse ? null : h('button', { type: 'button', className: 'nnk-smallbtn', disabled: !!(props.disabled || info.busy), onClick: function () { return choose() },
            title: multi && !touch ? '按住 Ctrl 或 Shift 可多选，最多 10 段' : button,
            'aria-label': button + ' · ' + (props.name || props.label) }, info.busy ? (media ? '读取中…' : '选择中…') : button)
        ),
        info.browsing ? props.renderFactorySlot('directory.browser', {
          open: true, busy: false,
          onPicked: function (path) { setInfo({}); props.onValue(path) },
          onCancel: function () { setInfo({}) },
          onError: function (error) { setInfo({ error: error }) },
        }) : null,
        names.length ? h('div', { className: 'nnk-hint nnk-path-summary', 'data-nnk-literal': true, title: props.value },
          (multi ? '配音 ' + names.length + ' 段 · ' : directory ? '文件夹 · ' : '文件 · ') + names.join('、')) : null,
        info.error ? h('div', { className: 'nnk-err', role: 'alert' }, info.error) : null
      );
    }

    function FormField(props) {
      var appearance = useAppearance();
      var foldedState = React.useState(false), folded = foldedState[0], setFolded = foldedState[1];
      var root = React.useRef(null), control = React.useRef(null);
      var id = 'nnk-field-' + React.useId(), bodyId = id + '-body';
      var hidden = props.foldable && folded && appearance === 'modern';
      React.useEffect(function () {
        return appearanceBus.sub(function (value) {
          var active = appearanceBus.focusTarget;
          if (value === 'modern' && active && root.current && root.current.contains(active) && active.matches('input,textarea,select')) setFolded(false);
        });
      }, []);
      React.useEffect(function () {
        var body = document.getElementById(bodyId);
        return function () {
          var entry = body && skillMotion.get(body);
          if (entry) finishSkillMotion(body, entry);
        };
      }, [bodyId]);
      var toggle = function () {
        control.current.focus({ preventScroll: true });
        prepareSkillMotion(bodyId);
        setFolded(function (previous) { return !previous });
      };
      var input = React.cloneElement(props.children, { id: id, 'aria-label': props.label });
      var label = h('label', { className: 'nnk-label', htmlFor: id, onClick: function (ev) {
        if (props.foldable && appearance === 'modern') { ev.preventDefault(); toggle() }
      } }, fieldLabelParts(props.label));
      if (!props.foldable) return h('div', { ref: root, className: 'nnk-field' + (props.compact ? ' nnk-field-compact' : ''), 'data-nnk-field': props.fieldKey }, label, input);
      var value = String(props.value || '');
      return h('div', { ref: root, className: 'nnk-field nnk-description', 'data-nnk-field': props.fieldKey },
        h('div', { className: 'nnk-description-head' }, label,
          h('button', {
            ref: control, type: 'button', className: 'nnk-description-toggle',
            'aria-label': (folded ? '展开' : '收起') + props.label, 'aria-expanded': !folded, 'aria-controls': bodyId,
            onClick: toggle
          }, h('span', { className: 'nnk-skill-chevron', 'aria-hidden': true }))
        ),
        h('div', { id: bodyId, className: 'nnk-skill-body nnk-description-body' + (folded ? ' nnk-skill-closed' : ''), 'data-nnk-description': true },
          h('div', { className: 'nnk-description-editor', inert: hidden ? '' : undefined, 'aria-hidden': hidden || undefined }, input),
          h('div', { className: 'nnk-description-summary', 'aria-hidden': !hidden || undefined, 'data-nnk-literal': true },
            h('span', { className: 'nnk-description-excerpt' }, value || props.children.props.placeholder || ''))
        )
      );
    }

    function textField(label, value, onChange, opts) {
      opts = opts || {};
      var key = /任务ID/.test(label) ? 'taskId' : /扩展包名称/.test(label) ? 'folder' : /^(武将|卡牌|模式)名称/.test(label) ? 'title' : /^ID 前缀/.test(label) ? 'idPrefix' : /基本信息/.test(label) ? 'charInfo' : /核心玩法/.test(label) ? 'brief' : /胜利条件/.test(label) ? 'winConfig' : 'reference';
      var compact = /^(taskId|folder|title|idPrefix)$/.test(key);
      return h(FormField, { key: key, fieldKey: key, label: label, value: value, compact: compact, foldable: !compact },
        h('textarea', {
          className: 'nnk-textarea' + (opts.code ? ' nnk-code' : ''),
          'aria-invalid': opts.invalid || undefined,
          value: value,
          placeholder: opts.placeholder || '',
          onChange: function (ev) { onChange(ev.target.value) },
        })
      );
    }


    // Shared presentation shell: closing a dialog only calls its existing UI close action.
    function ModalFrame(props) {
      var maskRef = React.useRef(null);
      var dialogRef = React.useRef(null);
      var closeRef = React.useRef(props.onClose);
      closeRef.current = props.onClose;
      function isTop() {
        var masks = document.querySelectorAll('.nnk-modal-mask');
        return masks.length && masks[masks.length - 1] === maskRef.current;
      }
      React.useEffect(function () {
        var before = document.activeElement, dialog = dialogRef.current;
        function keepFocus(ev) { if (dialog && isTop() && !dialog.contains(ev.target)) dialog.focus({ preventScroll: true }) }
        function keepKeys(ev) { if (dialog && !dialog.contains(ev.target)) onKeyDown(ev) }
        document.addEventListener('focusin', keepFocus);
        document.addEventListener('keydown', keepKeys);
        if (dialog && isTop()) dialog.focus({ preventScroll: true });
        return function () {
          document.removeEventListener('focusin', keepFocus);
          document.removeEventListener('keydown', keepKeys);
          var active = document.activeElement;
          if (active && active !== document.body && active.isConnected && !(dialog && dialog.contains(active))) return;
          var masks = document.querySelectorAll('.nnk-modal-mask');
          var top = masks.length ? masks[masks.length - 1] : null;
          var restore = before && before !== document.body && before.isConnected && !before.disabled && before.getClientRects().length ? before : props.returnFocusRef && props.returnFocusRef.current;
          if (restore && restore.isConnected && !restore.disabled && typeof restore.focus === 'function' && (!top || top.contains(restore))) restore.focus({ preventScroll: true });
          else if (top) { var target = top.querySelector('.nnk-modal'); if (target) target.focus({ preventScroll: true }) }
        };
      }, []);
      function onKeyDown(ev) {
        if (!isTop() || ev.isComposing || ev.nativeEvent && ev.nativeEvent.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeRef.current(); return }
        if (ev.key !== 'Tab') return;
        var dialog = dialogRef.current;
        var items = Array.prototype.filter.call(dialog.querySelectorAll('button,input,textarea,select,a[href],[tabindex]'), function (el) {
          return !el.disabled && el.tabIndex >= 0 && !el.closest('[inert]') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
        });
        var first = items[0], last = items[items.length - 1], active = document.activeElement, outside = !dialog.contains(active);
        if (!first) { ev.preventDefault(); dialog.focus({ preventScroll: true }); return }
        if (ev.shiftKey && (outside || active === first || active === dialog)) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && (outside || active === last || active === dialog)) { ev.preventDefault(); first.focus(); }
      }
      return h('div', { className: 'nnk-modal-mask', ref: maskRef, onKeyDown: onKeyDown, onClick: function (ev) { if (ev.target === ev.currentTarget && isTop()) closeRef.current() } },
        h('div', { className: 'nnk-modal', style: props.style, ref: dialogRef, role: 'dialog', 'aria-modal': true, 'aria-label': props.title, tabIndex: -1 },
          h('button', { type: 'button', className: 'nnk-modal-close nnk-modern-only', 'aria-label': '收起', title: '收起', onClick: function () { if (isTop()) closeRef.current() } }, '✕'),
          props.children));
    }


    function renderRadioGroup(scope, label, value, options, onChange) {
      return h('div', { className: 'nnk-choices', 'data-nnk-choice': label },
        e('label', 'nnk-label', fieldLabelParts(label)),
        h('div', { className: 'nnk-radios', role: 'radiogroup', 'aria-label': label,
          onKeyDown: function (ev) {
            if (!ev.target || ev.target.type !== 'radio') return;
            var radios = Array.prototype.slice.call(ev.currentTarget.querySelectorAll('input[type=radio]'));
            var index = radios.indexOf(ev.target), next = -1;
            if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = (index + 1) % options.length;
            if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') next = (index + options.length - 1) % options.length;
            if (ev.key === 'Home') next = 0;
            if (ev.key === 'End') next = options.length - 1;
            if (next < 0) return;
            ev.preventDefault(); onChange(options[next].value); radios[next].focus();
          }
        }, options.map(function (opt) {
          var on = value === opt.value;
          return h('label', { key: opt.value, className: 'nnk-radio' + (on ? ' nnk-radio-on' : '') },
            h('input', { type: 'radio', name: scope + ':' + label, className: 'nnk-radio-input', checked: on, onChange: function () { onChange(opt.value) } }),
            opt.text
          );
        }))
      );
    }

    // 表单分组卡片:标题 + 内容容器(纯视觉,不裹数据)
    function formGroup(title, kids) {
      return h('div', { className: 'nnk-group' },
        e('div', 'nnk-group-title', title),
        h('div', null, kids)
      );
    }


    // ── 工坊任务表单 ──────────────────────────────────────────
    function characterThumbnail(source, row, picture, defer) {
      var url = picture
        ? '/noname-kit-api/project/image?' + new URLSearchParams({ folder: row.pack, file: picture })
        : '/noname-kit-api/project/character-image?' + new URLSearchParams({ source: source, pack: row.pack, id: row.id });
      return h('span', { className: 'nnk-import-thumb', 'aria-hidden': true }, Array.from(row.name || row.id)[0],
        h('img', { key: url, alt: '', decoding: 'async', 'data-src': url, src: defer ? undefined : url,
          onLoad: function (ev) { ev.currentTarget.style.visibility = 'visible' } }));
    }

    function CharacterPicker(props) {
      var state = React.useState({ source: 'builtin', pack: '', query: '', packs: [], limit: 40, loading: true });
      var view = state[0];
      function set(next) { state[1](function (prev) { return Object.assign({}, prev, next) }) }
      var automatic = view.source === 'extension' && readSupplement();
      var selectedPack = automatic && view.pack;
      var list = React.useRef(null);
      // 只为滚动区域内和紧邻的行加载立绘，避免一次打开几十张大图。
      React.useEffect(function () {
        if (view.loading) return;
        var observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            var img = entry.target;
            observer.unobserve(img);
            img.src = img.dataset.src;
          });
        }, { root: list.current, rootMargin: '64px 0px' });
        list.current.querySelectorAll('img[data-src]:not([src])').forEach(function (img) { observer.observe(img) });
        return function () { observer.disconnect() };
      }, [view]);
      React.useEffect(function () {
        if (!view.pick && !selectedPack && view.packs.length) return;
        var controller = new AbortController();
        var url = '/noname-kit-api/catalog/characters';
        var request = { signal: controller.signal };
        if (view.pick || selectedPack) {
          request.method = 'POST';
          request.headers = { 'content-type': 'application/json' };
          request.body = JSON.stringify({ source: view.source, pack: view.pick?.pack || selectedPack, id: view.pick?.id, automatic: automatic });
        } else url += '?source=' + view.source + (view.refresh ? '&refresh=1' : '');
        fetch(url, request).then(function (r) { return r.json() }).then(function (data) {
          if (controller.signal.aborted) return;
          if (!data.ok) throw Error(data.error || '未能读取武将目录。');
          if (view.pick) {
            if (props.onImport(data)) return;
            set({ loading: false });
          } else if (selectedPack) {
            set({ loading: false, packs: view.packs.map(function (p) { return p.pack === selectedPack ? { pack: p.pack, entries: data.entries } : p }), message: data.warnings.join('。') });
          } else set({ loading: false, packs: data.packs, message: automatic ? '选择具体扩展包可补充动态注册的武将。' : data.partial ? '部分内容未能静态识别。' : '' });
        }).catch(function (error) {
          if (!controller.signal.aborted) set({ loading: false, message: error.message });
        });
        return function () { controller.abort() };
      }, [view.source, selectedPack, view.pick, view.refresh]);
      var query = view.query.trim().toLowerCase(), hits = [];
      for (var pack of view.packs) {
        if (view.pack && pack.pack !== view.pack) continue;
        for (var row of pack.entries) {
          if (!query || (row.name + ' ' + row.id).toLowerCase().includes(query)) hits.push({ pack: pack.pack, id: row.id, name: row.name, picture: row.picture });
          if (hits.length > view.limit) break;
        }
        if (hits.length > view.limit) break;
      }
      return h(ModalFrame, { title: '从已有武将导入', onClose: props.onClose },
        e('div', 'nnk-modal-title', '从已有武将导入'),
        e('div', 'nnk-hint', '只填入当前表单，提交并确认后再制作新武将。'),
        h('div', { className: 'nnk-import-row' },
          h('select', { className: 'nnk-input', 'aria-label': '武将来源', value: view.source, onChange: function (ev) {
            set({ source: ev.target.value, pack: '', pick: null, loading: true, packs: [], message: '', limit: 40, refresh: 0 });
          } }, h('option', { value: 'builtin' }, '游戏本体'), h('option', { value: 'extension' }, '扩展包')),
          h('select', { className: 'nnk-input', 'aria-label': '来源包', value: view.pack, disabled: !view.packs.length, onChange: function (ev) {
            set({ pack: ev.target.value, loading: !!ev.target.value && automatic, pick: null, limit: 40, message: '' });
          } }, h('option', { value: '' }, '全部来源包'), view.packs.map(function (p) {
            return h('option', { key: p.pack, value: p.pack }, p.pack === 'standard' && view.source === 'builtin' ? '标准包 · standard' : p.pack);
          })),
          h('button', { type: 'button', className: 'nnk-smallbtn', title: '重新读取当前来源的武将目录', disabled: view.loading, onClick: function () {
            set({ pack: '', pick: null, loading: true, packs: [], message: '', limit: 40, refresh: (view.refresh || 0) + 1 });
          } }, '刷新')),
        h('input', { className: 'nnk-input', placeholder: '搜索武将名称或 ID', value: view.query, onChange: function (ev) { set({ query: ev.target.value, limit: 40 }) } }),
        view.message ? h('div', { className: 'nnk-hint', role: 'status' }, view.message) : null,
        h('div', { className: 'nnk-import-list', ref: list },
          view.loading ? e('div', 'nnk-hint', view.pick ? '正在读取武将和素材…' : '正在读取武将目录…') :
          !hits.length ? e('div', 'nnk-hint', '没有找到匹配的武将。') :
          hits.slice(0, view.limit).map(function (row, i) {
            return h('div', { className: 'nnk-import-row', key: row.pack + '/' + row.id + '/' + i },
              characterThumbnail(view.source, row, row.picture, true),
              h('div', { style: { flex: 1, overflowWrap: 'anywhere' } }, h('b', null, row.name), e('div', 'nnk-hint', row.pack + ' · ' + row.id)),
              h('button', { type: 'button', className: 'nnk-smallbtn', onClick: function () { set({ pick: row, loading: true, message: '' }) } }, '导入'));
          }),
          !view.loading && hits.length > view.limit ? h('button', { className: 'nnk-smallbtn', type: 'button', onClick: function () { set({ limit: view.limit + 40 }) } }, '显示更多') : null),
        h('div', { className: 'nnk-modal-actions' }, h('button', { type: 'button', className: 'nnk-smallbtn', onClick: props.onClose }, '取消')));
    }

    function NewTaskForm(props) {
      var initial = props.projectTarget;
      // 表单初值也是草稿比较基准。加载状态、条目列表和已保存的界面偏好不参与比较。
      var inputs = Object.assign({
        folder: '我的扩展', style: 'classic', taskId: '', title: '', idPrefix: '',
        packageAuthor: '', packageIntro: '', packageVersion: '1.0', packageLayout: 'single', writeMode: 'auto',
        charInfo: '', cardEffect: '', image: '', dieAudios: '', reference: '', editNotes: '',
        createFaction: false, factionName: '', factionImage: '', factionColor: '', usePortraitVideo: false, portraitVideo: '',
        brief: '', numConfig: '5', numCustom: '', winConfig: '', rules: '',
        pileJoin: false, pileRows: [{ suit: 'spade', point: '' }], skills: [emptySkill()], pickedSkills: []
      }, mechanicFields(null));
      var state = React.useState(Object.assign({}, inputs, {
        mode: 'new', type: 'character', goal: 'create', addSkills: false, busy: false, err: '',
        archiveIds: null, archiveFailed: false, notes: [], layoutHint: '', currentInfo: '',
        extList: [], extLoading: false, extError: '', entryId: '', entryError: '', entryList: [], entryLoading: false,
        entrySkills: [], entrySkillsLoading: false
      }, initial ? {
        type: initial.type, mode: initial.folder ? 'edit' : 'new',
        goal: initial.id || (initial.folder && initial.type === 'mode') ? 'edit' : 'create',
        folder: initial.folder ? '' : '我的扩展', extList: initial.folders
      } : {}));
      // 勾选已有技能时，desc 只放用户指定的替换原文，note 记录实现要求。
      var form = state[0], setForm = state[1];
      var onlineChoiceKey = 'dsh-noname-kit.packageOnline';
      var onlineChoice = React.useState(function () {
        try { return localStorage.getItem(onlineChoiceKey) !== '0' } catch (error) { return true }
      });
      var onlineRequested = onlineChoice[0];
      function toggleOnline() {
        var enabled = !onlineRequested;
        onlineChoice[1](enabled);
        try { localStorage.setItem(onlineChoiceKey, enabled ? '1' : '0') } catch (error) {}
      }
      var sessionChoiceKey = 'dsh-noname-kit.newTaskSession';
      var sessionChoice = React.useState(function () {
        try { return localStorage.getItem(sessionChoiceKey) === '1' } catch (error) { return false }
      });
      var submitting = React.useRef(false);
      var savedInputs = React.useRef(inputs);
      var skillViewState = React.useState({ ids: [1], serial: 1, folded: {} });
      var skillView = skillViewState[0], setSkillView = skillViewState[1];
      var appearanceState = React.useState(function () { return typeof appearanceBus === 'undefined' ? 'classic' : appearanceBus.value });
      var appearance = appearanceState[0];
      var inProject = !!initial && appearance === 'modern';
      React.useEffect(function () {
        if (typeof appearanceBus === 'undefined') return;
        return appearanceBus.sub(function (value) {
          appearanceState[1](value);
          // 经典里正在编辑的技能切回新版时保持可见，避免把焦点控件设为 inert。
          var active = appearanceBus.focusTarget;
          var body = active && active.closest && active.closest('.nnk-skill-body');
          if (value === 'modern' && body && body.id.indexOf(skillScope + '-') === 0) {
            var id = body.id.slice((skillScope + '-').length);
            setSkillView(function (prev) { if (!prev.folded[id]) return prev; var folded = Object.assign({}, prev.folded); folded[id] = false; return Object.assign({}, prev, { folded: folded }) });
          }
        });
      }, []);
      var skillScopeState = React.useState(function () { return typeof document === 'undefined' ? 'fixture' : 'skills-' + (++skillScopeSerial) });
      var skillScope = skillScopeState[0];
      // Each mounted form owns its native radio groups; choices within one group share a name.
      function radioGroup(label, value, options, onChange) {
        return renderRadioGroup(skillScope, label, value, options, onChange);
      }
      var set = function (key) { return function (v) { setForm(function (prev) { var next = {}; next[key] = v; return Object.assign({}, prev, next) }) } };
      var patch = function (p) { setForm(function (prev) { return Object.assign({}, prev, p) }) };
      var entryRequests = React.useRef({ entries: 0, skills: 0 });
      var invalidateEntries = function () {
        entryRequests.current.entries++;
        entryRequests.current.skills++;
      };
      React.useEffect(function () { return invalidateEntries }, []);

      var mechanismKinds = [
        { value: 'skill-type', text: '技能类型（XX 技）', example: {
          name: '预约技', id: 'demo_reserve',
          invocation: '每轮开始时，由当前持有者为这项技能选择本轮的触发时机。',
          rules: '持有者从此技能提供的候选时机中选一个。本轮到所选时机时，按技能自身的发动条件、次数、目标和代价处理。下一轮开始时重新选择。',
          description: '每轮开始时，你可以为此技能选择一个本轮的触发时机。',
          parameters: '每个技能可提供不同的候选时机。例如同一个技能提供自己的准备阶段开始时、自己的结束阶段开始时两个选项，由持有者为本轮选择其一。'
        } },
        { value: 'shared-rule', text: '共用规则', example: {
          name: '接力', id: 'demo_relay',
          invocation: '主技能对一名角色的效果结算完毕后，由该角色发起接力。',
          rules: '该角色可选另一名符合技能条件的在场角色。选定后，对接棒者结算一次技能指定的效果，例如摸一张牌或获得 1 点护甲。取消、无人可选或选人者离场时结束。接棒者不再转交。',
          description: '受到主技能效果后，你可以选另一名符合条件的角色接棒，由其获得该技能的接力效果。'
        } },
        { value: 'global-rule', text: '全局规则', example: {
          name: '轮首补给', id: 'demo_supply',
          invocation: '每轮开始时。',
          rules: '规则启用期间，按座次让当前在场且存活的角色各摸一张牌，每轮结算一次。',
          description: '身份局的前三轮，所有存活角色于每轮开始时各摸一张牌。',
          activation: '身份局开局时启用。', scope: '当前在场且存活的角色。', end: '第三轮结束时停用。'
        } }
      ];
      var catalogState = React.useState({ folder: '', items: [], warnings: [], error: '', loading: false });
      var catalog = catalogState[0], setCatalog = catalogState[1];
      var catalogRevision = React.useState(0);
      var selectedFolder = form.mode === 'edit' && form.extList.includes(form.folder) ? form.folder : '';
      var typedId = form.taskId.trim();
      var needTaskIds = !!(typedId || selectedFolder);
      var registryState = React.useState(null), registry = registryState[0], setRegistry = registryState[1];
      var idRevision = React.useState(0);
      function recheckIds() {
        setRegistry(null);
        if (selectedFolder) patch({ archiveIds: null, archiveFailed: false });
        idRevision[1](function (n) { return n + 1 });
      }
      function readIdSource(url) {
        // 预查超时后仍允许重试，最终登记由服务端加锁判重。
        return fetch(url, { signal: AbortSignal.timeout(15000) }).then(function (r) {
          if (r.ok === false) throw new Error('读取失败');
          return r.json();
        });
      }

      // 表单切到后台时仍保留草稿。工作台刷新任务后复用它刚读到的列表。
      var lastTasks = React.useRef(props.taskRecords);
      React.useEffect(function () {
        var refreshed = props.taskRecords !== lastTasks.current;
        lastTasks.current = props.taskRecords;
        if (!needTaskIds) { setRegistry(null); return }
        var active = true;
        var source = refreshed && props.taskRecords
          ? Promise.resolve({ tasks: props.taskRecords })
          : readIdSource('/noname-kit-api/tasks');
        source.then(function (body) {
          if (!Array.isArray(body.tasks)) throw new Error('任务列表读取失败');
          var items = body.tasks.map(function (t) { return { id: t.id, folder: t.folder, status: t.status } });
          if (active) setRegistry({ items: items });
        }).catch(function () {
          if (active) setRegistry({ items: [], failed: true });
        });
        return function () { active = false };
      }, [needTaskIds, idRevision[0], props.taskRecords]);

      // 从登记处删除的任务仍可留在本包归档。切包或切换模式时作废上一次请求。
      React.useEffect(function () {
        if (!selectedFolder) return;
        var active = true;
        if (form.archiveIds) patch({ archiveIds: null, archiveFailed: false });
        readIdSource('/noname-kit-api/history?folder=' + encodeURIComponent(selectedFolder)).then(function (body) {
          if (!body.history || !Array.isArray(body.history.tasks)) throw new Error('归档读取失败');
          var ids = body.history.tasks.map(function (t) { return t.taskId }).filter(Boolean);
          if (active) patch({
            archiveIds: ids, archiveFailed: false, noteGameVersion: body.gameVersion || '',
            notes: (body.noteEntries || []).filter(function (entry) { return entry.matches }),
          });
        }).catch(function () {
          if (active) patch({ archiveIds: [], archiveFailed: true, notes: [] });
        });
        return function () { active = false };
      }, [selectedFolder, idRevision[0], props.taskRecords]);

      var registered = registry ? registry.items : [];
      var usedIds = [], openCount = 0;
      registered.forEach(function (task) {
        if (task.folder !== selectedFolder) return;
        if (task.status !== 'done') openCount += 1;
        usedIds.push({ id: task.id, state: task.status === 'done' ? '已完成' : '进行中' });
      });
      var localIds = new Set(usedIds.map(function (t) { return t.id }));
      (form.archiveIds || []).forEach(function (id) {
        if (!localIds.has(id)) { localIds.add(id); usedIds.push({ id: id, state: '已归档' }) }
      });
      var owner = typedId && registered.find(function (t) { return t.id === typedId });
      var idConflict = owner ? '任务 ID「' + typedId + '」已被扩展包「' + owner.folder + '」使用'
        : typedId && selectedFolder && localIds.has(typedId) ? '任务 ID「' + typedId + '」已在「' + selectedFolder + '」归档' : '';
      var checkingIds = (needTaskIds && !registry) || !!(selectedFolder && !form.archiveIds);
      var idCheckError = [needTaskIds && registry && registry.failed && '任务列表', selectedFolder && form.archiveFailed && '本包归档'].filter(Boolean).join('、');

      var catalogFolder = form.type === 'mechanic' || form.type === 'character' ? selectedFolder : '';
      React.useEffect(function () {
        if (!catalogFolder) return;
        var active = true;
        setCatalog({ folder: catalogFolder, items: [], warnings: [], error: '', loading: true });
        fetch('/noname-kit-api/mechanics?folder=' + encodeURIComponent(catalogFolder)).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok || !Array.isArray(body.mechanics)) throw new Error(body.error || '机制列表获取失败');
          if (active) setCatalog({ folder: catalogFolder, items: body.mechanics, warnings: body.warnings || [], error: '', loading: false });
        }).catch(function (error) {
          if (active) setCatalog({ folder: catalogFolder, items: [], warnings: [], error: error.message || '机制列表获取失败', loading: false });
        });
        return function () { active = false };
      }, [catalogFolder, catalogRevision[0]]);
      var currentCatalog = catalogFolder && catalog.folder === catalogFolder ? catalog : null;
      var mechanisms = currentCatalog ? currentCatalog.items : [];
      var selectedMechanic = form.type === 'mechanic' && form.goal === 'edit' ? mechanisms.find(function (item) { return item.id === form.entryId }) : null;

      function emptySkill() {
        return { name: '', desc: '', note: '', audios: '', mechanicIds: [] };
      }

      function clearSkillMechanics(skills) {
        return skills.map(function (s) { return s.mechanicIds?.length ? Object.assign({}, s, { mechanicIds: [] }) : s });
      }

      function mechanicFields(item) {
        return { mechanicId: item ? item.id : '', mechanicKind: item ? item.kind : 'skill-type', mechanicName: item ? item.name : '',
          mechanicDescription: item ? item.description : '', mechanicRules: '', mechanicParameters: '', mechanicInvocation: '',
          mechanicActivation: '', mechanicScope: '', mechanicEnd: '' };
      }

      function loadMechanic(item) {
        var values = mechanicFields(item);
        Object.assign(savedInputs.current, values);
        return values;
      }

      var picker = React.useState(false);
      var characterKeys = ['title', 'charInfo', 'skills', 'image', 'dieAudios'];
      function fillCharacter(data) {
        if (hasTaskDraft(characterKeys) && !window.confirm('导入会替换已填写的武将名称、基本信息、技能、立绘和配音。确定继续？')) return false;
        function paths(files) {
          return files.map(function (path) { return /[,，;；]/.test(path) ? '"' + path + '"' : path }).join(', ');
        }
        var skills = data.skills.map(function (s) {
          var audio = paths(s.audios);
          return Object.assign(emptySkill(), s, { audios: audio, builtinAudios: s.builtinAudio ? audio : '' });
        });
        if (!skills.length) skills.push(emptySkill());
        setSkillView({ ids: skills.map(function (_, i) { return skillView.serial + i + 1 }), serial: skillView.serial + skills.length, folded: {} });
        patch({ origin: data.origin, sourcePicture: data.picture, title: data.title, charInfo: data.charInfo, skills: skills, image: data.image,
          dieAudios: paths(data.dieAudios), importHint: data.warnings.join('。'), err: '' });
        picker[1](false);
        return true;
      }

      function leaveImported() {
        if (!form.origin) return true;
        if (hasTaskDraft(characterKeys) && !window.confirm('切换后会清空导入的武将资料及其修改，确定继续？')) return false;
        var cleared = { origin: null, sourcePicture: null, importHint: '' };
        characterKeys.forEach(function (key) { savedInputs.current[key] = cleared[key] = inputs[key] });
        setSkillView({ ids: [1], serial: 1, folded: {} });
        patch(cleared);
        return true;
      }

      function hasTaskDraft(keys) {
        var saved = savedInputs.current;
        return form.busy || (keys || Object.keys(saved)).some(function (key) {
          if (form.mode === 'edit' && (key === 'folder' || key === 'style')) return false;
          var value = form[key];
          return value !== saved[key] && (!Array.isArray(value) || JSON.stringify(value) !== JSON.stringify(saved[key]));
        });
      }

      function pickMechanic(id) {
        var item = mechanisms.find(function (row) { return row.id === id });
        patch(Object.assign({ entryId: id, err: '' }, loadMechanic(item)));
      }

      // 总数与序号可以不同。预览和提交都要跳过全局登记及本包归档占用的 ID。
      function nextTaskId(folder, tasks, archived) {
        var n = 1, used = new Set(archived);
        tasks.forEach(function (task) {
          if (task.folder === folder) n += 1;
          used.add(task.id);
        });
        var id = folder + '-' + String(n).padStart(2, '0');
        while (used.has(id)) { n += 1; id = folder + '-' + String(n).padStart(2, '0') }
        return id;
      }

      function genTaskId(folder, archived) {
        return fetch('/noname-kit-api/tasks').then(function (r) { return r.json() }).then(function (body) {
          return nextTaskId(folder, body.tasks || [], archived);
        }, function () { return folder + '-' + Date.now().toString().slice(-4) });
      }

      var loadExtensionFolders = function () {
        patch({ extLoading: true, extError: '' });
        // Package selection lists directories directly; unreadable history must not hide other packages.
        Promise.resolve().then(function () { return fetch('/noname-kit-api/settings?allExtensions=1') }).then(function (r) {
          return r.json().then(function (body) {
            if (r.ok === false || body.error) throw new Error(body.error || '扩展包列表请求失败');
            if (!body.nonameDir) throw new Error('请先在设置中保存有效的游戏目录');
            if (!Array.isArray(body.extensions) || body.extensions.some(function (name) { return typeof name !== 'string' })) throw new Error('扩展包列表响应格式不正确');
            return body.extensions;
          });
        }).then(function (folders) {
          setForm(function (prev) { return Object.assign({}, prev, { extLoading: false, extList: folders, extError: '' }) });
        }).catch(function (error) {
          setForm(function (prev) { return Object.assign({}, prev, { extLoading: false, extList: [], extError: '扩展包列表获取失败：' + (error && error.message || String(error)) }) });
        });
      };
      var switchMode = function (mode) {
        invalidateEntries();
        var goal = (form.type === 'mode' && mode === 'edit') ? 'edit' : 'create';
        patch(Object.assign({ mode: mode, goal: goal, err: '', entryError: '', currentInfo: '', layoutHint: '', archiveIds: null, archiveFailed: false, notes: [],
          entryId: '', entryList: [], entrySkills: [], pickedSkills: [], entrySkillsLoading: false, entryLoading: false, editNotes: '', addSkills: false,
          skills: clearSkillMechanics(form.skills) }, form.type === 'mechanic' ? loadMechanic(null) : {}));
        if (mode === 'edit' && form.extList.length === 0 && !form.extLoading) loadExtensionFolders();
      };

      // 按目标包列出武将、卡牌或模式。机制使用独立的机制目录。
      // 只接收与当前包、类型和条目匹配的响应，避免切换后被迟到响应覆盖。
      var loadEntries = function (folder, kind, desired) {
        var request = ++entryRequests.current.entries;
        var mode = form.mode;
        if (!folder || (kind !== 'character' && kind !== 'card' && kind !== 'mode')) { patch({ entryList: [], entryId: '', entryLoading: false, entrySkills: [], pickedSkills: [] }); return }
        patch({ entryLoading: true, entryError: '' });
        fetch('/noname-kit-api/entries?folder=' + encodeURIComponent(folder) + '&kind=' + kind).then(function (r) { return r.json() }).then(function (b) {
          setForm(function (prev) {
            if (request !== entryRequests.current.entries || prev.mode !== mode || prev.folder !== folder || prev.type !== kind || prev.goal !== 'edit') return prev; // 该响应已过期
            return Object.assign({}, prev, {
              entryLoading: false,
              entryList: b.ok ? (b.entries || []) : [],
              entryId: desired && b.ok && b.entries?.filter(function (v) { return v.id === desired && !v.ambiguous }).length === 1 ? desired
                : !desired && kind === 'mode' && b.ok && b.entries?.length === 1 && !b.entries[0].ambiguous ? b.entries[0].id : '',
              entrySkills: [], pickedSkills: [],
              entryError: b.ok ? '' : (b.error || '条目列表加载失败')
            });
          });
        }, function () {
          setForm(function (prev) {
            if (request !== entryRequests.current.entries || prev.mode !== mode || prev.folder !== folder || prev.type !== kind || prev.goal !== 'edit') return prev;
            return Object.assign({}, prev, { entryLoading: false, entryList: [], entryId: '', entrySkills: [], pickedSkills: [], entryError: '条目列表加载失败' });
          });
        });
      };

      // 选中条目后:拉取该武将/卡牌 skills 数组里的技能(勾选候选)
      // 序号与完整编辑目标共同校验，切走再切回同一条目也不接受旧响应。
      var loadEntrySkills = function (folder, entryId) {
        var request = ++entryRequests.current.skills;
        var kind = form.type, mode = form.mode, goal = form.goal;
        patch({ entrySkillsLoading: true });
        fetch('/noname-kit-api/entry-skills?folder=' + encodeURIComponent(folder) + '&id=' + encodeURIComponent(entryId) + '&kind=' + kind).then(function (r) { return r.json() }).then(function (b) {
          setForm(function (prev) {
            if (request !== entryRequests.current.skills || prev.folder !== folder || prev.type !== kind || prev.mode !== mode || prev.goal !== goal || goal !== 'edit' || prev.entryId !== entryId) return prev; // 该响应已过期
            return Object.assign({}, prev, { entrySkillsLoading: false, entrySkills: b.ok ? (b.skills || []) : [], pickedSkills: [] });
          });
        }, function () {
          setForm(function (prev) {
            if (request !== entryRequests.current.skills || prev.folder !== folder || prev.type !== kind || prev.mode !== mode || prev.goal !== goal || goal !== 'edit' || prev.entryId !== entryId) return prev;
            return Object.assign({}, prev, { entrySkillsLoading: false, entrySkills: [], pickedSkills: [] });
          });
        });
      };

      var pickEntry = function (id) {
        entryRequests.current.skills++;
        // 清空条目不会发起新请求，因此同时清除技能加载状态。
        setForm(function (prev) { return Object.assign({}, prev, { entryId: id, pickedSkills: [], entrySkills: [], editNotes: '', entrySkillsLoading: false }) });
        if (id && form.type !== 'mode') loadEntrySkills(form.folder, id);
      };

      var togglePicked = function (id, name) {
        var has = form.pickedSkills.some(function (p) { return p.id === id });
        patch({ pickedSkills: has ? form.pickedSkills.filter(function (p) { return p.id !== id }) : form.pickedSkills.concat([{ id: id, name: name, desc: '', note: '' }]) });
      };

      var updatePicked = function (id, changes) {
        patch({ pickedSkills: form.pickedSkills.map(function (p) { return p.id === id ? Object.assign({}, p, changes) : p }) });
      };

      var switchGoal = function (goal) {
        if (goal !== form.goal && !leaveImported()) return;
        invalidateEntries();
        patch(Object.assign({ goal: goal, entryId: '', err: '', entryError: '', entrySkills: [], pickedSkills: [], entrySkillsLoading: false, entryLoading: false, editNotes: '' },
          form.type === 'mechanic' ? loadMechanic(null) : {}));
        if (goal === 'edit') loadEntries(form.folder, form.type);
      };

      var switchType = function (t) {
        if (t !== form.type && !leaveImported()) return;
        invalidateEntries();
        // 沿用模式包的默认编辑入口，用户可改选新增独立模式。
        var patchBody = { type: t, entryList: [], entryId: '', entryError: '', entrySkills: [], pickedSkills: [], entrySkillsLoading: false, entryLoading: false, editNotes: '', addSkills: false };
        if (t === 'mode' && form.mode === 'edit' && form.goal !== 'edit') patchBody.goal = 'edit';
        setForm(function (prev) { return Object.assign({}, prev, patchBody) });
        if (form.mode === 'edit' && (form.goal === 'edit' || patchBody.goal === 'edit')) loadEntries(form.folder, t);
      };

      var pickExisting = function (folder, desired) {
        if (folder === selectedFolder && folder) return;
        invalidateEntries();
        patch(Object.assign({ folder: folder, currentInfo: '', layoutHint: '', entryError: '', archiveIds: null, archiveFailed: false, notes: [], err: '', entryId: '', entryList: [], entrySkills: [], pickedSkills: [], entrySkillsLoading: false, entryLoading: false, editNotes: '', addSkills: false,
          skills: clearSkillMechanics(form.skills) }, form.type === 'mechanic' ? loadMechanic(null) : {}));
        if (!folder) return;
        if (form.goal === 'edit') loadEntries(folder, form.type, desired);
      };

      // 包的读取状态与目标条目独立。切回编辑模式时，保留的包名也要重新读取。
      React.useEffect(function () {
        if (!selectedFolder) return;
        var folder = selectedFolder, active = true;
        fetch('/noname-kit-api/extension?folder=' + encodeURIComponent(folder)).then(function (r) { return r.json() }).then(function (body) {
          setForm(function (prev) {
            if (!active || prev.folder !== folder) return prev;
            if (body.error) return Object.assign({}, prev, { layoutHint: '', currentInfo: '读取失败: ' + body.error });
            var lines = body.code ? body.code.split('\n').length : 0;
            var style = body.entryStyle || (body.code && body.code.indexOf('game.import(') >= 0 ? 'classic' : 'module');
            return Object.assign({}, prev, {
              layoutHint: body.layoutHint || '',
              currentInfo: inProject
                ? '✅ 约 ' + lines + ' 行 · ' + (style === 'module' ? 'ES Module' : 'game.import')
                : '✅ ' + folder + ':约 ' + lines + ' 行,' + style + '写法',
              style: style,
            });
          });
        }, function () {
          setForm(function (prev) { return !active || prev.folder !== folder ? prev : Object.assign({}, prev, { currentInfo: '读取失败' }) });
        });
        return function () { active = false };
      }, [selectedFolder]);

      // 建立区块索引由用户触发。工具会备份并为条目补齐索引所需的标记和分隔符。
      // The same selection functions handle project links and manual selection.
      React.useEffect(function () {
        if (initial?.folder) pickExisting(initial.folder, initial.id);
      }, []);
      var linkedEntry = React.useRef(initial?.id);
      React.useEffect(function () {
        var id = linkedEntry.current;
        if (!id || form.folder !== initial.folder || form.goal !== 'edit' || form.type !== initial.type) return;
        if (form.type === 'mechanic') {
          if (!currentCatalog || currentCatalog.loading) return;
          linkedEntry.current = null;
          if (mechanisms.some(function (m) { return m.id === id })) pickMechanic(id);
        } else if (form.entryId) {
          linkedEntry.current = null;
          if (form.entryId === id && form.type !== 'mode') loadEntrySkills(form.folder, id);
        }
      }, [form.entryId, currentCatalog, form.type, form.folder, form.goal]);

      var migrateFolder = function () {
        if (!form.folder || !form.currentInfo || form.currentInfo.indexOf('读取失败') >= 0) { patch({ err: '请先选择扩展包并确认可读取' }); return }
        patch({ busy: true, currentInfo: '正在建立区块索引…' });
        fetch('/noname-kit-api/blocks/migrate', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ folder: form.folder }),
        }).then(function (r) { return r.json() }).then(function (b) {
          var unindexed = b.skippedEntries || [];
          var unindexedKeys = Array.from(new Set(unindexed.map(function (entry) { return entry.key })));
          var unindexedFiles = Array.from(new Set(unindexed.map(function (entry) { return entry.file })));
          var incomplete = b.partial || unindexed.length || b.failed && b.failed.length;
          var summary = incomplete ? '⚠️ 已核对可安全定位的区块索引' : b.filesChanged === 0 ? '✅ 区块索引已是最新' : '✅ 区块索引已建立'
          var changes = b.filesChanged === 0 ? '，文件未改动' : '，写入 ' + b.totalInserted + ' 处索引标记' + (b.totalCommas ? '，补齐 ' + b.totalCommas + ' 个收尾逗号' : '') + '。已改动文件的原版已备份到同目录 backup/'
          patch({ busy: false, currentInfo: b.ok
            ? summary + '，' + b.totalFiles + ' 个文件 / ' + b.totalBlocks + ' 个区块' + changes +
              (b.filesSkipped ? '(跳过 ' + b.filesSkipped + ' 个未识别到条目的文件)' : '') +
              (unindexed.length ? '。' + unindexedFiles.slice(0, 4).join('、') + (unindexedFiles.length > 4 ? ' 等文件' : '') +
                ' 有 ' + unindexed.length + ' 处定义未索引，原内容保留（' + unindexedKeys.slice(0, 6).join('、') +
                (unindexedKeys.length > 6 ? '…' : '') + '）。请按文件用唯一原文精确修改。' : '') +
              (b.failed && b.failed.length ? (unindexed.length ? '' : '。') + b.failed.length + ' 个文件未能建立索引，原内容保留。' + b.failed[0].file + ' ' + b.failed[0].error : '')
            : '❌ ' + (b.error || '建立失败') });
        }, function (e) { patch({ busy: false, currentInfo: '❌ 建立失败: ' + (e && e.message || e) }) });
      };

      // 注释随技能一起排序，始终与局内文本分开。
      var addSkill = function () {
        setSkillView(function (prev) { return { ids: prev.ids.concat([prev.serial + 1]), serial: prev.serial + 1, folded: prev.folded } });
        patch({ skills: form.skills.concat(emptySkill()) });
      };
      var removeSkill = function (idx) {
        var skills = form.skills.filter(function (row, i) { return i !== idx });
        setSkillView(function (prev) {
          var folded = Object.assign({}, prev.folded); delete folded[prev.ids[idx]];
          return { ids: prev.ids.filter(function (id, i) { return i !== idx }), serial: prev.serial, folded: folded };
        });
        patch({ skills: skills });
      };
      var moveSkill = function (idx, dir) {
        var skills = form.skills.slice();
        var j = idx + dir;
        if (j < 0 || j >= skills.length) return;
        var tmp = skills[idx]; skills[idx] = skills[j]; skills[j] = tmp;
        setSkillView(function (prev) { var ids = prev.ids.slice(), id = ids[idx]; ids[idx] = ids[j]; ids[j] = id; return Object.assign({}, prev, { ids: ids }) });
        patch({ skills: skills });
      };
      var setSkill = function (idx, key) { return function (v) {
        var skills = form.skills.slice();
        skills[idx] = Object.assign({}, skills[idx]); skills[idx][key] = v;
        patch({ skills: skills });
      }; };

      var submit = function (ev) {
        if (checkingIds || idConflict || form.busy || submitting.current) return;
        var reading = ev?.currentTarget?.closest('.nnk-task-form')?.querySelector('.nnk-path-row[aria-busy]');
        if (reading) return reading.scrollIntoView({ block: 'center' });
        var isEdit = form.mode === 'edit';
        var editingExisting = isEdit && form.goal === 'edit';
        var isMode = form.type === 'mode';
        var isMechanic = form.type === 'mechanic';
        var isModeCreate = isMode && !editingExisting;
        var filledSkills = form.skills.filter(function (s) { return s.name.trim() || s.desc.trim() || s.note.trim() });
        var errSet = function (msg) { setForm(function (prev) { return Object.assign({}, prev, { err: msg }) }) };
        if (form.type === 'character' && (!editingExisting || form.addSkills) && form.skills.some(function (s) {
          return s.mechanicIds && s.mechanicIds.length && !s.name.trim();
        })) { errSet('请为引用了机制的技能填写名称'); return }
        if (form.type === 'character' && (!editingExisting || form.addSkills) && filledSkills.some(function (s) { return !s.name.trim() })) {
          errSet('请为填写了局内文本或注释的技能补上技能名'); return
        }
        var mechanic = null;
        var title = (isMechanic ? form.mechanicName : form.title).trim();
        if (isMechanic) {
          var kind = form.mechanicKind;
          mechanic = { id: form.mechanicId.trim(), kind: kind, description: form.mechanicDescription.trim(), rules: form.mechanicRules.trim(), invocation: form.mechanicInvocation.trim() };
          if (kind === 'skill-type') mechanic.parameters = form.mechanicParameters.trim();
          if (kind === 'global-rule') {
            mechanic.activation = form.mechanicActivation.trim();
            mechanic.scope = form.mechanicScope.trim();
            mechanic.end = form.mechanicEnd.trim();
          }
          if (!form.folder.trim() || (isEdit && !catalogFolder)) { errSet('请选择目标扩展包'); return }
          if (editingExisting && !selectedMechanic) { errSet('请选择要编辑的机制'); return }
          if (!/^[a-z][a-z0-9_]{0,63}$/.test(mechanic.id)) { errSet('机制 ID 以小写字母开头，只用小写字母、数字或下划线，最多 64 字符'); return }
          if (!title || !mechanic.description) { errSet('请填写机制名称和规则说明'); return }
          if (!editingExisting && !mechanic.rules) { errSet('请填写判定与结算'); return }
          if (editingExisting && !onlineRequested && title === selectedMechanic.name.trim() && mechanic.description === selectedMechanic.description.trim() &&
              !['rules', 'invocation', 'parameters', 'activation', 'scope', 'end'].some(function (field) { return mechanic[field] })) {
            errSet('请至少修改一项机制内容'); return;
          }
          if (!editingExisting && kind === 'shared-rule' && !mechanic.invocation) { errSet('请填写共用规则的调用时机'); return }
          if (!editingExisting && kind === 'global-rule' && (!mechanic.activation || !mechanic.scope)) { errSet('请填写全局规则的启用条件和影响范围'); return }
        } else if (isModeCreate) {
          if (!form.folder.trim()) { errSet('目标扩展文件夹不能为空'); return }
          if (!form.brief.trim()) { errSet('请填写一句话核心玩法'); return }
          if (!form.rules.trim()) { errSet('请填写玩法细节描述(至少一条规则)'); return }
        } else if (editingExisting) {
          if (!form.folder.trim()) { errSet('目标扩展文件夹不能为空'); return }
          var entryLabel = form.type === 'mode' ? '规则/条目' : (form.type === 'card' ? '卡牌' : '武将');
          if (isMode && (onlineRequested || form.entryList.length > 1) && !form.entryId && form.entryList.some(function (item) { return !item.ambiguous })) { errSet('请先选择要修改的模式'); return }
          if (form.type !== 'mode' && !form.entryId) { errSet('请先选择要修改的' + entryLabel); return }
          var emptyNote = form.pickedSkills.filter(function (p) { return !p.desc.trim() && !p.note.trim() && !(p.mechanicIds || []).length }).map(function (p) { return p.name || p.id });
          if (emptyNote.length && !onlineRequested) { errSet('勾选的技能要填写新文本、修改注释或选择机制：' + emptyNote.join('、')); return }
          var addSkillFilled = form.addSkills && form.type === 'character' && filledSkills.length > 0;
          var modeRulesFilled = isMode && form.rules.trim();
          var videoEditSelected = form.type === 'character' && form.usePortraitVideo;
          if (!form.editNotes.trim() && !form.pickedSkills.length && !addSkillFilled && !modeRulesFilled && !videoEditSelected && !onlineRequested) {
            errSet(form.type === 'character' ? '请填写改动描述、修改或新增技能，或开启联机适配、视频动态立绘，至少填一项。' : '请填写改动描述或选择要修改的内容，至少填一项。'); return
          }
        } else {
          if (form.type === 'card' && !form.cardEffect.trim()) { errSet('请填写卡牌效果'); return }
          if (form.type === 'character' && !filledSkills.length) { errSet('请至少填写一个技能'); return }
          if (!form.folder.trim()) { errSet('目标扩展文件夹不能为空'); return }
          if (form.type === 'card' && form.pileJoin && !form.pileRows.some(function (r) { return r.point !== '' })) { errSet('选了「加入牌堆」但没填任何牌的花色点数——至少填一行,或改选「不加入牌堆」'); return }
        }
        var packageMeta = isEdit ? null : {
          name: form.folder.trim(),
          author: form.packageAuthor.trim(),
          intro: form.packageIntro.trim(),
          version: form.packageVersion.trim() || '1.0',
        };
        var creatingCharacter = form.type === 'character' && !editingExisting;
        var cleanPath = function (value) { return String(value || '').trim().replace(/^"(.*)"$/, '$1').trim() };
        var newFaction = creatingCharacter && form.createFaction ? { name: form.factionName.trim(), image: cleanPath(form.factionImage) } : null;
        var portraitVideo = form.type === 'character' && form.usePortraitVideo ? cleanPath(form.portraitVideo) : '';
        if (newFaction && !newFaction.name) { errSet('请填写新势力名称'); return }
        if (newFaction && !newFaction.image) { errSet('请填写势力图片路径'); return }
        if (newFaction && form.factionColor) newFaction.color = form.factionColor.toUpperCase();
        if (form.type === 'character' && form.usePortraitVideo) {
          if (!portraitVideo) { errSet('请填写动态立绘视频路径'); return }
          if (!/\.(mp4|webm|m4v|mov|ogv)$/i.test(portraitVideo)) { errSet('动态立绘视频支持 MP4、WebM、M4V、MOV、OGV，请填写视频文件路径'); return }
        }
        var dispatch;
        try { dispatch = props.prepareDispatch(sessionChoice[0]) } catch (error) { errSet(error.message); return }
        var registeredTaskId = '';
        submitting.current = true;
        setForm(function (prev) { return Object.assign({}, prev, { busy: true, err: '', notice: '' }) });

        var type = form.type;
        function skillRequest(s) {
          var original = s.desc.trim() ? s.desc : '';
          var row = {
            name: (s.name || '').trim() || s.id, desc: original,
            textMode: original ? 'exact' : s.id ? 'keep' : 'draft',
            implementationNote: s.note.trim(), mechanicIds: s.mechanicIds || [],
          };
          if (s.sourceId) row.sourceId = s.sourceId;
          if (s.id) row.skillId = s.id;
          else if (s.builtinAudios && s.audios === s.builtinAudios) row.builtinAudios = splitAudioPaths(s.audios);
          else row.audios = splitAudioPaths(s.audios);
          return row;
        }
        var newSkillRows = type === 'character' && (!editingExisting || form.addSkills) ? filledSkills.map(skillRequest) : [];
        var pickedSkillRows = editingExisting ? form.pickedSkills.map(skillRequest) : [];
        var skills = isMechanic ? [{ name: title, desc: mechanic.rules }]
          : isMode && !editingExisting
          ? []
          : editingExisting
          ? [].concat(
              form.editNotes.trim() ? [{ name: form.type === 'mode' ? '模式包调整' : '修改 ' + form.entryId, desc: form.editNotes.trim() }] : [],
              pickedSkillRows,
              newSkillRows,
              isMode && form.rules.trim() ? [{ name: '模式规则调整', desc: form.rules.trim() }] : []
            )
          : (type === 'character'
          ? newSkillRows
          : [{ name: form.title.trim() || '新卡牌', desc: form.cardEffect.trim() }]);
        var needsOnlineNode = onlineRequested && editingExisting && !skills.length;
        if (needsOnlineNode) {
          skills.push({ name: '联机适配', desc: '为整个扩展包「' + form.folder.trim() + '」适配联机，保留单机玩法。' });
        }
        if (editingExisting && portraitVideo) {
          var videoNodeName = '视频动态立绘', videoNodeNumber = 1;
          while (skills.some(function (s) { return s.name === videoNodeName })) { videoNodeName = '视频动态立绘 ' + (++videoNodeNumber) }
          skills.push({ name: videoNodeName, desc: '为武将 ' + form.entryId + ' 添加或更换视频动态立绘：' + portraitVideo });
        }
        var dieAudioList = (type === 'character' && !editingExisting) ? splitAudioPaths(form.dieAudios) : [];

        // 任务消息附带提交时的游戏目录，便于定位本次任务的读写目标。
        var settingsP = fetch('/noname-kit-api/settings').then(function (r) { return r.json() }, function () { return {} });
        var ensureId = form.taskId.trim()
          ? Promise.resolve(form.taskId.trim())
          : genTaskId(form.folder.trim(), form.archiveIds || []);
        Promise.all([ensureId, settingsP]).then(function (arr) {
          var taskId = arr[0];
          var settings = arr[1] || {};
          var gameDir = settings.nonameDir || '';
          var gameDirPosix = gameDir.replace(/^([A-Za-z]):[\\/]/, function (m, d) { return '/' + d.toLowerCase() + '/' }).replace(/\\/g, '/');
          var pile = type === 'card' && form.pileJoin
            ? { join: true, entries: form.pileRows.filter(function (r) { return r.point !== '' }).map(function (r) { return r.suit + ' ' + r.point }).join('\n') }
            : { join: false, entries: '' };
          dispatch.check();
          return fetch('/noname-kit-api/tasks', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: taskId, folder: form.folder.trim(), packageMeta: packageMeta, packageLayout: packageLayout, type: type, title: title, origin: creatingCharacter ? form.origin : undefined, mechanic: mechanic, charInfo: form.charInfo.trim(), newFaction: newFaction, portraitVideo: portraitVideo, onlineRequested: onlineRequested || undefined, onlineScope: onlineRequested ? 'package' : undefined, pile: pile, skills: skills, imageSource: isMechanic ? '' : form.image.trim(), dieAudios: dieAudioList, target: editingExisting ? { kind: type, id: form.entryId } : null, writeMode: form.writeMode, modeBrief: isMode ? form.brief.trim() : '', modeNum: isMode ? (form.numConfig === 'custom' ? (form.numCustom || 'custom') : form.numConfig) : '', modeWin: isMode ? form.winConfig.trim() : '', modeRules: isMode ? form.rules.trim() : '' }),
          }).then(function (r) { return r.json() }).then(function (reg) {
            if (!reg.ok) { recheckIds(); throw new Error(reg.error || '任务注册失败') }
            registeredTaskId = taskId;
            if (props.onRegistered) props.onRegistered(taskId);
            setRegistry(function (prev) {
              if (!prev || prev.items.some(function (task) { return task.id === taskId })) return prev;
              return Object.assign({}, prev, { items: [{ id: taskId, folder: form.folder.trim(), status: 'open' }].concat(prev.items) });
            });
            return { taskId: taskId, registeredSkills: reg.task?.skills, pile: pile, gameDir: gameDir, gameDirPosix: gameDirPosix, generationOnly: reg.task && reg.task.generationOnly === true };
          });
        }).then(function (ctx2) {
          var taskId = ctx2.taskId;
          var pile = ctx2.pile;
          var generationOnly = ctx2.generationOnly;
          var gameDir = generationOnly ? '' : ctx2.gameDir || '';
          var gameDirPosix = ctx2.gameDirPosix || '';
          function skillLines(rows) {
            return rows.map(function (s, i) {
              var heading = (i + 1) + '. ' + s.name + (s.skillId ? '(内部ID ' + s.skillId + ')' : '');
              var definition = s.skillId && form.entrySkills.find(function (entry) { return entry.id === s.skillId });
              if (definition?.file) heading += '（技能定义 file=' + JSON.stringify(definition.file) + '）';
              if (s.sourceId) heading += '（来源技能 ' + s.sourceId + '）';
              if (s.builtinAudios) heading += '\n可沿用的本体配音 ' + s.builtinAudios.join('、');
              if (!s.textMode) return heading + (s.desc ? ':' + s.desc : '');
              return [heading,
                s.textMode === 'exact' ? '局内技能文本（逐字保留）：' + JSON.stringify(s.desc)
                  : s.textMode === 'keep' ? '局内技能文本：保留现有原文。' : '局内技能文本：请在确认清单中拟写，待我确认。',
                s.implementationNote ? '注释（只供实现）：' + JSON.stringify(s.implementationNote) : ''
              ].filter(Boolean).join('\n');
            }).join('\n');
          }
          var origin = creatingCharacter && form.origin;
          var derive = origin ? [
            '衍生新武将，来源只读 ' + JSON.stringify(origin) + '。只向目标扩展包新增，武将使用独立 ID，不能修改原武将、来源包或本体。',
            '用 ' + (origin.source === 'builtin' ? 'noname_read_catalog' : 'noname_read_extension') + ' 按包和 ID 查原武将、技能源码及依赖。以本次表单为准，不恢复已删除的技能。把复用和改动列入原有确认清单。',
            '武将称号和简介分别核对 characterTitle 和 characterIntro 的注册方式。_prefix 只表示姓名前缀。',
            '表单中的提示词显示为可见文字，核对来源 get.poptip 时按显示内容比较，复用时保留原引用。',
            '核对源码后，未改动且可用的本体或目标包技能优先直接引用原 ID，沿用原文和配音。前缀只用于新增 ID，复用时无需重写技能、翻译或复制配音。',
            '改动技能、文案或配音时用独立 ID。其他扩展的技能连同必要依赖移植并更新内部引用。立绘与需要移植的配音按新 ID 复制到目标包并登记，避开已有文件。核对关闭来源扩展后技能和素材仍可用。'
          ].join('\n') : '';
          var skillTextRule = pickedSkillRows.length || newSkillRows.length
            ? (origin ? '新增或改写技能时，' : '') + '局内原文按 JSON 字符串解码后原样写入对应的 _info，保留标点、空格和换行。注释只用于理解实现，不写入局内文本、动态描述或提示。两者冲突先问我。每次写入都带上本任务的 taskId。后续我明确要求改文案时，用 reviseSkillText=true 提交新稿供我核对。'
            : '';
          var mechanicReferences = skills.filter(function (s) { return s.mechanicIds && s.mechanicIds.length }).map(function (s) {
            return '- ' + s.name + '：' + s.mechanicIds.map(function (id) {
              var item = mechanisms.find(function (row) { return row.id === id });
              return item ? item.name + '（' + id + '，' + item.kind + '，' + item.file + ':' + item.line + '）' : id;
            }).join('、');
          });
          var mechanicReferenceBlock = mechanicReferences.length
            ? '── 技能引用的自定义机制 ──\n' + mechanicReferences.join('\n') + '\n加载 noname-extension-dev 后按技能资源目录读取 references/custom-mechanic.md。复用机制的现有定义，逐技能确认调用时机、参数和结算。'
            : '';
          // 配音区块:只列登记了配音的技能;目标文件名由 AI 按内部 ID 命名(此处不知道 ID)
          var audioLines = skills.filter(function (s) { return s.audios && s.audios.length })
            .map(function (s) { return '- ' + s.name + '(' + s.audios.length + ' 句): ' + s.audios.join('、') }).join('\n');
          var audioBlock = audioLines
            ? '── 配音(技能发动语音,只放扩展包内 audio/,禁止动本体目录) ──\n' + audioLines +
              '\n技能代码必须写 audio: "ext:' + form.folder.trim() + '/audio/skill:<句数>"(如两句就是 :2;禁止写不带 ext: 的 audio,那会去游戏本体目录找文件)。' +
               (generationOnly
                 ? '为每句列出对应的 audio/skill/<技能内部ID><序号>.mp3（从 1 连号，句数与 audio 字段一致），供用户手动放置。'
                 : '实现完成后用 noname_copy_audio 把每句复制为 audio/skill/<技能内部ID><序号>.mp3(序号从 1 连号,句数与 audio 字段一致),调用时带上任务ID与归属技能名(任务里的技能显示名)。')
            : '';
          var dieAudioBlock = dieAudioList.length
            ? '── 阵亡语音 ──\n文件: ' + dieAudioList.join('、') +
               (generationOnly
                 ? '\n列出音频的包内放置路径，例如 audio/die/<武将内部ID>.mp3。结合可用参考核对音频引用，避免重复挂载。'
                 : '\n实现完成后用 noname_copy_audio 复制为 audio/die/<武将内部ID>.mp3(多句:<ID>1.mp3、<ID>2.mp3…)。' +
                   '按当前引擎核对默认查找或已有音频引用，避免重复挂载；调用时带任务ID,target 以 die/ 开头。')
            : '';
          var factionBlock = newFaction
            ? '── 新势力 ──\n名称: ' + newFaction.name + '\n势力图片路径: ' + newFaction.image +
              '\n势力颜色: ' + (newFaction.color || '使用引擎默认样式') +
              '\n创建此势力并把本次新武将归入该势力；先核对当前引擎和启用的 UI 中势力注册、翻译及标识图的实际用法，内部 ID 遵守任务前缀并避免重名。' +
               (generationOnly
                 ? '为势力图列出扩展包 image/ 下的独立文件名，保留真实后缀，供用户手动放置。'
                 : '势力图单独用 noname_copy_images 复制到扩展包 image/，使用独立的势力图文件名并保留真实后缀；此次复制不带 taskId，不与武将立绘合批登记，避免把势力图当成立绘。素材和注册代码均放在本扩展内。') +
              '实现参考：加载 noname-extension-dev 后按技能资源目录读取 references/custom-faction.md，核对当前引擎和已有兼容方案。'
            : '';
          var portraitVideoBlock = portraitVideo
            ? '── 视频动态立绘 ──\n视频路径: ' + portraitVideo +
              (editingExisting ? '\n目标武将内部 ID: ' + form.entryId + '。只为此武将添加或更换动态立绘，沿用现有静态立绘作为回退；先读取现有播放逻辑，保留无关技能和其他武将，不创建新武将。' : '') +
               (generationOnly
                 ? '\n按 video/<武将内部ID加原视频后缀> 引用并列出放置路径，供用户手动放置。'
                 : '\n此视频用于本次武将的动态立绘。用 noname_copy_videos，参数 folder 为目标扩展文件夹，videos:[{source:上述绝对路径,target:武将内部ID加原视频后缀}]，按返回的 video/ 路径引用；不要交给 noname_copy_images，不改后缀伪装图片。') +
              '先核对当前引擎和启用 UI 的立绘挂载方式，再实现静音循环播放、正确缩放与点击透传、切换武将或离开界面时清理；不能只把视频路径填进静态 img 字段。' +
              '实现参考：加载 noname-extension-dev 后按技能资源目录读取 references/video-portrait.md，核对当前头像节点与已有播放管理器。' +
              (editingExisting ? '静态立绘独立处理，先核对目标武将原有图片并沿用作为回退；本次未填图片路径不代表缺图，仅实际缺少静态图时说明。' : '静态立绘独立处理，已提供时用于加载或播放失败的回退；未提供时说明缺图。') +
               (generationOnly ? '' : '不把视频或势力图登记为静态立绘图片。复制成功不等于已验证播放，交付时分别说明复制、播放实现和实际验证结果。')
            : '';
          var onlineBlock = onlineRequested ? [
            '── 联机适配 ──',
            '为整个扩展包「' + form.folder.trim() + '」适配联机，包括已有内容和本次新增内容。核对扩展入口、全部武将与技能、卡牌及其附属技能、自定义机制、游戏模式和相关界面。',
            '表单中选择的条目和技能只限定玩法与文案改动。其余内容仅做必要的联机兼容修改，保留单机玩法、局内文本和牌堆配置。不改其他扩展或游戏内核。',
            '按 noname-extension-dev 的「联机兼容与界面同步」核对当前引擎和官方同类实现。在确认清单中单列全包适配范围、主机和客机各自的操作及可见信息。',
            '核对加载、选择回传、状态同步和单次结算。交付时说明已检查的内容、尚未覆盖的内容和主客机互换验证步骤，未实测项标明未验证。',
            needsOnlineNode ? '「联机适配」仅为验收节点，不创建同名技能或规则。' : ''
          ].filter(Boolean).join('\n') : '';
          var characterOptionsBlock = [factionBlock, portraitVideoBlock, mechanicReferenceBlock,
            !generationOnly && (factionBlock || portraitVideoBlock) ? '以上勾选项属于本任务需求，交付检查一并覆盖。手动模式只生成源码成品；素材复制遵守用户已授权范围，用户要求全部手动时提供资源清单与放置位置。' : ''
          ].filter(Boolean).join('\n');
          var layoutBlock = '';
          if (isEdit) {
            layoutBlock = '沿用已有包的文件结构和注册方式。先定位入口、同类定义和实际引用，按归属增改，不拆包、不合并文件。' +
              (form.layoutHint ? '\n入口结构线索：' + form.layoutHint : '') +
              '\n若新增类别没有先例，单文件包仍在原文件实现，模块化包按现有分层按需新增模块并接入，必要时参考 references/package-modules.md。';
          } else if (packageLayout === 'split') {
            var modulePlan = {
              character: '武将、技能、翻译分别写入 character/character.js、character/skill.js、character/translate.js，由 character/index.js 汇总。',
              card: '卡牌定义及翻译写入 card/card.js 和 card/translate.js，由 card/index.js 汇总。附属技能按需放 card/skill.js。' +
                (pile.join ? '按已确认牌堆配置生成并引用 card/list.js。' : '不加入牌堆，不创建空牌堆文件。'),
              mode: '在 mode/<模式ID>.js 默认导出模式对象，静态 name、注册 ID 与文件名一致。核对选将、开局和胜负结算。',
              mechanic: '在 mechanic/' + (mechanic ? mechanic.id : '') + '.js 导出本机制，接入实际调用方。只有全局规则才在初始化时按约定安装。'
            };
            layoutBlock = '文件结构：模块化分文件。按需参考 references/' + (type === 'character' ? 'character' : 'package') + '-modules.md。' +
              '\n' + modulePlan[type] + '由 extension.js 加载和注册，只创建需要的文件。' +
              '\n确认清单列明结构。用 noname_write_extension 逐文件传 taskId 和写入方式，code 填完整源码，file 填包内相对路径。先写子模块，最后交付入口和 info.json。用静态对象和唯一 ID，名称与对应的 _info 相邻。工坊会为可定位的定义自动建立区块索引。核对导入、注册和实际调用。' +
              (form.writeMode === 'manual' ? '按相对路径逐个给出完整文件，保留工具返回的索引标记，供手动复制。' : '');
          } else if (packageLayout === 'single') layoutBlock = '文件结构：单文件。本次扩展源码写在 extension.js 中，另附 info.json。';
          var pileText;
          if (type === 'card' && pile.join && pile.entries) pileText = '加入牌堆,条目(每行「花色 点数」;花色只允许 spade/heart/club/diamond/none,none=无花色):\n' + pile.entries;
          else if (type === 'card') pileText = '不加入牌堆(仅作技能素材牌)';
          else pileText = '(武将无牌堆)';
          var packageBlock = packageMeta
            ? '── 新扩展包信息 ──\n' + JSON.stringify(packageMeta, null, 2)
            : '';
          var historyHint = isEdit && form.noteGameVersion && form.notes.length
            ? '该包在无名杀 ' + form.noteGameVersion + ' 下有 ' + form.notes.length + ' 条注意点。需要参考时，在本次 noname_read_extension 调用中加 notes:true，并核对当前引擎源码。'
            : '';
          var confirmationRequest = (isMechanic
            ? '执行请求: 加载 noname-extension-dev 后读取 references/custom-mechanic.md。按约定生成可调用的机制定义并接入目标引擎。'
            : '执行请求: 请按 noname-extension-dev 开发。') +
            '逐技能或逐条规则核对需求。清单和实现都要保留我指定的条件，不要自行补充例外或替代效果。有选择时，先核实每个选项能否实际完成。问清会改变玩法的待定项，再给出完整的【需求理解确认】清单。等我回复「确认」后开始实现。';
          var text;
          if (isMechanic) {
            text = [
              '【无名杀工坊·自定义机制】',
              '任务ID: ' + taskId,
              '任务性质: ' + (editingExisting ? '修改已有机制，沿用现有 ID 和类型' : isEdit ? '向已有扩展包添加机制' : '创建扩展包及第一个机制（包括 extension.js 和 info.json）'),
              packageBlock,
              '目标扩展文件夹: ' + form.folder.trim(),
              gameDir ? '游戏目录（Git Bash：' + gameDirPosix + '）: ' + gameDir : '',
              '写法: ' + (isEdit ? '沿用目标扩展当前写法' : form.style === 'module' ? '新版 ES Module' : '老版 game.import'),
              '写入方式: ' + (form.writeMode === 'manual' ? '手动复制(只生成源码，不写入扩展源码)' : '自动写入'),
              layoutBlock,
              '机制名称: ' + title,
              '机制 ID: ' + mechanic.id,
              '机制类型: ' + mechanismKinds.find(function (item) { return item.value === mechanic.kind }).text + '（' + mechanic.kind + '）',
              selectedMechanic ? '定义位置: ' + selectedMechanic.file + ':' + selectedMechanic.line + '。先读取原实现并核对现有调用方。未提出改动的规则按现有实现核对。' : '',
              mechanic.invocation ? '调用时机: ' + mechanic.invocation : '',
              mechanic.rules ? (editingExisting ? '本次规则改动: ' : '判定与结算: ') + mechanic.rules : '',
              '规则说明: ' + mechanic.description,
              mechanic.parameters ? '技能可调参数: ' + mechanic.parameters : '',
              mechanic.activation ? '启用条件: ' + mechanic.activation : '',
              mechanic.scope ? '影响范围: ' + mechanic.scope : '',
              mechanic.end ? '结束条件: ' + mechanic.end : '',
              form.reference.trim() ? '── 用户提供的参考代码 ──\n' + form.reference.trim() : '',
              historyHint,
              onlineBlock,
              confirmationRequest,
              '任务节点名称（noname_skills_written）: ' + title,
            ].filter(Boolean).join('\n');
          } else if (isMode && !editingExisting) {
            text = [
              '【无名杀工坊·新任务】',
              '任务ID: ' + taskId,
              isEdit ? '任务性质: 向已有扩展包添加独立模式，保留其他内容和已有模式。' : '任务性质: 创建全新扩展包(含一个自定义游戏模式，需要从零创建 extension.js 与 info.json)',
              isEdit ? '写法: 沿用目标扩展当前写法' : '写法: 新版 ES Module',
              layoutBlock,
              packageBlock,
              '类型: 🎲 新玩法(自定义游戏模式,用 game.addMode 注册为独立模式)',
              (form.title.trim() ? '模式名称(显示名,注册为模式翻译): ' + form.title.trim() : ''),
              '写入方式: ' + (form.writeMode === 'manual' ? '手动复制(只生成源码，不写入扩展源码)' : '自动写入'),
              '目标扩展文件夹: ' + form.folder.trim(),
              (gameDir ? '游戏目录(所有读写的根;bash 里写作 ' + gameDirPosix + '): ' + gameDir : ''),
              '一句话核心玩法: ' + form.brief.trim(),
              '游戏人数: ' + (form.numConfig === 'custom' ? (form.numCustom || '?') + ' 人(用户自定义)' : form.numConfig + (onlineRequested ? ' 人' : ' 人(玩家 1 名,其余 AI 补位)')),
              '胜利条件: ' + (form.winConfig.trim() || '用户未单独填写,以玩法细节描述为准,有歧义先问'),
              '── 玩法细节(用户原话,逐条理解,不得增删主规则) ──',
              form.rules.trim(),
              form.reference.trim() ? '── 用户提供的参考代码 ──\n' + form.reference.trim() : '',
              historyHint,
              onlineBlock,
              confirmationRequest,
              form.idPrefix.trim() ? '内部 ID 命名规则:模式名/新增技能的内部 ID 必须 = 「' + form.idPrefix.trim() + '」前缀 + 拼音或英文,面向玩家展示的名称与描述写入 translate，内部规则技按实际展示需要设置。' : '',
            ].filter(Boolean).join('\n');
          } else if (editingExisting) {
            var entryFile = (form.entryList.filter(function (en) { return en.id === form.entryId })[0] || {}).file || 'extension.js';
            text = [
              '【无名杀工坊·编辑任务】',
              '任务ID: ' + taskId,
              '任务性质: 编辑已有扩展包(已存在)',
              (type === 'mode' ? '包性质: 自定义模式扩展包；沿用现有内部 ID 前缀，按当前引擎核对注册、选将与规则实现。' : ''),
              '类型: ' + (type === 'mode' ? '🎲 新玩法(自定义游戏模式)' : type === 'card' ? '卡牌' : '武将'),
              (type === 'mode' ? (form.entryId ? '编辑目标: mode:' + form.entryId + '（定义文件 ' + entryFile + '），保留其他模式的玩法和局内文本。' : '编辑目标: 先核对现有模式和注册位置。无法唯一定位时先询问，保留无关玩法。') : '编辑目标条目: ' + type + ':' + form.entryId + '(所在文件 ' + entryFile + ';read/write/validate 使用对应 file 参数)' + (pickedSkillRows.length ? '；包括下方勾选技能' : '') + (newSkillRows.length ? '；新增技能加入目标条目' : '') + '。范围包含完成需求必需的直接关联代码，先核对归属与必要性，保留无关条目。'),
              (form.title.trim() ? '新名称(显示名,写入 translate;留空即不改名): ' + form.title.trim() : ''),
              '写入方式: ' + (form.writeMode === 'manual' ? '手动复制(只生成源码，不写入扩展源码)' : '自动写入'),
              '目标扩展文件夹: ' + form.folder.trim() + '(已有扩展,老式/新式写法跟随现有代码)',
              (gameDir ? '游戏目录(所有读写的根;bash 里写作 ' + gameDirPosix + '): ' + gameDir : ''),
              (form.editNotes.trim() ? '── ' + (type === 'mode' ? '模式骨架与规则改动' : (type === 'card' ? '卡牌' : '武将') + '改动(条目本身:体力/护甲/名称等)') + ' ──\n' + form.editNotes.trim() : ''),
              (type === 'mode' && form.rules.trim() ? '── 新增或调整的规则(用户逐条写的改动要求) ──\n' + form.rules.trim() : ''),
              (pickedSkillRows.length ? '── 修改技能 ──\n' + skillLines(pickedSkillRows) : ''),
              (newSkillRows.length ? '── 新增技能(加到目标武将上,按顺序实现) ──\n' + skillLines(newSkillRows) : ''),
              skillTextRule,
              '── 任务技能节点(收口时 noname_skills_written 的 skills 参数必须逐字使用这些名称) ──\n' + (ctx2.registeredSkills || skills).map(function (s) { return '- ' + s.name }).join('\n'),
              form.reference.trim() ? '── 用户提供的参考代码 ──\n' + form.reference.trim() : '',
              form.image.trim() ? '── 图片 ──\n用户已提供图片路径: ' + form.image.trim() + '\n实现完成后用 noname_copy_images 复制进扩展包 image/ 目录,按目标条目ID(' + form.entryId + ')命名文件,调用时带上任务ID。' : '',
              (audioBlock || ''),
              characterOptionsBlock,
              layoutBlock,
              historyHint,
              onlineBlock,
              confirmationRequest,
              (newSkillRows.length && form.idPrefix.trim() ? '内部 ID 命名规则:新增技能的内部 ID 必须 = 「' + form.idPrefix.trim() + '」前缀 + 拼音或英文,中文显示名写入 translate。' : ''),
            ].filter(Boolean).join('\n');
          } else if (isEdit) {
            text = [
              '【无名杀工坊·编辑任务】',
              '任务ID: ' + taskId,
              '任务性质: 编辑已有扩展包(已存在)',
              '类型: ' + (type === 'mode' ? '🎲 新玩法(自定义游戏模式)' : type === 'card' ? '卡牌' : '武将(含 ' + skills.length + ' 个技能)'),
              (form.title.trim() ? '名称(显示名,写入 translate): ' + form.title.trim() : ''),
              '写入方式: ' + (form.writeMode === 'manual' ? '手动复制(只生成源码，不写入扩展源码)' : '自动写入'),
              '目标扩展文件夹: ' + form.folder.trim() + '(已有扩展,老式/新式写法跟随现有代码)',
              (gameDir ? '游戏目录(所有读写的根;bash 里写作 ' + gameDirPosix + '): ' + gameDir : ''),
              (form.charInfo.trim() ? '── 武将/卡牌基本信息(势力/体力/性别等)──\n' + form.charInfo.trim() : ''),
              '── 技能/卡牌清单(按顺序实现) ──',
              skillLines(skills),
              skillTextRule,
              '── 牌堆 ──',
              pileText,
              form.reference.trim() ? '── 用户提供的参考代码 ──\n' + form.reference.trim() : '',
              form.image.trim() ? '── 图片 ──\n用户已提供图片路径: ' + form.image.trim() + '\n实现完成后用 noname_copy_images 复制进扩展包 image/ 目录,按 武将ID/卡牌ID 命名文件,调用时带上任务ID。' : '',
              (audioBlock || ''),
              (dieAudioBlock || ''),
              characterOptionsBlock,
              layoutBlock,
              historyHint,
              onlineBlock,
              confirmationRequest,
              form.idPrefix.trim() ? '内部 ID 命名规则:新增技能/武将/卡牌的内部 ID 必须 = 「' + form.idPrefix.trim() + '」前缀 + 拼音或英文,中文显示名写入 translate。' : '',
            ].filter(Boolean).join('\n');
          } else {
            text = [
              '【无名杀工坊·新任务】',
              '任务ID: ' + taskId,
              packageLayout === 'split' ? '任务性质: 创建全新扩展包(含入口、子模块与 info.json)' : '任务性质: 创建全新扩展包(需要从零创建 extension.js 与 info.json)',
              packageBlock,
              '类型: ' + (type === 'card' ? '卡牌' : '武将(含 ' + skills.length + ' 个技能)'),
              (form.title.trim() ? '名称(显示名,写入 translate): ' + form.title.trim() : ''),
              '写法: ' + (form.style === 'module' ? '新版 ES Module' : '老版 game.import'),
              '写入方式: ' + (form.writeMode === 'manual' ? '手动复制(只生成源码，不写入扩展源码)' : '自动写入'),
              '目标扩展文件夹: ' + form.folder.trim(),
              (gameDir ? '游戏目录(所有读写的根;bash 里写作 ' + gameDirPosix + '): ' + gameDir : ''),
              form.charInfo.trim() ? '── 基本信息 ──\n' + form.charInfo.trim() : '',
              '── 技能/卡牌清单(按顺序实现) ──',
              skillLines(skills),
              skillTextRule,
              '── 牌堆 ──',
              pileText,
              form.reference.trim() ? '── 用户提供的参考代码 ──\n' + form.reference.trim() : '',
              form.image.trim() ? '── 图片 ──\n用户已提供图片路径: ' + form.image.trim() + (generationOnly
                ? '\n列出扩展包 image/ 下按武将或卡牌 ID 命名的图片路径，供用户手动放置。'
                : '\n实现完成后用 noname_copy_images 复制进扩展包 image/ 目录,按 武将ID/卡牌ID 命名文件,调用时带上任务ID。') : '',
              (audioBlock || ''),
              (dieAudioBlock || ''),
              characterOptionsBlock,
              layoutBlock,
              historyHint,
              onlineBlock,
              confirmationRequest,
              form.idPrefix.trim() ? '内部 ID 命名规则:所有新增技能/武将/卡牌的内部 ID 必须 = 「' + form.idPrefix.trim() + '」前缀 + 拼音或英文(如 ' + form.idPrefix.trim() + 'tianfa),中文显示名写入 translate——防止跨扩展包命名冲突。' : '',
            ].filter(Boolean).join('\n');
          }
          if (derive) text += '\n' + derive;
          if (generationOnly) {
            text += '\n本任务未配置有效的本机游戏目录。结合用户提供的参考或可核对的目标版本源码调研。确认后用 noname_write_extension 的手动方式按文件校验全文，交付完整源码、info.json 和素材放置清单。缺少目标引擎证据时说明具体兼容性限制。';
          }
          return dispatch.send(text).then(function (result) {
            var saved = savedInputs.current;
            Object.keys(saved).forEach(function (key) { saved[key] = form[key] });
            saved.reference = saved.taskId = '';
            setForm(function (prev) { return Object.assign({}, prev, { busy: false, reference: '', taskId: '', notice: result?.notice || '' }) });
            if (props.onSent) props.onSent(taskId, sessionChoice[0]);
          });
        }).catch(function (error) {
          var detail = error && error.message || String(error);
          var message = registeredTaskId ? '任务「' + registeredTaskId + '」已登记，但未能发给 AI。' + detail : detail;
          setForm(function (prev) { return Object.assign({}, prev, { busy: false, err: message }) });
        }).finally(function () { submitting.current = false });
      };

      var isEdit = form.mode === 'edit';
      var packageLayout = !isEdit && (form.type === 'mode' || form.style === 'module') ? form.packageLayout : undefined;
      var editingExisting = isEdit && form.goal === 'edit';
      var isModeCreate = form.type === 'mode' && !editingExisting;
      var isMechanic = form.type === 'mechanic';
      var linkableMechanisms = mechanisms.filter(function (item) { return item.kind !== 'global-rule' });
      var mechanicKindLabel = function (kind) {
        return mechanismKinds.find(function (item) { return item.value === kind }).text;
      };
      var mechanicPicker = function (ids, update) {
        ids = ids || [];
        if (!linkableMechanisms.length && !ids.length) return null;
        var missing = ids.filter(function (id) { return !linkableMechanisms.some(function (item) { return item.id === id }) });
        return h('details', { className: 'nnk-character-option' },
          h('summary', null, '引用自定义机制' + (ids.length ? '（已选 ' + ids.length + '）' : '')),
          linkableMechanisms.map(function (item) {
            return h('label', { className: 'nnk-option-toggle', key: item.id, title: item.description },
              h('input', { type: 'checkbox', checked: ids.includes(item.id), onChange: function (ev) {
                update(ev.target.checked ? ids.concat(item.id) : ids.filter(function (id) { return id !== item.id }));
              } }), item.name + '（' + mechanicKindLabel(item.kind) + ' · ' + item.id + '）');
          }),
          currentCatalog && !currentCatalog.loading ? missing.map(function (id) {
            return h('label', { className: 'nnk-option-toggle', key: id },
              h('input', { type: 'checkbox', checked: true, onChange: function () { update(ids.filter(function (item) { return item !== id })) } }), '机制 ' + id + ' 当前不可用，取消勾选可移除引用');
          }) : null);
      };
      // 技能列表编辑器(创建新武将 / 编辑已有+新增技能 共用)
      function skillTextFields(row, key, change) {
        var existing = !!row.id;
        return h('div', { key: key, className: 'nnk-skill-copy' },
          h('label', { htmlFor: key + '-text' }, '局内技能文本',
            e('span', 'nnk-hint', existing ? '原样替换，留空保留原文' : '原样显示，留空让 AI 拟写后确认')),
          h('textarea', {
            id: key + '-text', className: 'nnk-textarea', rows: 3, value: row.desc,
            placeholder: existing ? '需要修改局内文字时，填完整的新原文' : '例：回合结束时，你可以摸一张牌。',
            onChange: function (ev) { change('desc', ev.target.value) },
          }),
          h('label', { htmlFor: key + '-note' }, '注释', e('span', 'nnk-hint', '只给 AI 看，不显示在局内')),
          h('textarea', {
            id: key + '-note', className: 'nnk-textarea', rows: 2, value: row.note,
            placeholder: existing ? '说明要怎么改，例如只修复重复触发的问题' : '例：这里指每名角色的回合，包括我自己。',
            onChange: function (ev) { change('note', ev.target.value) },
          })
        );
      }
      var skillRows = function () {
        return [
          e('label', 'nnk-label', fieldLabelParts('技能列表(按此顺序逐个实现;可增删、排序)')),
          form.skills.map(function (s, idx) {
            var id = skillView.ids[idx], folded = !!skillView.folded[id];
            var hidden = appearance === 'modern' && folded, bodyId = skillScope + '-' + id;
            return h('div', { key: id, className: 'nnk-card nnk-skill', style: { padding: '8px', marginBottom: '6px' } },
              h('div', { className: 'nnk-skill-head' },
                h('b', { style: { fontSize: '12px' } }, '技能 ' + (idx + 1)),
                h('button', {
                  type: 'button', className: 'nnk-skill-toggle', 'aria-expanded': !folded, 'aria-controls': bodyId,
                  'aria-label': (folded ? '展开' : '收起') + '技能 ' + (idx + 1),
                  onClick: function () { if (typeof prepareSkillMotion === 'function') prepareSkillMotion(bodyId); setSkillView(function (prev) { var next = Object.assign({}, prev.folded); next[id] = !next[id]; return Object.assign({}, prev, { folded: next }) }) }
                }, h('span', { className: 'nnk-skill-chevron', 'aria-hidden': true }),
                  e('span', 'nnk-skill-number', String(idx + 1).padStart(2, '0')),
                  h('span', { className: 'nnk-skill-title', 'data-nnk-literal': true }, s.name || ('技能 ' + (idx + 1)))),
                h('button', { className: 'nnk-smallbtn', onClick: function () { moveSkill(idx, -1) }, disabled: idx === 0 }, '↑'),
                h('button', { className: 'nnk-smallbtn', onClick: function () { moveSkill(idx, 1) }, disabled: idx === form.skills.length - 1 }, '↓'),
                h('button', { className: 'nnk-smallbtn', onClick: function () { removeSkill(idx) }, disabled: form.skills.length <= 1, 'aria-label': '删除技能 ' + (idx + 1) }, '✕')
              ),
              h('div', { id: bodyId, className: 'nnk-skill-body' + (s.desc ? ' nnk-description-body' : '') + (folded ? ' nnk-skill-closed' : ''), 'data-nnk-description': s.desc ? true : undefined },
                h('div', { className: 'nnk-skill-inner nnk-description-editor', inert: hidden ? '' : undefined, 'aria-hidden': hidden || undefined }, h('div', { className: 'nnk-skill-fields' },
              h('input', { className: 'nnk-input', value: s.name, placeholder: '技能名(显示名,例: 挥砍)', style: { marginBottom: '4px' }, onChange: function (ev) { setSkill(idx, 'name')(ev.target.value) } }),
              skillTextFields(s, bodyId, function (field, value) { setSkill(idx, field)(value) }),
              h(PathInput, { kind: 'audios', name: '技能 ' + (idx + 1) + ' 配音', value: s.audios || '', placeholder: '技能配音（可选，MP3 可多选，手填用逗号分隔）', onValue: setSkill(idx, 'audios') }),
              mechanicPicker(s.mechanicIds, setSkill(idx, 'mechanicIds'))
                )),
                s.desc ? h('div', { className: 'nnk-description-summary', 'aria-hidden': !hidden || undefined, 'data-nnk-literal': true }, h('span', { className: 'nnk-description-excerpt' }, s.desc)) : null
              )
            );
          }),
          h('button', { className: 'nnk-smallbtn', onClick: addSkill }, '➕ 添加技能')
        ];
      };
      var optionField = function (key, label, value, placeholder, maxLength) {
        return h(FormField, { key: key, fieldKey: key, label: label },
          h('input', { type: 'text', className: 'nnk-input', value: value, placeholder: placeholder, maxLength: maxLength, onChange: function (ev) { set(key)(ev.target.value) } }));
      };
      var mechanicField = function (key, label, maxLength, rows, placeholder) {
        return h(FormField, { key: key, fieldKey: key, label: label },
          h('textarea', { className: 'nnk-textarea', rows: rows, value: form[key], maxLength: maxLength,
            placeholder: placeholder, onChange: function (ev) { set(key)(ev.target.value) } }));
      };
      var mechanismForm = function () {
        var kind = form.mechanicKind;
        var example = mechanismKinds.find(function (item) { return item.value === kind }).example;
        var exampleFields = [
          ['机制 ID', example.id], ['调用时机', example.invocation], ['判定与结算', example.rules], ['规则说明', example.description],
          ['技能可调参数', example.parameters], ['启用条件', example.activation], ['影响范围', example.scope], ['结束条件', example.end]
        ];
        return [
          editingExisting ? h(FormField, { key: 'mechanic-target', fieldKey: 'mechanic-target', label: '选择已有机制' },
            h('select', { className: 'nnk-input', value: form.entryId, onChange: function (ev) { pickMechanic(ev.target.value) } },
              h('option', { value: '' }, '— 选择机制 —'),
              mechanisms.map(function (item) { return h('option', { key: item.id, value: item.id }, item.name + '（' + item.id + '）') }))) : null,
          editingExisting && !selectedMechanic && currentCatalog && !currentCatalog.loading && !currentCatalog.error && !mechanisms.length
            ? e('div', 'nnk-hint', '此扩展包还没有可编辑的机制。可以切换到「创建新」。') : null,
          editingExisting && !selectedMechanic ? null : [
            editingExisting ? e('div', 'nnk-hint', mechanicKindLabel(kind) + ' · ' + form.mechanicId + ' · ' + selectedMechanic.file + ':' + selectedMechanic.line)
              : radioGroup('机制类别', kind, mechanismKinds, set('mechanicKind')),
            h('details', { key: kind, className: 'nnk-character-option' },
              h('summary', null, '填写示例 · ' + example.name),
              exampleFields.filter(function (field) { return field[1] }).map(function (field) {
                return h('div', { key: field[0], className: 'nnk-hint' }, h('b', null, field[0] + '：'), field[1]);
              })),
            !editingExisting ? optionField('mechanicId', '机制 ID', form.mechanicId, '建议用包前缀，例如 ' + example.id, 64) : null,
            optionField('mechanicName', '机制名称', form.mechanicName, '例：' + example.name, 60),
            mechanicField('mechanicInvocation', '调用时机' + (editingExisting || kind !== 'shared-rule' ? '（可选）' : ''), 2000, 2,
              editingExisting ? '留空沿用现有时机' : example.invocation),
            mechanicField('mechanicRules', editingExisting ? '判定与结算（可选）' : '判定与结算', 5000, 4,
              editingExisting ? '仅调整其他字段时可留空' : example.rules),
            mechanicField('mechanicDescription', '规则说明（游戏内可查看）', 1200, 2, example.description),
            kind === 'skill-type' ? mechanicField('mechanicParameters', '技能可调参数（可选）', 2000, 2, example.parameters) : null,
            kind === 'global-rule' ? [
              mechanicField('mechanicActivation', '启用条件' + (editingExisting ? '（可选）' : ''), 2000, 2, example.activation),
              mechanicField('mechanicScope', '影响范围' + (editingExisting ? '（可选）' : ''), 2000, 2, example.scope),
              mechanicField('mechanicEnd', '结束条件（可选）', 2000, 2, example.end)
            ] : null
          ]
        ];
      };
      // 工作台把短字段并排放置。浮窗和经典外观沿用原来的字段顺序。
      function projectRow(className, ...children) {
        return inProject ? h('div', { className: className }, ...children) : children;
      }
      function newPackageFields() {
        var intro = h(FormField, { key: 'packageIntro', fieldKey: 'packageIntro', label: '扩展简介(可选)' },
          h('textarea', { className: 'nnk-textarea', rows: 3, value: form.packageIntro, placeholder: '简单介绍这个扩展包', onChange: function (ev) { set('packageIntro')(ev.target.value) } }));
        var version = optionField('packageVersion', '扩展版本', form.packageVersion, '1.0');
        return [
          textField('新扩展包名称(同时用作文件夹名)', form.folder, set('folder')),
          optionField('packageAuthor', '扩展作者(可选)', form.packageAuthor, '输入作者名称'),
          ...(inProject ? [version, intro] : [intro, version]),
        ];
      }
      function taskHistory() {
        if (!selectedFolder) return null;
        if (!usedIds.length) return !checkingIds && !idCheckError ? e('div', 'nnk-hint', '此包暂无任务记录') : null;
        if (!inProject) return e('div', 'nnk-hint', '已用任务ID: ' + usedIds.map(function (u) { return u.id + '(' + u.state + ')' }).join('、') + ' —— 新任务请避开这些');
        return h('details', { key: selectedFolder, className: 'nnp-used-ids' },
          h('summary', null, '已用任务 ID ', checkingIds || idCheckError ? null : [
            h('span', { key: 'count', className: 'nnp-tag' }, '共 ' + usedIds.length + ' 个'), '，其中 ' + openCount + ' 个进行中'
          ]),
          h('ul', null, usedIds.map(function (u) {
            return h('li', { key: u.id }, h('code', null, u.id), h('span', null, u.state));
          })));
      }
      try {
      return h('div', { className: 'nnk-card nnk-task-form', 'data-nnk-draft': hasTaskDraft() ? '任务表单' : undefined },
        inProject ? props.projectHeading(form.type, editingExisting) : e('div', 'nnk-task-heading', h('b', null, isEdit ? '编辑已有扩展包' : '创建新扩展包'), h('span', { className: 'nnk-hint' }, '　任务粒度:' + (isMechanic ? '一项自定义机制' : form.type === 'mode' ? '一个完整的自定义游戏模式' : '一个完整武将(含全部技能)或一张卡牌'))),
        h('div', { className: 'nnk-form-fields' },
        radioGroup('模式', form.mode, [{ value: 'new', text: '🆕 创建新扩展包' }, { value: 'edit', text: '📂 编辑已有扩展包' }], switchMode),
        projectRow('nnp-task-id',
          textField(inProject ? '任务ID（留空自动生成）' : '任务ID(留空自动按「文件夹名-序号」生成;反馈时用它精准定位)', form.taskId, function (value) { patch({ taskId: value, err: '' }) },
            { placeholder: inProject ? '按「文件夹名-序号」生成' : '例: my-pack-01', invalid: !!idConflict }),
          idConflict && !form.busy ? h('div', { className: 'nnk-err', role: 'alert' }, idConflict + '，请换一个或留空自动生成。') : null,
          typedId && checkingIds && !idConflict ? h('div', { className: 'nnk-hint', role: 'status' }, '正在核对任务 ID…') : null,
          idCheckError ? h('div', { className: 'nnk-hint', role: 'status' }, idCheckError + '读取失败，任务 ID 未完全核对。',
            h('button', { type: 'button', className: 'nnk-smallbtn', onClick: recheckIds }, '重新检查')) : null,
          selectedFolder && !checkingIds && !idCheckError
            ? e('div', 'nnk-hint nnk-id-preview', '留空预计生成「' + nextTaskId(selectedFolder, registered, form.archiveIds) + '」') : null,
          inProject ? taskHistory() : null),
        isEdit
          ? projectRow('nnp-task-pack',
            h('label', { className: 'nnk-label', htmlFor: skillScope + '-folder' }, '选择已有扩展包' + (form.extLoading ? '(加载中…)' : '')),
            form.extError ? h('div', { className: 'nnk-err', role: 'alert' }, form.extError,
              h('button', { type: 'button', className: 'nnk-smallbtn', disabled: form.extLoading, onClick: loadExtensionFolders }, form.extLoading ? '加载中…' : '重新加载')) : null,
            form.extList.length === 0 && !form.extLoading && !form.extError ? e('div', 'nnk-hint', '游戏 extension 目录中没有可选的扩展包') : null,
            h('select', { id: skillScope + '-folder', className: 'nnk-input', value: form.folder, onChange: function (ev) { pickExisting(ev.target.value) } },
              [h('option', { key: '', value: '' }, '— 选择扩展包 —')].concat(form.extList.map(function (f) {
                return h('option', { key: f, value: f }, f)
              }))),
            projectRow('nnp-pack-info',
              form.folder ? h('button', { className: 'nnk-smallbtn', disabled: form.busy, onClick: migrateFolder, title: '给条目所在的 .js 文件插入锚点注释行,启用区块化读写(防抄错+省 token);一个代码字符都不会改,且会先自动备份。多文件包(条目在子目录模块)会对每个含条目的文件逐一处理' }, '🔨 建立区块索引') : null,
              form.currentInfo ? e('div', 'nnk-hint', form.currentInfo) : null,
            ),
            inProject ? null : taskHistory())
          : newPackageFields(),
        radioGroup('类型', form.type, [{ value: 'character', text: '⚔️ 武将' }, { value: 'card', text: '🃏 卡牌' }, { value: 'mode', text: '🎲 新玩法(自定义模式)' }, { value: 'mechanic', text: '自定义机制' }], switchType),
        isEdit ? projectRow('nnp-task-goal',
          radioGroup('目标', form.goal, [{ value: 'create', text: '✨ 创建新' }, { value: 'edit', text: '✏️ 编辑已有' }], switchGoal),
          catalogFolder ? h('div', { className: 'nnk-hint' },
            !currentCatalog || currentCatalog.loading ? '正在读取自定义机制…' : currentCatalog.error || currentCatalog.warnings.join('；'),
            currentCatalog && !currentCatalog.loading ? h('button', { type: 'button', className: 'nnk-smallbtn', onClick: function () { catalogRevision[1](function (value) { return value + 1 }) } }, '刷新机制列表') : null) : null
        ) : null,
        h('div', { key: 'online-option', className: 'nnk-character-option' },
          h('label', { className: 'nnk-option-toggle nnk-switch' }, '适配联机',
            h('button', { type: 'button', role: 'switch', 'aria-label': '适配联机', 'aria-checked': onlineRequested, disabled: form.busy,
              onClick: toggleOnline }))),
        isMechanic ? mechanismForm() : null,
        isModeCreate ? [
          e('div', 'nnk-hint', isEdit ? '在所选扩展包中添加一个独立模式，保留已有玩法。' : '以新扩展包交付，之后可在「编辑已有扩展包」中调整。'),
          textField('一句话核心玩法(这是什么玩法?)', form.brief, set('brief'), { placeholder: '例: 无身份混战大逃杀,每个玩家独立求生' }),
          radioGroup('游戏人数', form.numConfig, [{ value: '2', text: '2 人' }, { value: '3', text: '3 人' }, { value: '4', text: '4 人' }, { value: '5', text: '5 人' }, { value: '6', text: '6 人' }, { value: '7', text: '7 人' }, { value: '8', text: '8 人' }, { value: 'custom', text: '自定义' }], set('numConfig')),
          form.numConfig === 'custom' ? h('div', { style: { marginBottom: '8px' } },
            e('label', 'nnk-label', '自定义人数(2~20;多于 8 人时 UI 座位排布以游戏引擎实际表现为准)'),
            h('input', { className: 'nnk-input', type: 'number', min: 2, max: 20, value: (form.numCustom === '' || form.numCustom === undefined) ? '' : form.numCustom, placeholder: '例: 12', onChange: function (ev) { set('numCustom')(ev.target.value) } })
          ) : null,
                    textField('胜利条件(可选;不填则以玩法细节为准)', form.winConfig, set('winConfig'), { placeholder: '例: 场上只剩 1 人时结算,幸存者获胜' }),
          h(FormField, { fieldKey: 'rules-create', label: '玩法细节描述(自由描述所有规则:特殊机制/阶段效果/阵营/限制…越具体,AI 越容易准确理解)', value: form.rules, foldable: true },
          h('textarea', { className: 'nnk-textarea', style: { minHeight: '120px' }, value: form.rules, placeholder: '例: 全场按 冬→春→夏→秋 每 3 轮轮换季节;准备阶段强制执行当季效果——冬:少摸一张牌或流失1点体力;春:多摸一张牌或回复1点体力…', onChange: function (ev) { set('rules')(ev.target.value) } })),
          e('div', 'nnk-hint', 'AI 会核对当前引擎和规则实现，把逐条规则列入【需求理解确认】清单。你回复「确认」后开始实现。进游戏实测后，逐条规则点「确认无误」完成任务。')
        ] : null,
        editingExisting && !isMechanic ? [
          form.type === 'mode' && form.entryList.length ? [
            e('label', 'nnk-label', '编辑目标（游戏模式）'),
            h('select', { className: 'nnk-input', value: form.entryId, onChange: function (ev) { pickEntry(ev.target.value) } },
              [h('option', { key: '', value: '' }, '— 选择要修改的模式 —')].concat(form.entryList.map(function (en) {
                return h('option', { key: en.file + ':' + en.id, value: en.id, disabled: en.ambiguous }, (en.name || en.id) + ' · ' + en.file + (en.ambiguous ? '（同名待核对）' : ''))
              })))
          ] : null,
          form.type !== 'mode' ? e('label', 'nnk-label', '编辑目标(选择要修改的' + (form.type === 'card' ? '卡牌' : '武将') + ')' + (form.entryLoading ? '(加载中…)' : '')) : null,
          form.type !== 'mode' ? h('select', { className: 'nnk-input', value: form.entryId, onChange: function (ev) { pickEntry(ev.target.value) } },
            [h('option', { key: '', value: '' }, '— 选择要修改的' + (form.type === 'card' ? '卡牌' : '武将') + ' —')].concat(form.entryList.map(function (en, i) {
              var tag = en.file && en.file !== 'extension.js' ? ' · ' + en.file.replace(/\.js$/, '') : '';
              return h('option', { key: en.id + ':' + i, value: en.id, disabled: en.ambiguous }, en.id + (en.name ? '(' + en.name + ')' : '') + tag + (en.ambiguous ? '（同 ID 多处定义，请在对话中指定文件）' : ''))
            }))) : null,
          form.entryError ? h('div', { className: 'nnk-err', role: 'alert' }, form.entryError)
            : !form.entryLoading && form.entryList.length === 0 && form.type !== 'mode'
            ? e('div', 'nnk-hint', '此包没有检测到可编辑的' + (form.type === 'card' ? '卡牌' : '武将') + '。可在对话中指定文件和 ID，请 AI 核对实际定义。')
            : null,
          form.entryId && form.entrySkills.length ? [
            e('label', 'nnk-label', '该' + (form.type === 'card' ? '卡牌' : '武将') + '的技能' + (onlineRequested ? '' : '(勾选要修改的并在框里写清改成什么;不勾 = 不改技能)') + (form.entrySkillsLoading ? '(加载中…)' : '')),
            h('div', {}, form.entrySkills.map(function (en) {
              var picked = form.pickedSkills.filter(function (p) { return p.id === en.id })[0];
              return h('div', { key: en.id, style: { marginBottom: '6px' } },
                h('label', { className: 'nnk-radio' },
                  h('input', { type: 'checkbox', checked: !!picked, onChange: function () { togglePicked(en.id, en.name) } }),
                  en.id + (en.name ? '(' + en.name + ')' : '')
                ),
                picked ? [skillTextFields(picked, skillScope + '-edit-' + en.id, function (field, value) {
                    var changes = {}; changes[field] = value; updatePicked(en.id, changes);
                  }),
                  form.type === 'character' ? mechanicPicker(picked.mechanicIds, function (ids) { updatePicked(en.id, { mechanicIds: ids }) }) : null] : null
              );
            }))
          ] : null,
          form.type !== 'mode' && form.entryId && !form.entrySkillsLoading && !form.entrySkills.length
            ? e('div', 'nnk-hint', '未从该条目解析出技能清单(技能改动可直接写进下面的改动描述,由 AI 在确认阶段澄清)')
            : null,
          h(FormField, { fieldKey: 'editNotes', label: form.type === 'mode'
            ? '模式骨架改动(要改什么:开局流程/人数/胜利条件/规则增删等;可选)'
            : form.type === 'card'
              ? '卡牌改动描述(条目本身的变化:类别/花色点数/名称等;可选)'
              : '武将改动描述(条目本身的变化:体力/护甲/名称等;可选)', value: form.editNotes, foldable: true },
          h('textarea', { className: 'nnk-textarea', style: { minHeight: '80px' }, value: form.editNotes, placeholder: form.type === 'mode' ? '例: 人数上限改成 12;胜利条件改为计分制,先到 100 分获胜' : form.type === 'card' ? '例: 类别改为锦囊牌,花色点数改为黑桃 5;卡面描述同步修改' : '例: 初始体力信息改为 3/4/1(3 点体力、4 点上限、1 点护甲);显示名保持不变', onChange: function (ev) { set('editNotes')(ev.target.value) } })),
          form.type === 'mode' ? [h(FormField, { fieldKey: 'rules-edit', label: '新增或调整的规则（可选，AI 会先读现有代码，把改动前后及影响范围列入确认清单）', value: form.rules, foldable: true }, h('textarea', { className: 'nnk-textarea', style: { minHeight: '80px' }, value: form.rules, placeholder: '例: 新增一条规则——雪天全场武力-1;秋季距离修正改为无视坐骑只对玩家生效', onChange: function (ev) { set('rules')(ev.target.value) } }))] : null,
                    form.type === 'character' ? radioGroup('是否新增技能', form.addSkills ? 'yes' : 'no', [{ value: 'no', text: '不新增' }, { value: 'yes', text: '新增技能(填下面的技能列表)' }], function (v) { patch({ addSkills: v === 'yes' }) }) : null,
          form.addSkills && form.type === 'character' ? skillRows() : null
        ] : null,
        !editingExisting && form.type === 'character' ? h('div', { className: 'nnk-character-option' },
          h('div', { className: 'nnk-import-row' },
            h('button', { className: 'nnk-smallbtn', type: 'button', disabled: form.busy, onClick: function () { picker[1](true) } }, '从已有武将导入'),
            form.origin ? characterThumbnail(form.origin.source, form.origin, form.sourcePicture) : null,
            form.origin ? e('span', 'nnk-hint', '来源 ' + form.origin.pack + ' · ' + form.origin.name + '（' + form.origin.id + '）') : null),
          form.importHint ? e('div', 'nnk-hint', form.importHint + '。可在下方补充或由 AI 核对。') : null,
          picker[0] ? h(CharacterPicker, { onImport: fillCharacter, onClose: function () { picker[1](false) } }) : null) : null,
        !isMechanic ? textField(form.type === 'mode' ? '模式名称(显示名,注册为模式翻译)' : (form.type === 'card' ? '卡牌名称' : '武将名称') + (editingExisting ? '(新显示名,可选;留空 = 不改名)' : '(显示名,会写入 translate)'), form.title, set('title'), { placeholder: form.type === 'mode' ? '例: 季节乱斗' : (form.type === 'card' ? '例: 疾风符' : '例: 凌霜') }) : null,
        (isMechanic || (editingExisting && !(form.addSkills && form.type === 'character'))) ? null : textField(inProject ? 'ID 前缀（建议填写，避免跨包重名）' : 'ID 前缀(防止与其他扩展包的技能/武将/卡牌重名;可选但强烈建议)', form.idPrefix, set('idPrefix'), { placeholder: '例: cs_ (则内部 ID 形如 cs_tianfa)' }),
        !editingExisting && form.type === 'character' ? textField('武将基本信息(势力、体力、性别…;可选)', form.charInfo, set('charInfo'), { placeholder: '例:群势力,3 体力,男性,风格偏辅助' }) : null,
        !editingExisting && form.type === 'character' ? h('div', { key: 'faction-option', className: 'nnk-character-option' },
          h('label', { className: 'nnk-option-toggle' },
            h('input', { type: 'checkbox', checked: form.createFaction, 'aria-controls': skillScope + '-faction', 'aria-expanded': form.createFaction, onChange: function (ev) { set('createFaction')(ev.target.checked) } }), '创建新势力'),
          form.createFaction ? h('div', { id: skillScope + '-faction', className: 'nnk-option-fields' },
            optionField('factionName', '新势力名称', form.factionName, '例：星海', 60),
            h(PathInput, { kind: 'image', label: '势力图片路径', fieldKey: 'factionImage', value: form.factionImage, placeholder: '例：D:\\素材\\星海.png', maxLength: 500, onValue: set('factionImage') }),
            h('label', { className: 'nnk-option-toggle' },
              h('input', { type: 'checkbox', checked: !!form.factionColor, onChange: function (ev) { set('factionColor')(ev.target.checked ? '#808080' : '') } }), '自定义势力颜色'),
            form.factionColor ? h('div', { className: 'nnk-faction-color' },
              h('input', { type: 'color', 'aria-label': '势力颜色', value: form.factionColor, onChange: function (ev) { set('factionColor')(ev.target.value) } }),
              h('code', null, form.factionColor.toUpperCase())) : null,
            e('div', 'nnk-hint', '填写本地图片的完整路径，新武将将使用这个势力。')) : null
        ) : null,
        (form.type === 'mode' || isMechanic) ? null : h(PathInput, {
          key: 'img-' + form.type, kind: 'image', label: '图片路径(武将立绘/卡牌图;可选)', value: form.image,
          placeholder: '例：D:\\pic\\hero.png', onValue: set('image')
        }),
        form.type === 'character' ? h('div', { key: 'video-option', className: 'nnk-character-option' },
          h('label', { className: 'nnk-option-toggle' },
            h('input', { type: 'checkbox', checked: form.usePortraitVideo, 'aria-controls': skillScope + '-portrait-video', 'aria-expanded': form.usePortraitVideo, onChange: function (ev) { set('usePortraitVideo')(ev.target.checked) } }), '使用视频作为动态立绘'),
          form.usePortraitVideo ? h('div', { id: skillScope + '-portrait-video', className: 'nnk-option-fields' },
            h(PathInput, { kind: 'video', label: '动态立绘视频路径', fieldKey: 'portraitVideo', value: form.portraitVideo, placeholder: '例：D:\\素材\\武将.mp4', maxLength: 500, onValue: set('portraitVideo') }),
            e('div', 'nnk-hint', '支持 MP4、WebM、M4V、MOV、OGV。' + (editingExisting ? '原静态立绘会保留，取消勾选表示本次不修改动态立绘。' : '上方仍可填写静态立绘，供视频无法播放时显示。'))) : null
        ) : null,
        !editingExisting && form.type === 'character' ? h(PathInput, {
          key: 'dieaudio', kind: 'audios', label: '阵亡语音文件(可选，MP3 可多选，手填用逗号分隔)', value: form.dieAudios,
          placeholder: '例：D:\\audio\\die1.mp3', onValue: set('dieAudios')
        }) : null,
        (editingExisting || form.type === 'mode' || isMechanic) ? null : (form.type === 'character' ? skillRows() : [
          h(FormField, { fieldKey: 'card-effect', label: '卡牌效果', value: form.cardEffect, foldable: true },
          h('textarea', { className: 'nnk-textarea', value: form.cardEffect, placeholder: '效果:类型/花色点数需求/效果/边界', onChange: function (ev) { set('cardEffect')(ev.target.value) } }))
        ]),
        isEdit ? e('div', 'nnk-hint', '写法和文件结构沿用已有扩展包。') : (form.type === 'mode' ? e('div', 'nnk-hint', '🎲 新玩法使用新版 ES Module 写法(模式注册依赖新版引擎机制)。') : radioGroup('写法版本', form.style, [{ value: 'classic', text: '老版 game.import' }, { value: 'module', text: '新版 ES Module' }], set('style'))),
        packageLayout ? h('div', { className: 'nnk-package-layout' },
          radioGroup('文件结构', packageLayout, [{ value: 'single', text: '单文件' }, { value: 'split', text: '模块化分文件' }], set('packageLayout')),
          e('div', 'nnk-hint', packageLayout === 'split'
            ? { character: '武将、技能和翻译分别保存在 character/ 下。',
                card: '卡牌和翻译保存在 card/ 下，按需添加附属技能和牌堆。',
                mechanic: '每个机制在 mechanic/ 下单独保存，可供多个技能或玩法调用。',
                mode: '每个玩法在 mode/ 下单独保存，由扩展入口注册。' }[form.type]
            : '扩展源码集中写在 extension.js 中。')) : null,
        !editingExisting && form.type === 'card' ? [
          e('label', 'nnk-label', '是否加入牌堆'),
          radioGroup('加入牌堆', form.pileJoin ? 'yes' : 'no', [{ value: 'no', text: '不加入牌堆' }, { value: 'yes', text: '加入牌堆(选择花色点数)' }], function (v) { patch({ pileJoin: v === 'yes' }) }),
          form.pileJoin ? h('div', {},
            form.pileRows.map(function (row, idx) {
              return h('div', { key: idx, style: { display: 'flex', gap: '6px', marginBottom: '4px' } },
                h('select', { className: 'nnk-input', style: { width: '110px' }, value: row.suit, onChange: (function (idx2) { return function (ev) {
                  var rows = form.pileRows.slice(); rows[idx2] = Object.assign({}, rows[idx2]); rows[idx2].suit = ev.target.value;
                  patch({ pileRows: rows });
                } })(idx) },
                  h('option', { value: 'spade' }, '黑桃 ♠'),
                  h('option', { value: 'heart' }, '红桃 ♥'),
                  h('option', { value: 'club' }, '梅花 ♣'),
                  h('option', { value: 'diamond' }, '方块 ♦'),
                  h('option', { value: 'none' }, '无花色')
                ),
                h('input', { className: 'nnk-input', style: { width: '60px' }, type: 'number', min: 1, max: 13, value: row.point, placeholder: '点数', onChange: (function (idx2) { return function (ev) {
                  var rows = form.pileRows.slice(); rows[idx2] = Object.assign({}, rows[idx2]); rows[idx2].point = ev.target.value;
                  patch({ pileRows: rows });
                } })(idx) }),
                h('button', { className: 'nnk-smallbtn', disabled: form.pileRows.length <= 1, 'aria-label': '删除牌堆行 ' + (idx + 1), onClick: function () { patch({ pileRows: form.pileRows.filter(function (r, i2) { return i2 !== idx }) }) } }, '✕')
              );
            }),
            h('button', { className: 'nnk-smallbtn', onClick: function () { patch({ pileRows: form.pileRows.concat([{ suit: 'spade', point: '' }]) }) } }, '➕ 加一张')
          ) : null
        ] : null,
        radioGroup('写入方式', form.writeMode, [{ value: 'auto', text: '自动写入（确认方案并校验通过后写入）' }, { value: 'manual', text: '手动复制(只生成代码)' }], set('writeMode')),
        form.writeMode === 'manual' ? e('div', 'nnk-hint', '未配置游戏目录时，AI 无法查阅本机游戏源码，生成的效果可能不够理想。') : null,
        textField('示例参考代码(你找到的想模仿的官方实现;可选)', form.reference, set('reference'), { code: true, placeholder: '粘贴官方技能代码,AI 会优先参考它的写法' }),
        ),
        h('div', { className: 'nnk-submit-area' },
        h('label', { className: 'nnk-session-choice' },
          h('span', { className: 'nnk-switch' },
            h('input', { type: 'checkbox', role: 'switch', 'aria-label': '提交时新建会话', checked: sessionChoice[0], disabled: form.busy,
              onChange: function (ev) {
                var checked = ev.target.checked;
                sessionChoice[1](checked);
                try { localStorage.setItem(sessionChoiceKey, checked ? '1' : '0') } catch (error) {}
              } }), '提交时新建会话'),
          h('span', { className: 'nnk-hint' }, sessionChoice[0]
            ? '每次提交都在当前工作区新建独立的无名杀开发会话。' : '发送到当前会话，沿用已有上下文。')),
        form.err ? e('div', 'nnk-err', form.err) : form.notice ? e('div', 'nnk-hint', form.notice) : null,
        h('button', { className: 'nnk-submit', disabled: form.busy || checkingIds || !!idConflict, onClick: submit },
          form.busy ? '正在提交…' : idConflict ? '请更换任务 ID' : checkingIds ? '正在核对任务 ID…' : '提交需求'),
        e('div', 'nnk-hint', inProject
          ? 'AI 会逐项核对需求并列出清单，等你回复「确认」后再开始实现。'
          : '提交后，AI 会逐项核对，只询问会改变玩法的待定项，再给出完整的【需求理解确认】清单。你回复「确认」后才开始实现。')
        )
      );
      } catch (renderError) {
        return e('div', 'nnk-err', '表单渲染错误: ' + (renderError && renderError.message || renderError));
      }
    }


    // ── 历史面板 ────────────────────────────────────────────────
    function HistoryDetail(props) {
      var detail = props.detail, version = detail.gameVersion;
      var notes = detail.noteEntries || (detail.history.notes || []).map(function (text, index) {
        return { text: String(text), index: index, versions: [], confirmed: [], matches: false }
      });
      var backups = detail.backupEntries || (detail.backups || []).map(function (path) { return { path: path } });
      var viewState = React.useState({ tab: notes.length || !backups.length ? 'notes' : 'backups', query: '', filter: '', page: 0 });
      var view = viewState[0], showNotes = view.tab === 'notes';
      var update = function (changes) { viewState[1](Object.assign({}, view, { page: 0 }, changes)) };
      var header = React.useRef(null);
      var top = function () { header.current?.scrollIntoView({ block: 'start' }) };
      React.useEffect(function () { top() }, [view.tab, view.page]);
      var query = view.query.trim().toLowerCase();
      var rows = showNotes ? notes.filter(function (n) {
        if (view.filter === 'match' && !n.matches) return false;
        var known = n.versions.concat(n.confirmed);
        if (view.filter === 'other' && (!known.length || n.matches)) return false;
        if (view.filter === 'unknown' && known.length) return false;
        return (n.text + ' ' + known.join(' ')).toLowerCase().includes(query);
      }).reverse() : backups.filter(function (b) {
        return (b.path + ' ' + (b.target || '') + ' ' + backupTime(b.stamp)).toLowerCase().includes(query);
      });
      var size = 6, pages = Math.max(1, Math.ceil(rows.length / size)), page = Math.min(view.page, pages - 1);
      function backupTime(s) {
        if (!s) return '';
        return s.slice(0,4) + '-' + s.slice(4,6) + '-' + s.slice(6,8) + ' ' + s.slice(8,10) + ':' + s.slice(10,12) + ':' + s.slice(12,14);
      }
      function tab(key, label, count) {
        return h('button', { type: 'button', 'aria-pressed': view.tab === key, disabled: props.busy, onClick: function () {
          if (view.tab !== key) {
            props.clearMessage();
            update({ tab: key, query: '', filter: '' })
          }
        } }, label, e('span', '', count));
      }
      function pagination() {
        return e('div', 'nnk-history-line nnk-history-count',
          e('span', 'nnk-history-muted', rows.length ? '第 ' + (page * size + 1) + '–' + Math.min(rows.length, (page + 1) * size) + ' 条，共 ' + rows.length + ' 条' : '共 0 条'),
          pages > 1 ? h('button', { type: 'button', className: 'nnk-smallbtn', disabled: page === 0, onClick: function () { update({ page: page - 1 }) } }, '上一页') : null,
          pages > 1 ? h('button', { type: 'button', className: 'nnk-smallbtn', disabled: page + 1 >= pages, onClick: function () { update({ page: page + 1 }) } }, '下一页') : null
        );
      }
      function noteRow(note) {
        var label = note.versions.length ? '记录版本 ' + note.versions.join('、') : '记录版本未知';
        var checked = note.confirmed.includes(version);
        var canCheck = version && (!note.matches || checked);
        var checkLabel = checked ? '撤销核实' : '标记本版可用';
        function confirmVersion() {
          var question = checked ? '撤销这条经验在无名杀 ' + version + ' 下的人工核实记录？'
            : '你已在无名杀 ' + version + ' 下核实这条经验可用吗？确认后，模型可在这个版本读取它。';
          if (window.confirm(question + '\n\n' + note.text)) {
            props.change('history/note-confirm', { index: note.index, expected: note.text, gameVersion: version, confirmed: !checked },
              checked ? '已撤销本版的核实记录' : '已标记为本版可用')
          }
        }
        function remove() {
          if (window.confirm('从「' + detail.folder + '」的注意点中删除这条经验？任务归档将保留。\n\n' + note.text)) {
            props.change('history/note-delete', { index: note.index, expected: note.text }, '已删除注意点')
          }
        }
        return h('li', { key: note.index, className: 'nnk-history-item' },
          e('div', 'nnk-history-line',
            h('span', { className: 'nnk-history-version', 'data-match': note.versions.includes(version) || undefined }, label),
            note.confirmed.length ? h('span', { className: 'nnk-history-version', 'data-match': checked || undefined }, '已核实 ' + note.confirmed.join('、')) : null,
            e('span', 'nnk-history-actions',
              canCheck ? h('button', { type: 'button', className: 'nnk-history-check', disabled: props.busy, onClick: confirmVersion }, checkLabel) : null,
              h('button', { type: 'button', className: 'nnk-history-remove', disabled: props.busy, onClick: remove }, '删除')
            )
          ),
          e('div', 'nnk-history-text', note.text)
        );
      }
      function backupRow(backup) {
        var name = backup.target || backup.path, time = backupTime(backup.stamp);
        return h('li', { key: backup.path, className: 'nnk-history-item nnk-history-file' },
          h('div', null, e('div', 'nnk-history-file-heading', e('strong', '', name),
            time ? e('span', 'nnk-history-time', time) : null),
            backup.target ? e('div', 'nnk-history-path', backup.path) : null),
          h('button', { type: 'button', className: 'nnk-smallbtn', disabled: props.busy, onClick: function () {
            if (window.confirm('将「' + detail.folder + '」中的 ' + name + ' 回滚到这份备份？\n\n' + backup.path + '\n\n回滚前会先备份当前文件。')) {
              props.change('rollback', { backup: backup.path }, '已回滚 ' + name)
            }
          } }, '回滚')
        );
      }
      return h('div', { className: 'nnk-history-detail', ref: header },
        e('div', 'nnk-history-line nnk-history-title',
          h('button', { type: 'button', className: 'nnk-smallbtn', disabled: props.busy, onClick: props.back }, '返回总览'),
          e('strong', '', detail.folder),
          e('span', 'nnk-history-muted', version ? '当前无名杀 ' + version : '当前无名杀版本未知')
        ),
        e('div', 'nnk-history-tabs', tab('notes', '注意点', notes.length), tab('backups', '文件备份', backups.length)),
        e('div', 'nnk-history-muted', showNotes
          ? (version ? '模型只参考在当前无名杀版本下记录或核实过的注意点。旧经验经你验证后，可以标记为本版可用。' : '未能识别当前游戏版本。你仍可查看注意点，模型会跳过这些记录。')
          : '回滚只恢复所选文件。如果同时改了其他文件，请分别核对它们的备份。'),
        e('div', 'nnk-history-filters',
          h('input', { type: 'search', 'aria-label': showNotes ? '搜索注意点' : '搜索备份', placeholder: showNotes ? '搜索内容或版本号' : '搜索文件名或日期',
            value: view.query, onChange: function (ev) { update({ query: ev.target.value }) } }),
          showNotes ? h('select', { 'aria-label': '按无名杀版本筛选', value: view.filter, onChange: function (ev) { update({ filter: ev.target.value }) } },
            h('option', { value: '' }, '全部版本'),
            version ? h('option', { value: 'match' }, '当前版本') : null,
            h('option', { value: 'other' }, version ? '其他版本' : '已记录版本'),
            h('option', { value: 'unknown' }, '版本未知')
          ) : null
        ),
        props.error ? h('div', { className: 'nnk-err', role: 'alert' }, props.error) : null,
        props.msg ? h('div', { className: 'nnk-ok', role: 'status' }, props.msg) : null,
        pagination(),
        rows.length ? e('ul', 'nnk-history-list', rows.slice(page * size, (page + 1) * size).map(showNotes ? noteRow : backupRow))
          : e('div', 'nnk-history-empty', query || view.filter ? '没有符合条件的记录。' : showNotes ? '这个扩展包还没有注意点。' : '这个扩展包还没有源码备份。'),
        pages > 1 && rows.length - page * size > 2 ? pagination() : null,
        !showNotes && backups.length > 3 ? e('div', 'nnk-history-line nnk-history-prune',
          h('button', { type: 'button', className: 'nnk-smallbtn', disabled: props.busy, onClick: function () {
            if (window.confirm('清理「' + detail.folder + '」的全部备份目录？\n每个目录仅保留最近修改的 3 份备份。清理范围包括未显示的备份，删除后无法撤销。')) {
              props.change('backups/prune', {}, '已清理旧备份')
            }
          } }, '清理旧备份'), e('span', 'nnk-history-muted', '每个备份目录保留最近修改的 3 份。')
        ) : null
      );
    }

    function HistoryPanel(props) {
      var state = React.useState({ loading: true, extensions: [] });
      var data = state[0], setData = state[1];
      var request = React.useRef(0);
      function patch(values) { setData(function (prev) { return Object.assign({}, prev, values) }) }
      async function api(path, params) {
        var response = await fetch('/noname-kit-api/' + path, params);
        var body = await response.json();
        if (!response.ok || body.error || body.ok === false) throw new Error(body.error || '历史请求失败');
        return body;
      }
      async function load() {
        var id = ++request.current;
        setData({ loading: true, extensions: [] });
        try {
          var body = await api('history');
          if (id === request.current) setData({ loading: false, extensions: body.extensions || [] });
        } catch (error) {
          if (id === request.current) patch({ loading: false, error: '读取历史失败。' + error.message });
        }
      }
      React.useEffect(function () { load(); return function () { request.current++ } }, []);
      async function openDetail(folder, msg) {
        var id = ++request.current;
        patch({ busy: true, msg: msg || '', error: '' });
        try {
          var body = await api('history?folder=' + encodeURIComponent(folder));
          if (id === request.current) patch({ detail: body, busy: false });
        } catch (error) {
          if (id === request.current) patch({ busy: false, error: '读取备份和注意点失败。' + error.message });
        }
      }
      async function change(path, params, message) {
        var folder = data.detail.folder, id = ++request.current;
        patch({ busy: true, msg: '', error: '' });
        try {
          var result = await api(path, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Object.assign({ folder: folder }, params)),
          });
          if (id === request.current) openDetail(folder, path === 'backups/prune' ? '已清理 ' + result.removedCount + ' 份旧备份' : message);
        } catch (error) {
          if (id === request.current) patch({ busy: false, error: error.message });
        }
      }

      if (data.loading) return e('div', 'nnk-hint', '加载中…');
      if (data.detail) return e('div', 'nnk-history', h(HistoryDetail, {
        key: data.detail.folder, detail: data.detail, busy: data.busy, msg: data.msg, error: data.error, change: change, back: load,
        clearMessage: function () { patch({ msg: '', error: '' }) },
      }));
      var fmt = function (ts) { return new Date(ts).toLocaleString() };
      return h('div', { className: 'nnk-history' },
        data.error ? h('div', { className: 'nnk-err', role: 'alert' }, data.error) : null,
        h('div', { className: 'nnk-card nnk-history-overview' },
          e('b', null, '扩展总览'),
          data.extensions.length === 0 && !data.error ? e('div', 'nnk-hint', '完成第一个任务后，这里会显示扩展包的历史记录。') : null,
          data.extensions.map(function (ext) {
            return h('div', { key: ext.folder, className: 'nnk-taskrow' },
              h('div', { className: 'nnk-history-heading' },
                h('b', null, ext.folder),
                props?.projectFolder === ext.folder ? e('span', 'nnk-history-current', '当前项目') : null,
                h('span', { className: 'nnk-badge', style: { marginLeft: '8px' } }, ext.error ? '历史不可读取' : ext.taskCount + ' 个任务'),
                ext.error ? null : h('span', { className: 'nnk-badge' }, '累计 ' + ext.totalRounds + ' 轮'),
                ext.noteCount ? h('span', { className: 'nnk-badge' }, ext.noteCount + ' 条注意点') : null,
                ext.backupCount ? h('span', { className: 'nnk-badge' }, ext.backupCount + ' 备份') : null
              ),
              ext.lastTask ? e('div', 'nnk-taskmeta', '最近: [' + (ext.lastTask.kind === 'card' ? '卡牌' : ext.lastTask.kind === 'mode' ? '模式' : ext.lastTask.kind === 'mechanic' ? '机制' : '武将') + '] ' + ext.lastTask.summary + ' · ' + fmt(ext.lastTask.at)) : null,
              ext.error ? h('div', { className: 'nnk-err', role: 'alert' }, ext.error) : null,
              h('button', { className: 'nnk-copy', disabled: !!ext.error || !!data.busy, onClick: function () { openDetail(ext.folder) } }, '📦 备份/注意点')
            );
          })
        )
      );
    }

    // ── 设置面板(⚙ 子页):游戏目录 / AI 输出阀门 / 关于 ─────────
    function SettingsPanel(props) {
      var settingsScope = React.useId();
      var state = React.useState({ loading: true, version: '', nonameDir: '', source: 'none', bashMax: 64000, bashMaxK: '64', updateCheck: true, manual: '', scanning: false, scanned: false, candidates: [], extensions: [], busy: false, healthBusy: false, msg: '', err: '', healthMsg: '', healthErr: '' });
      var form = state[0], setForm = state[1];
      var set = function (patch) { setForm(function (prev) { return Object.assign({}, prev, patch) }) };
      var load = function () {
        fetch('/noname-kit-api/settings').then(function (r) { return r.json() }).then(function (s) {
          var directory = { phoneEngine: s.phoneEngine, nonameDir: s.nonameDir || '', source: s.source || 'none', extensions: s.extensions || [] };
          // 保存目录后只刷新目录信息，保留尚未保存的输出上限。
          if (!form.loading) return set(directory);
          var bytes = s.bashMaxOutputBytes || 64000;
          set(Object.assign(directory, { loading: false, version: s.version || '', bashMax: bytes, bashMaxK: String(Math.round(bytes / 1000)), updateCheck: s.updateCheck !== false }));
        }, function () { set({ loading: false, err: '设置服务不可用(插件更新后需重启 DSH)' }) });
      };
      React.useEffect(function () { load() }, []);
      // 版本/一致性状态来自共享的 healthBus(🛠 按钮那份),挂载时刷一次
      var healthState = React.useState(healthBus.state);
      var health = healthState[0], setHealth = healthState[1];
      React.useEffect(function () {
        var off = healthBus.sub(setHealth);
        healthBus.refresh();
        return off;
      }, []);

      var scan = function () {
        set({ scanning: true, err: '' });
        fetch('/noname-kit-api/detect').then(function (r) { return r.json() }).then(function (body) {
          set({ scanning: false, scanned: true, candidates: body.candidates || [] });
        }, function () { set({ scanning: false, err: '扫描失败' }) });
      };
      var saveDir = function (dir) {
        if (!dir || !dir.trim()) { set({ err: '请先填写或选择游戏本体目录' }); return }
        set({ busy: true, err: '', msg: '' });
        fetch('/noname-kit-api/init', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ nonameDir: dir.trim() }),
        }).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok) throw new Error(body.error || '保存失败');
          set({ busy: false, manual: body.nonameDir, msg: body.adjustedFrom
            ? '✅ 已自动修正:你填的路径结尾多了一层 \\extension,游戏目录已设为上一层 ' + body.nonameDir
            : '✅ 游戏目录已更新: ' + body.nonameDir });
          load();
        }).catch(function (error) { set({ busy: false, err: '保存失败: ' + (error && error.message || error) }) });
      };
      var saveBashMax = function (v) {
        var n = parseInt(v, 10);
        if (!isFinite(n) || n < 64000 || n > 256000) { set({ err: '输出上限需在 64 ~ 256 K 之间' }); return }
        set({ busy: true, err: '', msg: '' });
        fetch('/noname-kit-api/settings', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ bashMaxOutputBytes: n }),
        }).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok) throw new Error(body.error || '保存失败');
          set({ busy: false, bashMax: body.bashMaxOutputBytes, bashMaxK: String(Math.round(body.bashMaxOutputBytes / 1000)), msg: '✅ 输出上限已保存为 ' + Math.round(body.bashMaxOutputBytes / 1000) + 'K——对新开的会话生效(已开的会话保持不变)' });
        }).catch(function (error) { set({ busy: false, err: '保存失败: ' + (error && error.message || error) }) });
      };
      var checkNow = function () {
        set({ healthBusy: true, healthErr: '', healthMsg: '' });
        fetch('/noname-kit-api/update/check', { method: 'POST' }).then(function (r) { return r.json() }).then(function (body) {
          healthBus.adopt(body);
          var check = body.check || {};
          // 链接安装不查询远程版本。
          set({ healthBusy: false, healthMsg: check.skipped === 'link' ? 'link 方式不参与版本检测' : (check.error ? '' : '✅ 已检查') });
        }, function (error) { set({ healthBusy: false, healthErr: '检查失败: ' + (error && error.message || error) }) });
      };
      var reinstallPreset = function () {
        set({ healthBusy: true, healthErr: '', healthMsg: '' });
        fetch('/noname-kit-api/preset/install', { method: 'POST' }).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok) throw new Error(body.error || '安装失败');
          healthBus.set({ preset: body.preset || null });
          set({ healthBusy: false, healthMsg: '✅ preset 已重装' + (body.backup ? '(旧版已备份)' : '') + '——对新建会话生效,已开的会话不变' });
        }).catch(function (error) { set({ healthBusy: false, healthErr: '重装失败: ' + (error && error.message || error) }) });
      };
      var toggleUpdateCheck = function () {
        var next = !form.updateCheck;
        set({ busy: true, err: '', msg: '' });
        fetch('/noname-kit-api/settings', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ updateCheck: next }),
        }).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok) throw new Error(body.error || '保存失败');
          set({ busy: false, updateCheck: body.updateCheck });
          healthBus.set({ updateCheck: body.updateCheck });
        }).catch(function (error) { set({ busy: false, err: '保存失败: ' + (error && error.message || error) }) });
      };

      // 版本与一致性两行:插件本体(能查新版就告知,不自动更新)+ preset 一致性
      var renderUpdateRow = function () {
        var check = health.update;
        var installForm = health.installForm || 'unknown';
        var line;
        if (installForm === 'link') {
          line = e('div', 'nnk-hint', 'link 方式加载的插件不参与版本检测');
        } else if (check && check.error) {
          line = e('div', 'nnk-hint', '检查失败:' + check.error + '(不影响使用,可稍后重试)');
        } else if (check?.pendingRestart) {
          line = e('div', 'nnk-hint', 'v' + check.pendingRestart + ' 已安装，请重启 DSH 使更新生效。');
        } else if (check && check.hasUpdate) {
          line = e('div', 'nnk-err', '⬆ 有新版本 v' + check.latest + '(当前 v' + (check.current || form.version) + ',来源 ' + check.source + ')');
        } else if (check) {
          line = e('div', 'nnk-hint', '✅ 已是最新(v' + (check.current || form.version) + ',来源 ' + check.source + ')');
        } else if (!form.updateCheck) {
          line = e('div', 'nnk-hint', '启动时自动检查已关闭,尚未检查过。');
        } else {
          line = e('div', 'nnk-hint', '尚未检查(点右侧「检查更新」)。');
        }
        var cmd = check && check.hasUpdate ? (health.installHint || check.installHint) : null;
        return e('div', 'nnk-maintenance-row',
          h('div', {},
            h('b', null, '插件'),
            h('span', { className: 'nnk-hint' }, '　当前 v' + (form.version || '?') + (installForm === 'link' ? ' · link 方式加载' : ''))
          ),
          h('div', {},
            h('button', { className: 'nnk-smallbtn', disabled: form.healthBusy, onClick: checkNow }, form.healthBusy ? '检查中…' : '🔄 检查更新'),
            h('button', { className: 'nnk-smallbtn', disabled: form.busy, onClick: toggleUpdateCheck }, (form.updateCheck ? '☑' : '☐') + ' 启动时自动检查')
          ),
          line,
          cmd ? e('div', 'nnk-hint', '在终端执行(完成后重启 DSH):') : null,
          cmd ? h('div', {}, h('code', { className: 'nnk-cmd' }, cmd)) : null
        );
      };
      var renderPresetRow = function () {
        var preset = health.preset;
        var line;
        if (!health.loaded) line = e('div', 'nnk-hint', '读取中…');
        else if (!preset) line = e('div', 'nnk-hint', '状态不可用(服务端未响应)');
        else if (preset.state === 'declarative') {
          // DSH 0.1.7+:preset 声明在插件 bundle patch 里,随插件加载自动就位、随插件更新
          line = e('div', 'nnk-hint', '✅ 声明式 preset,随插件自动就位——无需安装/重装,改动随插件更新在重启后生效。');
        }
        else if (preset.state === 'ok') line = e('div', 'nnk-hint', '✅ 与插件自带的一致');
        else if (preset.state === 'missing') line = e('div', 'nnk-hint', '⚠️ 未安装——新建会话里选不到「无名杀开发模式」,点右侧重装。');
        else if (preset.state === 'stale') {
          // 文件哈希不同只说明内容有差异。重装会替换当前预设副本。
          var mine = String(preset.installedHash || '').slice(0, 8);
          var theirs = String(preset.bundledHash || '').slice(0, 8);
          line = e('div', 'nnk-hint', '⚠️ 与插件自带的不一致(已装 ' + mine + ' ≠ 插件 ' + theirs + ')。点重装会用插件自带那份覆盖本地这份(先备份)。');
        }
        else line = e('div', 'nnk-hint', '⚠️ ' + (preset.error || '状态未知'));
        var declarative = preset && preset.state === 'declarative';
        return e('div', 'nnk-maintenance-row',
          h('div', {},
            h('b', null, '开发模式 preset'),
            h('span', { className: 'nnk-hint' }, '　AI 的人格、常驻工具名单与技能文档')
          ),
          declarative ? null : h('div', {}, h('button', { className: 'nnk-smallbtn', disabled: form.healthBusy, onClick: reinstallPreset }, '♻️ 重装 preset')),
          line,
          declarative
            ? e('div', 'nnk-hint', '当前 DSH 版本(0.1.7+)的 preset 随插件分发:插件更新即 preset 更新,重启 dsh 生效,不存在漂移。')
            : e('div', 'nnk-hint', 'preset 是插件行为的第二份副本,代码更新后不重装会拿到自相矛盾的指令且不报错,所以单列一行。覆盖前会先备份成 noname-dev.bak-<时间戳>。')
        );
      };

      if (form.loading) return e('div', 'nnk-hint', '加载中…');
      var PRESETS = [['64K', 64000], ['128K', 128000], ['256K', 256000]];
      var unsaved = form.busy || (form.manual.trim() && form.manual.trim() !== form.nonameDir) ||
        form.bashMaxK !== String(Math.round(form.bashMax / 1000));
      var preferences = typeof ProjectPreference === 'function' ? h(ProjectPreference, props) : null;
      return h('div', { className: 'nnk-card nnk-settings', 'data-nnk-draft': unsaved ? '工坊设置' : undefined },
        form.phoneEngine ? null : preferences,
        form.msg ? e('div', 'nnk-ok', form.msg) : null,
        form.err ? e('div', 'nnk-err', form.err) : null,

        h('section', { className: 'nnk-settings-section' },
        e('div', 'nnk-settings-heading', h('b', null, '游戏目录'), h('span', { className: 'nnk-hint' }, form.phoneEngine
          ? '　先在 DSH Go 开启手机存储访问，再选择目录并保存。'
          : '　AI 自动写入扩展的游戏本体位置——填到能看见 extension 文件夹的那一层(新版结构如 resources/app/src),别把 extension 本身填进路径')),
        e('div', 'nnk-hint', form.nonameDir
          ? '当前: ' + form.nonameDir + '(' + (form.source === 'cordis.yml' ? '由配置文件指定' : '工坊设置') + ')'
          : '尚未配置游戏目录。新建扩展包可选择「手动复制」。'),
        form.phoneEngine ? h('details', { className: 'nnk-character-option', open: !form.nonameDir, style: { marginBottom: '10px' } },
          h('summary', null, '该选哪个文件夹？'),
          e('div', 'nnk-hint', '已有解压好的游戏，选能看到 noname.js 和 extension 的那一层。'),
          e('div', 'nnk-hint', '与官方安卓版共用时，把同版资源包解压到「本体」。游戏、DSH Go 工作区和工坊都选上一级「无名杀开发」。'),
          h('pre', { style: { whiteSpace: 'pre-wrap', margin: '6px 0', fontSize: '12px', lineHeight: 1.6 } },
            '下载 / 无名杀开发  ← 选这里\n├─ 本体/noname.js  游戏源码\n├─ extension/      生成的扩展\n└─ export/         打包的 ZIP'),
          e('div', 'nnk-hint', '整合包目录受限时，可在这里开发，再把 ZIP 导入整合包。'))
          : null,
        h(PathInput, { kind: 'directory', name: '游戏目录', renderFactorySlot: props.renderFactorySlot, value: form.manual, disabled: form.busy, placeholder: '选择能看到 extension 文件夹的游戏目录', onValue: function (value) { set({ manual: value, err: '' }) } }),
        h('div', { style: { marginTop: '6px' } },
          h('button', { className: 'nnk-smallbtn', disabled: form.scanning || form.busy, onClick: scan }, form.scanning ? '扫描中…' : (form.scanned ? '🔍 重新扫描本机' : '🔍 自动扫描本机')),
          form.manual.trim() ? h('button', { className: 'nnk-smallbtn', disabled: form.busy, onClick: function () { saveDir(form.manual) } }, '💾 保存所填目录') : null
        ),
        form.scanned && form.candidates.length === 0 ? e('div', 'nnk-hint', '没扫到——游戏在非常规位置就用上面手动填写。') : null,
        form.nonameDir ? e('div', 'nnk-hint', form.extensions.length
          ? '✅ 已连接游戏目录,检测到 ' + form.extensions.length + ' 个扩展包: ' + form.extensions.slice(0, 20).join('、') + (form.extensions.length > 20 ? ' 等' : '')
          : '目录已连接,但 extension/ 下还没有扩展包') : null,
        form.candidates.map(function (dir) {
          return h('label', { key: dir, className: 'nnk-radio', style: { display: 'block', margin: '4px 0', whiteSpace: 'normal' } },
            h('input', { type: 'radio', name: settingsScope + '-candidate', checked: form.manual === dir, onChange: function () { set({ manual: dir }) } }),
            h('span', { className: 'nnk-break' }, dir)
          );
        }),

        ),
        form.phoneEngine ? preferences : null,
        h('section', { className: 'nnk-settings-section' },
        h('div', { className: 'nnk-settings-heading', style: { marginTop: '14px' } }, h('b', null, 'AI 单次命令输出上限'), h('span', { className: 'nnk-hint' }, '　直接影响 token 消耗(新会话生效)')),
        e('div', 'nnk-hint', '控制 AI 每次执行命令/查资料最多往对话里灌多少内容。'),
        h('div', {}, PRESETS.map(function (p) {
          var active = Number(form.bashMax) === p[1];
          return h('button', { key: p[1], className: 'nnk-smallbtn', style: active ? { borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' } : {}, disabled: form.busy, onClick: function () { saveBashMax(p[1]) } }, p[0] + (active ? ' ✓' : ''));
        })),
        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', marginTop: '6px' } },
          h('input', { className: 'nnk-input', style: { width: '120px' }, type: 'number', min: 64, max: 256, value: form.bashMaxK, onChange: function (ev) { set({ bashMaxK: ev.target.value }) } }),
          e('span', 'nnk-hint', 'K(64 ~ 256)'),
          h('button', { className: 'nnk-smallbtn', disabled: form.busy, onClick: function () { saveBashMax((parseInt(form.bashMaxK, 10) || 0) * 1000) } }, '💾 保存上限')
        ),

        ),
        h('section', { className: 'nnk-settings-section' },
        h('div', { className: 'nnk-settings-heading', style: { marginTop: '14px' } }, h('b', null, '版本与一致性'), h('span', { className: 'nnk-hint' }, '　插件本体与开发模式 preset')),
        form.healthMsg ? e('div', 'nnk-ok', form.healthMsg) : null,
        form.healthErr ? e('div', 'nnk-err', form.healthErr) : null,
        renderUpdateRow(),
        h('div', { style: { marginTop: '12px' } }, renderPresetRow()),

        ),
        h('section', { className: 'nnk-settings-section nnk-settings-about' },
        h('div', { className: 'nnk-settings-heading', style: { marginTop: '14px' } }, h('b', null, '关于')),
        e('div', 'nnk-hint', '无名杀工坊(noname-kit)v' + (form.version || '?') + ' · 「无名杀开发模式」与工坊同属一套,本页设置保存在 ~/.dsh/noname-kit.json'),
        e('div', 'nnk-hint', h('a', { href: 'https://github.com/qtaik/dsh-noname-kit', target: '_blank', rel: 'noopener noreferrer', style: { color: 'var(--dsw-alias-brand-primary)', textDecoration: 'underline' } }, '项目仓库（GitHub）'))
        )
      );
    }

    // ── 🌐 联机页签:内核状态 + 建房/加入(命令经心跳桥下发游戏内核) ──
    var ONLINE_MODES = [
      { id: 'identity', name: '身份' },
      { id: 'guozhan', name: '国战' },
      { id: 'versus', name: '对决' },
      { id: 'doudizhu', name: '斗地主' },
      { id: 'single', name: '单挑' }
    ];
    /* 模式人数上限的模块级后备值：身份、国战、对决为 8，斗地主为 3，单挑为 2；优先采用内核 room_members.caps。 */
    var MODE_MAX = { identity: 8, guozhan: 8, versus: 8, doudizhu: 3, single: 2 };
    /* 座位头像色板(名字首字色块):中饱和色,明暗主题下都清楚 */
    var SEAT_COLORS = ['#5b8def', '#e2725b', '#67a37c', '#c9a227', '#9b6bd3', '#4aa3a3', '#d2659b', '#7a8b99'];
    /* 流程互斥:同一游戏实例要么在主机流程要么在客人流程,进行中时另一侧禁用。
     * mqtt_waiting=大厅里等朋友加入(主机侧,创建/加入按钮都要锁住,别让房主
     * 又去点「加入房间」把自己的房号当别人的房进) */
    var HOST_PHASES = ['host_booting', 'hosting', 'mqtt_waiting', 'invite_ready', 'connecting', 'room_open'];
    /* waiting_host 等待房主应答期间保持会话占用，禁用会重置在途连接的创建、加入和回执操作。 */
    var GUEST_PHASES = ['guest_booting', 'joining', 'waiting_host', 'answer_ready', 'entering', 'connected', 'queued', 'lobby_waiting'];
    var ONLINE_PHASE_TEXT = {
      idle: '待机',
      host_booting: '正在载入游戏…',
      guest_booting: '正在进入联机模式…',
      hosting: '游戏房间已建好,等待客人加入…',
      mqtt_waiting: '房号就绪!把 6 位房号发给朋友,等朋友加入…',
      invite_ready: '邀请码已生成,等待客人回执码…',
      connecting: '正在建立游戏连接…',
      room_open: '插件房间已建立，可在房间里体检并载入游戏',
      joining: '正在请求加入房间…',
      waiting_host: '加入请求已发出，等待房主应答…',
      answer_ready: '回执码已生成,发给房主等他粘贴…',
      entering: '连接已建立，正在进入房间…',
      connected: '已建立连接，正在同步房间状态',
      error: '联机操作未完成，请查看联机日志',
      queued: '⏳ 已连接，等待加入本次入座名单',
      lobby_waiting: '✅ 已进入房间大厅,等待房主点「载入到游戏」…'
    };
    function onlinePickEvent(evs, type) {
      if (!Array.isArray(evs)) return null;
      for (var i = evs.length - 1; i >= 0; i--) {
        /* 忽略事件窗口中的空项，再按 type 匹配事件，防止异常事件中断渲染。 */
        if (evs[i] && evs[i].type === type) return evs[i];
      }
      return null;
    }
    function onlineManifestCheck(evs, currentScope, state) {
      if (!currentScope && state) {
        var engine = state.keepaliveDiagnostics && state.keepaliveDiagnostics.engine;
        currentScope = state.manifestScope || engine && engine.current && engine.current.scope ||
          state.round && { sessionId: state.round.partySessionId, roundId: state.round.roundId };
      }
      var start = -1, check = null, diff = null, reference = onlinePickEvent(evs, 'manifest_diff');
      function scoped(data) { return !currentScope || data && data.scope && ['sessionId','roundId','documentGeneration','bindingId','bindingNonce','carrierSessionId','partyEpoch'].every(function(key) { return currentScope[key] === undefined || data.scope[key] === currentScope[key]; }); }
      if (!Array.isArray(evs)) return { check: null, diff: null, reference: null, verified: false };
      for (var i = evs.length - 1; i >= 0; i--) {
        var d = evs[i] && evs[i].data;
        if (evs[i] && evs[i].type === 'manifest_check' && d && scoped(d) && d.status === 'pending'
          && typeof d.peerId === 'string' && d.peerId && Number.isSafeInteger(d.request) && d.request > 0) {
          start = i; check = d; break;
        }
      }
      /* 单卡跟随最近发起的检查;另一对端的迟到完成不能替换它。 */
      for (var j = start + 1; start >= 0 && j < evs.length; j++) {
        var ev = evs[j], data = ev && ev.data;
        if (!data || !scoped(data) || data.peerId !== check.peerId || data.request !== check.request || data.role !== check.role) continue;
        if (ev.type === 'manifest_check' && check.status !== 'closed') check = data;
        if (ev.type === 'manifest_diff' && data.verification === 'verified') diff = ev;
      }
      return { scope: currentScope, check: check, diff: diff, reference: reference, verified: !!(check && check.status === 'verified' && diff) };
    }
    function onlineEventText(ev, evs, omitPeerLabel, manifest) {
      if (!ev || typeof ev.type !== 'string') return '';
      var data = ev.data || {}, eventPeerLabel = data.peerLabel;
      if (!omitPeerLabel && typeof eventPeerLabel === 'string' && eventPeerLabel.trim()) {
        var body = onlineEventText(ev, evs, true, manifest);
        return body && '[' + onlineDisplayText(eventPeerLabel).slice(0, 120) + '] ' + body;
      }
      var message = data.message || ev.message;
      switch (ev.type) {
        case 'invite_ready': return '📨 邀请码已生成';
        case 'answer_ready': return '📨 回执码已生成，请发给房主';
        case 'guest_connected': return '🤝 已与客机建立游戏连接';
        case 'session_established': return '🤝 已与房主建立游戏连接';
        case 'entering_room': return '🚪 正在进入插件房间';
        case 'room_closed': return onlineReason(data.reason || message, '联机连接已断开，请核对房间成员状态。');
        case 'cancelled': return data.scope === 'public lobby' ? '已关闭大厅加入入口' : data.scope === 'session' ? '已退出本次联机' : '操作已取消';
        case 'error': {
          var actions = { create_room: '创建房间', join_room: '通过房号加入', join_invite: '通过邀请码加入', invite_refresh: '更新邀请',
            accept_answer: '接收回执码', restart_room: '载入游戏', retry_round: '重新载入', retry_peer: '重试入座', resume_seat: '恢复原座位', manual_seat: '切换座位恢复码', network_settings: '配置网络', network_check: '联机前检测', set_mode: '修改模式',
            set_identity: '保存人物标识', set_config: '保存联机设置', manifest_recheck: '包体检', return_plugin_room: '返回插件房间',
            next_round: '准备下一局', cancel: '退出联机', clear_quarantine: '清空隔离名单' };
          var action = typeof actions[data.cmd] === 'string' ? actions[data.cmd] : /^batch_/.test(data.cmd) ? '补传' : '联机操作';
          if (data.roundId && !data.cmd) action = '本局游戏操作';
          return '❌ ' + onlineReason(message, action + '未完成，请先核对房间状态和游戏窗口。');
        }
        case 'identity_applied':
          return '本机游戏已保存人物标识' + (data.name ? '，昵称「' + onlineDisplayText(data.name) + '」' : '，未指定昵称')
            + (data.avatar ? '，头像「' + onlineDisplayText(data.avatarLabel || data.avatar) + '」' : '，未指定头像');
        case 'identity-synchronized': return '房主已确认本次人物标识更新';
        case 'config_applied':
          if (data.key === 'autoTransfer' && typeof data.value === 'boolean') return '本机已' + (data.value ? '开启' : '关闭') + '自动补传';
          if (data.key === 'transferLimitMB' && Number.isSafeInteger(data.value)) return '本机补传容量上限已设为 ' + data.value + ' MiB';
          if (data.key === 'mqttUrl') return '本机已保存信令服务器设置';
          return '本机已保存联机设置';
        case 'native-seated': return data.peerLabel ? '已在游戏中入座' : '一名客机已在游戏中入座';
        case 'native-round-ended': return '本局游戏已结束，正在核对结算结果';
        case 'native-terminal-applied': return '本机游戏已收到并处理本局结算';
        case 'native-settlement-reload-held': return '本局已结束，请通过“返回插件房间”继续联机';
        case 'native-settlement-unavailable':
        case 'settlement-incomplete': return (onlineSettlementTimeout(message) ? '' : '结算尚未确认。') + onlineReason(message, '请核对各端的游戏结算画面。');
        case 'settlement-fence': return '本局结算已发出，等待各客机确认';
        case 'settlement-applied-ack': return '本机已向房主发送结算确认';
        case 'settlement-complete': return '本局结算已全部确认，可以返回插件房间';
        case 'round-return-waiting': return '等待本局所有玩家完成结算。';
        case 'plugin-room-return-preparing': return '正在准备返回插件房间';
        case 'plugin-room-engine-closed': return '本机对局窗口已关闭，正在返回插件房间';
        case 'plugin-room-ready': return '已返回插件房间';
        case 'plugin-room-return-failed': return '返回插件房间未完成。' + onlineReason(message, '请核对游戏窗口和连接状态。');
        case 'next-preparing': return '正在确认下一局的玩家和模式';
        case 'next-committed': return '已开始载入下一局';
        case 'next-native-seated': return '下一局的入座确认已完成';
        case 'next-preparation-cancelled': return '已停止准备下一局。' + onlineReason(data.reason, '请核对房间成员状态。');
        case 'next-cancel-notice-failed': return '未能通知对方取消下一局，请核对双方房间状态。';
        case 'room-return-cancel-notice-failed': return '未能通知对方取消返回，请核对双方房间状态。';
        case 'operation-failure-notice-error': return '未能把本次失败通知对方，请核对双方连接状态。';
        case 'settled-party-recovered': return '上一局的连接已清理';
        case 'settled-party-recovery-failed': return '上一局的连接未能清理。' + onlineReason(message, '请检查游戏窗口。');
        case 'batch_upgrade': return onlineReason(message, '双方的补传协议不兼容，请更新内核并重启游戏。');
        case 'manifest_diff': {
          var d = ev.data || {};
          var current = manifest || onlineManifestCheck(evs);
          if (!current.verified || current.diff !== ev) return '📦 包体检历史或参考记录（不代表本次检查）';
          var exts = d.exts || {}, count = function (v) { return Array.isArray(v) ? v.length : 0 };
          var miss = count(exts.missing), missPack = count(d.packs && d.packs.missing), missCard = count(d.cards && d.cards.missing);
          var issues = [];
          if (d.inventoryVerified === false || count(exts.unverified)) issues.push('本次尚未核验，文件摘要不完整');
          if (count(exts.changed)) issues.push(count(exts.changed) + ' 个同名扩展内容不同');
          if (count(exts.disabled)) issues.push('客机有 ' + count(exts.disabled) + ' 个扩展尚未启用');
          if (miss) issues.push('客机缺 ' + miss + ' 个扩展');
          if (missPack) issues.push('客机缺 ' + missPack + ' 个武将包');
          if (missCard) issues.push('客机缺 ' + missCard + ' 个卡牌包');
          if (count(exts.extra)) issues.push('客机另有 ' + count(exts.extra) + ' 个扩展');
          if (issues.length) return '📦 包体检：' + issues.join('，');
          if (!Array.isArray(exts.matching)) return '📦 包体检：本次尚未核验';
          return exts.matching.length ? '📦 包体检：本次已核验的启用扩展内容一致' : '📦 包体检：本次没有可对比的启用扩展';
        }
        case 'manifest_check': {
          var active = manifest || onlineManifestCheck(evs), state = ev.data || {};
          if (active.check !== state) return '📦 包体检历史状态（不代表本次结果）';
          var why = onlineReason(state.reason, '');
          return active.verified ? '📦 当前体检结果已返回' : '📦 包体检：' + (why.indexOf('本次尚未核验') >= 0 ? why : '本次尚未核验' + (why ? '（' + why + '）' : ''));
        }
        case 'ext_error': {
          if (!data.ext && !data.hook && /^隔离名单已清空/.test(message)) return '已收到清空隔离名单的请求，请重启游戏后核对。';
          var source = data.ext ? '扩展「' + onlineDisplayText(data.ext) + '」' : data.hook ? '游戏引擎钩子' : '游戏';
          var cause = onlineReason(message, '').replace(/^\[引擎钩子\]\s*/, '');
          return '🧩 已拦截' + source + '的运行错误' + (cause ? '。' + cause : '，请核对游戏和扩展版本。');
        }
        case 'ext_quarantined': return '旧版内核曾报告隔离扩展「' + (onlineDisplayText(data.ext) || '未知') + '」，请核对当前隔离名单。';
        case 'ext_dump': {
          /* 将内核上报的包池字段归一为数组，保证 join 与 length 操作可用。 */
          var dd = ev.data || {};
          var asArr = function (v) { return Array.isArray(v) ? v : [] };
          var loaded = asArr(dd.loaded);
          var skipped = asArr(dd.skipped);
          var configured = asArr(dd.configured);
          var pk = dd.packs || {};
          var pkConnect = asArr(pk.connect);
          var pkAll = asArr(pk.all);
          var pkExcluded = asArr(pk.excluded);
          var pkCardsConnect = asArr(pk.cardsConnect);
          var line = '🧩 联机加载扩展(' + loaded.length + '):' + (loaded.join('、') || '无') + (skipped.length ? ' | 跳过:' + skipped.join('、') : '') + (configured.length ? ' | 游戏登记:' + configured.join('、') : '');
          if (pkConnect.length) {
            line += ' || 连接武将包池(' + pkConnect.length + '):' + (pkConnect.join('、') || '空');
          }
          if (pkExcluded.length) {
            line += ' | ⚠️ 被排除的武将包:' + pkExcluded.join('、');
          }
          if (pkCardsConnect.length) {
            line += ' || 连接卡牌包池(' + pkCardsConnect.length + '):' + (pkCardsConnect.join('、') || '空');
          }
          if (pkAll.length && pkAll.length !== pkConnect.length) {
            line += ' | 全部包(' + pkAll.length + '):' + pkAll.join('、');
          }
          return onlineDisplayText(line);
        }
        case 'info': {
          var info = onlineReason(message, '');
          return info ? 'ℹ️ ' + info : '';
        }
        case 'batch_consent': {
          var consent = ev.data || {};
          var consentLabels = { preparing: '正在核验本批文件', pending: '等待客机确认本批', accepting: '客机已发送同意，等待房主确认', rejecting: '客机已发送拒绝，等待房主确认', authorized_paused: '本批已授权，等待自动传输', declined: '客机已拒绝本批', cancelled: '本批已取消', expired: '本批已超时，授权失效', disconnected: '连接结束，授权失效', failed: '本批提议失败' };
          return '📦 本批补传：' + (typeof consentLabels[consent.status] === 'string' ? consentLabels[consent.status] : '请核对授权状态') + (consent.reason ? '；' + onlineReason(consent.reason, '请核对本批请求。') : '');
        }
        case 'batch_files': {
          var files = ev.data || {};
          var note = files.reason ? onlineReason(files.reason, '请核对本批文件。') : '';
          if ((files.status === 'committed' && /已自动启用|已整批提交并启用/.test(note)) ||
              (files.status === 'activation_pending' && /已提交.*正在保存.*启用/.test(note))) return '📦 ' + note;
          var fileLabels = { starting: '准备接收本批文件', waiting_receiver: '等待客机准备接收', receiving: '接收至独立暂存区，尚未提交', sending: '发送已授权文件', committing: '整批校验并提交，尚未完成', activation_pending: '文件已提交，自动启用尚未确认', committed: '本批扩展已自动启用，重启后生效', committed_activation_required: '文件已提交，自动启用未能确认', unknown: '最终回执未收到，提交结果待确认', recovery_required: '必须先完成离线恢复', failed: '文件事务失败', cancelled: '文件事务已取消', expired: '文件授权已超时', disconnected: '文件连接已断开' };
          var value = files.role === 'host' ? files.acknowledged : files.received;
          var total = files.total;
          var valid = Number.isSafeInteger(value) && value >= 0 && Number.isSafeInteger(total) && total > 0;
          var bounded = valid ? Math.min(value, total) : 0;
          var pct = valid ? Math.floor(bounded * 1000 / total) / 10 : null;
          var label = typeof fileLabels[files.status] === 'string' ? fileLabels[files.status] : '请核对文件状态';
          if (pct !== null && (files.status === 'sending' || files.status === 'receiving')) {
            label = (files.role === 'host' ? '客机已确认接收 ' : '已接收至暂存区 ') + pct + '%';
            if (pct === 100) label += '，等待整批校验、提交及启用结果';
            else if (files.role === 'guest') label += '，尚未提交';
          }
          return '📦 本批补传：' + label + (note ? '；' + note : '');
        }
        case 'transfer_begin': return '📦 开始补传「' + onlineDisplayText(data.name) + '」';
        case 'transfer_progress':
          var pctText = Number.isFinite(data.pct) && data.pct >= 0 && data.pct <= 100 ? data.pct + '%' : '';
          return '⏳ 补传中「' + onlineDisplayText(data.name) + '」' + pctText;
        case 'transfer_done':
          return '📦 补传完成「' + onlineDisplayText(data.name) + '」' + (data.side === 'guest' ? '，请完全退出并重启游戏后重新加入' : '');
        case 'transfer_failed':
          return '❌ 补传失败「' + onlineDisplayText(data.name) + '」。' + onlineReason(message, '请核对本批文件和双方连接。');
        case 'batch_activation': return onlineReason(message, data.activated === true ? '补传的扩展已启用，重启游戏后生效。' : '请核对补传扩展的启用状态。');
        case 'round-return-request': return '已请求返回插件房间';
        case 'native-terminal-duplicate':
        case 'native-settlement-tail-applied':
        case 'transfer-capability-ready':
        case 'retired-control-failure':
        case 'engine-phase':
        case 'room_members': return '';
        // 内核内部通知没有面向玩家的操作。遇到新版事件，保留可读的消息和失败提示。
        default:
          if (/(?:error|failed|unavailable|failure)$/.test(ev.type)) return '❌ ' + onlineReason(message || data.error, '联机操作未完成，请核对房间状态。');
          return onlineReason(message, '');
      }
    }
    // 只处理显示文字。路径、邀请码和发送给内核的参数一直使用原值。
    function onlineDisplayText(value) {
      if (typeof value !== 'string') return '';
      // 部分引擎把已经转义的路径又编码了一次。逐个 UTF-8 字符还原，保留孤立的百分号和坏字节。
      return value.replace(/%25(?=[0-9a-f]{2})/gi, '%')
        .replace(/%(?:[0-7][\da-f]|[cd][\da-f]%[89ab][\da-f]|e[\da-f](?:%[89ab][\da-f]){2}|f[0-4](?:%[89ab][\da-f]){3})/gi, function (part) {
          try { return decodeURIComponent(part); } catch (_) { return part; }
        }).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
    }

    function onlineMessageLine(value) {
      if (typeof value !== 'string') return '';
      // 命令异常在消息后追加了调用栈。只保留第一行原因，去掉连接地址中的凭据和查询参数。
      function withoutAddress(input) {
        return input.replace(/(?:https?|wss?|file):\/\/[^\s，。；)）]+/gi, function (url) {
          var path = url.split(/[?#]/)[0].match(/\/extension\/(.+)$/i);
          return path ? 'extension/' + path[1] : '（地址已省略）';
        });
      }
      var raw = value.slice(0, 2048).split(/\s{2,}@|\r?\n\s*at\s/)[0];
      var line = withoutAddress(onlineDisplayText(withoutAddress(raw))).split(/\s{2,}@/)[0];
      return line.replace(/^(?:(?:Type|Range|Syntax)?Error:\s*)+/i, '')
        .replace(/NNK1\.[\w.+=/-]+/g, '（联机码已省略）')
        .replace(/(?:Error invoking remote method '[^']+':\s*(?:Error:\s*)?)+/gi, '')
        .replace(/(?:对端本次引擎操作失败[：:]\s*)+/g, '对方游戏操作未完成，').slice(0, 360);
    }

    function onlineSettlementTimeout(reason) {
      return /settlement-(?:state|proof)超时|等待所有实际玩家应用结算末帧超时/.test(reason);
    }

    function onlineReason(value, fallback) {
      var line = onlineMessageLine(value);
      if (!line) return fallback;
      // 旧内核也会在单个玩家断开时使用“大厅连接已结束”这个前缀。
      var disconnect = /^(?:大厅连接已结束|本局保活连接已终止|本局原连接已终止)[：:]\s*/;
      if (disconnect.test(line)) {
        line = line.replace(disconnect, '');
        fallback = '一条玩家连接已断开，请核对房间成员状态。';
      }
      // 房主的错误常由“玩家名 + 原因 + 可否单独重试”拼成，只翻译中间的原因。
      var prefix = line.match(/^(.{0,100}?(?:载入暂停|载入未完成|本局已中断|对方游戏操作未完成|返回插件房间未完成|操作失败)[：:,，])\s*/);
      var lead = prefix ? prefix[1] : '';
      var retry = line.match(/。可单独重试。$|。请该玩家退出后重新加入。$/);
      var reason = line.slice(lead.length, retry ? -retry[0].length : undefined).trim();
      var hint = '';
      if (/Failed to fetch dynamically imported module|Cannot find module|ERR_MODULE_NOT_FOUND|ENOENT/i.test(reason)) {
        var file = reason.match(/(?:^|[\s\\/'"])extension[\\/]([^?#"'，。]+?)(?::\d+(?::\d+)?|$|["'，。])/i);
        hint = '无法加载' + (file ? '扩展文件「' + file[1].trim() + '」' : '所需文件') + '，请核对文件路径和扩展是否安装完整。';
      }
      else if (/Host presence did not refresh/i.test(reason)) hint = '没有收到房主的房号更新。请核对房号，确认房主已启用房号，也可以改用邀请码。';
      else if (/Invalid room code/i.test(reason)) hint = '房号格式有误，请核对房主发来的 6 位房号。';
      else if (/Unused invitation deadline|invitation already selected an answer/i.test(reason)) hint = '这张邀请码已过期或已用过，请房主重新生成。';
      else if (/Invitation is not an offer|Reply is not an answer|initial-answer-(?:application-)?failed/i.test(reason)) hint = '未能匹配邀请码和回执码。请客机粘贴邀请码，房主在对应邀请下粘贴完整回执码。';
      else if (/initial handshake deadline|keepalive-capability-timeout/i.test(reason)) hint = '玩家间的连接建立超时，请确认双方都在联机助手中，再检查网络后重试。';
      else if (/keepalive-not-supported|round-protocol-not-supported/i.test(reason)) hint = '双方未能确认联机协议，请核对两边的联机内核版本并重启游戏。';
      else if (/heartbeat-dead/i.test(reason)) hint = '未收到对方的心跳，玩家间的连接已断开。请双方检查网络和游戏窗口。';
      else if (/nnk-(?:link|ping)-(?:closed|error)|nnk-link is not open/i.test(reason)) hint = '玩家间的数据通道已断开。请确认对方是否退出，再检查双方网络。';
      else if (/initial-offer-failed|initial-datachannel-creation-failed|RTCPeerConnection is unavailable/i.test(reason)) hint = '未能建立游戏连接，请确认游戏支持 WebRTC，检查网络后重试。';
      else if (/信令服务器连不上|信令均未连通|信令订阅未确认|room signaling unavailable/i.test(reason)) hint = '连接信令服务失败，请检查网络和信令地址。房号不可用时可以改用邀请码。';
      else if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|Failed to fetch/i.test(reason)) hint = '未能连接服务，请检查网络和服务地址。';
      else if (/Initial .*capacity limit reached/i.test(reason)) hint = '同时连接的请求太多，请等待已有请求结束后再试。';
      else if (/Room join cancelled|Join cancelled|initial attempt (?:cancelled|retired)/i.test(reason)) hint = '本次加入请求已结束。';
      else if (/补传或文件恢复尚未结束/.test(reason)) hint = '补传或文件恢复尚未结束，暂时无法载入游戏。请先查看补传进度和文件恢复提示。';
      else if (/ENOSPC|disk full/i.test(reason)) hint = '磁盘空间不足，请腾出空间后再试。';
      else if (/EACCES|EPERM|EBUSY/i.test(reason)) hint = '文件无法访问，请检查文件是否被占用，以及游戏目录的读写权限。';
      else if (/Config database read failed|persisted configuration mismatch|differs from persisted readback/i.test(reason)) hint = '游戏配置写入后未能核对，请重新检查游戏里的设置。';
      else if (/no legal .*character|insufficient legal .*character|fallback pool is insufficient/i.test(reason)) hint = '可用武将不足，请房主检查已启用的武将包和禁将设置。';
      else if (onlineSettlementTimeout(reason)) hint = '结算确认超时，请核对双方的游戏结算画面和窗口响应。';
      else if (/(?:seat|bind|start-peer|next-plan)[\w-]*超时/i.test(reason)) hint = '游戏窗口未及时确认载入或入座，请核对各玩家的座位状态。';
      else if (/[\w-]+超时|deadline exceeded|timed? ?out|^timeout$/i.test(reason)) hint = '等待响应超时，请先核对房间和游戏窗口的状态。';
      else if (/^disconnected$/i.test(reason)) hint = '与对方的连接已断开。';
      else if (/^cancelled$/i.test(reason)) hint = '操作已取消。';
      else if (/^legacy-ambiguous$/i.test(reason)) hint = '无法确认旧版内核的回执属于哪次体检，请双方更新内核后重新体检。';
      if (!hint && /[\u3400-\u9fff]/.test(reason)) return line;
      if (!hint && /载入暂停|载入未完成/.test(lead)) hint = '游戏未能完成载入。';
      return lead + (hint || fallback) + (retry ? retry[0].slice(1) : '');
    }

    function onlinePhaseText(phase, round) {
      var phases = { loading: '正在载入游戏', 'awaiting-bind': '等待游戏窗口连接', seating: '正在确认游戏座位',
        waiting: '游戏房间等待开局', playing: '对局进行中', settling: '等待各端确认结算', settled: '本局已结算，可以返回插件房间',
        returning: '正在返回插件房间', 'plugin-room': '已返回插件房间', preparing: '正在准备下一局', failed: '本局操作未完成，请查看联机日志' };
      if (round && typeof phases[round.phase] === 'string') return phases[round.phase];
      return typeof ONLINE_PHASE_TEXT[phase] === 'string' ? ONLINE_PHASE_TEXT[phase] : '等待内核更新房间状态';
    }

    function onlineActivityIssue(type, data) {
      if (type === 'ext_error' && !data.ext && !data.hook && /^隔离名单已清空/.test(data.message)) return false;
      if (type === 'room_closed') return (data.reason || data.message) !== '对方已离开联机房间';
      if (type === 'info') return /heartbeat-dead|nnk-(?:link|ping)-(?:closed|error)/i.test(data.message);
      if (type === 'batch_activation') return data.activated !== true;
      if (type === 'manifest_check') return data.status === 'unverified';
      if (type === 'batch_consent' || type === 'batch_files') {
        return ['failed','expired','disconnected','unknown','recovery_required','committed_activation_required'].includes(data.status);
      }
      return /(?:error|failed|unavailable|incomplete|failure)$/.test(type) || type === 'batch_upgrade' || type === 'ext_quarantined';
    }

    function onlineActivityRows(bridge, events) {
      var active = bridge.online && bridge.health !== 'delayed';
      var manifest = onlineManifestCheck(active ? events : [], null, bridge.state);
      var rows = [], seen = new Set(), lastReceipt = '', previousSession = false;
      for (var i = events.length - 1; i >= 0; i--) {
        var ev = events[i];
        if (!ev || typeof ev.type !== 'string' || ev.type === 'room_members') continue;
        var data = ev.data || {};
        // 体检开始、差异和完成分开上报。只有与当前房间和请求匹配的完整结果才可作结论。
        if (ev.type === 'manifest_check' && (manifest.verified || manifest.check !== data)) continue;
        if (ev.type === 'manifest_diff' && manifest.diff !== ev && manifest.reference !== ev) continue;
        if (ev.type === 'plugin-room-return-failed' && events.some(function (later, j) {
          return j > i && later && later.type === 'error' && later.data && later.data.roundId === data.roundId && later.data.message === '返回插件房间未完成：' + data.message;
        })) continue;
        var text = onlineEventText(ev, events, false, manifest);
        if (!text) continue;
        var ts = Number.isFinite(ev.ts) && ev.ts > 0 && ev.ts <= 8640000000000000 ? ev.ts : null;
        // 心跳应答丢失时，内核会再次发送同一批带序号的事件。
        var key = ts && Number.isSafeInteger(ev.seq) ? ts + '/' + ev.seq + '/' + ev.type : 'row/' + i;
        if (seen.has(key)) continue;
        seen.add(key);
        var detail = onlineMessageLine(data.message || ev.message || data.reason || data.error);
        // 同一批的连续进度只显示最新值，相同结果只显示一次。原始回执仍由桥接层保留。
        var progress = data.status === 'sending' || data.status === 'receiving';
        var receipt = ev.type === 'batch_files' && data.proposal && data.peerId && data.session && data.peerSession && data.digest
          ? JSON.stringify([data.scope?.carrierSessionId, data.scope?.partyEpoch, data.role, data.peerId, data.session,
              data.peerSession, data.proposal, data.digest, data.status, progress ? data.total : text, detail]) : '';
        if (receipt && receipt === lastReceipt) continue;
        lastReceipt = receipt;
        var issue = onlineActivityIssue(ev.type, data);
        var technical = issue && detail && text.indexOf(detail) < 0 && /[a-z]{3}/i.test(detail);
        rows.push({ key: key, time: ts ? new Date(ts).toTimeString().slice(0, 8) : '', text: text,
          detail: technical ? detail : '', issue: issue, previousSession: previousSession, event: ev });
        if (ev.type === 'cancelled' && data.scope === 'session') previousSession = true;
      }
      return rows;
    }

    function onlineStartupWait(boot) {
      var waiting = [];
      if (boot.stage && boot.stage !== 'ready') waiting.push('内核初始化');
      if (boot.onloadPending) waiting.push('游戏加载回调');
      if (boot.extensionLoading) waiting.push('扩展加载');
      if (boot.documentState && boot.documentState !== 'complete') waiting.push('页面加载');
      if (boot.canUseTs === null) waiting.push('游戏的 TypeScript 检查');
      return '联机助手已加载，心跳尚未启动。' + (waiting.length ? '正在等待' + waiting.join('、') + '。' : '');
    }

    // 摘要只使用已筛选的字段，供玩家直接复制。异常记录与导出时的状态分开。
    function onlineDiagnosticSummary(report, statusHint) {
      var k = report.kernel, boot = report.startup, v = report.versions, room = report.room;
      var current, advice;
      if (!k.configured) {
        current = '工坊尚未启用游戏目录。'; advice = '请在工坊设置中选择并保存游戏目录。';
      } else if (k.installed === 'missing') {
        current = '联机内核未安装。'; advice = '请安装内核，在无名杀中启用「联机助手」后重启游戏。';
      } else if (k.installed !== 'ok') {
        current = k.installed === 'stale' ? '游戏目录中的内核与工坊版本不一致。' : '无法确认内核安装状态。';
        advice = '请先核对游戏目录和工坊的内核安装提示。';
      } else if (k.listenerError) {
        current = '本机心跳服务启动失败。'; advice = '请检查本机端口是否可用。';
      } else if (k.restartRequired) {
        current = '内核已安装，运行版本或协议尚未就绪。'; advice = '请完全退出并重启无名杀。';
      } else if (k.heartbeat === 'delayed') {
        current = statusHint;
      } else if (k.heartbeat === 'offline') {
        if (k.portMatch === false || k.credentialMatch === false || ['missing','invalid'].includes(k.binding)) {
          current = '游戏的绑定配置缺失或与当前 DSH 不匹配。'; advice = '请核对游戏目录，再点「绑定到此 DSH」。';
        } else if (boot && boot.timer === false) {
          current = onlineStartupWait(boot);
          advice = '若持续停在这里，请保留游戏窗口并发送完整报告。';
        } else {
          current = (k.portMatch && k.credentialMatch ? '已绑定此 DSH，' : '') + '未收到游戏心跳。';
          advice = '请启动对应目录的无名杀，确认「联机助手」已开启。若已重启仍离线，请同时提供游戏控制台中联机助手的首条报错。';
        }
      } else {
        current = '本机心跳正常' + (room.role ? ' · ' + (room.role === 'host' ? '房主' : '客机') : '');
        if (room.transferBusy) current += ' · 正在补传';
        else if (room.phase || room.lobbyPhase) current += ' · ' + onlinePhaseText(room.lobbyPhase, room);
        advice = statusHint;
      }
      var lines = [current];
      if (advice) lines.push(advice);
      var issue = report.activity.findLast(function (item) { return item.issue; });
      if (issue) {
        var reason = { 'settlement-timeout':'结算确认超时', 'file-permission':'文件访问权限不足', 'heartbeat-lost':'对方心跳中断' }[issue.reason];
        var step = { batch_files:'补传文件', batch_consent:'补传授权', batch_activation:'扩展启用', manifest_check:'包体检',
          'settlement-incomplete':'结算确认', 'plugin-room-return-failed':'返回插件房间', ext_error:'扩展运行', room_closed:'玩家连接' }[issue.type];
        lines.push([issue.previousSession ? '历史异常' : '最近异常', issue.time, issue.peerOrdinal ? '客机 ' + issue.peerOrdinal : '',
          step, reason || (step ? '未完成' : '联机操作未完成')].filter(Boolean).join(' · '));
      }
      lines.push(['工坊 ' + (v.plugin || '版本未知'), '无名杀目录 ' + (v.gameDirectory || '版本未知'),
        boot && boot.gameVersion && boot.gameVersion !== v.gameDirectory && '运行游戏 ' + boot.gameVersion,
        '随包内核 ' + (v.bundledKernel || '版本未知'),
        v.lastHeartbeatKernel && v.lastHeartbeatKernel !== v.bundledKernel && '上次心跳内核 ' + v.lastHeartbeatKernel].filter(Boolean).join(' · '));
      return lines;
    }

    // 导出时仅组装诊断所需的字段。原始事件、用户文本和网络配置不进入报告。
    function onlineDiagnosticReport(status) {
      var b = status.bridge || {}, k = status.kernel || {}, s = b.state || {}, r = s.round || {};
      var d = b.delivery || {}, last = d.last || {}, link = b.cfg && b.cfg.link || {};
      function pick(value, items) { return items.indexOf(value) >= 0 ? value : null; }
      function count(n, max) { return Number.isSafeInteger(n) && n >= 0 && n <= max ? n : null; }
      function version(v) { return typeof v === 'string' && /^\d{1,4}(?:\.\d{1,4}){2,3}$/.test(v) ? v : null; }
      // 诊断只导出已知步骤和结果。忽略界面筛选，按发生顺序排列。
      var steps = ['invite_ready','answer_ready','guest_connected','session_established','entering_room','room_closed','cancelled','error',
        'manifest_check','manifest_diff','batch_consent','batch_files','batch_activation','batch_upgrade','transfer_failed','ext_error',
        'native-seated','native-round-ended','native-terminal-applied','native-settlement-unavailable','settlement-fence','settlement-applied-ack',
        'settlement-incomplete','settlement-complete','plugin-room-return-preparing','plugin-room-ready','plugin-room-return-failed',
        'next-preparing','next-committed','next-native-seated','next-preparation-cancelled','settled-party-recovered','settled-party-recovery-failed'];
      var activity = onlineActivityRows(b, b.events || []).filter(function (row) {
        return steps.includes(row.event.type) || (row.event.type === 'info' && row.issue);
      });
      var portMatch = null;
      try {
        var url = new URL(k.boundApi);
        if (status.bridgePort) portMatch = Number(url.port || (url.protocol === 'https:' ? 443 : 80)) === Number(status.bridgePort);
      } catch (_) {}
      var seats = Array.isArray(s.members) ? s.members.slice(0, 32) : [];
      var boot = b.startup, stages = ['env-ready','native-unavailable','mqtt-loaded','modules-loaded','inits-done','ready'];
      function flag(value) { return typeof value === 'boolean' ? value : null; }
      var report = {
        schema: 'noname-kit/online-diagnostics/1', generatedAt: new Date().toISOString(), summary: null,
        versions: { plugin: version(status.pluginVersion), gameDirectory: version(status.gameVersion),
          bundledKernel: version(status.kernelVersion), lastHeartbeatKernel: version(b.kernelVersion) },
        startup: boot ? { gameVersion: version(boot.gameVersion), kernelVersion: version(boot.kernelVersion),
          role: pick(boot.role, ['ordinary']), stage: pick(boot.stage, stages), timer: flag(boot.timer),
          documentState: pick(boot.documentState, ['loading','interactive','complete']),
          onloadPending: flag(boot.onloadPending), extensionLoading: flag(boot.extensionLoading),
          canUseTs: flag(boot.canUseTs), jitReloaded: flag(boot.jitReloaded),
          ageMs: count(Date.now() - boot.at, 30000) } : null,
        kernel: { installed: pick(k.state, ['ok','missing','unknown','stale']), restartRequired: status.runtimeStatus === 'restart_required',
          configured: !!status.active, binding: pick(k.bridgeConfig, ['ok','missing','invalid']), lastBootStage: pick(b.bootStage, stages),
          heartbeat: pick(b.health, ['healthy','delayed','offline']) || (b.online ? 'healthy' : 'offline'),
          ageMs: count(b.heartbeatAgeMs, 86400000), listenerError: !!status.bridgeError,
          portMatch: portMatch, credentialMatch: typeof k.tokenMatches === 'boolean' ? k.tokenMatches : null },
        activity: activity.reverse().map(function (row) {
          var ev = row.event, data = ev.data || {};
          var entry = { time: row.time, type: ev.type, issue: row.issue, previousSession: row.previousSession };
          var outcome = pick(data.status, ['pending','unverified','verified','closed','preparing','accepting','rejecting','authorized_paused',
            'declined','cancelled','expired','disconnected','failed','starting','waiting_receiver','receiving','sending','committing',
            'activation_pending','committed','committed_activation_required','recovery_required','unknown']);
          if (outcome) entry.status = outcome;
          if (count(data.peerOrdinal, 32)) entry.peerOrdinal = data.peerOrdinal;
          var reason = data.message || ev.message || data.reason;
          if (row.issue && onlineSettlementTimeout(reason)) entry.reason = 'settlement-timeout';
          else if (row.issue && /heartbeat-dead/i.test(reason)) entry.reason = 'heartbeat-lost';
          else if (row.issue && /无权设置扩展目录或文件的权限|EACCES|EPERM/i.test(reason)) entry.reason = 'file-permission';
          return entry;
        }),
        delivery: { supported: d.supported === true, pending: count(d.pending, 32), attempts: count(last.attempts, 5),
          operation: pick(last.action, ['create_room','join_room','join_invite','invite_refresh','accept_answer','restart_room','retry_round','retry_peer','resume_seat','manual_seat','network_settings','network_check','set_mode','cancel','manifest_recheck','batch_request','batch_decision','batch_cancel','batch_reload','batch_retry','set_config']),
          status: pick(last.status, ['queued','sent','received','done','failed','retired','expired','unconfirmed']) },
        room: { role: pick(b.role, ['host','guest']), published: s.roomCodeAvailable === true,
          lobbyPhase: pick(s.phase, Object.keys(ONLINE_PHASE_TEXT)),
          linkType: pick(link.remote, ['host','srflx','prflx','relay']) || pick(link.kind, ['direct','p2p','relay']),
          signal: ['primary','backup'].map(function (key) { return pick(s.signalPaths && s.signalPaths[key], ['checking','online','offline','delayed']); }),
          links: (Array.isArray(s.peerLinks) ? s.peerLinks.slice(0, 64) : []).map(function (row) {
            return { type: pick(row.kind, ['direct','p2p','relay']), rttMs: count(row.rtt, 30000),
              variationMs: count(row.variation, 30000), timeouts: count(row.timeouts, 6),
              state: pick(row.state, ['connected','interrupted','congested','recovering','checking','closed','slow','unstable']) };
          }),
          transferBusy: s.transferBusy === true,
          lastFault: pick(s.lastLinkFault && s.lastLinkFault.kind, ['signal','p2p','engine']),
          phase: pick(r.phase, ['loading','waiting','seating','playing','awaiting-bind','preparing','settling','settled','returning','plugin-room','failed']),
          seats: seats.map(function (m) {
            return { slot: count(m && m.slot, 32), slow: !!(m && m.slow),
              phase: pick(m && m.phase, ['accepted','binding','awaiting-bind-ready','seating','confirming','activating','entered','paused','releasing']) };
          }) }
      };
      report.summary = onlineDiagnosticSummary(report, onlineStatusHint(b));
      return report;
    }

    function onlineStatusHint(bridge) {
      if (bridge.health === 'delayed') return bridge.startup?.timer === false ? onlineStartupWait(bridge.startup)
        : '本机心跳延迟，正在等待游戏响应。房间状态暂时保留，请勿重复绑定或建房。';
      if (!bridge.online) return '';
      var last = bridge.delivery && bridge.delivery.last, s = bridge.state || {}, fault = s.lastLinkFault;
      if (last && Date.now() - last.at < 15000) {
        if (last.status === 'unconfirmed') return '未收到完整回执，请先核对房间和游戏窗口，再决定是否重试。';
        if (last.status === 'expired' || last.status === 'retired') return '操作已过期或连接已切换，已停止补发。请核对当前房间。';
        if (last.status === 'sent' || last.status === 'queued') return '等待游戏内核接收操作…';
        if (last.status === 'received') return '游戏内核已接收，等待处理结果…';
      }
      if (!fault || Date.now() - fault.at > 60000) return '';
      if (fault.kind === 'signal') return '最近一次异常出在房号信令。请检查信令服务或改用邀请码，已建立的游戏连接可继续使用。';
      if (fault.kind === 'p2p') return '最近一次异常出在玩家间的游戏连接。请检查双方网络和房间成员状态。';
      if (fault.kind === 'engine') return '最近一次异常来自游戏窗口，请查看联机日志。';
      return '';
    }

    function onlineKernelOfflineHint(kernel, pageLocation, bridgePort, bridgeError, startup) {
      if (!kernel || kernel.state === 'missing') return '内核尚未安装。先点「安装内核」，再到无名杀中启用「联机助手」。';
      if (bridgeError) return '内核离线：' + bridgeError + '。请检查本机端口是否可用，稍后自动重试。';
      var port = bridgePort ? String(bridgePort) : '';
      // 旧版服务把心跳挂在网页端口上。桌面版的 dsh-app 页面没有 HTTP 端口。
      if (bridgePort === undefined && pageLocation && /^https?:$/.test(pageLocation.protocol)) {
        port = pageLocation.port || (pageLocation.protocol === 'https:' ? '443' : '80');
      }
      var boundPort = null;
      try {
        var bound = new URL(kernel && kernel.boundApi);
        boundPort = bound.port || (bound.protocol === 'https:' ? '443' : '80');
      } catch (_) {}
      if (boundPort && port && boundPort !== port) {
        return '内核离线：游戏配置的端口为 ' + boundPort + '，当前 DSH 的心跳端口为 ' + port + '。点「绑定到此 DSH」更新连接。';
      }
      if (kernel && kernel.tokenMatches === false) {
        return '内核离线：连接凭据与当前 DSH 不一致。点「绑定到此 DSH」更新本机绑定。';
      }
      if (kernel && (kernel.bridgeConfig === 'missing' || kernel.bridgeConfig === 'invalid' || !boundPort)) {
        return '内核离线：桥配置缺失或无法读取。点「绑定到此 DSH」重新保存本机绑定。';
      }
      var matched = port && boundPort === port && kernel.tokenMatches === true;
      if (matched && startup && startup.timer === false) return onlineStartupWait(startup);
      return '内核离线：' + (matched ? '已绑定到此 DSH（端口 ' + port + '），无需重复绑定。' : '') +
        '未收到游戏心跳。请启动工坊设置中对应的无名杀。若无名杀已打开，请确认「扩展」菜单中的「联机助手」已启用；列表中没有它时，开启「设置→通用→自动导入扩展」并完全重启无名杀。';
    }
    function OnlinePanel() {
      var onlineScope = React.useId();
      var roomOpenerRef = React.useRef(null);
      var statusState = React.useState(null);
      var status = statusState[0], setStatus = statusState[1];
      var locked = !!status?.phoneEngine;
      var modeState = React.useState('identity');
      var roomMode = modeState[0], setRoomMode = modeState[1];
      var roomPopState = React.useState(false);
      var roomPopupOpen = roomPopState[0], setRoomPopupOpen = roomPopState[1];
      var offerIn = React.useState('');
      var offerText = offerIn[0], setOfferText = offerIn[1];
      var roomIn = React.useState('');
      var roomText = roomIn[0], setRoomText = roomIn[1];
      var invFb = React.useState(false);
      var showInviteFallback = invFb[0], setShowInviteFallback = invFb[1];
      var noteState = React.useState('');
      var note = noteState[0], setNote = noteState[1];
      /* 未编辑的字段跟随工坊记录。空字符串是用户主动清空，不能回填成上一次的值。 */
      var idNameState = React.useState(null);
      var idAvatarState = React.useState(null);
      var idSaving = React.useRef(false);
      var avFilterState = React.useState('');
      var avFilter = avFilterState[0], setAvFilter = avFilterState[1];
      var idSaveState = React.useState(null);
      var idSave = idSaveState[0], setIdSave = idSaveState[1];
      /* 房间模式变化时才回填，防止轮询覆盖手选。 */
      var rmSyncState = React.useState(null);
      var rmSyncKey = rmSyncState[0], setRmSyncKey = rmSyncState[1];
      var sigUrlState = React.useState('');
      var sigUrl = sigUrlState[0], setSigUrl = sigUrlState[1];
      var sigDraftDirty = React.useRef(false);
      var sigCfgState = React.useState(null);
      var sigCfgKey = sigCfgState[0], setSigCfgKey = sigCfgState[1];
      var sigSavedState = React.useState('');
      var sigSavedUrl = sigSavedState[0], setSigSavedUrl = sigSavedState[1];
      var sigSaveState = React.useState(null);
      var sigSave = sigSaveState[0], setSigSave = sigSaveState[1];
      var sigSaveRef = React.useRef(null);
      var sigSaveSequence = React.useRef(0);
      var sigSaveNonce = React.useRef(null);
      if (!sigSaveNonce.current) sigSaveNonce.current = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      var transferLimitState = React.useState(null);
      var transferLimitDraft = transferLimitState[0], setTransferLimitDraft = transferLimitState[1];
      var transferLimitCfgState = React.useState(null);
      var transferLimitCfg = transferLimitCfgState[0], setTransferLimitCfg = transferLimitCfgState[1];
      /* 保留本次会话最近的房号，补足未携带房号的状态快照；大厅关闭或会话回到 idle 时清除。 */
      var lastCodeState = React.useState(null);
      var lastRoomCode = lastCodeState[0], setLastRoomCode = lastCodeState[1];
      /* 按邀请码行记录弹出与关闭状态：同一张码关闭后不再自动弹出，新码可重新提示。 */
      var invPopState = React.useState({ popped: null, dismissed: null });
      var invPop = invPopState[0], setInvPop = invPopState[1];
      /* 每行的「回执码」输入:各记各的,粘错不会串行;openAns=展开了粘贴框的那行 */
      var ansTextsState = React.useState({});
      var ansTexts = ansTextsState[0], setAnsTexts = ansTextsState[1];
      var openAnsState = React.useState(null);
      var openAns = openAnsState[0], setOpenAns = openAnsState[1];
      var ansPopState = React.useState('');
      var answerPopupDismissed = ansPopState[0], setAnswerPopupDismissed = ansPopState[1];
      /* 仪表盘折叠块:配置/帮助类默认收起,点标题展开 */
      var foldsState = React.useState({ identity: false, signaling: false, network: false, help: false });
      var netDraftState = React.useState({});
      var checkDraftState = React.useState({});
      var batchUiState = React.useState({});
      var batchUi = batchUiState[0], setBatchUi = batchUiState[1];
      var folds = foldsState[0], setFolds = foldsState[1];
      /* 头像列表:插件直接扫游戏目录(自带包+扩展包),开不开游戏都有;
       * null=加载中,字符串=失败原因 */
      var avListState = React.useState(null);
      var avatarList = avListState[0], setAvatarList = avListState[1];
      var loadAvatars = !!status && !locked;
      React.useEffect(function () {
        if (!loadAvatars) return;
        var alive = true;
        fetch('/noname-kit-api/online/avatars').then(function (r) {
          return r.json().then(function (d) { return { code: r.status, d: d } });
        }).then(function (res) {
          if (!alive) return;
          if (res.d && res.d.ok) setAvatarList(res.d.avatars || []);
          else if (res.code === 404) setAvatarList('这个 dsh 实例还在跑旧版代码(没有本接口)——重启 dsh 后刷新本页即可');
          else setAvatarList((res.d && res.d.error) || '扫描失败');
        }, function () { if (alive) setAvatarList('插件服务不可达'); });
        return function () { alive = false; };
      }, [loadAvatars]);
      var bindBusyRef = React.useRef(false);
      var statusRequests = React.useRef({ issued: 0, applied: 0 });
      function refreshOnlineStatus(alive, savedNote) {
        var requests = statusRequests.current;
        var id = ++requests.issued;
        // 绑定前发出的慢请求不能覆盖新地址或恢复旧的离线提示。
        if (savedNote) requests.applied = id;
        return fetch('/noname-kit-api/online/status', { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (d) {
          if (!alive() || id < requests.applied) return;
          requests.applied = id;
          setStatus(d);
        }, function () {
          if (!alive() || id < requests.applied) return;
          requests.applied = id;
          if (savedNote) setNote(savedNote + ' 当前状态刷新失败，稍后会自动重试。');
          else setStatus({ fetchFailed: true });
        });
      }
      React.useEffect(function () {
        if (locked) return;
        var alive = true;
        var tick = function () {
          if (!bindBusyRef.current) refreshOnlineStatus(function () { return alive; });
        };
        tick();
        var timer = setInterval(tick, 1500);
        return function () { alive = false; clearInterval(timer); };
      }, [locked]);
      React.useEffect(function () {
        var cfg = status && status.bridge && status.bridge.cfg;
        if (!cfg) return;
        var saved = typeof cfg.mqttUrl === 'string' ? cfg.mqttUrl : '';
        if (saved === sigCfgKey) return;
        setSigCfgKey(saved);
        setSigSavedUrl(saved);
        if (!sigDraftDirty.current) setSigUrl(saved);
      });
      React.useEffect(function () {
        var pending = sigSaveRef.current;
        if (!pending) return;
        var events = status && status.bridge && status.bridge.events;
        if (!Array.isArray(events)) events = [];
        for (var i = events.length - 1; i >= 0; i--) {
          var ev = events[i], data = ev && ev.data;
          if (!data || data.requestId !== pending.requestId || data.key !== 'mqttUrl') continue;
          if (ev.type === 'config_applied' && typeof data.value === 'string') {
            sigSaveRef.current = null;
            setSigSavedUrl(data.value);
            if (sigUrl === pending.draft) { sigDraftDirty.current = false; setSigUrl(pending.value); }
            var message = sigUrl !== pending.draft ? '✅ 本次提交的信令地址已保存；当前输入有未保存修改，现有连接保持。' : pending.value ? '✅ 信令地址已保存；下次建房使用，现有连接保持。' : '✅ 已恢复默认信令地址；下次建房使用，现有连接保持。';
            setSigSave({ phase: 'saved', message: message });
            setNote(message);
            return;
          }
          if (ev.type === 'error' && data.cmd === 'set_config') {
            sigSaveRef.current = null;
            var failed = '❌ 信令地址保存失败：' + onlineReason(data.message, '内核未完成保存');
            setSigSave({ phase: 'failed', message: failed });
            setNote(failed);
            return;
          }
        }
        if (pending.waiting && Date.now() - pending.at >= 20000) {
          pending.waiting = false;
          var timeout = '尚未收到本次保存确认，请检查内核状态后重试；已输入地址保留。';
          setSigSave({ phase: 'unconfirmed', message: timeout });
          setNote(timeout);
        }
      });
      React.useEffect(function () {
        var cfg = status && status.bridge && status.bridge.cfg;
        if (!cfg || !Number.isSafeInteger(cfg.transferLimitMB)) return;
        var value = String(cfg.transferLimitMB);
        if (value !== transferLimitCfg) {
          setTransferLimitCfg(value);
          if (transferLimitDraft === null || transferLimitDraft === transferLimitCfg) setTransferLimitDraft(value);
        }
      });
      /* 从内核同步房间模式；仅在变化时更新，避免刷新后显示旧模式或覆盖尚未回显的选择。 */
      React.useEffect(function () {
        var ev0 = onlinePickEvent((status && status.bridge && status.bridge.events) || [], 'room_members');
        var m = ev0 && ev0.data && (ev0.data.nextMode || ev0.data.mode);
        if (!m || m === rmSyncKey) return;
        /* 白名单兜底:旧内核可能送来被联机单挑局污染的模式(引擎会把它原生
         * 改写成 "normal",创建房间恒被拒)——不认识的模式一律不灌进单选框 */
        if (!ONLINE_MODES.some(function (x) { return x.id === m; })) return;
        setRmSyncKey(m);
        setRoomMode(m);
      });
      // 游戏重新启动后编号会重用，按本次邀请的创建时刻和行号匹配。
      var codeCache = React.useRef({});
      var autoPopState = React.useState(null);
      var autoPopped = autoPopState[0], setAutoPopped = autoPopState[1];
      React.useEffect(function () {
        if (!status || !status.bridge) return;
        var pending = inviteRows().filter(function (row) { return row.status === 'pending' && row.code; });
        var codes = {};
        pending.forEach(function (row) { if (row.at) codes[row.key] = row.code; });
        codeCache.current = codes;
        var newest = pending.pop();
        if (!newest || typeof newest.id !== 'number') return;
        var at = newest.at || 0;
        if (autoPopped && (at < autoPopped.at || at === autoPopped.at && newest.id <= autoPopped.id)) return;
        setAutoPopped({ at: at, id: newest.id });
        setInvPop({ popped: newest.id, dismissed: null });
      });
      var sendCmd = function (action, args, quiet) {
        return fetch('/noname-kit-api/online/command', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: action, args: args || {} })
        }).then(function (r) { return r.json() }).then(function (d) {
          if (!d.ok && !quiet) setNote('❌ ' + (d.error || '命令发送失败'));
          return d;
        }, function () { if (!quiet) setNote('❌ 插件服务不可达'); return { ok: false, error: '插件服务不可达' }; });
      };
      var diagState = React.useState('');
      var issuesOnly = React.useState(false);
      function exportDiagnostics() {
        var data = onlineDiagnosticReport(status);
        var report = JSON.stringify(data, null, 2);
        diagState[1]({ time: new Date(data.generatedAt).toTimeString().slice(0, 8), summary: data.summary.join('\n'), json: report });
        try {
          var target = document.createElement('a');
          var local = URL.createObjectURL(new Blob([report], { type: 'application/json' }));
          target.href = local;
          target.download = 'noname-kit-online-' + Date.now() + '.json';
          try { target.click(); } finally { setTimeout(function () { URL.revokeObjectURL(local); }, 30000); }
        } catch (_) { /* 桌面端可能禁用下载，下方仍可复制。 */ }
      }
      var returnedRoomState = React.useState(null);
      var returnedRoomSeen = returnedRoomState[0], setReturnedRoomSeen = returnedRoomState[1];
      React.useEffect(function () {
        var state = status && status.bridge && status.bridge.state;
        if (state && state.phase === 'idle' && !status.bridge.role && state.lobbyOpen !== true) {
          setRoomPopupOpen(false);
          if (note.indexOf('正在退出') === 0) setNote('当前联机会话已结束，可重新选择主客身份。');
          return;
        }
        var room = state && state.continuation && state.continuation.room;
        if (room && room.complete && room.returnId && room.returnId !== returnedRoomSeen) {
          setReturnedRoomSeen(room.returnId);
          setRoomPopupOpen(true);
        }
      });
      var installBusyState = React.useState(false);
      var installBusy = installBusyState[0], setInstallBusy = installBusyState[1];
      var installKernel = function () {
        if (installBusy || bindBusyRef.current) return;   /* 安装与绑定操作互斥，避免重复写入。 */
        setInstallBusy(true);
        setNote('正在安装内核…');
        fetch('/noname-kit-api/online/kernel/install', { method: 'POST' })
          .then(function (r) { return r.json() })
          .then(function (d) {
            if (d.ok) setNote('✅ 已安装:重启游戏 → 扩展菜单给「联机助手」点「启」→ 重载。列表里没有它?先开 设置→通用→自动导入扩展 再重启。');
            else setNote('❌ 安装失败: ' + (d.error || '未知错误') + (d.backup ? '(旧内核已备份在 ' + d.backup + ')' : ''));
          }, function () { setNote('❌ 插件服务不可达'); })
          .then(function () { setInstallBusy(false); });
      };
      function bindKernelBridge() {
        if (installBusy || bindBusyRef.current || !status || !status.active || !status.kernel || ['missing', 'unknown'].indexOf(status.kernel.state) >= 0 || status.batchRecovery && status.batchRecovery.status !== 'none') return;
        bindBusyRef.current = true;
        setInstallBusy(true);
        setNote('正在绑定到此 DSH…');
        return fetch('/noname-kit-api/online/bridge/bind', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
          .then(function (r) {
            return r.json().then(function (d) {
              if (!r.ok || !d || d.ok !== true) throw new Error(d && d.error || 'HTTP ' + r.status);
              return d;
            });
          })
          .then(function (result) {
            var savedNote = result.bridgeBinding && result.bridgeBinding.changed === false
              ? '当前已绑定到此 DSH，无需重复绑定。' : '绑定已保存。';
            setNote(savedNote);
            return refreshOnlineStatus(function () { return true; }, savedNote);
          }, function (err) { setNote('❌ 绑定失败：' + (err && err.message || '插件服务不可达')); })
          .then(function () { bindBusyRef.current = false; setInstallBusy(false); });
      }
      var recoverBatch = function () {
        if (installBusy || bindBusyRef.current) return;
        setInstallBusy(true);setNote('正在恢复完整补传批次…');
        fetch('/noname-kit-api/online/batch/recover', {method:'POST'})
          .then(function(r) {return r.json()})
          .then(function(d) {
            setNote(d.status==='committed' ? '完整新版文件已恢复；启用状态需检查。请核对本批全部扩展并启用，在没有进行中对局时重启游戏：'+((d.batch && d.batch.extensions)||[]).map(function(e){return e.name}).join('、') : d.status==='rolled_back' ? '✅ 已恢复整批旧文件。' : d.status==='none' ? '当前没有待恢复批次。' : '❌ 恢复尚未完成：'+(d.error || '批次仍在使用中，请等待或完全退出原游戏进程后重试。'));
          }, function() {setNote('❌ 插件服务不可达');})
          .then(function() {setInstallBusy(false);});
      };
      var copyText = function (text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { setNote('✅ 已复制,去粘贴发送吧'); }, function () { setNote('❌ 复制失败,请手动全选复制'); });
        } else {
          setNote('❌ 浏览器不支持自动复制,请手动全选复制');
        }
      };
      if (!status) return e('div', 'nnk-hint', '正在获取联机状态…');
      if (locked) return h('section', { className: 'nnk-card nnk-online-status', role: 'status' },
        e('div', 'nnk-online-title', h('b', null, '🔒 手机本地联机已锁定')),
        e('div', 'nnk-hint', status.reason));
      if (status.fetchFailed) return e('div', 'nnk-err', '❌ 联机状态获取失败(插件服务不可达)——确认 dsh 正在运行,恢复后本页几秒内自动重试。');
      /* 同时保护派生数据计算与页面渲染，将异常交给可见错误提示；try 内的 var 保持组件作用域可见。 */
      try {
      var kernel = status.kernel;
      var bridge = status.bridge || {};
      var savedName = status.savedIdentity?.name ?? bridge.cfg?.onlineName ?? '';
      var savedAvatar = status.savedIdentity?.avatar ?? bridge.cfg?.onlineAvatar ?? '';
      var idName = idNameState[0] ?? savedName, idAvatar = idAvatarState[0] ?? savedAvatar;
      var identityEdited = idName !== savedName || idAvatar !== savedAvatar;
      var evs = Array.isArray(bridge.events) ? bridge.events : [];
      var phase = (bridge.state && bridge.state.phase) || 'idle';
      var onlineRound = bridge.state && bridge.state.round;
      var onlineNext = bridge.state && bridge.state.continuation && bridge.state.continuation.next;
      var onlineRoom = bridge.state && bridge.state.continuation && bridge.state.continuation.room;
      var phaseText = onlinePhaseText(phase, onlineRound);
      var bridgeLimited = Boolean(bridge.online && bridge.state && bridge.state.bridgeLimited);
      var bridgeOnline = Boolean(bridge.online && !bridgeLimited);
      var hostFlow = bridge.role !== 'guest' && HOST_PHASES.indexOf(phase) >= 0;
      var guestFlow = bridge.role !== 'host' && (GUEST_PHASES.indexOf(phase) >= 0 || bridge.role === 'guest' && HOST_PHASES.indexOf(phase) >= 0);
      /* 优先使用内核上报的房间角色；缺少 role 时根据已计算的 hostFlow 与 guestFlow 推断。 */
      var isRoomHost = bridge.role === 'host' || !bridge.role && hostFlow;
      var kernelBad = !kernel || kernel.state === 'unknown';
      var kernelRepair = !!(kernel && (kernel.error || kernel.recoveryPending));
      /* 回执码仅在客人侧的有效连接状态展示，防止继续使用已失效的事件内容。 */
      var answerEv = (phase === 'joining' || phase === 'answer_ready' || phase === 'entering') ? onlinePickEvent(evs, 'answer_ready') : null;
      if (answerEv && bridge.state && Object.prototype.hasOwnProperty.call(bridge.state, 'answerId') &&
          (!bridge.state.answerId || !answerEv.data || answerEv.data.answerId !== bridge.state.answerId)) answerEv = null;
      /* 公开房号与大厅是否开放分别判断；私有大厅不得展示或复用内部房号。 */
      var roomClosed = Boolean(bridge.state && (bridge.state.lobbyOpen === false || bridge.state.lobbyOpen !== true && !Object.prototype.hasOwnProperty.call(bridge.state, 'roomCodeAvailable') && Object.prototype.hasOwnProperty.call(bridge.state, 'roomCode') && bridge.state.roomCode === null));
      var roomCodeAvailable = !bridge.state || bridge.state.roomCodeAvailable !== false;
      var lobbyOpen = Boolean(bridge.state && bridge.state.lobbyOpen === true);
      var roomCode = phase === 'idle' || roomClosed || !roomCodeAvailable ? null : (bridge.state && (bridge.state.roomCode || bridge.state.code)) || null;
      if (phase === 'idle' || roomClosed || !roomCodeAvailable) {
        if (lastRoomCode) setLastRoomCode(null);
      } else if (roomCode) {
        if (lastRoomCode !== roomCode) setLastRoomCode(roomCode);
      } else if (lastRoomCode) {
        roomCode = lastRoomCode;                 /* 旧内核短暂省略房号时保留本次公开房号 */
      }
      var roomAvailable = lobbyOpen || phase !== 'idle' && Boolean(roomCode || onlineRoom && onlineRoom.complete);
      var roomBusy = ['host_booting','guest_booting','connecting','joining','waiting_host','entering','preparing','loading','seating','playing','settling','settled','returning'].indexOf(phase) >= 0 || onlineRound && ['preparing','loading','seating','playing','settling','settled','returning'].indexOf(onlineRound.phase) >= 0;
      var roomCreateDisabled = Boolean(!bridgeOnline || hostFlow || guestFlow || roomAvailable || roomBusy);
      return renderOnlinePanel();
      } catch (renderErr) {
        /* 将渲染异常显示在页面中，并将堆栈写入控制台，便于定位问题。 */
        console.error('[联机助手] 联机页渲染出错:', renderErr);
        return e('div', 'nnk-err', '❌ 联机页渲染出错: ' + ((renderErr && renderErr.message) || renderErr) + ' —— 请截图本行文字与当时的操作发给开发者');
      }

      /* 新邀请码或回执码生成时自动弹窗；关闭后不重复提示，进入连接状态后自动收起，卡片操作继续可用。 */
      /* ICE 候选受 NAT 映射时限影响；码龄超过 3 分钟时提醒客人请房主重新生成邀请码。 */
      function codeAgeText(ts) {
        if (!ts) return '';
        var sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
        if (sec < 60) return '刚生成,趁热用';
        var min = Math.floor(sec / 60);
        var text = '此码已生成 ' + min + ' 分钟';
        return sec >= 180
          ? '⚠️ ' + text + '——候选地址可能已过期，连接容易失败。请房主作废这张、重新生成一张,新码马上发马上用'
          : text + '——放太久会失效,建议 3 分钟内用完';
      }
      function renderCodeModal(opts) {
        return h(ModalFrame, { title: opts.title, onClose: opts.onClose },
          e('div', 'nnk-modal-title', opts.title),
          h('div', { className: 'nnk-modal-body' }, opts.body),
          h('div', { className: 'nnk-modal-actions' },
            h('button', { className: 'nnk-copy', onClick: opts.onClose }, '收起(下方卡片里仍可操作)')));
      }
      /* 按行展示邀请码弹窗，生成时自动弹出一次，也可从对应行重新打开；回执码归属当前行。 */
      function renderInviteModal(row) {
        return renderCodeModal({
          title: '📨 邀请码 #' + row.id + ' 已生成——发给朋友',
          onClose: function () { setInvPop({ popped: row.id, dismissed: row.id }) },
          body: h('div', {},
            e('div', 'nnk-hint', '1. 点「复制」把整段邀请码发给朋友;2. 朋友在「我要加入 → 📨 收到邀请码?从这里加入」粘贴,把生成的「回执码」发回给你;3. 回执码贴到下面(或列表里第 #' + row.id + ' 行),点「连接」。他进的是同一个房间,一样在大厅等载入。'),
            row.status === 'pending' && Date.now() - (row.at || 0) >= 180000
              ? h('div', { className: 'nnk-hint', style: { color: 'var(--dsw-alias-state-warning-primary, #b8860b)' } }, '⚠️ 这张码已生成 ' + Math.floor((Date.now() - row.at) / 60000) + ' 分钟——里面的候选地址可能已过期，连接容易失败。作废它再生成一张新码,新码马上发马上用')
              : null,
            e('div', 'nnk-label', '邀请码(整段复制)'),
            h('textarea', { className: 'nnk-textarea nnk-code', readOnly: true, value: row.code }),
            h('button', { className: 'nnk-copy', onClick: function () { copyText(row.code) } }, '📋 复制邀请码'),
            e('div', 'nnk-label', '朋友回发的「回执码」粘贴到这里(第 #' + row.id + ' 张码)'),
            h('textarea', { className: 'nnk-textarea nnk-code', value: ansTexts[row.key] || '', onChange: function (ev2) { setAnsText(row.key, ev2.target.value) }, placeholder: '粘贴这位朋友的回执码…' }),
            h('button', { className: 'nnk-copy', onClick: function () { sendCmd('accept_answer', { id: row.id, code: ansTexts[row.key] || '' }) } }, '🔗 连接'))
        });
      }
      function renderAnswerModal(ev) {
        var code = (ev.data && ev.data.code) || '';
        return renderCodeModal({
          title: '📨 回执码已生成——发回给房主',
          onClose: function () { setAnswerPopupDismissed(code) },
          body: h('div', {},
            e('div', 'nnk-hint', '把回执码整段发给房主，房主粘贴后点「连接」，连接成功后自动进房。可在联机日志查看进度。'),
            codeAgeText(ev.ts) ? h('div', { className: 'nnk-hint', style: { color: 'var(--dsw-alias-state-warning-primary, #b8860b)' } }, codeAgeText(ev.ts)) : null,
            e('div', 'nnk-label', '回执码(整段复制)'),
            h('textarea', { className: 'nnk-textarea nnk-code', readOnly: true, value: code }),
            h('button', { className: 'nnk-copy', onClick: function () { copyText(code) } }, '📋 复制回执码'))
        });
      }

      /* 折叠卡:content 传函数(懒渲染)——折叠状态下不构建内部虚拟节点,
       * 人物标识卡两千个下拉项不能每 1.5 秒白建一遍 */
      function renderFoldCard(key, title, contentFn, full) {
        var next = Object.assign({}, folds);
        next[key] = !folds[key];
        return h('div', { className: 'nnk-card' + (full ? ' nnk-dash-full' : '') },
          h('div', { className: 'nnk-fold-head', role: 'button', tabIndex: 0, 'aria-expanded': !!folds[key], onKeyDown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.currentTarget.click() } }, onClick: function () { setFolds(next) } },
            h('b', { className: 'nnk-ui-text' }, (folds[key] ? '▾ ' : '▸ ') + title)),
          folds[key] ? contentFn() : null);
      }

      function saveSignalingAddress(value) {
        if (sigSaveRef.current && sigSaveRef.current.waiting) return;
        var draft = typeof value === 'string' ? value : sigUrl;
        var saved = draft.trim();
        if (saved && !/^wss?:\/\//i.test(saved)) {
          var invalid = '❌ 地址必须以 ws:// 或 wss:// 开头';
          setSigSave({ phase: 'failed', message: invalid }); setNote(invalid); return;
        }
        var requestId = 'signal-' + sigSaveNonce.current + '-' + (++sigSaveSequence.current);
        var pending = { requestId: requestId, draft: draft, value: saved, at: Date.now(), waiting: true };
        sigSaveRef.current = pending;
        setSigSave({ phase: 'pending', message: '正在发送保存请求…' });
        sendCmd('set_config', { key: 'mqttUrl', value: saved, requestId: requestId }, true).then(function (result) {
          if (sigSaveRef.current !== pending || !pending.waiting) return;
          if (!result || result.ok !== true) {
            sigSaveRef.current = null;
            var failed = '❌ 信令地址保存失败：' + (result && result.error || '命令未能入队');
            setSigSave({ phase: 'failed', message: failed }); setNote(failed); return;
          }
          setSigSave({ phase: 'pending', message: bridgeOnline ? '正在保存信令地址，等待内核确认…' : '已入队，等待内核上线确认；尚未确认保存。' });
        });
      }
      function renderSignalingCard() {
        var effective = sigSavedUrl;
        var saving = sigSave && sigSave.phase === 'pending';
        return h('div', {},
          e('div', 'nnk-hint', '使用房号时双方须有共同的信令服务器(都不填=用默认)。保存后供下次建房使用，不切换现有连接；邀请码建房不依赖它。'),
          h('div', { style: { marginTop: '8px' } },
            e('div', 'nnk-label', '信令地址(留空用默认)'),
            h('input', { className: 'nnk-input', value: sigUrl, placeholder: '默认 wss://broker.emqx.io:8084/mqtt', onChange: function (ev) { sigDraftDirty.current = true; setSigUrl(ev.target.value) } })),
          effective ? e('div', 'nnk-hint', '当前配置地址:' + effective) : null,
          sigSave ? e('div', sigSave.phase === 'failed' || sigSave.phase === 'unconfirmed' ? 'nnk-err' : 'nnk-hint', sigSave.message) : null,
          h('div', { className: 'nnk-row', style: { marginTop: '8px' } },
            h('button', { className: 'nnk-copy', disabled: !!saving, onClick: function () { saveSignalingAddress(); } }, saving ? '正在保存…' : '💾 保存信令地址'),
            (sigUrl.trim() || effective) ? h('button', { className: 'nnk-copy', disabled: !!saving, onClick: function () { sigDraftDirty.current = true; setSigUrl(''); saveSignalingAddress(''); } }, '↩️ 恢复默认') : null));
      }

      function renderNetworkCheck() {
        var cfg = bridge.cfg || {}, check = cfg.networkCheck;
        if (!bridgeOnline || !check) return e('div', 'nnk-hint', '请先更新联机内核，启动无名杀并启用联机助手。');
        if (bridge.health === 'delayed') return e('div', 'nnk-hint', '本机心跳延迟，请等内核恢复后再查看检测结果。');
        var draft = checkDraftState[0], setDraft = checkDraftState[1], group = check.group;
        var local = check.local, busy = !!draft.pending;
        var name = draft.name == null ? (status.savedIdentity && status.savedIdentity.name || cfg.onlineName || '玩家') : draft.name;
        function change(key, value) {
          setDraft(function (prev) { var next = Object.assign({}, prev, {error: ''}); next[key] = value; return next; });
        }
        function submit(kind) {
          var args = {kind: kind};
          if (kind === 'join' || kind === 'create') args.name = name.trim();
          if (kind === 'join') args.code = (draft.code || '').trim();
          change('pending', true);
          sendCmd('network_check', args, true).then(function (result) {
            setDraft(function (prev) {
              var next = Object.assign({}, prev, {pending: false, error: result.ok ? '' : result.error || '发送失败'});
              if (result.ok && kind !== 'local') next.code = '';
              return next;
            });
          });
        }
        function button(title, kind, blocked) {
          return h('button', {className: 'nnk-copy', disabled: busy || !!blocked, onClick: function () { submit(kind); }}, title);
        }
        function playerName(p) {
          var same = group.players.filter(function (row) { return row.name === p.name; }).length > 1;
          return p.name + (same ? ' · ' + p.id.slice(-4) : '') + (p.me ? '（我）' : '');
        }
        function showGroup() {
          var best = group.players.find(function (p) { return p.id === group.recommend; });
          var hint = {connecting: '正在连接测速组…', alone: '等朋友加入测速组', pending: '正在逐对测速，等所有人加入后再看推荐。',
            either: '两人之间可以直连，任一人都可以建房。', unreachable: '暂时没有能连齐所有人的房主。可换网络后重测，或在高级网络设置里自配 TURN。',
            delayed: '信令更新延迟，暂不推荐房主。', lost: '有成员离开或失联，请重新组队测速。'};
          return h('div', {},
            group.leader ? h('div', {className: 'nnk-row'},
              h('input', {className: 'nnk-input nnk-code', 'aria-label': '本组测速码', value: group.code, readOnly: true, onFocus: function (ev) { ev.target.select(); }}),
              h('button', {className: 'nnk-copy', onClick: function () { copyText(group.code); }}, '复制测速码')) : null,
            e('div', 'nnk-hint', group.players.length + ' / 8 人 · 剩余 ' + group.remaining + ' 秒'),
            best ? e('div', 'nnk-ok', '建议由 ' + playerName(best) + ' 建房，能连齐当前成员，最慢一路往返 ' + best.worst + ' ms。')
              : e('div', 'nnk-hint', hint[group.reason] || '测试中'),
            group.players.map(function (p) {
              var parts = ['已连通 ' + p.connected + '/' + (group.players.length - 1)];
              if (p.waiting) parts.push(p.waiting + ' 路待确认');
              if (p.failed) parts.push(p.failed + ' 路未连通');
              if (p.worst != null) parts.push('最慢 ' + p.worst + ' ms');
              if (!p.me && p.link) {
                var l = p.link, path = l.route === 'ipv6' ? 'IPv6 直连' : l.route === 'adapter' ? '虚拟网卡' : '直连';
                parts.push(l.ms === null ? '与你未连通' : '与你 · ' + path + ' ' + l.ms + ' ms');
                if (l.v6 === 'ok' && l.route !== 'ipv6') parts.push('IPv6 也已实测连通');
                if (l.v6 === 'unconfirmed') parts.push('IPv6 未确认');
              }
              return h('div', {key: p.id, className: 'nnk-break', style: {marginTop: '8px'}},
                h('b', {}, playerName(p)), e('div', 'nnk-hint', parts.join(' · ')));
            }),
            e('div', 'nnk-hint', '核对人数后，由推荐玩家正常建房。测速码不能加入游戏，建房或入房会自动结束检测。'));
        }
        return h('div', {},
          e('div', 'nnk-hint', '可选。只测直连，不使用 TURN。使用虚拟组网时，底层线路由组网软件决定。'),
          local ? h('div', {className: 'nnk-break'},
            e('div', 'nnk-label', '本机检测 · ' + new Date(local.at).toLocaleTimeString()),
            e('div', 'nnk-hint', (local.udp ? 'UDP 已收到 STUN 回应' : 'UDP 未确认') + ' · ' +
              (local.v6 ? '检测到公网 IPv6 地址' : '未检测到公网 IPv6 地址') + ' · 虚拟网卡候选 ' + local.adapters + ' 个'),
            e('div', 'nnk-hint', local.mapping === 'stable' ? '两处看到的外网映射一致，能否直连以组队实测为准。' :
              local.mapping === 'changed' ? '两处看到的外网映射不同，直连可能较难。建议组队测速后再选房主。' :
              '映射未确认。缺少两个不同服务器的有效回应，仍可尝试组队测速。')) : null,
          check.active === 'local' ? e('div', 'nnk-hint', '正在检测本机网络…') : null,
          group ? showGroup() : null,
          check.active ? button(group ? '结束测速' : '取消检测', 'stop') : h('div', {},
            button('检测本机', 'local'),
            e('div', 'nnk-label', '组队测速与房主推荐'),
            e('div', 'nnk-hint', '仅把测速码发给信任的朋友。成员会通过加密信令交换昵称、连接候选地址和测速结果。最多 8 人，3 分钟后结束。'),
            h('div', {className: 'nnk-row'},
              h('input', {className: 'nnk-input', 'aria-label': '测速昵称', maxLength: 24, placeholder: '测速昵称', value: name,
                onChange: function (ev) { change('name', ev.target.value); }}),
              button('创建测速组', 'create', !name.trim())),
            h('div', {className: 'nnk-row'},
              h('input', {className: 'nnk-input', 'aria-label': '测速码', maxLength: 64, placeholder: '粘贴朋友发来的测速码', value: draft.code || '', autoComplete: 'off',
                onChange: function (ev) { change('code', ev.target.value); }}),
              button('加入测速', 'join', !name.trim() || !(draft.code || '').trim()))),
          draft.error || check.fault ? e('div', 'nnk-err', draft.error || check.fault) : null);
      }

      function renderNetworkSettings() {
        var cfg = bridge.cfg && bridge.cfg.network;
        if (!cfg) return e('div', 'nnk-hint', '请启动已更新联机内核的游戏后配置。');
        var draft = netDraftState[0], setDraft = netDraftState[1];
        var disabled = !bridgeOnline || !!cfg.testing || !!draft.pending;
        function value(key) {
          return Object.prototype.hasOwnProperty.call(draft, key) ? draft[key] : cfg[key] || '';
        }
        function change(key, next) {
          setDraft(function (prev) { var updated = Object.assign({}, prev, { error: '' }); updated[key] = next; return updated; });
        }
        function field(key, title, hint) {
          return h('label', { style: { display: 'block', marginTop: '8px' } },
            e('span', 'nnk-label', title),
            h('input', { className: 'nnk-input', 'aria-label': title, value: value(key), placeholder: hint,
              type: key === 'credential' ? 'password' : 'text', autoComplete: key === 'credential' ? 'new-password' : 'off',
              disabled: disabled, onChange: function (ev) { change(key, ev.target.value); } }));
        }
        function submit(kind) {
          var args = { kind: kind };
          if (kind === 'backup') args.url = value('backup').trim();
          if (kind === 'save' || kind === 'test') {
            args.url = value('url').trim(); args.username = value('username').trim(); args.credential = value('credential');
          }
          change('pending', true);
          sendCmd('network_settings', args, true).then(function (result) {
            setDraft(function (prev) {
              var next = Object.assign({}, prev, { pending: false, error: result.ok ? '' : result.error || '发送失败' });
              if (result.ok && (kind === 'save' || kind === 'disable')) delete next.credential;
              if (result.ok && kind === 'disable') { delete next.url; delete next.username; }
              return next;
            });
          });
        }
        function button(kind, title) {
          return h('button', { type: 'button', className: 'nnk-copy', disabled: disabled, onClick: function () { submit(kind); } }, title);
        }
        return h('div', {},
          e('div', 'nnk-hint', '备用信令可留空。设置后同时连接主备服务器，双方至少有一个相同且可用的地址才能用房号。下次建房或加入时生效。'),
          field('backup', '备用信令地址', 'wss://服务器地址/mqtt'),
          button('backup', value('backup') || !cfg.backup ? '保存备用信令' : '移除备用信令'),
          h('hr', {}),
          e('strong', '', 'TURN 中继 · ' + (cfg.enabled ? '已启用' : '已关闭')),
          e('div', 'nnk-hint', '默认关闭。由你提供服务器，仅保存在本机。启用后新连接可使用中继，可能消耗中继流量。已有连接保持不变。'),
          h('label', { className: 'nnk-row' },
            h('input', { type: 'checkbox', checked: !!value('enabled'), disabled: disabled,
              onChange: function (ev) { change('enabled', ev.target.checked); if (!ev.target.checked) change('credential', ''); } }),
            '使用我的 TURN 中继'),
          value('enabled') ? h('div', {},
            field('url', '中继地址', 'turn:服务器地址:3478?transport=udp'),
            field('username', '中继用户名', '填写服务商提供的用户名'),
            field('credential', '中继密码', cfg.enabled ? '地址和用户名不变时，留空沿用原密码' : '填写服务商提供的密码'),
            e('div', 'nnk-hint', '测试只检查能否申请中继地址，不会启用或保存设置。'),
            h('div', { className: 'nnk-row' }, button('test', cfg.testing ? '正在测试…' : '测试中继'), button('save', '保存并启用中继')))
            : cfg.enabled || cfg.failed ? button('disable', '关闭并清除中继凭据') : null,
          !bridgeOnline ? e('div', 'nnk-hint', '内核上线后可配置。') : null,
          draft.error ? e('div', 'nnk-err', draft.error) : cfg.note ? e('div', cfg.failed ? 'nnk-err' : 'nnk-hint', cfg.note) : null);
      }

      function saveIdentity(name, avatar) {
        if (idSaving.current) return;
        idSaving.current = true;
        setIdSave({ pending: true });
        return sendCmd('set_identity', { name: name.trim(), avatar: avatar }, true).then(function (result) {
          idSaving.current = false;
          if (!result || !result.ok || !result.savedIdentity) {
            setIdSave({ error: result && result.error || '工坊未确认保存，请稍后重试。' });
            return;
          }
          // 保存前发出的查询可能还带着旧的昵称和头像。
          statusRequests.current.applied = statusRequests.current.issued + 1;
          setStatus(function (last) {
            return Object.assign({}, last, { savedIdentity: result.savedIdentity,
              bridge: Object.assign({}, last && last.bridge, { identityPending: true, identityError: '' }) });
          });
          idNameState[1](null);
          idAvatarState[1](null);
          setIdSave(null);
        });
      }
      function renderIdentityCard() {
        var saved = status.savedIdentity;
        var cfg = bridge.cfg || {};
        var saving = !!idSave?.pending;
        var error = idSave && idSave.error || (!identityEdited && !saving && bridgeOnline && saved && bridge.identityError);
        var message = saving ? '正在保存到工坊…' : identityEdited ? '修改尚未保存。'
          : !saved ? '' : !bridgeOnline ? '已保存到工坊，游戏内核连接后自动同步。'
          : bridge.identityPending || cfg.onlineName !== saved.name || cfg.onlineAvatar !== saved.avatar
            ? '已保存到工坊，等待游戏内核确认。' : '人物标识已同步到游戏。';
        var avatars = Array.isArray(avatarList) ? avatarList : [];
        var kw = avFilter.trim().toLowerCase();
        var filtered = kw ? avatars.filter(function (a) {
          return a.id === idAvatar || a.name.toLowerCase().indexOf(kw) >= 0 || a.id.toLowerCase().indexOf(kw) >= 0;
        }) : avatars;
        var known = avatars.some(function (a) { return a.id === idAvatar; });
        return h('div', {},
          e('div', 'nnk-hint', '游戏未启动时也能保存。已在插件房间时，修改会同步到成员列表，无需先载入对局。'),
          h('div', { style: { marginTop: '8px' } },
            e('div', 'nnk-label', '用户名(留空用游戏内设置)'),
            h('input', { className: 'nnk-input', value: idName, disabled: saving, maxLength: 12, placeholder: '例: 大将军', onChange: function (ev) { setIdSave(null); idNameState[1](ev.target.value) } })),
          h('div', { style: { marginTop: '8px' } },
            e('div', 'nnk-label', '头像(留空用游戏内设置)'),
            avatarList === null
              ? e('div', 'nnk-hint', '正在扫描游戏目录里的武将…')
              : !Array.isArray(avatarList)
                ? e('div', 'nnk-err', '头像列表加载失败: ' + avatarList)
                : avatars.length === 0
                  ? e('div', 'nnk-hint', '没扫到武将，请检查工坊设置里的游戏目录。')
                  : h('input', { className: 'nnk-input', value: avFilter, placeholder: '打字过滤,如: 曹 / 吕 / sp', onChange: function (ev) { setAvFilter(ev.target.value) } }),
            h('select', {
              className: 'nnk-input', style: { marginTop: '4px' }, value: idAvatar, disabled: saving,
              onChange: function (ev) { setIdSave(null); idAvatarState[1](ev.target.value); }
            },
              h('option', { key: '', value: '' }, '不设置(用游戏内设置)'),
              !known && idAvatar ? h('option', { key: idAvatar, value: idAvatar }, idAvatar + '（当前）') : null,
              filtered.map(function (a) { return h('option', { key: a.id, value: a.id }, a.name || a.id); })),
            !known && idAvatar && Array.isArray(avatarList) ? e('div', 'nnk-hint', '当前头像不在列表里，可更换或选择「不设置」。') : null),
          h('div', { className: 'nnk-row', style: { marginTop: '8px' } },
            h('button', { className: 'nnk-submit', style: { marginTop: '0' }, disabled: saving,
              onClick: function () { return saveIdentity(idName, idAvatar); } }, '💾 保存人物标识')),
          error || message ? h('div', { className: error ? 'nnk-err' : 'nnk-hint', role: 'status' },
            error ? (idSave && idSave.error ? error : '已保存到工坊，游戏未同步。' + onlineReason(error, '请核对游戏里的联机设置。')) : message) : null);
      }

      function renderTransferLimit() {
        var state = bridge.state || {};
        var configured = bridge.cfg && bridge.cfg.transferLimitMB;
        var known = Number.isSafeInteger(configured) && configured >= 1 && configured <= 1024;
        var draft = transferLimitDraft === null ? '' : transferLimitDraft;
        var value = /^\d+$/.test(draft) ? Number(draft) : NaN;
        var valid = Number.isSafeInteger(value) && value >= 1 && value <= 1024;
        var pending = Array.isArray(state.batchProposals) && state.batchProposals.some(function (q) { return q && ['preparing', 'pending', 'accepting', 'rejecting', 'authorized_paused'].indexOf(q.status) >= 0; });
        var busy = state.transferBusy || state.transferRequestPending || state.transferRequestBusy || state.transferLimitSaving || pending;
        var recovery = status.batchRecovery && status.batchRecovery.status !== 'none';
        var reason = !bridgeOnline ? '内核上线后可保存。' : !known ? '请升级本机内核并重启无名杀后设置。' : recovery ? '请先恢复完整补传批次。' : busy ? '请先完成或终止当前补传请求。' : '';
        var disabled = !!reason || !valid || value === configured;
        return h('div', { 'data-nnk-transfer-limit': true, style: { marginTop: '12px' } },
          h('label', { className: 'nnk-label', htmlFor: onlineScope + '-transfer-limit' }, '本机单批补传上限（MiB）'),
          h('div', { className: 'nnk-row', style: { flexWrap: 'wrap' } },
            h('input', { id: onlineScope + '-transfer-limit', className: 'nnk-input', type: 'number', min: 1, max: 1024, step: 1, value: draft, style: { width: '140px', maxWidth: '100%' }, onChange: function (ev) { setTransferLimitDraft(ev.target.value); } }),
            h('button', { className: 'nnk-copy', disabled: disabled, onClick: function () {
              if (disabled) return;
              setNote('已发送补传上限，等待内核保存确认。');
              sendCmd('set_config', { key: 'transferLimitMB', value: value });
            } }, '保存补传上限')),
          e('div', 'nnk-hint', '1024 MiB = 1 GiB；修改仅用于新提议，不延长当前授权。'),
          known ? e('div', 'nnk-hint', '当前已保存：' + configured + ' MiB。') : null,
          reason ? e('div', 'nnk-hint', reason) : draft && !valid ? e('div', 'nnk-hint', '请输入 1–1024 的整数（MiB）。') : null,
          renderAutoTransferSwitch());
      }

      function renderAutoTransferSwitch() {
        var state = bridge.state || {}, value = bridge.cfg && bridge.cfg.autoTransfer;
        var known = typeof value === 'boolean';
        var disabled = !bridgeOnline || !known || !!state.autoTransferSaving;
        return h('div', { 'data-nnk-auto-transfer': true, style: { marginTop: '12px' } },
          e('div', 'nnk-label', '自动补传'),
          known ? e('div', 'nnk-hint', '本机已' + (value ? '开启' : '关闭') + '自动补传。') : null,
          h('button', { className: 'nnk-copy', type: 'button', disabled: disabled, 'aria-pressed': known ? value : undefined, onClick: function () {
            if (disabled) return;
            setNote('正在保存自动补传开关，等待内核确认。');
            sendCmd('set_config', { key: 'autoTransfer', value: !value });
          } }, state.autoTransferSaving ? '正在保存…' : value === false ? '开启自动补传' : '关闭自动补传'),
          e('div', 'nnk-hint', '仅控制本机。关闭后停止补传，可自行安装相同扩展，再重新体检；需要补传时重新开启。'),
          !bridgeOnline ? e('div', 'nnk-hint', '内核上线后可保存。') : !known ? e('div', 'nnk-hint', '请升级本机内核并重启无名杀后设置。') : null,
          value !== false ? e('div', 'nnk-hint', '关闭会终止尚未提交的批次；已提交的文件或待恢复的批次仍须按结果提示处理。') : null);
      }

      function renderBatchProposals() {
        var state = bridge.state || {};
        var scope = state.transferScope || state.manifestScope;
        var available = state.transferAvailable === true;
        var proposals = Array.isArray(state.batchProposals) ? state.batchProposals.filter(Boolean).slice(-64) : [];
        var fileBatches = Array.isArray(state.fileBatches) ? state.fileBatches.filter(Boolean).slice(-64) : [];
        var labels = { preparing: '正在核验本批文件', pending: '等待客机确认本批', accepting: '已发送同意，等待房主确认', rejecting: '已发送拒绝，等待房主确认', authorized_paused: available ? '本批已授权，准备自动传输' : '本批已授权，等待传输条件就绪', declined: '客机已拒绝本批', cancelled: '本批已取消', expired: '本批已超时，授权失效', disconnected: '连接结束，授权失效', failed: '本批提议失败' };
        var fileLabels = { starting: '准备接收本批文件', waiting_receiver: '等待客机准备接收', receiving: '接收至独立暂存区', sending: '发送已授权文件', committing: '整批校验并提交', activation_pending: '文件已提交，正在保存启用设置', committed: '本批扩展已自动启用，重启后生效', committed_activation_required: '文件已提交，自动启用未能确认', unknown: '最终回执未收到，提交结果待确认', recovery_required: '必须先完成离线恢复', failed: '文件事务失败', cancelled: '文件事务已取消', expired: '文件授权已超时', disconnected: '文件连接已断开' };
        function transferBytes(value) {
          if (value < 1024) return value + ' 字节';
          var units = ['KiB', 'MiB', 'GiB'], size = value / 1024, unit = 0;
          while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
          return (Math.round(size * 10) / 10) + ' ' + units[unit];
        }
        function sameScope(a, b) { return !!a && !!b && typeof a.carrierSessionId === 'string' && Number.isSafeInteger(a.partyEpoch) && a.carrierSessionId === b.carrierSessionId && a.partyEpoch === b.partyEpoch; }
        function sameBatch(a, b) { return ['session', 'peerSession', 'proposal', 'digest'].every(function (k) { return a[k] === b[k]; }) && a.role === b.role && a.peerId === b.peerId && ((!a.scope && !b.scope) || sameScope(a.scope, b.scope)); }
        var rows = proposals.slice();
        fileBatches.forEach(function (f) { if (!rows.some(function (q) { return sameBatch(q, f); })) rows.push(f); });
        var hasParticipants = Array.isArray(state.transferParticipants);
        var participants = (hasParticipants ? state.transferParticipants : Array.isArray(state.transferPeers) ? state.transferPeers : []).filter(function (peer, index, list) {
          return peer && typeof peer.peerId === 'string' && peer.peerId && (!hasParticipants || sameScope(peer.scope, scope)) && list.findIndex(function (other) { return other && other.peerId === peer.peerId; }) === index;
        }).slice(0, 32);
        function validBinding(q) { return ['session', 'peerSession', 'proposal', 'digest'].every(function (key) { return typeof q[key] === 'string' && q[key].length > 0 && q[key].length <= 160; }) && /^[a-f0-9]{64}$/.test(q.digest) && typeof q.peerId === 'string' && !!q.peerId && sameScope(q.scope, scope); }
        function latestFor(peerId, role) {
          for (var index = proposals.length - 1; index >= 0; index--) if (proposals[index].peerId === peerId && proposals[index].role === role && validBinding(proposals[index])) return proposals[index];
          for (var fileIndex = rows.length - 1; fileIndex >= 0; fileIndex--) if (rows[fileIndex].peerId === peerId && rows[fileIndex].role === role && validBinding(rows[fileIndex])) return rows[fileIndex];
          return null;
        }
        function currentRow(q) { return validBinding(q) && latestFor(q.peerId, q.role) === q && (!hasParticipants || participants.some(function (peer) { return peer.peerId === q.peerId; })); }
        function peerLabel(peer, fallback) {
          if (typeof peer.peerLabel === 'string' && peer.peerLabel.trim()) return peer.peerLabel.trim().slice(0, 120);
          var name = peer.peerIdentity && peer.peerIdentity.name || peer.name;
          var ordinal = Number.isSafeInteger(peer.peerOrdinal) && peer.peerOrdinal > 0 ? peer.peerOrdinal : null;
          return (typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : ordinal ? '未命名' : fallback) + (ordinal ? '（客机 ' + ordinal + '）' : '');
        }
        function healthFor(peer) {
          var events = Array.isArray(bridge.events) ? bridge.events : [], check = null, diff = null;
          events.forEach(function (ev) {
            var data = ev && ev.data;
            if (!data || data.peerId !== peer.peerId || data.role !== 'host' || !sameScope(data.scope, scope)) return;
            if (ev.type === 'manifest_check' && data.status === 'pending' && Number.isSafeInteger(data.request) && data.request > 0) { check = data; diff = null; }
            else if (check && data.request === check.request) {
              if (ev.type === 'manifest_check') check = data;
              if (ev.type === 'manifest_diff' && data.verification === 'verified') diff = data;
            }
          });
          if (check && check.status === 'pending') return '正在体检；尚未确认是否需要补包';
          if (check && check.status === 'verified' && diff) {
            var exts = diff.exts || {}, count = function (list) { return Array.isArray(list) ? list.length : 0; };
            if (diff.inventoryVerified === false || count(exts.unverified)) return '体检尚未核验完成；等待处理';
            if (count(exts.missing) || count(exts.changed)) return '体检发现缺包或文件差异；等待补传处理';
            if (count(exts.disabled)) return '体检发现未启用扩展；等待处理';
            return '体检结果已返回；当前没有补传批次';
          }
          return peer.transferCapable === false ? '待体检 / 等待处理；当前连接不支持新版补传' : '待体检 / 等待处理；尚未确认是否需要补包';
        }
        var overviewCounts = { sending: 0, consent: 0, waiting: 0, complete: 0, uncertain: 0, failed: 0, ended: 0 };
        participants.forEach(function (peer) {
          var q = latestFor(peer.peerId, 'host'), file = q && fileBatches.find(function (f) { return sameBatch(q, f); }), status = file ? file.status : q && q.status;
          var category = file && ['sending', 'receiving'].indexOf(status) >= 0 ? 'sending' : file && status === 'committed' ? 'complete' : ['committing', 'activation_pending', 'committed_activation_required', 'unknown', 'recovery_required'].indexOf(status) >= 0 ? 'uncertain' : status === 'failed' ? 'failed' : ['declined', 'cancelled', 'expired', 'disconnected'].indexOf(status) >= 0 ? 'ended' : ['pending', 'accepting', 'rejecting'].indexOf(status) >= 0 ? 'consent' : 'waiting';
          overviewCounts[category]++;
        });
        var overview = bridge.role === 'host' && participants.length ? h('div', { className: 'nnk-card', 'data-nnk-transfer-overview': true },
          e('div', null, h('b', { className: 'nnk-ui-text' }, '📦 多人补包总览')),
          e('div', 'nnk-hint', bridgeOnline ? participants.length + ' 位已连接客机 · 每人的阶段和进度独立显示；历史批次见下方。' : bridge.health === 'delayed' ? '心跳延迟，显示最近一次传输状态。' : participants.length + ' 位客机的最近记录 · 内核离线，以下为离线前最近状态，不代表实时连接或进度。'),
          h('div', { className: 'nnk-hint', 'data-nnk-transfer-counts': true }, (bridgeOnline ? '' : bridge.health === 'delayed' ? '最近记录：' : '离线前最近记录：') + '传输中 ' + overviewCounts.sending + ' · 待确认 ' + overviewCounts.consent + ' · 待体检或等待处理 ' + overviewCounts.waiting + ' · 已完成 ' + overviewCounts.complete + ' · 结果待确认 ' + overviewCounts.uncertain + ' · 失败 ' + overviewCounts.failed + ' · 已结束 ' + overviewCounts.ended),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '8px', marginTop: '8px' } }, participants.map(function (peer, index) {
            var q = latestFor(peer.peerId, 'host'), file = q && fileBatches.find(function (f) { return sameBatch(q, f); });
            var label = peerLabel(q || peer, peerLabel(peer, '客机 ' + (index + 1)));
            var total = file && Number.isSafeInteger(file.total) && file.total > 0 ? file.total : null;
            var value = file && file.acknowledged;
            var progress = total !== null && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, total) : null;
            var percent = progress === null ? null : Math.floor(progress * 1000 / total) / 10;
            var stage = q ? file ? fileLabels[file.status] || '请核对文件状态' : labels[q.status] || '未知状态' : healthFor(peer);
            var terminal = q && ['declined', 'cancelled', 'expired', 'disconnected', 'failed', 'committed', 'committed_activation_required', 'unknown', 'recovery_required'].indexOf(file ? file.status : q.status) >= 0;
            return h('div', { key: peer.peerId, 'data-nnk-transfer-summary-peer': peer.peerId, style: { border: '1px solid var(--nnk-border, rgba(127,127,127,.3))', borderRadius: '8px', padding: '10px', minWidth: 0 } },
              h('b', { className: 'nnk-break', 'data-nnk-literal': true }, label),
              e('div', 'nnk-hint', (!bridgeOnline ? bridge.health === 'delayed' ? '最近阶段：' : '离线前阶段：' : q ? terminal ? '本次结果：' : '当前批次：' : '') + stage),
              progress !== null ? h('div', {}, h('progress', { max: total, value: progress, 'aria-label': label + '已确认接收进度', 'aria-valuetext': '客机已确认接收 ' + percent + '%，' + transferBytes(progress) + ' / ' + transferBytes(total), style: { width: '100%' } }), e('div', 'nnk-hint', '客机已确认接收：' + percent + '% · ' + transferBytes(progress) + ' / ' + transferBytes(total))) : file && ['sending', 'waiting_receiver'].indexOf(file.status) >= 0 ? e('div', 'nnk-hint', '等待客机确认接收状态。') : null,
              percent === 100 && file && file.status === 'sending' ? e('div', 'nnk-hint', '100% 不代表补传完成，等待整批校验、提交及启用结果。') : null,
              q && !file && q.reason ? h('div', { className: 'nnk-hint nnk-break', 'data-nnk-literal': true }, q.reason) : null,
              file && file.reason ? h('div', { className: 'nnk-hint nnk-break', 'data-nnk-literal': true }, file.reason) : null);
          }))) : null;
        var cards = rows.map(function (q) {
          var current = currentRow(q);
          var binding = { session: q.session, peerSession: q.peerSession, proposal: q.proposal, digest: q.digest, peerId: q.peerId, scope: q.scope };
          var batch = q.batch || {};
          var extensions = Array.isArray(batch.extensions) ? batch.extensions.filter(function (ext) { return ext && typeof ext.name === 'string'; }) : [];
          var file = fileBatches.find(function (f) { return sameBatch(q, f); });
          var key = JSON.stringify([q.role, q.session, q.peerSession, q.proposal, q.digest, q.peerId, q.scope]);
          var collapsed = typeof batchUi !== 'undefined' && batchUi[key];
          var finalFile = file && (file.fileCommitted || ['activation_pending', 'committed', 'committed_activation_required', 'unknown', 'recovery_required'].indexOf(file.status) >= 0);
          var choice = bridgeOnline && current && !file && q.role === 'guest' && q.status === 'pending' && (!Number.isFinite(q.expires) || Date.now() < q.expires);
          var cancellable = bridgeOnline && current && !finalFile && (['preparing', 'pending', 'accepting', 'rejecting', 'authorized_paused'].indexOf(q.status) >= 0 || file && ['starting', 'waiting_receiver', 'sending', 'receiving', 'committing'].indexOf(file.status) >= 0);
          var retryable = bridgeOnline && available && !state.transferBusy && !state.transferRequestPending && current && !finalFile && q.role === 'host' && (['cancelled', 'expired', 'failed'].indexOf(q.status) >= 0 || file && ['failed', 'cancelled', 'expired'].indexOf(file.status) >= 0);
          var count = Number.isSafeInteger(batch.count) && batch.count >= 0 ? batch.count : 0;
          var total = Number.isSafeInteger(file && file.total) && file.total >= 0 ? file.total : Number.isSafeInteger(batch.total) && batch.total >= 0 ? batch.total : 0;
          var received = file && (file.role === 'host' ? file.acknowledged : file.received);
          var progress = Number.isSafeInteger(received) && received >= 0 ? Math.min(received, total) : null;
          var percent = progress !== null && total > 0 ? Math.floor(progress * 1000 / total) / 10 : null;
          var progressLabel = file && file.role === 'host' ? '客机已确认接收' : '已接收至暂存区';
          var progressNote = !file ? '' : file.status === 'activation_pending' ? '文件已提交，自动启用尚未确认。' : file.status === 'committing' ? '整批校验与提交尚未完成，接收进度不代表补传完成。' : percent === 100 && file.status === 'sending' ? '字节接收已确认，等待客机整批校验、提交及启用结果；100% 不代表补传完成。' : percent === 100 && file.status === 'receiving' ? '文件已接收至暂存区，等待整批校验与提交；尚未启用。' : '';
          var peerName = peerLabel(q, q.role === 'host' ? '当前客机' : q.source || '当前房主');
          var ttlSeconds = Number.isSafeInteger(q.ttlMs) && q.ttlMs > 0 && q.ttlMs <= 900000 ? Math.ceil(q.ttlMs / 1000) : null;
          var duration = ttlSeconds === null ? '' : (Math.floor(ttlSeconds / 60) ? Math.floor(ttlSeconds / 60) + ' 分钟' : '') + (ttlSeconds % 60 ? (ttlSeconds >= 60 ? ' ' : '') + ttlSeconds % 60 + ' 秒' : '');
          var deadline = Number.isSafeInteger(q.expires) && q.expires > 0 && q.expires <= 8640000000000000 ? new Date(q.expires).toLocaleTimeString() : '';
          if (collapsed) return h('div', { className: 'nnk-card', key: key }, h('div', { className: 'nnk-hint', 'data-nnk-literal': true }, peerName + ' · ' + (current ? bridgeOnline ? '当前批次' : bridge.health === 'delayed' ? '最近批次记录（心跳延迟）' : '最近批次记录（内核离线）' : '历史批次') + ' · 补传提示已收起，本批处理状态保持。'), h('button', { className: 'nnk-copy', onClick: function () { setBatchUi(Object.assign({}, batchUi, { [key]: false })); } }, '展开补传提示'));
          return h('div', { className: 'nnk-card', key: key, 'data-nnk-transfer': true, 'data-nnk-transfer-context': current ? 'current' : 'history' },
            e('div', null, h('b', { className: 'nnk-ui-text' }, '📦 本批扩展补传')),
            h('div', { className: 'nnk-hint', 'data-nnk-literal': true }, (q.role === 'host' ? '接收客机：' : '来源房主：') + peerName + ' · ' + extensions.length + ' 个扩展 · ' + count + ' 个文件 · ' + total + ' 字节'),
            e('div', 'nnk-hint', current ? bridgeOnline ? '当前批次 / 本次结果' : bridge.health === 'delayed' ? '最近批次记录（心跳延迟）' : '最近批次记录（内核离线，不代表实时状态）' : '历史批次（不代表当前处理状态）'),
            extensions.map(function (ext) { return e('div', 'nnk-break', ext.name + '（' + (Array.isArray(ext.files) ? ext.files.length : Number.isSafeInteger(ext.fileCount) ? ext.fileCount : 0) + ' 个文件）'); }),
            !current ? e('div', 'nnk-hint', '历史或旧协议记录，不能授权或恢复到当前会话。') : null,
            choice ? e('div', 'nnk-hint', '扩展包含可执行代码。请确认信任房主后再同意；仅授权所列完整批次，不授权后续请求。') : null,
            current && !finalFile && duration ? e('div', 'nnk-hint', '本批时限：' + duration + '（含确认等待）' + (deadline ? '；截止 ' + deadline : '') + '。到期停止，不自动续期。') : null,
            choice ? e('div', 'nnk-hint', '同意后自动接收、整批校验并更新所列扩展，成功后自动启用；完成后需要完全退出并重启无名杀。') : null,
            e('div', 'nnk-hint', file ? fileLabels[file.status] || '请核对文件状态' : labels[q.status] || '未知状态'),
            file && total > 0 && progress !== null ? h('div', {}, h('progress', { max: total, value: progress, 'aria-label': file.role === 'host' ? '本批已确认发送进度' : '本批接收进度', 'aria-valuetext': progressLabel + ' ' + percent + '%，' + transferBytes(progress) + ' / ' + transferBytes(total), style: { width: '100%' } }), e('div', 'nnk-hint', progressLabel + '：' + percent + '% · ' + transferBytes(progress) + ' / ' + transferBytes(total))) : null,
            file && total === 0 && progress !== null ? e('div', 'nnk-hint', progressLabel + '：0 字节 / 0 字节（空批次）') : null,
            progressNote ? e('div', 'nnk-hint', progressNote) : null,
            file && file.role === 'host' && progress === null && ['waiting_receiver', 'sending'].indexOf(file.status) >= 0 ? e('div', 'nnk-hint', '等待客机确认接收状态。') : null,
            current && !available && !finalFile ? e('div', 'nnk-hint', state.transferUnavailableReason || '补传当前不可用；请在插件房间中核对双方内核与连接。') : null,
            file && file.reason ? h('div', { className: 'nnk-hint', 'data-nnk-literal': true }, file.reason) : null,
            file && file.role === 'host' && file.status === 'committed' ? e('div', 'nnk-hint', '客机本批扩展已自动启用。请提醒客机完全退出并重启无名杀后重新体检；房主无需因此重启。') : null,
            file && file.role === 'guest' && file.status === 'committed' ? e('div', 'nnk-hint', '本批扩展已自动启用。请完全退出并重启无名杀后重新体检；Ctrl+R 不能代替重启，无需重新下载。') : null,
            file && file.role === 'guest' && file.status === 'committed_activation_required' ? e('div', 'nnk-hint', '文件已整批提交，自动启用未能确认。请在无名杀扩展设置中检查并手动启用所列扩展，再完全退出并重启无名杀后重新体检；无需重新下载。') : null,
            file && file.status === 'unknown' ? e('div', 'nnk-hint', '请先核对客机的提交结果，结果明确前不要重新传输。') : null,
            retryable ? h('button', { className: 'nnk-copy', onClick: function () { setNote('正在重新体检并申请补传，等待客机重新确认'); sendCmd('batch_request', { peerId: q.peerId, scope: { carrierSessionId: q.scope.carrierSessionId, partyEpoch: q.scope.partyEpoch } }); } }, '重新传输（需客机再次同意）') : null,
            !finalFile && q.reason ? h('div', { className: 'nnk-hint', 'data-nnk-literal': true }, q.reason) : null,
            choice ? h('button', { className: 'nnk-copy', disabled: !available, onClick: function () { sendCmd('batch_decision', Object.assign({}, binding, { yes: true })); } }, '同意本批并接收') : null,
            choice ? h('button', { className: 'nnk-copy', onClick: function () { sendCmd('batch_decision', Object.assign({}, binding, { yes: false })); } }, '拒绝本批') : null,
            h('button', { className: 'nnk-copy', onClick: function () { setBatchUi(Object.assign({}, batchUi, { [key]: true })); } }, '收起提示'),
            cancellable ? h('button', { className: 'nnk-copy', onClick: function () {
              var consequence = !file ? '将终止当前提议。再次申请会生成新请求，仍需客机重新同意。' : '将停止未提交的文件并恢复整批旧文件；已经持久提交的完整新版不能由取消恢复。';
              if (window.confirm(consequence + '\n确认终止本次补传吗？')) sendCmd('batch_cancel', binding);
            } }, '终止本次补传') : null);
        });
        return overview ? [overview].concat(cards) : cards;
      }

      function renderManifestCard(evs, hostFlow, inRoom, showTransferLimit) {
        var current = onlineManifestCheck(evs, null, bridge.state);
        var currentScope = current.scope;
        var verified = current.verified && bridge.online !== false && bridge.health !== 'delayed';
        var diffEv = verified ? current.diff : current.check ? null : current.reference;
        var reason = current.check && current.check.reason;
        var uncheckedText = currentScope && !currentScope.carrierSessionId ? '本局尚未核验' : '本次尚未核验';
        var checkHint = !verified ? e('div', 'nnk-hint', reason && reason.indexOf('本次尚未核验') >= 0 ? reason.replace('本次尚未核验', uncheckedText) : uncheckedText + (reason ? '：' + reason : '')) : null;
        var unavailable = bridge.state && bridge.state.manifestAvailable === false;
        var unavailableReason = bridge.state && bridge.state.manifestUnavailableReason;
        var checking = current.check && current.check.status === 'pending';
        var recheckBtn = h('button', { className: 'nnk-copy', disabled: bridge.online === false || unavailable || !!checking, title: unavailableReason || (bridge.online === false ? bridge.health === 'delayed' ? '本机心跳延迟' : '内核离线' : ''), onClick: function () { sendCmd('manifest_recheck', {}); } }, checking ? '正在体检…' : '重新体检');
        var availabilityHint = unavailable && unavailableReason ? e('div', 'nnk-hint', unavailableReason) : null;
        var inventorySource = bridge.state && bridge.state.manifestInventorySource;
        var inventoryHint = typeof inventorySource === 'string' && inventorySource ? e('div', 'nnk-hint', inventorySource) : null;
        var autoTransferOff = bridge.cfg && bridge.cfg.autoTransfer === false;
        var transferReady = !autoTransferOff && bridge.state && bridge.state.transferAvailable === true;
        var transferReason = !transferReady && bridge.state && typeof bridge.state.transferUnavailableReason === 'string' ? bridge.state.transferUnavailableReason : '';
        if (transferReason && /双方.*升级/.test(transferReason)) transferReason += '；正常联机和包体检仍可使用。';
        var transferHint = autoTransferOff ? '本机已关闭自动补传。请双方自行安装相同版本的扩展，完全退出并重启无名杀后重新体检。' : transferReady ? '缺包或同名文件差异会自动生成补传请求，客机逐批同意后开始接收。' : '补传当前不可用，双方仍可自行安装相同版本的扩展。';
        var manualTransfer = hostFlow && bridge.role !== 'guest' ? (function () {
          var state = bridge.state || {}, scope = state.transferScope || state.manifestScope;
          var validScope = scope && !Array.isArray(scope) && Object.keys(scope).length === 2 && typeof scope.carrierSessionId === 'string' && scope.carrierSessionId.length > 0 && scope.carrierSessionId.length <= 160 && !/[\x00-\x1f\x7f]/.test(scope.carrierSessionId) && Number.isSafeInteger(scope.partyEpoch) && scope.partyEpoch >= 0 && scope.partyEpoch <= 1000000000;
          var peers = Array.isArray(state.transferPeers) ? state.transferPeers.filter(function (peer, index, list) {
            return peer && typeof peer.peerId === 'string' && peer.peerId.length > 0 && peer.peerId.length <= 160 && !/[\x00-\x1f\x7f]/.test(peer.peerId) && list.findIndex(function (other) { return other && other.peerId === peer.peerId; }) === index;
          }).slice(0, 32) : [];
          var rows = (Array.isArray(state.batchProposals) ? state.batchProposals : []).concat(Array.isArray(state.fileBatches) ? state.fileBatches : []).filter(function (row) {
            return row && validScope && row.scope && row.scope.carrierSessionId === scope.carrierSessionId && row.scope.partyEpoch === scope.partyEpoch;
          });
          var completed = rows.filter(function (row) { return row.role === 'host' && row.fileCommitted === true && ['committed', 'committed_activation_required'].indexOf(row.status) >= 0; });
          var roundPhase = state.roundPhase || state.round && state.round.phase;
          var playing = state.playing === true || ['playing', 'settling', 'settled', 'loading', 'preparing', 'returning', 'seating', 'awaiting-bind', 'waiting'].indexOf(roundPhase) >= 0;
          function requestReason(peer) {
          var relevant = rows.filter(function (row) { return peer && row.peerId === peer.peerId || !completed.some(function (done) { return done.peerId === row.peerId && done.proposal === row.proposal && done.digest === row.digest; }); });
          var finalRow = relevant.find(function (row) { return row.fileCommitted || ['activation_pending', 'committed', 'committed_activation_required', 'unknown', 'recovery_required'].indexOf(row.status) >= 0; });
          var active = relevant.some(function (row) { return ['preparing', 'pending', 'accepting', 'rejecting', 'authorized_paused', 'starting', 'waiting_receiver', 'sending', 'receiving', 'committing'].indexOf(row.status) >= 0; });
          var reason = '';
          if (bridge.online !== true) reason = bridge.health === 'delayed' ? '本机心跳延迟，请稍候。' : '内核离线，请先连接当前插件房间。';
          else if (bridge.role !== 'host' || !validScope) reason = '需要房主在当前插件房间中操作。';
          else if (autoTransferOff) reason = '本机已关闭自动补传，请先开启后再重新传输。';
          else if (playing) reason = '请先返回插件房间并关闭游戏窗口，再重新传输。';
          else if (finalRow) reason = finalRow.status === 'unknown' ? '提交结果待确认，请先核对客机结果，暂不能重新传输。' : finalRow.status === 'recovery_required' ? '文件事务需要先完成恢复，暂不能重新传输。' : '文件已提交，请按客机提示完全退出并重启无名杀，再重新体检；无需再次下载。';
          else if (state.transferRequestPending) reason = '正在重新体检并申请补传，请等待本次结果。';
          else if ((typeof state.transferRequestBusy === 'boolean' ? state.transferRequestBusy : state.transferBusy) || active) reason = '已有补传请求或文件正在处理，请先完成或终止当前批次。';
          else if (checking) reason = '包体检正在进行，请等待本次结果。';
          else if (!transferReady) reason = state.transferUnavailableReason || '当前补传不可用，请核对双方内核和连接。';
          else if (!peers.length) reason = state.transferUnavailableReason || '请先连接支持新版补传的客机。';
          return reason;
          }
          var reason = requestReason(peers.length === 1 ? peers[0] : null);
          return h('div', { 'data-nnk-manual-transfer': true, style: { marginTop: '8px' } },
            (peers.length ? peers : [null]).map(function (peer, index) {
              var name = peer && typeof peer.name === 'string' && peer.name.trim() ? peer.name.slice(0, 80) : peers.length > 1 ? '未命名' : '当前客机';
              var stableLabel = peer && typeof peer.peerLabel === 'string' && peer.peerLabel.trim() ? peer.peerLabel.trim().slice(0, 120) : '';
              var rowLabel = stableLabel || (peers.length > 1 ? '客机 ' + (index + 1) + '：' : '接收客机：') + name;
              var peerReason = requestReason(peer), disabled = !!peerReason || !peer;
              return h('div', { className: 'nnk-row', key: peer ? peer.peerId : 'unavailable', 'data-nnk-transfer-peer': peer ? peer.peerId : '', style: { marginTop: '6px', flexWrap: 'wrap' } },
                peer ? h('span', { className: 'nnk-break', style: { flex: '1 1 160px', minWidth: 0 } }, rowLabel) : null,
                h('button', { className: 'nnk-copy', disabled: disabled, title: peerReason || '重新体检后申请新批次，仍需客机再次同意', 'aria-label': stableLabel ? '重新传输给' + stableLabel : peers.length > 1 ? '重新传输给客机 ' + (index + 1) + '：' + name : '重新传输', onClick: function () {
                  if (disabled) return;
                  setNote('正在重新体检并申请补传，等待客机重新确认');
                  sendCmd('batch_request', { peerId: peer.peerId, scope: { carrierSessionId: scope.carrierSessionId, partyEpoch: scope.partyEpoch } });
                } }, '重新传输'),
                peerReason && peerReason !== reason ? e('div', 'nnk-hint', peerReason) : null);
            }),
            e('div', 'nnk-hint', reason || '重新体检后发起新批次；客机需再次同意，才会开始传输。'));
        })() : null;
        /* 重置按钮常驻:隔离名单持久化在游戏配置里,清它不能依赖会话内的事件记录 */
        var resetBtn = inRoom ? null : (function () {
          var qEv = onlinePickEvent(evs, 'ext_quarantined');
          return h('div', { style: { marginTop: '6px' } },
            qEv ? e('div', 'nnk-hint', '本页记录到自动隔离:' + ((qEv.data && qEv.data.ext) || '?') + '(0.3.5 起已不再自动隔离)。') : null,
            h('button', { className: 'nnk-copy', onClick: function () { setNote('↩️ 正在请求清空隔离名单，请查看联机日志。'); sendCmd('clear_quarantine', {}); } }, '↩️ 重置隔离名单(清空历史拉黑,重启游戏生效)'));
        })();
        if (!diffEv || !diffEv.data) {
          return h('div', { className: 'nnk-card', 'data-nnk-manifest': true },
            e('div', null, h('b', { className: 'nnk-ui-text' }, '📦 包体检')),
            checkHint,
            current.check && current.check.identity && current.check.identity.name ? e('div', 'nnk-hint', '👤 对方(' + (hostFlow ? '客人' : '房主') + '):「' + current.check.identity.name + '」') : null,
            e('div', 'nnk-hint', '双方连接后在这里核对扩展清单与文件内容。' + transferHint),
            availabilityHint,
            inventoryHint,
            recheckBtn,
            manualTransfer,
            resetBtn,
            showTransferLimit === false ? null : renderTransferLimit());
        }
        var d = diffEv.data;
        var missing = Array.isArray(d.exts && d.exts.missing) ? d.exts.missing : [];
        var extra = Array.isArray(d.exts && d.exts.extra) ? d.exts.extra : [];
        var disabled = (d.exts && d.exts.disabled) || [], changed = (d.exts && d.exts.changed) || [], unverified = (d.exts && d.exts.unverified) || [];
        var missPacks = Array.isArray(d.packs && d.packs.missing) ? d.packs.missing : [];
        var missCards = Array.isArray(d.cards && d.cards.missing) ? d.cards.missing : [];
        /* 清单体检验证通过时，从对端身份字段读取显示信息。 */
        var peer = verified ? (hostFlow ? (d.guestIdentity || null) : (d.hostIdentity || null)) : (current.check && current.check.identity);
        /* 旧版成功事件不证明当前内容完整,不能据此隐藏体检中的缺包。 */
        var stillMissing = missing;
        var submittedNames = [];
        var checkScope = d.scope || d.manifestScope;
        if (verified && checkScope && currentScope && typeof checkScope.carrierSessionId === 'string' && Number.isSafeInteger(checkScope.partyEpoch) && checkScope.carrierSessionId === currentScope.carrierSessionId && checkScope.partyEpoch === currentScope.partyEpoch && typeof d.peerId === 'string') {
          (Array.isArray(bridge.state && bridge.state.fileBatches) ? bridge.state.fileBatches : []).forEach(function (file) {
            if (!file || file.fileCommitted !== true || ['activation_pending', 'committed', 'committed_activation_required'].indexOf(file.status) < 0 || file.role !== (hostFlow ? 'host' : 'guest') || file.peerId !== d.peerId || !file.scope || file.scope.carrierSessionId !== checkScope.carrierSessionId || file.scope.partyEpoch !== checkScope.partyEpoch) return;
            (Array.isArray(file.batch && file.batch.extensions) ? file.batch.extensions : []).forEach(function (ext) { if (ext && typeof ext.name === 'string' && submittedNames.indexOf(ext.name) < 0) submittedNames.push(ext.name); });
          });
        }
        var submittedMissing = missing.some(function (name) { return submittedNames.indexOf(name) >= 0; });
        var submittedChanged = changed.some(function (name) { return submittedNames.indexOf(name) >= 0; });
        var submittedHint = '文件已提交，请按补传结果核对启用状态，完全退出并重启无名杀后重新体检；本条仍为补传前的体检记录。';
        var txEv = null;
        for (var i = evs.length - 1; i >= 0; i--) {
          if (evs[i] && evs[i].type === 'transfer_failed') {
            txEv = evs[i];
            break;
          }
        }
        /* 版本差异作提示，补传以当前会话实际协商的能力为准。 */
        var peerKernel = verified ? (hostFlow ? (d.guestKernel || null) : (d.hostKernel || null)) : null;
        var mineKernel = (bridge && bridge.kernelVersion) || null;
        return h('div', { className: 'nnk-card', 'data-nnk-manifest': true },
          e('div', null, h('b', { className: 'nnk-ui-text' }, '📦 包体检')),
          checkHint,
          !verified ? e('div', 'nnk-hint', '以下仅为历史或参考记录，不代表本次检查结果。') : null,
          e('div', 'nnk-hint', (bridge.cfg && bridge.cfg.root === false)
            ? '⚠️ 本机无法定位游戏目录,扩展分类已跳过(全部扩展会参与联机加载)。'
            : '联机只加载带武将/卡牌的扩展。'),
          (peerKernel && mineKernel && peerKernel !== mineKernel)
            ? e('div', 'nnk-err', '⚠️ 对方内核 v' + peerKernel + ',与本机 v' + mineKernel + ' 不一致，请优先使用相同版本；补传能力以当前会话实际协商为准。')
            : null,
          peer && peer.name ? e('div', 'nnk-ok', '👤 对方(' + (hostFlow ? '客人' : '房主') + '):「' + peer.name + '」' + (peer.avatar ? '(头像:' + peer.avatar + ')' : '')) : null,
          stillMissing.length
            ? h('div', {},
              e('div', 'nnk-hint', !verified ? '参考记录中缺以下扩展，需重新核对:' : submittedMissing ? '补传前记录中缺少以下扩展；已提交的项目请按下方提示处理：' : hostFlow
                ? '客机缺以下扩展：' + (transferReady ? '请查看本批补传请求。' : '补传当前不可用，请双方自行安装相同版本。')
                : '你缺以下扩展：' + (transferReady ? '请查看本批补传请求。' : '补传当前不可用，请双方自行安装相同版本。')),
              stillMissing.map(function (name) {
                return h('div', { key: name, style: { marginTop: '6px' } },
                  h('span', null, name + ' '),
                  submittedNames.indexOf(name) >= 0 ? e('span', 'nnk-hint', submittedHint) : !transferReady ? e('span', 'nnk-hint', '请自行安装或待补传条件就绪') : null);
              }))
            : verified && !missPacks.length && !missCards.length && !disabled.length && !changed.length && !unverified.length && d.inventoryVerified !== false && d.exts && Array.isArray(d.exts.matching)
              ? !d.exts.matching.length ? e('div', 'nnk-hint', '本次没有可对比的启用扩展。')
                : !extra.length ? e('div', 'nnk-ok', '✅ 已体检的启用扩展内容一致。') : null
              : null,
          disabled.length ? e('div','nnk-hint',verified ? '已安装但未启用，文件内容一致：'+disabled.join('、')+'。请客人在游戏扩展设置中自行启用并重启，再重新体检；无需下载。' : '参考记录中的未启用扩展：'+disabled.join('、')+'。请重新核对。') : null,
          changed.length ? h('div', { className: 'nnk-err' }, e('div', null, (verified ? submittedChanged ? '补传前记录中的同名扩展内容差异：' : '同名扩展文件内容不同：' : '参考记录中的同名扩展内容差异：')+changed.join('、')), changed.map(function (name) { return e('div', 'nnk-hint', name+'：'+(submittedNames.indexOf(name) >= 0 ? submittedHint : transferHint)); })) : null,
          verified&&(unverified.length || d.inventoryVerified === false) ? e('div','nnk-hint','本次尚未核验：扩展文件摘要未完整读取。') : null,
          unverified.length ? e('div','nnk-hint','内容尚未核验：'+unverified.join('、')+'。名称一致不能证明文件一致，请双方升级后重新体检。') : null,
          availabilityHint,
          transferReason ? e('div', 'nnk-hint', transferReason) : null,
          inventoryHint,
          recheckBtn,
          manualTransfer,
          missCards.length ? e('div', 'nnk-hint', '缺少的卡牌包(当前不会补传):' + missCards.join('、')) : null,
          missPacks.length ? e('div', 'nnk-hint', '缺少的武将包(当前不会补传):' + missPacks.join('、')) : null,
          extra.length ? e('div', 'nnk-hint', '客机另有以下扩展，请核对启用情况。' + extra.join('、')) : null,
          !inRoom ? h('label', { style: { display: 'block', marginTop: '8px' } },
            h('input', { type: 'checkbox', checked: !!(bridge.cfg && bridge.cfg.unlockUIExtensions), onChange: function (ev2) { setNote('开关已发送,下次建房重载后生效'); sendCmd('set_config', { key: 'unlockUIExtensions', value: ev2.target.checked }); } }),
            ' 联机时也加载美化类扩展(皮肤/动效,可能不稳,默认只加载武将/卡牌扩展)') : null,
          resetBtn,
          txEv ? h('div', { className: 'nnk-break', style: { marginTop: '6px' } }, onlineEventText(txEv)) : null,
          showTransferLimit === false ? null : renderTransferLimit());
      }

      /* 解散或退出结束当前联机会话；界面等待内核状态确认后再关闭。 */
      function leaveRoom(asHost) {
        var b = roomBrief();
        if (b.list.length > 1 && !window.confirm(asHost
          ? '将结束当前联机会话，并关闭与所有客人的原连接。再次联机需要重新加入；进行中的对局不会强制关闭。继续吗？'
          : '将结束当前联机会话，并关闭与房主的原连接。再次联机需要重新加入；进行中的对局不会强制关闭。继续吗？')) {
          return;
        }
        sendCmd('cancel');
        setNote('正在退出，等待内核确认…');
      }

      /* 邀请码列表(一客一张):状态元数据走心跳(bridge.state.invites,随房间一起
       * 过期),码正文走事件流(invite_ready 带 id+code,不塞进 0.7 秒一轮的心跳)。
       * 注意:这是函数声明——组件体在 return 之后不再执行,var 赋值会变死语句 */
      function inviteRows() {
        var raw = bridge && bridge.state && bridge.state.invites;
        var list = Array.isArray(raw) ? raw : [];
        return list.filter(Boolean).map(function (it) {
          var key = it.id + '/' + (it.at || 0);
          var code = codeCache.current[key] || '';
          for (var i = evs.length - 1; i >= 0; i--) {
            var ev = evs[i];
            if (ev && ev.type === 'invite_ready' && ev.data && ev.data.id === it.id && (!it.at || ev.ts >= it.at)) {
              code = ev.data.code || '';
              break;
            }
          }
          return { id: it.id, key: key, status: it.status, at: it.at, guest: it.guest || '', note: it.note || '', code: code };
        });
      }
      function inviteRowById(id) {
        var rows = inviteRows();
        for (var i = 0; i < rows.length; i++) {
          if (rows[i].id === id) return rows[i];
        }
        return null;
      }
      /* 生成三分钟后提醒刷新邀请码，避免使用已失效的 NAT 映射。 */
      function inviteAgeText(at) {
        if (!at) return '';
        var sec = Math.max(0, Math.round((Date.now() - at) / 1000));
        if (sec < 60) return '刚生成';
        var min = Math.floor(sec / 60);
        return (sec >= 180 ? '⚠️ ' : '') + min + ' 分钟前';
      }
      function inviteStatusText(r) {
        if (r.status === 'pending') return '⏳ 等回执码 · ' + inviteAgeText(r.at);
        if (r.status === 'answering') return '🔗 正在建立游戏连接…';
        if (r.status === 'used') return '✅ 已使用' + (r.guest ? '—— 客人「' + r.guest + '」' : '');
        return '⚠️ 已失效' + (r.note ? '（' + onlineReason(r.note, '请重新生成邀请码') + '）' : '');
      }
      /* 每行的回执码输入各记各的(粘错不串行) */
      function setAnsText(key, text) {
        setAnsTexts(function (prev) {
          var nx = Object.assign({}, prev);
          nx[key] = text;
          return nx;
        });
      }

      /* 邀请码列表(主机侧,房间大厅里那块):一客一张、可同时挂多张。
       * 每行自带「复制码 / 粘回执码 / 作废」——回执码入口常驻,关弹窗不丢 */
      function renderInviteRow(r) {
        var open = openAns === r.key;
        var live = r.status === 'pending' || r.status === 'answering';
        return h('div', { key: r.id, className: 'nnk-inv-row' },
          h('div', { className: 'nnk-inv-head' },
            e('span', 'nnk-inv-id', '#' + r.id),
            h('span', { className: 'nnk-inv-state' }, (function () {
              var text = inviteStatusText(r), prefix = text.match(/^(?:⏳|🔗|✅|⚠️)/);
              if (r.status === 'pending') return e('span', 'nnk-ui-text', text);
              return prefix ? [e('span', 'nnk-ui-text', prefix[0]), text.slice(prefix[0].length)] : text;
            })()),
            r.code ? h('button', { className: 'nnk-smallbtn', onClick: function () { copyText(r.code) } }, '📋 复制码') : null,
            r.code && r.status === 'pending'
              ? h('button', { className: 'nnk-smallbtn', onClick: function () { setInvPop({ popped: r.id, dismissed: null }) } }, '🔎 再看')
              : null,
            live
              ? h('button', { className: 'nnk-smallbtn', onClick: function () { setOpenAns(open ? null : r.key) } }, open ? '收起粘贴框' : '📨 粘回执码')
              : null,
            live
              ? h('button', { className: 'nnk-smallbtn', onClick: function () { sendCmd('invite_refresh', { kind: 'cancel', id: r.id }) } }, '🗑 作废')
              : null),
          open
            ? h('div', { className: 'nnk-inv-ans' },
              e('div', 'nnk-label', '朋友回发的「回执码」贴到这一行(第 #' + r.id + ' 张码)'),
              h('textarea', { className: 'nnk-textarea nnk-code', value: ansTexts[r.key] || '', onChange: function (ev) { setAnsText(r.key, ev.target.value) }, placeholder: '粘贴这位朋友的回执码…' }),
              h('button', { className: 'nnk-copy', onClick: function () { sendCmd('accept_answer', { id: r.id, code: ansTexts[r.key] || '' }) } }, '🔗 连接'))
            : null);
      }
      function renderInviteCard() {
        var rows = inviteRows();
        var waiting = rows.filter(function (r) { return r.status === 'pending' || r.status === 'answering'; });
        return h('div', { className: 'nnk-inv-box' },
          e('div', 'nnk-label', '邀请码(一客一张,可同时挂多张)'),
          rows.length
            ? rows.map(function (r) { return renderInviteRow(r); })
            : e('div', 'nnk-hint', '还没有邀请码。点下面「生成邀请码」发给朋友，他会进入这个房间。'),
          h('div', { className: 'nnk-row', style: { marginTop: '6px' } },
            h('button', { className: 'nnk-submit', style: { marginTop: '0' }, onClick: function () { sendCmd('invite_refresh', { kind: 'invite' }); setNote('📨 正在生成邀请码…生成后自动弹到屏幕中间'); } }, '📨 生成邀请码'),
            waiting.length ? e('span', 'nnk-hint', '有 ' + waiting.length + ' 张还没收尾') : null),
          e('div', 'nnk-hint', '把整段码发给朋友 → 他回发的「回执码」贴到对应那一行点「连接」。码放太久会失效(超 3 分钟会亮牌)。'));
      }

      /* 房间摘要：主卡和大厅共用成员列表与容量计算。 */
      function roomBrief() {
        var ev0 = onlinePickEvent(evs, 'room_members');
        var d = (ev0 && ev0.data) || {};
        /* 主卡和大厅共用成员数组。缺失或异常数据按空列表处理。 */
        var list = Array.isArray(d.list) ? d.list : [];
        var caps = (d.caps && typeof d.caps === 'object') ? d.caps : MODE_MAX;
        /* 座位数:主机=当前选中模式的上限(点别的模式立刻变),选中的就是房间
         * 当前模式且内核报了真容量(如房间设置改了人数)时用真值;客人=房间真值 */
        var sel = isRoomHost ? roomMode : (d.mode || roomMode);
        var cap = (d.mode === sel && d.capacity) ? d.capacity : (caps[sel] || MODE_MAX[sel] || 8);
        var failed = Boolean(onlineRound && (onlineRound.failed === true || onlineRound.phase === 'failed'));
        var failure = failed ? onlineReason(onlineRound.error, '') : '';
        var loadFailure = failed && ['loading','awaiting-bind','seating','waiting'].indexOf(onlineRound.failedPhase) >= 0;
        return { data: d, list: list, caps: caps, cap: cap, has: !!ev0, failed: failed, failure: failure, failureTitle: loadFailure ? '载入未完成' : '本局已中断', initialRetry: failed && onlineRound.initialRetryAllowed === true };
      }

      /* 房间大厅按房号、座位和操作区排列，客人只读；头像按名字哈希取色。辅助方法使用函数声明，供前面的渲染调用。 */
      function seatColor(name) {
        var s = String(name || '?');
        var h2 = 0;
        for (var i = 0; i < s.length; i++) { h2 = (h2 * 31 + s.charCodeAt(i)) >>> 0; }
        return SEAT_COLORS[h2 % SEAT_COLORS.length];
      }
      function seatAvatar(name) {
        return h('div', { className: 'nnk-seat-avatar', style: { background: seatColor(name) } }, (name || '?').slice(0, 1));
      }
      function hasSignalFailure() {
        var state = bridge.state;
        return !!(state && state.lobbyOpen && state.roomCodeAvailable === false && (state.signalPaths || state.roomSignaling));
      }

      function renderNetworkStatus() {
        var state = bridge.state || {}, paths = state.signalPaths, links = state.peerLinks || [];
        if (!bridgeOnline || bridge.health === 'delayed' || (!paths && !links.length && !hasSignalFailure())) return null;
        var line = { online: '正常', checking: '正在验证', delayed: '心跳超时', offline: '连接中断' };
        var quality = { connected: '正常', interrupted: '连接中断', congested: '发送积压', recovering: '正在恢复座位',
          checking: '测量中', closed: '已断开', slow: '延迟偏高', unstable: '波动较大' };
        return h('div', { className: 'nnk-dash-full nnk-card' },
          e('strong', '', '网络状态'),
          paths ? e('div', 'nnk-hint', '主信令 · ' + (line[paths.primary] || '正在连接') +
            (paths.backup ? '　备用信令 · ' + (line[paths.backup] || '正在连接') : '')) : null,
          hasSignalFailure() ? e('div', 'nnk-hint', '房号暂不可用。已连接的玩家可以继续，等待信令恢复或用邀请码邀请新玩家。') : null,
          links.map(function (link) {
            var kind = link.kind === 'relay' ? 'TURN 中继' : link.route === 'ipv6' ? 'IPv6 直连' :
              link.route === 'adapter' ? '虚拟网卡' : link.kind === 'p2p' ? '打洞直连' :
              link.kind === 'direct' ? '直连' : '';
            var samples = [quality[link.state] || '测量中', kind];
            if (Number.isFinite(link.rtt)) samples.push('往返 ' + link.rtt + ' ms');
            if (Number.isFinite(link.variation)) samples.push('近期波动 ' + link.variation + ' ms');
            if (link.timeouts > 0) samples.push('近期探测超时 ' + link.timeouts + ' 次');
            return h('div', { key: link.peerId, className: 'nnk-row', 'data-nnk-peer-link': true },
              h('b', { 'data-nnk-literal': true }, link.peerLabel || '对方'), e('span', 'nnk-hint', samples.filter(Boolean).join(' · ')));
          }));
      }

      function renderSeatRecovery() {
        var pending = bridge.state && bridge.state.seatRecoveries;
        if (!Array.isArray(pending) || !pending.length) return null;
        return h('div', { className: 'nnk-dash-full nnk-card' },
          e('strong', '', '正在恢复原座位'),
          e('div', 'nnk-hint', '请保留游戏窗口和联机助手，不用重新进房。游戏仍在计时，若超时被移出座位，将无法恢复。'),
          pending.map(function (row) {
            var host = row.role === 'host', manual = row.mode === 'invite';
            var seconds = Math.max(0, Math.ceil((row.until - Date.now()) / 1000));
            var disabled = !bridgeOnline || !seconds;
            var title = !bridgeOnline ? '等待内核恢复在线' : !seconds ? '等待内核确认结果' :
              (manual ? '手动恢复' : '正在自动重连') + '，剩余 ' + seconds + ' 秒';
            return h('div', { key: row.recoveryId },
              e('div', '', (row.peerLabel || '对方') + ' · ' + title),
              !manual && !disabled ? h('button', { className: 'nnk-smallbtn', type: 'button', onClick: function () {
                if (window.confirm('房主和这位客机都要切换到恢复码。将停止本次自动重连，剩余时间不变。确认切换？')) {
                  sendCmd('manual_seat', { peerId: row.peerId, recoveryId: row.recoveryId });
                }
              } }, '改用恢复码') : null,
              manual && !disabled ? h('div', null,
                e('div', 'nnk-hint', host ? '将恢复码发给这位客机，再粘贴他返回的回执。' : '粘贴房主发来的恢复码，再将生成的回执发给房主。'),
                row.code ? h('div', { className: 'nnk-row' },
                  h('input', { className: 'nnk-input', readOnly: true, value: row.code, 'aria-label': host ? '座位恢复码' : '恢复回执',
                    onFocus: function (ev) { ev.currentTarget.select() } }),
                  h('button', { type: 'button', className: 'nnk-copy', onClick: function () { copyText(row.code) } },
                    host ? '复制座位恢复码' : '复制恢复回执')) : host ? e('div', 'nnk-hint', '正在生成恢复码…') : null,
                (host ? row.code : !row.code) ? h('form', { className: 'nnk-row', onSubmit: function (ev) {
                  ev.preventDefault();
                  var code = ev.currentTarget.elements.namedItem('seatCode').value.trim();
                  sendCmd('resume_seat', { peerId: row.peerId, recoveryId: row.recoveryId, code: code });
                } },
                  h('input', { className: 'nnk-input', type: 'text', autoComplete: 'off', name: 'seatCode', required: true,
                    maxLength: 100006, placeholder: host ? '粘贴恢复回执' : '粘贴座位恢复码' }),
                  h('button', { type: 'submit', className: 'nnk-smallbtn' }, host ? '接收恢复回执' : '生成恢复回执')) : null) : null);
          }));
      }
      function renderRoomModal() {
        var brief = roomBrief();
        var mData = brief.data;
        var cap = brief.cap;
        var capFor = function (m) { return brief.caps[m] || MODE_MAX[m] || 8; };
        /* 成员分席:排队的人不占容量席位,排在成员后面;空位=容量-已占席人数
         * (成员表走心跳透传,list 的形状防护在 roomBrief 里统一做) */
        var mList = brief.list;
        var progress = isRoomHost && onlineRound && onlineRound.phase === 'waiting' && !brief.failed &&
          bridge.state && Array.isArray(bridge.state.members) ? bridge.state.members : [];
        var pendingSeats = progress.filter(function (p) { return p && p.phase === 'paused'; });
        function seatStatus(mm) {
          if (brief.failed) return '⚠️ ' + brief.failureTitle;
          if (mm.entered) return '✅ 已进入';
          var p = mm.peerId && progress.find(function (row) { return row && row.peerId === mm.peerId; });
          if (!p) return '⏳ 等待载入';
          if (p.slow) return '载入较慢';
          return ({ accepted: '打开游戏中', binding: '连接游戏中', 'awaiting-bind-ready': '等待游戏响应',
            seating: '正在入座', confirming: '确认座位中', activating: '确认座位中', entered: '✅ 已进入',
            paused: '载入暂停', releasing: '释放名额中' })[p.phase] || '等待载入';
        }
        var sName = function (mm) { return (mm && mm.name) || '客人'; };
        var seated = mList.filter(function (mm) { return mm && !mm.queued; });
        var queuedList = mList.filter(function (mm) { return mm && mm.queued; });
        var empties = Math.max(0, cap - seated.length);
        var hostEntered = !brief.failed && mList.some(function (mm) { return mm && mm.role === 'host' && mm.entered; });
        var seats = seated.map(function (mm, i) {
          var isHost = mm.role === 'host';
          return h('div', { key: 'm' + i, className: 'nnk-seat' + (isHost ? ' nnk-seat-host' : '') },
            seatAvatar(sName(mm)),
            h('div', { className: 'nnk-seat-name', title: sName(mm) }, isHost ? e('span', 'nnk-ui-text', '👑 ') : null, sName(mm)),
            e('div', 'nnk-seat-state', seatStatus(mm)));
        }).concat(Array.apply(null, Array(empties)).map(function (_, i) {
          return h('div', { key: 'e' + i, className: 'nnk-seat nnk-seat-empty' },
            h('div', { className: 'nnk-seat-avatar nnk-ui-text' }, '🪑'),
            e('div', 'nnk-seat-state', '空位'));
        }));
        return h(ModalFrame, { title: 'NONAME-KIT 插件房间', returnFocusRef: roomOpenerRef, onClose: function () { setRoomPopupOpen(false) } },
            h('div', { className: 'nnk-rm-head' },
              e('div', 'nnk-modal-title', '🏛 NONAME-KIT 插件房间'),
              e('span', 'nnk-badge', brief.failed ? '⚠️ ' + brief.failureTitle : !brief.has ? '同步中…' : (hostEntered ? '✅ 游戏房间已建好' : seated.length + '/' + cap + ' 人在房'))),
            /* 房号牌:大号等宽 + 一键复制 */
            h('div', { className: 'nnk-rm-code' },
              e('span', 'nnk-rm-codelabel', roomCode ? '房号' : '加入方式'),
              e('span', 'nnk-rm-codeval', roomCode || (bridge.state && bridge.state.lobbyOpen === true && bridge.state.roomCodeAvailable === false ? (hasSignalFailure() ? '房号暂不可用' : '通过邀请码加入') : onlineRoom && onlineRoom.complete ? '原连接房间' : '…')),
              roomCode ? h('button', { className: 'nnk-copy', onClick: function () { copyText(roomCode) } }, '📋 复制') : null),
            renderNetworkStatus(),
            renderSeatRecovery(),
            /* 座位网格:成员 → 排队 → 空位;成员表还没到就显示同步中,
             * 不摆一排空位让人误以为房间是空的 */
            brief.has
              ? h('div', { className: 'nnk-rm-seats' }, seats)
              : e('div', 'nnk-hint', '正在同步房间信息…一秒内就位。'),
            brief.failed ? h('div', { className: 'nnk-err', 'data-nnk-round-failure': true },
              e('div', null, brief.failure || brief.failureTitle + '，请查看本次错误记录。'),
              e('div', 'nnk-hint', '先处理本次错误并核对包体检；仍有效的原连接继续保留。' + (onlineNext && onlineNext.retryAvailable ? '本次续局请使用明确重试入口。' : brief.initialRetry ? '旧窗口回收、文件状态确认后，可由房主再次点击载入到游戏。' : '本局不能通过首次载入恢复；没有可用重试入口时，请结束原会话后重新建房。'))) : null,
            pendingSeats.map(function (p) {
              var who = mList.find(function (row) { return row && row.peerId === p.peerId; });
              return h('div', { key: p.peerId, className: 'nnk-hint' },
                (who && who.name || '客机 ' + p.slot) + ' 载入暂停，其他座位已保留。',
                p.retryAttempt && onlineRound.operationId ? h('button', {
                  className: 'nnk-smallbtn', disabled: !bridgeOnline || !!bridge.state.transferBusy,
                  onClick: function () {
                    sendCmd('retry_peer', { peerId: p.peerId, operationId: onlineRound.operationId, seatAttempt: p.retryAttempt });
                  }
                }, '单独重试载入') : '请该玩家退出房间后重新加入。');
            }),
            queuedList.length ? h('div', {},
              e('div', 'nnk-label', '排队等待(' + queuedList.length + ' 人)'),
              h('div', { className: 'nnk-rm-queue' }, queuedList.map(function (mm, i) {
                return h('div', { key: 'q' + i, className: 'nnk-seat nnk-seat-queued' },
                  seatAvatar(sName(mm)),
                  h('div', { className: 'nnk-seat-name', title: sName(mm) }, sName(mm)),
                  e('div', 'nnk-seat-state', '🚏 排队中'));
              }))) : null,
            /* 操作区:主机换模式+载入;客人只读 */
            h('div', { className: 'nnk-rm-ops' },
              isRoomHost
                ? h('div', {},
                  e('div', 'nnk-label', '模式(应用到下一次载入)'),
                  h('div', { className: 'nnk-radios' },
                    ONLINE_MODES.map(function (m) {
                      return h('label', { key: m.id, className: 'nnk-radio' + (roomMode === m.id ? ' nnk-radio-on' : '') },
                        h('input', { type: 'radio', name: onlineScope + '-room-mode', checked: roomMode === m.id, onChange: function () { setRoomMode(m.id); sendCmd('set_mode', { mode: m.id }); } }),
                        m.name + '(最多 ' + capFor(m.id) + ' 人)');
                    })),
                  h('button', { className: 'nnk-submit', disabled: !bridgeOnline || pendingSeats.length > 0 || brief.failed && !brief.initialRetry || onlineRound && ['playing','settling','settled','returning','preparing','loading','seating'].indexOf(onlineRound.phase) >= 0 || onlineNext && onlineNext.retryAvailable, onClick: function () { sendCmd('restart_room', { mode: roomMode }); setNote('正在按所选模式载入游戏，原连接保持…'); } }, '🚀 载入到游戏(按所选模式)'),
                  onlineNext && onlineNext.retryAvailable ? h('button', { className: 'nnk-copy', disabled: !bridgeOnline, onClick: function () { sendCmd('retry_round', {}); setNote('正在明确重试本次新局载入；原连接保持。'); } }, '明确重试本次载入(一次)') : null,
                  e('div', 'nnk-hint', '结算后点击“返回插件房间”。在这里调整模式，再点“载入到游戏”；客人自动跟随，原连接保持。'),
                  /* 邀请码列表常驻这里:码随时可复制、回执码随时可粘,不依赖弹窗 */
                  roomCode || bridge.state && bridge.state.lobbyOpen === true ? renderInviteCard() : null)
                : e('div', 'nnk-hint', brief.failed ? brief.failureTitle + '。请先核对上方错误、包体检和文件恢复状态；由房主按可用入口操作。' : '这里是客机的插件房间。先核对包体检；模式与载入由房主操作，他点「载入到游戏」后，你会自动跟着进房。')),
            renderManifestCard(evs, isRoomHost, true),
            renderBatchProposals(),
            e('div', 'nnk-hint', '解散或退出会结束当前联机会话并关闭原连接；下次联机需重新加入。'),
            note && (note.indexOf('正在退出') === 0 || note.indexOf('正在重新体检') === 0 || note.indexOf('❌') === 0) ? e('div', note.indexOf('❌') === 0 ? 'nnk-err' : 'nnk-hint', note) : null,
            h('div', { className: 'nnk-modal-actions' },
              h('button', { className: 'nnk-copy nnk-danger', onClick: function () { leaveRoom(isRoomHost) } }, isRoomHost ? '🗑 解散房间' : '🚪 退出房间'),
              h('button', { className: 'nnk-copy', onClick: function () { setRoomPopupOpen(false) } }, '收起(连接继续保持,可随时再打开)')));
      }

      function renderOnlinePanel() {
        var roomSignalLost = hasSignalFailure();
        var noCodeText = roomSignalLost ? '房号暂不可用' : '通过邀请码加入';
        var activityRows = onlineActivityRows(bridge, evs).filter(function (row) { return !issuesOnly[0] || row.issue; }).slice(0, 20);
        var network = bridge.cfg?.network || {};
        var unsaved = identityEdited || idSave?.pending || sigUrl !== sigSavedUrl ||
          (transferLimitDraft !== null && transferLimitDraft !== transferLimitCfg) ||
          ['url', 'username', 'credential', 'backup'].some(function (key) {
            var value = netDraftState[0][key];
            return value != null && value !== (network[key] || '');
          });
        return h('div', { className: 'nnk-dash nnk-online-dashboard', 'data-nnk-draft': unsaved ? '联机设置' : undefined },
        h('div', { className: 'nnk-card nnk-dash-full nnk-online-notice' },
          h('b', { className: 'nnk-ui-text', style: { color: 'var(--dsw-alias-state-warning-primary, #b8860b)' } }, '⚠️ 联机功能仅适配官方版无名杀(无 UI 美化),第三方套壳尽力而为:'),
          h('a', { href: 'https://github.com/libnoname/noname', target: '_blank', rel: 'noopener', style: { color: 'var(--dsw-alias-brand-primary)', marginLeft: '6px' } }, 'github.com/libnoname/noname'),
          e('div', 'nnk-hint', '建议联机双方尽量使用相同版本的官方无名杀，以减少兼容性问题；不同小版本仍可尝试联机。')),
        h('div', { className: 'nnk-card nnk-dash-full nnk-online-status' },
          e('div', 'nnk-online-title', h('b', { className: 'nnk-ui-text' }, '🌐 联机助手'),
            h('button', { className: 'nnk-smallbtn', onClick: exportDiagnostics }, '导出诊断报告')),
          diagState[0] ? h('div', { className: 'nnk-online-report' },
            h('b', null, '诊断摘要 · ' + diagState[0].time),
            h('div', { className: 'nnk-hint', style: { whiteSpace: 'pre-line' }, 'data-nnk-literal': true }, diagState[0].summary),
            e('div', 'nnk-row',
              h('button', { className: 'nnk-smallbtn', onClick: function () { copyText(diagState[0].summary); } }, '复制摘要'),
              h('button', { className: 'nnk-smallbtn', onClick: function () { diagState[1](''); } }, '收起报告')),
            h('details', { className: 'nnk-hint' }, h('summary', null, '查看完整报告（仅在本机生成）'),
              h('textarea', { readOnly: true, rows: 7, style: { width: '100%' }, value: diagState[0].json, onFocus: function (ev) { ev.target.select(); } }))) : null,
          onlineStatusHint(bridge) ? e('div', 'nnk-hint', onlineStatusHint(bridge)) : null,
          status.batchRecovery && status.batchRecovery.status!=='none'
            ? h('div', {className:'nnk-err'},
                e('div', null, '补传批次尚未完成恢复，安装和普通扩展写入已暂停。离线恢复不需要连接房主或启动游戏。'),
                status.batchRecovery.error ? e('div', null, status.batchRecovery.error) : null,
                h('button', {className:'nnk-smallbtn', disabled:installBusy, onClick:recoverBatch}, '恢复完整批次'))
            : null,
          !status.active
            ? e('div', 'nnk-hint', status.savedDir
                ? '游戏目录已保存过,但本实例启动在先——重启 dsh 生效,或在「⚙ 设置」重新保存(立即生效)。'
                : '还没配置游戏目录——先到「⚙ 设置」页配好,再回来装内核。')
            : kernelBad
              ? h('div', {}, e('div', 'nnk-err', '❌ ' + ((kernel && kernel.error) || '内核状态未知')), h('button', { className: 'nnk-smallbtn', disabled: true, title: '请先确认游戏目录与内核状态' }, '绑定到此 DSH'))
              : h('div', { className: 'nnk-online-runtime' },
                kernel.state === 'missing' ? e('div', 'nnk-hint', '内核未安装,点下面按钮安装。')
                  : kernel.state === 'stale' ? h('div', {},
                      e('div', kernelRepair ? 'nnk-err' : 'nnk-hint', kernel.error || (kernel.recoveryPending ? '上次内核安装尚未恢复完成，请关闭游戏后修复内核。' : '内核内容有差异，同步时会自动备份，重启游戏后即可生效。')),
                      kernelRepair ? e('div', 'nnk-hint', '确认游戏已关闭、目录与权限正常后可修复内核；会备份原内核，完成后请完全退出并重启无名杀。') : null)
                    : e('div', 'nnk-ok', '✅ 内核已安装' + (bridge.kernelVersion ? '(v' + bridge.kernelVersion + ')' : '') + (kernel.comparison === 'line_endings_only' ? '（仅换行格式不同，无需更新）' : '')),
                status.runtimeStatus === 'restart_required'
                  ? e('div', 'nnk-err', kernel.state === 'ok'
                      ? '⚠️ 磁盘内核已就绪，当前运行状态尚未就绪。请完全退出并重启无名杀，使游戏加载已安装内核；无需重复安装。'
                      : '⚠️ 运行内核状态尚未确认。请先核对磁盘内核状态；如需同步或修复，会备份原内核，完成后请完全退出并重启无名杀。')
                  : bridge.cfg && bridge.cfg.autoTransfer === false
                    ? e('div', 'nnk-hint', '本机已关闭自动补传，可自行安装扩展后重新体检。')
                    : bridge.state && bridge.state.transferAvailable === true
                      ? e('div', 'nnk-ok', '自动补传已就绪；客机逐批确认后接收并更新扩展，成功后自动启用，完整重启无名杀后生效。')
                      : status.runtimeStatus === 'b0_active'
                        ? e('div', 'nnk-ok', '🛡 旧版补传已停用(运行标识:' + bridge.kernelBuild + ')')
                        : null,
                h('div', { className: 'nnk-row' },
                  kernel.state !== 'ok'
                    ? h('button', { className: 'nnk-submit', style: { marginTop: '0' }, disabled: installBusy || !!(status.batchRecovery && status.batchRecovery.status!=='none'), onClick: installKernel }, kernel.state === 'stale' ? (kernelRepair ? '🛠 修复内核' : '🔄 同步内核') : '📦 安装内核')
                    : status.runtimeStatus === 'restart_required' ? null
                      : h('button', { className: 'nnk-smallbtn', disabled: installBusy || !!(status.batchRecovery && status.batchRecovery.status!=='none'), onClick: installKernel }, '🔁 重装内核'),
                  h('button', { className: 'nnk-smallbtn', disabled: installBusy || kernel.state === 'missing' || kernel.state === 'unknown' || !!(status.batchRecovery && status.batchRecovery.status !== 'none'), onClick: bindKernelBridge }, '绑定到此 DSH')),
                h('div', { className: 'nnk-phaseline' },
                  bridgeLimited
                    ? e('span', 'nnk-hint', '内核已连接，但房间状态不完整。暂时无法操作，状态恢复后会自动继续。')
                    : bridgeOnline ? e('span', 'nnk-ok', '🟢 内核在线(游戏运行中)')
                    : bridge.health === 'delayed' ? null : e('span', 'nnk-hint', onlineKernelOfflineHint(kernel, location, status.bridgePort, status.bridgeError, bridge.startup))),
                (bridgeOnline && bridge.cfg && Array.isArray(bridge.cfg.virtualIps) && bridge.cfg.virtualIps.length)
                  ? e('div', 'nnk-ok', '🛰 直连地址已就绪:' + bridge.cfg.virtualIps.join('、') + '（虚拟网卡或公网 IPv6 候选，实际互通情况可在「联机前检测」中确认）')
                  : null,
                /* 兼容只上报单条线路的旧内核。 */
                (function () {
                  var link = bridge.cfg && bridge.cfg.link;
                  if (!link || !link.kind || bridge.state && bridge.state.peerLinks && bridge.state.peerLinks.length) return null;
                  /* 内核离线后仍有上一份配置快照。线路只有在线时才视为当前值。 */
                  if (!bridgeOnline) return null;
                  var kindText = link.kind === 'relay' ? '中继' : link.route === 'ipv6' ? 'IPv6 直连' :
                    link.route === 'adapter' ? '虚拟网卡' : link.kind === 'direct' ? '直连'
                    : link.kind === 'p2p' ? '打洞直连' : '测量中';
                  var rtt = typeof link.rtt === 'number' ? link.rtt : null;
                  var slow = rtt !== null && rtt > 400;
                  return e('div', slow ? 'nnk-hint' : 'nnk-ok',
                    '🔗 当前线路:' + kindText + (rtt !== null ? ' · 往返 ' + rtt + 'ms' : '') + (slow ? ' · 延迟偏高' : ''));
                })(),
                bridgeOnline && bridge.health !== 'delayed' && phase !== 'idle'
                  ? e('div', 'nnk-hint', '当前状态:' + phaseText + (roomCode ? '(房号 ' + roomCode + ')' : ''))
                  : null)),
        roomPopupOpen && roomAvailable ? null : renderNetworkStatus(),
        roomPopupOpen && roomAvailable ? null : renderSeatRecovery(),
        status.active && (!kernel || kernel.state !== 'ok')
          ? renderFoldCard('identity', '👤 人物标识', renderIdentityCard, true) : null,
        status.active && kernel && kernel.state === 'ok'
          ? [
            /* 两栏分别使用纵向 flex 容器，使各自卡片独立紧密排列，不受另一栏展开高度影响。 */
            h('div', { key: 'col-host', className: 'nnk-col nnk-online-actions' },
            h('div', { className: 'nnk-card nnk-online-primary' },
              e('div', 'nnk-online-title', h('b', { className: 'nnk-ui-text' }, '🏠 我要当主机')),
              e('div', 'nnk-hint', '可用房号创建，也可直接「邀请码建房」。在房间大厅选模式、载入到游戏，大家自动进入。开局/禁将在游戏里点。'),
              h('div', { className: 'nnk-row' },
                h('button', { className: 'nnk-submit', style: { marginTop: '0' }, disabled: roomCreateDisabled, onClick: function () { sendCmd('create_room', { mode: roomMode }); setRoomPopupOpen(true) } }, '🏛 创建 P2P 房间'),
                h('button', { className: 'nnk-copy', style: { marginTop: '0' }, disabled: roomCreateDisabled, onClick: function () { sendCmd('create_room', { mode: roomMode, signaling: 'invite' }); setRoomPopupOpen(true) } }, '邀请码建房'),
                lobbyOpen && !roomCodeAvailable && isRoomHost && !roomSignalLost
                  ? h('button', { className: 'nnk-copy', style: { marginTop: '0' }, disabled: !bridgeOnline || !!roomBusy || !!(onlineRound && !onlineRound.failed), title: onlineRound && !onlineRound.failed ? '本次对局会话仍在；如需房号，请结束会话后重新建房。邀请码和原连接仍可用。' : '', onClick: function () { sendCmd('create_room', { mode: roomMode, signaling: 'mqtt' }); } }, '启用房号')
                  : null,
                /* 邀请码属于当前大厅，一客一张；是否公开房号不影响邀请码与回执操作。 */
                (lobbyOpen || roomCode) && isRoomHost && phase !== 'host_booting'
                  ? h('button', { className: 'nnk-copy', style: { marginTop: '0' }, onClick: function () { sendCmd('invite_refresh', { kind: 'invite' }) } }, '📨 生成邀请码')
                  : null,
                roomCode && isRoomHost && (phase === 'room_open' || phase === 'mqtt_waiting' || phase === 'hosting')
                  ? h('button', { className: 'nnk-copy', style: { marginTop: '0' }, onClick: function () { sendCmd('invite_refresh') } }, '♻️ 换一个房号')
                  : null),
              !bridge.online ? e('div', 'nnk-hint', '收到游戏心跳后即可建房。') : null,
              roomAvailable && isRoomHost && !roomPopupOpen
                ? h('div', { className: 'nnk-row', style: { marginTop: '8px' } },
                  h('button', { ref: roomOpenerRef, className: 'nnk-copy', style: { marginTop: '0' }, onClick: function () { setRoomPopupOpen(true) } }, (function () {
                    var b = roomBrief();
                    var seatedN = b.list.filter(function (mm) { return mm && !mm.queued; }).length;
                    return '🏛 插件房间(' + (roomCode ? '房号 ' + roomCode : lobbyOpen && !roomCodeAvailable ? noCodeText : '原连接') + ' · ' + seatedN + '/' + b.cap + ' 人)';
                  })()),
                  h('button', { className: 'nnk-copy nnk-danger', style: { marginTop: '0' }, onClick: function () { leaveRoom(true) } }, '🗑 解散'))
                : null,
              /* 邀请码:列表常驻在「房间大厅」里,这里给汇总入口——有码在等结果时
               * 一眼看到有几张,点它直接打开大厅并展开第一张的「粘回执码」 */
              (lobbyOpen || roomCode) && isRoomHost && (function () {
                var rows = inviteRows();
                var pend = rows.filter(function (r) { return r.status === 'pending'; });
                var answering = rows.filter(function (r) { return r.status === 'answering'; });
                if (!pend.length && !answering.length) return null;
                return h('button', { className: 'nnk-copy', style: { marginTop: '8px' }, onClick: function () {
                  if (pend.length) setOpenAns(pend[0].key);
                  setRoomPopupOpen(true);
                } }, '📨 ' + (pend.length ? pend.length + ' 张邀请码等回执码' + (answering.length ? '(另 ' + answering.length + ' 张在打通)' : '') : answering.length + ' 张邀请码正在打通') + ' → 去粘贴/复制');
              })()),
            h('div', { className: 'nnk-card nnk-online-primary' },
              e('div', 'nnk-online-title', h('b', { className: 'nnk-ui-text' }, '🔗 我要加入')),
              e('div', 'nnk-hint', '客机入口就在 DSH 的本页：先启动无名杀并启用联机助手，再在下方输入房主的 6 位房号。连接后进入插件房间，先核对包体检，再等房主载入；无需到游戏里另找加入按钮。'),
              h('input', { className: 'nnk-input', value: roomText, maxLength: 6, onChange: function (ev) { setRoomText(ev.target.value.toUpperCase()) }, placeholder: '输入 6 位房号,如 AB2C9X', style: { textTransform: 'uppercase', letterSpacing: '4px', fontSize: '16px' } }),
              h('button', { className: 'nnk-copy', disabled: !bridgeOnline || hostFlow || guestFlow, onClick: function () { sendCmd('join_room', { code: roomText }) } }, '🚪 加入房间'),
              (guestFlow || bridge.role === 'guest') && !isRoomHost && roomAvailable
                ? h('div', { className: 'nnk-row', style: { marginTop: '8px' } },
                  h('button', { ref: roomOpenerRef, className: 'nnk-copy', style: { marginTop: '0' }, onClick: function () { setRoomPopupOpen(true) } }, (function () {
                    var b = roomBrief();
                    var seatedN = b.list.filter(function (mm) { return mm && !mm.queued; }).length;
                    return '🏛 插件房间(' + (roomCode ? '房号 ' + roomCode : lobbyOpen && !roomCodeAvailable ? noCodeText : '原连接') + ' · ' + seatedN + '/' + b.cap + ' 人)';
                  })()),
                  h('button', { className: 'nnk-copy nnk-danger', style: { marginTop: '0' }, onClick: function () { leaveRoom(false) } }, '🚪 退出'))
                : null,
              showInviteFallback
                ? h('div', {},
                  e('div', 'nnk-label', '粘贴房主的邀请码'),
                  e('div', 'nnk-hint', '房主可以直接用邀请码建房，也可以给已公开房号的房间生成邀请码；加入后都在大厅等房主载入。'),
                  h('textarea', { className: 'nnk-textarea nnk-code', value: offerText, onChange: function (ev) { setOfferText(ev.target.value) }, placeholder: '粘贴房主的邀请码…' }),
                  h('div', { className: 'nnk-row', style: { marginTop: '0' } },
                    h('button', { className: 'nnk-copy', disabled: !bridgeOnline || hostFlow || guestFlow, onClick: function () { sendCmd('join_invite', { code: offerText }) } }, '生成回执码'),
                    /* 重新来过:清掉当前这一轮的会话与输入,重新贴一张新码(房主换了码、
                     * 或自己贴错时不用等超时,也不用刷新页面)。已经进了游戏/正在进房
                     * 时不摆这个按钮——那时点它等于"退游戏重来",不该藏在弹窗化流程里 */
                    (phase === 'joining' || phase === 'answer_ready' || phase === 'lobby_waiting' || phase === 'queued')
                      ? h('button', { className: 'nnk-copy', disabled: !bridgeOnline, onClick: function () {
                        sendCmd('cancel');
                        setOfferText('');
                        setNote('↺ 已清空,重新粘贴房主的新邀请码即可');
                      } }, '↺ 重新来过')
                      : null,
                    (guestFlow && !roomAvailable)
                      ? h('button', { className: 'nnk-copy', disabled: !bridgeOnline, onClick: function () { leaveRoom(false) } }, '✖ 取消加入')
                      : null),
                  answerEv
                    ? h('div', { style: { marginTop: '10px' } },
                      e('div', 'nnk-label', '回执码(发回给房主)'),
                      codeAgeText(answerEv.ts) ? h('div', { className: 'nnk-hint', style: { color: 'var(--dsw-alias-state-warning-primary, #b8860b)' } }, codeAgeText(answerEv.ts)) : null,
                      h('textarea', { className: 'nnk-textarea nnk-code', readOnly: true, value: (answerEv.data && answerEv.data.code) || '' }),
                      h('div', { className: 'nnk-row', style: { marginTop: '0' } },
                        h('button', { className: 'nnk-copy', onClick: function () { copyText((answerEv.data && answerEv.data.code) || '') } }, '📋 复制回执码'),
                        h('button', { className: 'nnk-copy', onClick: function () { setAnswerPopupDismissed('') } }, '🔎 再看一次')))
                    : null)
                : h('button', { className: 'nnk-copy', onClick: function () { setShowInviteFallback(true) } }, '📨 收到邀请码?从这里加入…')),
            /* 将主机、加入和配置折叠卡放入同一列，按本列内容高度紧密排列。 */
            phase === 'idle' && !bridge.state?.lobbyOpen ? renderFoldCard('check', '联机前检测与房主推荐', renderNetworkCheck) : null,
            renderFoldCard('identity', '👤 人物标识', function () { return renderIdentityCard() }),
            renderFoldCard('signaling', '📡 信令服务器', function () { return renderSignalingCard() }),
            renderFoldCard('network', '高级网络设置', renderNetworkSettings)),
            h('div', { key: 'col-info', className: 'nnk-col nnk-online-diagnostics' },
            h('div', { className: 'nnk-card nnk-online-events' },
              e('div', 'nnk-online-title', h('b', { className: 'nnk-ui-text' }, '📡 联机日志'),
                h('button', { className: 'nnk-smallbtn', 'aria-pressed': issuesOnly[0], onClick: function () { issuesOnly[1](!issuesOnly[0]); } },
                  issuesOnly[0] ? '查看全部' : '只看异常')),
              (!bridge.online || bridge.health === 'delayed') && activityRows.length ? e('div', 'nnk-hint', bridge.health === 'delayed' ? '心跳延迟，以下为上次收到的动态。' : '内核离线，以下为历史动态。') : null,
              h('div', { className: 'nnk-log' }, activityRows.length
                ? activityRows.map(function (row) {
                  return h('div', { key: row.key, className: 'nnk-log-row' },
                    h('div', { className: 'nnk-log-time' }, row.time,
                      row.previousSession ? h('span', null, '历史') : null, row.issue ? h('strong', null, '异常') : null),
                    h('div', { className: 'nnk-break' }, row.text,
                      row.detail ? h('details', { className: 'nnk-hint' }, h('summary', null, '查看错误详情'),
                        h('span', { 'data-nnk-literal': true }, row.detail)) : null));
                })
                : h('div', { className: 'nnk-hint' }, issuesOnly[0] ? '近期日志中没有异常。' : '暂无联机记录。'))),
            renderBatchProposals(),
            renderManifestCard(evs, hostFlow, false, !roomPopupOpen),
            renderFoldCard('help', '📖 怎么用', function () { return h('div', {},
              e('div', 'nnk-hint',
                '0.【官方版一次性】设置→通用→打开「自动导入扩展」→重载,否则扩展列表里没有「联机助手」。\n' +
                '1. 两边都装插件、配好目录;本页点「📦 安装内核」→ 游戏扩展菜单给「联机助手」点「启」→ 重载。\n' +
                '2. 主机:「创建 P2P 房间」使用房号，也可直接「邀请码建房」，无需先连信令服务器。等客人加入并核对包体检，再在大厅选模式点「载入到游戏」；客人在 DSH 本页输入房号或粘贴邀请码。已建房间也可继续生成邀请码，私有大厅可点「启用房号」。结算后点“返回插件房间”，房主可换模式，再点“载入到游戏”，客人自动跟随，原连接保持。\n' +
                '3. 主机在游戏里点「开始游戏」。禁将/包/人数在等待房间右上角「房间设置」改,点「启」广播全房。'),
              e('div', 'nnk-hint', '房号通过加密信令交换连接信息，邀请码由双方手动交换。两种入口都进入同一个插件房间。默认直连，需要中继时可在「高级网络设置」配置自己的 TURN 服务器。')) }))]
          : null,
        note ? h('div', { className: 'nnk-dash-full ' + (note.indexOf('❌') === 0 ? 'nnk-err' : (note.indexOf('✅') === 0 ? 'nnk-ok' : '')) }, note) : null,
        roomPopupOpen && roomAvailable ? renderRoomModal() : null,
        /* 新码弹窗(按行号):生成后自动弹一次;误触收起不影响——列表里随时能复制,
         * 那行的「🔎 再看」也能重开 */
        (function () {
          var row = invPop.popped && invPop.dismissed !== invPop.popped ? inviteRowById(invPop.popped) : null;
          return row && row.status === 'pending' && row.code ? renderInviteModal(row) : null;
        })(),
        phase === 'answer_ready' && answerEv && (answerEv.data && answerEv.data.code) && answerPopupDismissed !== answerEv.data.code
          ? renderAnswerModal(answerEv) : null
        );
      }
    }

    // 教程独立于工坊页签，打开时保留表单、任务反馈和工作台的当前位置。
    function TutorialEntry(props) {
      var open = React.useState(false);
      var last = React.useRef('');
      var stop = function (ev) { ev.stopPropagation() };
      return h(React.Fragment, null,
        h('button', {
          type: 'button', className: props.className || 'nnk-help-open', title: '使用教程',
          'aria-label': '使用教程', 'aria-haspopup': 'dialog', onMouseDown: stop, onDoubleClick: stop,
          onClick: function () { open[1](true) },
        }, props.children || '📖 使用教程'),
        open[0] ? h(TutorialWindow, { last: last, close: function () { open[1](false) }, stop: stop }) : null);
    }
    function TutorialWindow(props) {
      var dialog = React.useRef(null);
      var reader = React.useState(null);
      var failed = React.useState(false);
      var attempt = React.useState(0);
      var retry = attempt[0] ? '?retry=' + attempt[0] : '';
      React.useLayoutEffect(function () {
        var el = dialog.current;
        el.showModal();
        return function () { el.close() };
      }, []);
      React.useEffect(function () {
        var controller = new AbortController();
        var signal = controller.signal;
        Promise.all([
          import('/noname-kit-api/tutorial/tutorial.js' + retry),
          fetch('/noname-kit-api/tutorial/index.md', { signal: signal }).then(function (r) {
            if (!r.ok) throw new Error('无法读取教程');
            return r.text();
          }),
        ]).then(function (parts) {
          if (signal.aborted) return;
          var Page = parts[0].createReader(React, parts[1]);
          reader[1](function () { return Page });
        }).catch(function () { if (!signal.aborted) failed[1](true) });
        return function () { controller.abort() };
      }, [attempt[0]]);
      return h('dialog', {
        className: 'nnk-guide', ref: dialog, 'aria-label': '使用教程', title: '',
        onCancel: function (ev) { ev.preventDefault(); props.close() },
        onMouseDown: props.stop, onDoubleClick: props.stop, onKeyDown: props.stop,
        onClick: function (ev) { if (ev.target === dialog.current) props.close() },
      },
      h('link', { key: retry, rel: 'stylesheet', href: '/noname-kit-api/tutorial/tutorial.css' + retry, onError: function () { failed[1](true) } }),
      reader[0] && !failed[0] ? h(reader[0], { last: props.last, close: props.close }) :
        h('div', { className: 'nnk-guide-loading' },
          h('span', { role: 'status' }, failed[0] ? '教程加载失败，请检查插件是否安装完整。' : '正在打开使用教程…'),
          failed[0] ? h('button', { type: 'button', className: 'nnk-smallbtn', onClick: function () { reader[1](null); failed[1](false); attempt[1](attempt[0] + 1) } }, '重试') : null,
          h('button', { type: 'button', className: 'nnk-smallbtn', onClick: props.close }, '关闭教程')));
    }

    // ── 工坊页(五个子页签:任务 / 任务列表 / 历史 / 联机 / 设置) ───
    function WorkshopView(props) {
      var sessionId = props.sessionId;
      // Hooks 规则:所有 hook 必须在任何条件返回之前声明
      var ready = React.useState(null); // null=检测中, false=需初始化, true=正常
      var phase = ready[0], setPhase = ready[1];
      var viewId = React.useId();
      var tab = React.useState('new');
      var active = tab[0], setActive = tab[1];
      React.useEffect(function () {
        fetch('/noname-kit-api/status').then(function (r) { return r.json() }).then(function (status) {
          setPhase(Boolean(status.active));
        }, function () { setPhase(true) }); // 服务不可用时照常显示,工具会自行报错
      }, []);
      React.useEffect(function () {
        // 未配置游戏目录时默认落在「⚙ 设置」页:新用户第一眼就是配置入口
        if (phase === false) setActive('settings');
      }, [phase]);
      var presetFlip = React.useState(false);
      var presetFlipDone = presetFlip[0], setPresetFlipDone = presetFlip[1];
      React.useEffect(function () {
        if (presetFlipDone) return
        // 开发模式尚未安装时默认打开设置页，用户可从该页重装 preset。
        healthBus.refresh().then(function (body) {
          setPresetFlipDone(true)
          var preset = body && body.preset
          if (preset && preset.state === 'missing') setActive('settings')
        })
      }, [presetFlipDone]);
      var prepareDispatch = function (newSession) {
        var id = props.followCurrentSession ? readCurrentSessionId(props.sessions, props.uiSession) : sessionId;
        var dispatch = prepareTaskDispatch(props.sessions, id);
        return newSession ? prepareNewTaskDispatch(props, id, dispatch) : dispatch;
      };
      if (phase === null) return e('div', 'nnk-hint', '正在检查插件配置…');

      /* 在页面边界捕获异常并显示错误内容，防止子页面异常导致整个工坊空白。 */
      try {
        return h('div', { className: 'nnk-wrap' },
          h('div', { className: 'nnk-appearancebar' },
            h('span', { className: 'nnk-identity nnk-modern-only nnk-brand-label' }, h(WorkshopIcon, { size: 24 }), 'NONAME-KIT'),
            props.followCurrentSession ? null : h(TutorialEntry),
            typeof projectSession === 'function' && projectSession(props) ? h('button', { className:'nnk-smallbtn', onClick:function () { openProject(props) } }, '项目工作台') : null,
            h(AppearanceSwitch)),
          h(WorkshopTabs, { active: active, setActive: setActive, id: viewId }),
          h(WorkshopPage, { active: active, id: viewId },
          phase === false && active === 'new' ? e('div', 'nnk-hint', '新建扩展包可直接选择「手动复制」。自动写入或编辑已有扩展包时，请先在工坊设置中配置游戏目录。') : null,
          active === 'new' ? h(NewTaskForm, { prepareDispatch: prepareDispatch }) : null,
          active === 'tasklist' ? h(TaskListContent, { prepareDispatch: prepareDispatch }) : null,
          active === 'history' ? h(HistoryPanel) : null,
          active === 'online' ? h(OnlinePanel) : null,
          active === 'settings' ? h(SettingsPanel, props) : null
          )
        );
      } catch (viewErr) {
        console.error('[联机助手] 工坊页渲染出错(' + active + '):', viewErr);
        return e('div', 'nnk-err', '❌ 工坊页渲染出错(' + active + ' 页): ' + ((viewErr && viewErr.message) || viewErr) + ' —— 请截图本行文字发给开发者');
      }
    }

    // ── 工具结果卡片 ────────────────────────────────────────────
    /** 从 ToolCallBlock 提取参数与结果(兼容运行中/已结束两种形态)。 */
    function parseBlock(block) {
      block = block || {};
      var settled = Boolean(block.call);
      var argsRaw = (settled ? block.call.argsRaw : block.argsRaw) || '{}';
      var args = {};
      try { args = JSON.parse(argsRaw) } catch (e) { args = {} }
      var text = '';
      if (settled && Array.isArray(block.content)) {
        text = block.content.map(function (c) { return (c && typeof c.text === 'string') ? c.text : '' }).join('\n');
      }
      return { args: args, text: text, settled: settled, isError: settled && block.isError };
    }

    function ValidateCard(props) {
      var parsed = parseBlock(props.block);
      if (!parsed.settled) return e('div', 'nnk-hint', '⏳ 正在校验文件…');
      if (parsed.isError) return e('div', 'nnk-err', '❌ 校验返回异常,详见文本结果。');
      // render 文本是工具结果的唯一载体(无结构化值通道),按文本前缀判定,正文全量展示
      var ok = (parsed.text || '').indexOf('校验通过') === 0;
      return h('div', { className: 'nnk-tool-result' },
        e('div', {}, h('b', null, '文件校验')),
        ok ? e('div', 'nnk-ok', '✅ 校验通过') : e('div', 'nnk-err', '❌ 校验未通过(未写入)'),
        h('pre', { className: 'nnk-note', style: { whiteSpace: 'pre-wrap', maxHeight: '260px', overflow: 'auto' } }, parsed.text || '(无返回)')
      );
    }

    function WriteCard(props) {
      var parsed = parseBlock(props.block);
      var revised = parsed.args?.reviseSkillText === true && parsed.settled && !parsed.isError && /局内技能文本，任务已同步/.test(parsed.text);
      React.useEffect(function () {
        if (revised) taskTextListeners.forEach(function (refresh) { refresh() });
      }, [revised]);
      if (!parsed.settled) return e('div', 'nnk-hint', '⏳ 正在校验并写入扩展…');
      if (parsed.isError) return e('div', 'nnk-err', '❌ 写入返回异常,详见文本结果。');
      var text = parsed.text || '';
      var head = text.split('\n')[0] || '';
      var title = head.indexOf('已写入') === 0 ? '✅ 扩展已写入'
        : head.indexOf('手动模式') === 0 ? '📋 代码已生成(手动复制模式)'
        : (head.indexOf('写入被拒') === 0 || head.indexOf('校验未通过') === 0) ? '❌ 未写入'
        : '写入结果';
      return h('div', { className: 'nnk-tool-result' },
        e('div', {}, h('b', { className: 'nnk-ui-text' }, title)),
        head.indexOf('手动模式') === 0 ? e('div', 'nnk-hint', '代码在 AI 的消息里,从对话中的代码块复制保存到目标文件即可。') : null,
        h('pre', { className: 'nnk-note', style: { whiteSpace: 'pre-wrap', maxHeight: '260px', overflow: 'auto' } }, text)
      );
    }

    function CompleteCard(props) {
      var parsed = parseBlock(props.block);
      if (!parsed.settled) return e('div', 'nnk-hint', '⏳ 正在标记技能…');
      if (parsed.isError) return e('div', 'nnk-err', '❌ 收口返回异常,详见文本结果。');
      var text = parsed.text || '';
      var ok = text.indexOf('已标记') === 0;
      var noNewTests = /^已标记 0 个技能待测试/.test(text);
      return h('div', { className: 'nnk-tool-result' },
        e('div', {}, h('b', { className: 'nnk-ui-text' }, ok ? (noNewTests ? '✅ 技能状态已核对' : '🏁 技能已写入,待游戏测试') : '⚠️ 收口未完成')),
        h('div', { className: ok ? 'nnk-ok' : 'nnk-err', 'data-nnk-literal': true }, text),
        ok ? null : e('div', 'nnk-hint', '若任务列表状态未更新,可让 AI 重试收口;或直接在「📋 任务列表」里操作。')
      );
    }

    // ── 悬浮任务列表小窗(全局,shell.overlay + 侧栏按钮) ───────
    var panelBus = {
      open: false,
      subs: [],
      set: function (v) { this.open = v; this.subs.forEach(function (f) { f(v) }) },
      sub: function (f) { var self = this; this.subs.push(f); return function () { self.subs = self.subs.filter(function (x) { return x !== f }) } },
    };

    /**
     * 依次读取当前打开会话的 id:
     * 1) 优先使用 uiSession.adapter.current.getSnapshot().key;
     * 2) 回退到 sessions.list.getSnapshot().current;
     * 3) 再查 byId 中 retainedBy.mainView > 0 的会话。
     * 任一步形状不对就跳下一步;全失败返回 null,调用方走「没有会话」提示。
     */
    function readCurrentSessionId(sessions, uiSession) {
      try {
        var current = uiSession && uiSession.adapter && uiSession.adapter.current;
        var bound = current && current.getSnapshot ? current.getSnapshot() : null;
        if (bound && bound.key) return bound.key;
      } catch (e) {}
      try {
        var snap = sessions && sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : null;
        if (snap && snap.current) return snap.current;
        if (snap && snap.byId) {
          var ids = Object.keys(snap.byId);
          for (var i = 0; i < ids.length; i++) {
            var row = snap.byId[ids[i]];
            if (row && row.retainedBy && (row.retainedBy.mainView || 0) > 0) return row.id;
          }
        }
      } catch (e) {}
      return null;
    }

    /** Capture the receiving session before writing a workshop task or feedback. */
    function prepareTaskDispatch(sessions, sessionId) {
      if (!sessionId) throw new Error('当前没有打开的会话，请先打开「无名杀开发模式」会话。');
      var binding;
      function check() {
        var current = sessions.binding(sessionId);
        if (!current || !current.session || (binding && current !== binding)) {
          throw new Error('目标会话未打开或已关闭，请重新提交。');
        }
        var projections = current.session.projections;
        var face = projections && typeof projections.faceOf === 'function' ? projections.faceOf('agentPreset') : null;
        var preset = face && typeof face.getSnapshot === 'function'
          ? face.getSnapshot()
          : sessions.list?.getSnapshot()?.byId?.[sessionId]?.projectionValues?.agentPreset;
        if (preset !== 'noname-dev') throw new Error('请先将目标会话切换为「无名杀开发模式」，再提交。');
        binding = current;
      }
      check();
      return {
        check: check,
        send: async function (text) {
          check();
          var result = await binding.session.prompt([{ type: 'text', text: text }], 'queue');
          if (result && result.ok === false) {
            var error = result.error;
            throw new Error(typeof error === 'string' ? error : error?.message || '会话拒绝接收任务');
          }
          return result;
        },
      };
    }

    // 任务登记成功后才建会话。留在原工作区内，避免 DSH 的“新会话”入口复用已有的空白草稿。
    function prepareNewTaskDispatch(host, sourceId, source) {
      var sessions = host.sessions;
      var navigation = host.taskNavigation?.();
      if (typeof sessions.create !== 'function' || typeof sessions.using !== 'function' ||
          typeof sessions.list?.getSnapshot !== 'function' || typeof navigation?.workspaces?.list?.getSnapshot !== 'function' ||
          typeof navigation?.uiWorkspace?.openSession !== 'function') {
        throw new Error('当前 DSH 不支持从工坊新建会话。可关闭「提交时新建会话」后发到当前会话。');
      }
      function workspaceId() {
        var items = navigation.workspaces.list.getSnapshot()?.items || [];
        return items.find(function (item) { return item.sessionIds?.includes(sourceId) })?.workspaceId;
      }
      var workspace = workspaceId();
      if (!workspace) throw new Error('找不到当前会话所属的工作区，请打开工作区后再提交。');
      function check() {
        source.check();
        if (readCurrentSessionId(sessions, host.uiSession) !== sourceId || workspaceId() !== workspace) {
          throw new Error('提交期间会话或工作区已切换，请回到原会话。');
        }
      }
      check();
      return {
        check: check,
        send: async function (text) {
          check();
          var existing = new Set(Object.keys(sessions.list.getSnapshot()?.byId || {}));
          var id = await sessions.create({ workspaceId: workspace, agentPreset: 'noname-dev' });
          if (!id || id === sourceId || existing.has(id)) throw new Error('DSH 没有返回独立的新会话，已停止发送。');
          return sessions.using(id, { source: 'nonameKitTask' }, async function (reference) {
            check();
            if (reference.sessionId !== id || !reference.binding || reference.binding !== sessions.binding(id) || reference.binding.session.getSnapshot?.()?.blank === false) {
              throw new Error('新会话已变化或已有内容，已停止发送。');
            }
            await prepareTaskDispatch(sessions, id).send(text);
            // 已收到发送回执，导航失败也不能诱导用户重复派单。
            try {
              check();
              var reopen = host.layout && host.layout.panelInfo?.getSnapshot()?.activePanelId === panelKey;
              navigation.uiWorkspace.openSession(id);
              if (host.followCurrentSession) workshopBus.set(false);
              if (reopen && projectSession(host) === id) {
                host.taskChat = id;
                host.layout.selectPanel(panelKey);
              }
            } catch (error) {
              return { notice: '需求已发送到新会话，请从当前工作区的会话列表查看。' };
            }
          });
        },
      };
    }

    // 同步已打开的列表，后台更新不打断正在输入的反馈。
    var taskNameListeners = new Set();
    var taskTextListeners = new Set();

    /** 任务列表内容(浮窗与工坊子页共用):进行中/已完成分区、反馈、删除。 */
    function TaskListContent(props) {
      var sessions = props && props.sessions;
      var uiSession = props && props.uiSession;
      var data = React.useState({ list: [], loading: false, loadError: '', details: new Map(), sending: null, err: '', msg: '', imageFor: null, imageSource: '', imageName: '', imageNameEdited: false, imageBusy: false, imageErr: '' });
      var box = data[0], setBox = data[1];
      var imageRequest = React.useRef(null), audioRequest = React.useRef(false);
      var renameRequest = React.useRef(false);
      var setD = function (patch) { setBox(function (prev) { return Object.assign({}, prev, patch) }) };
      var setDetail = function (id, patch) {
        setBox(function (prev) {
          var details = new Map(prev.details);
          var current = details.get(id) || {};
          var changes = typeof patch === 'function' ? patch(current) : patch;
          if (!changes) return prev;
          details.set(id, Object.assign({}, current, changes));
          return Object.assign({}, prev, { details: details, msg: '' });
        });
      };

      var listRequest = React.useRef(0);
      var load = function (background) {
        var seq = ++listRequest.current;
        if (!background) setD({ loading: true });
        fetch('/noname-kit-api/tasks').then(function (r) {
          if (r.ok === false) throw new Error('任务列表获取失败');
          return r.json();
        }).then(function (body) {
          if (!Array.isArray(body?.tasks)) throw new Error('任务列表格式错误');
          if (seq !== listRequest.current) return;
          setBox(function (prev) {
            // 只在完整列表刷新成功后移除已删除任务的展开状态和草稿。
            var details = new Map();
            body.tasks.forEach(function (task) {
              if (prev.details.has(task.id)) details.set(task.id, prev.details.get(task.id));
            });
            return Object.assign({}, prev, { loading: false, list: body.tasks, loadError: '', details: details });
          });
        }).catch(function () {
          if (seq === listRequest.current) setD({ loading: false, loadError: '任务列表获取失败' });
        });
      };
      React.useEffect(function () {
        load();
        function updateName(taskId, displayName) {
          setBox(function (prev) {
            var list = prev.list.map(function (item) {
              return item.id === taskId ? Object.assign({}, item, { displayName: displayName }) : item;
            });
            return Object.assign({}, prev, { list: list });
          });
        }
        taskNameListeners.add(updateName);
        function updateText() { load(true) }
        taskTextListeners.add(updateText);
        return function () { taskNameListeners.delete(updateName); taskTextListeners.delete(updateText) };
      }, []);

      React.useEffect(function () {
        if (props?.onList) props.onList(box.list);
      }, [box.list]);
      React.useEffect(function () {
        if (props?.refreshKey) load();
      }, [props?.refreshKey]);
      React.useEffect(function () {
        if (props?.focusTask) setDetail(props.focusTask.id, { expanded: true });
      }, [props?.focusTask]);

      var SKILL_BADGE = { open: ['nnk-status-open', '🟡待实现'], written: ['nnk-status-written', '🟠待测试'], confirmed: ['nnk-status-done', '✅已确认'] };

      var confirmSkill = function (task, skill) {
        fetch('/noname-kit-api/tasks/skill-status', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskId: task.id, skill: skill, status: 'confirmed' }),
        }).then(function (r) { return r.json() }).then(function (b) {
          if (!b.ok) { setD({ err: b.error || '操作失败' }); return }
          setD({ msg: b.autoCompleted ? '🎉 「' + task.id + '」全部技能已确认，任务自动完成' + (b.archived ? '并归档。' : '。') : '' });
          load();
        }, function (error) { setD({ err: error && error.message || String(error) }) });
      };
      var cleanMediaSource = function (value) {
        var source = String(value || '').trim();
        if ((source[0] === '"' && source[source.length - 1] === '"') || (source[0] === "'" && source[source.length - 1] === "'")) source = source.slice(1, -1).trim();
        return source;
      };
      var addImage = function (task) {
        if (imageRequest.current || box.imageFor === task.id) return;
        setD({ imageFor: task.id, imageSource: '', imageName: '', imageNameEdited: false, imageErr: '', err: '', msg: '' });
      };
      var mediaResultMessage = function (task, b, label, icon) {
        var copied = Array.isArray(b.copied) ? b.copied : [];
        var copyStatus = b.copyStatus || (b.ok ? 'success' : copied.length ? 'partial' : 'failed');
        var registration = b.registration || {};
        var archive = b.archive || {};
        var messages = [];
        if (copied.length) messages.push(icon + ' 「' + task.id + '」' + label + '已交付至扩展包: ' + copied.join(', ') + '。');
        if (copyStatus !== 'success') {
          var errors = (b.errors || []).map(function (item) { return (item.target || item.source || label) + ': ' + item.error }).join('; ');
          messages.push((copied.length ? '部分文件复制失败: ' : label + '未交付: ') + (errors || b.error || '复制未成功') + '。');
        }
        if (registration.status === 'registered') messages.push('任务已登记。' + (registration.reason || ''));
        if (registration.status === 'skipped') messages.push('任务登记已跳过: ' + (registration.reason || '本次操作不适用') + '。');
        if (registration.status === 'failed') messages.push('任务登记失败: ' + (registration.error || registration.reason || '原因未知') + '。');
        if (b.autoCompleted) messages.push('🎉 任务已自动完成。');
        if (archive.status === 'success' || (!b.archive && b.archived > 0)) messages.push('已归档。');
        if (archive.status === 'not_needed') messages.push('本次无需归档。');
        if (archive.status === 'failed') messages.push('归档失败: ' + (archive.error || '原因未知') + '。');
        if (copied.length && (copyStatus !== 'success' || registration.status === 'failed' || registration.status === 'skipped' || archive.status === 'failed')) messages.push('已交付文件无需重新复制。');
        if (Array.isArray(b.nextSteps) && b.nextSteps.length) messages.push('下一步: ' + b.nextSteps.join('；'));
        return messages.join(' ') || label + '操作结果未确认，请刷新核对。';
      };
      var submitImage = function (task, ev) {
        if (ev) ev.preventDefault();
        if (imageRequest.current) return;
        var source = cleanMediaSource(box.imageSource);
        if (!source) { setD({ imageErr: '请输入图片的本地路径' }); return }
        var fileName = box.imageName.trim() || source.split(/[\\/]/).pop() || '';
        if (!fileName) { setD({ imageErr: '请输入包内保存的图片文件名' }); return }
        var request = { taskId: task.id };
        imageRequest.current = request;
        setD({ imageBusy: true, imageErr: '', err: '', msg: '' });
        Promise.resolve().then(function () {
          return fetch('/noname-kit-api/tasks/image', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ taskId: task.id, folder: task.folder, source: source, fileName: fileName }),
          });
        }).then(function (r) { return r.json() }).then(function (b) {
          var delivered = Array.isArray(b.copied) && b.copied.length > 0;
          var message = mediaResultMessage(task, b, '图片', '📷');
          setD(delivered
            ? { imageBusy: false, imageFor: null, imageSource: '', imageName: '', imageNameEdited: false, imageErr: '', err: '', msg: message }
            : { imageBusy: false, imageErr: message, msg: '' });
          load();
        }).catch(function (error) {
          setD({ imageBusy: false, imageErr: error && error.message || String(error) });
        }).finally(function () {
          if (imageRequest.current === request) imageRequest.current = null;
        });
      };
      var openAudio = function (task) {
        if (audioRequest.current || box.audioFor === task.id) return;
        var missing = (task.skills || []).filter(function (s) { return (s.audios || []).length > (s.audioFiles || []).length });
        setD({ audioFor: task.id, audioSource: '', audioName: '', audioSkill: missing.length === 1 ? missing[0].name : missing.length ? null : '', err: '', msg: '' });
      };
      var addAudio = async function (task) {
        if (audioRequest.current || box.audioFor !== task.id) return;
        var source = cleanMediaSource(box.audioSource);
        var name = box.audioName.trim(), skill = box.audioSkill;
        if (!source) { setD({ err: '请输入配音的本地路径' }); return }
        if (skill == null) { setD({ err: '请选择配音归属' }); return }
        if (!name || /[\\/]/.test(name)) { setD({ err: '请填写包内的 MP3 文件名，无需填写目录' }); return }
        var target = (skill ? 'skill/' : 'die/') + name;
        audioRequest.current = true;
        setD({ audioBusy: true, err: '', msg: '' });
        try {
          var response = await fetch('/noname-kit-api/tasks/audio', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ taskId: task.id, folder: task.folder, source: source, target: target, skill: skill }),
          });
          var b = await response.json();
          var delivered = Array.isArray(b.copied) && b.copied.length > 0;
          var message = mediaResultMessage(task, b, '配音', '🔊');
          setD(delivered ? { audioFor: null, audioSource: '', audioName: '', msg: message, err: '' } : { err: message });
          load();
        } catch (error) {
          setD({ err: error && error.message || String(error) });
        } finally {
          audioRequest.current = false;
          setD({ audioBusy: false });
        }
      };
      var feedbackSubmit = function (task, draft) {
        var skill = draft.skill, issue = draft.issue.trim();
        if (!issue) { setD({ err: '问题描述不能为空' }); return }
        var dispatch;
        try {
          dispatch = props.prepareDispatch ? props.prepareDispatch() : prepareTaskDispatch(sessions, readCurrentSessionId(sessions, uiSession));
        } catch (error) { setD({ err: error.message }); return }
        setD({ sending: task.id, err: '' });
        fetch('/noname-kit-api/tasks/feedback', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskId: task.id, skill: skill || '', issue: issue }),
        }).then(function (r) { return r.json() }).then(function (fb) {
          if (!fb.ok) throw new Error(fb.error || '记录失败');
          // 列表打开后可能在对话里改过文案，反馈以服务端刚保存的任务为准。
          var onlineRequested = fb.task.onlineRequested === true;
          var targetLabel = { character: '目标武将', card: '目标卡牌', mode: '目标模式' }[fb.task.type];
          var targetName = fb.task.target?.id || fb.task.title || (fb.task.type === 'mode' ? fb.task.modeBrief : '');
          var specs = (fb.task.cardSkills || fb.task.skills || []).filter(function (s) {
            return s.textMode && (!skill || task.type === 'card' || s.name === skill);
          }).map(function (s) {
            return [s.name + (s.skillId && !s.name.endsWith(' (' + s.skillId + ')') ? ' (' + s.skillId + ')' : ''),
              s.poptip ? '局内文本含提示引用，保留原表达式：' + s.desc :
                s.textMode === 'exact' ? '局内技能文本（逐字保留）：' + JSON.stringify(s.desc) : '保留已确认的局内技能文本。',
              s.implementationNote ? '注释（只供实现，不显示在局内）：' + JSON.stringify(s.implementationNote) : ''
            ].filter(Boolean).join('\n');
          });
          var text = [
            '【无名杀工坊·问题反馈】',
            '任务ID: ' + task.id,
            '目标扩展文件夹: ' + task.folder,
            fb.task.origin ? '衍生武将的只读来源 ' + JSON.stringify(fb.task.origin) + '。只修复目标包，保持不依赖来源扩展。' : '',
            task.mechanic ? '自定义机制: ' + task.mechanic.id + '（' + task.mechanic.kind + '）。核对机制定义及其相关调用方，参考 references/custom-mechanic.md。' : '',
            (fb.task.target?.id || specs.length || onlineRequested) && targetLabel && targetName ? targetLabel + ' ' + targetName : '',
            onlineRequested ? '联机适配：' + (fb.task.onlineScope === 'package'
              ? '原任务要求整个扩展包「' + fb.task.folder + '」兼容联机。本轮按反馈定位问题，核对相关内容，不重复改写已经兼容的部分。'
              : '沿用原任务的适配范围。') + '保留单机玩法，按「联机兼容与界面同步」核对主机和客机的操作、回传、状态同步与结算，未实测项标明未验证。' : '',
            onlineRequested && !specs.length
              ? '任务验收节点（仅用于回报进度）: ' + JSON.stringify(skill ? [skill] : fb.task.skills.map(function (s) { return s.name }))
              : skill ? '问题技能: ' + skill : '',
            specs.length ? specs.join('\n') + '\n写入带上本任务的 taskId。按所属武将或卡牌核对同名技能的内部 ID。仅当我明确要求修改受保护的文案时，带 reviseSkillText=true 提交新稿供我核对。保留原有的 poptip 引用，除非我明确要求更改引用。改玩法须另行确认。' : '',
            '当前轮次: 第 ' + fb.task.rounds + ' 轮',
            '── 问题描述/游戏内表现/报错 ──',
            issue,
            '── 执行要求 ──',
            '执行请求: 请按已确认的方案修复上述问题。确实需要改变玩法或扩大范围时，请先列出变更部分，等我回复「确认」后再实现变更。' +
              (task.generationOnly
                ? '用用户提供的当前源码定位问题，需要时请用户贴出实际文件。按 noname-extension-dev 校验并手动交付修改后的完整文件。'
                : '先读取当前代码。分文件包按各条目实际的 file 读写和校验，遵循 noname-extension-dev。') +
              '完成后调用 noname_skills_written，原样带回任务ID ' + task.id + '。',
            'skills 只填本轮实际修复的任务技能名称,不要照抄整个任务清单;其他技能的确认状态保持不变。' + (skill ? '本次反馈技能名: ' + JSON.stringify(skill) + '。' : ''),
            '如果本轮确实修改了其他已确认技能,将这些技能名称同时列入 skills 和 retestSkills,使其重新待测试;未修改的已确认技能不得列入 retestSkills。',
          ].filter(Boolean).join('\n');
          return dispatch.send(text).then(function () { return null }, function (error) {
            return '反馈已记录，但未能发给 AI。' + (error && error.message || String(error));
          });
        }).then(function (sendErr) {
          setDetail(task.id, function (current) {
            return current.feedback === draft ? { feedback: null } : null;
          });
          setD({ sending: null, err: sendErr || '' });
          load();
        }).catch(function (error) { setD({ sending: null, err: error && error.message || String(error) }) });
      };
      var markDone = function (task) {
        // 手动完成允许越过自动完成条件，因此缺图或技能未确认时先展示确认。
        var skills = Array.isArray(task.skills) ? task.skills : [];
        var confirmed = skills.filter(function (s) { return s.status === 'confirmed' }).length;
        var warn = [];
        if (!task.imageFile && task.type !== 'mode' && task.type !== 'mechanic' && !task.target) warn.push('未登记图片');
        if (skills.length && confirmed < skills.length) warn.push((task.type === 'mechanic' ? '机制确认 ' : '技能确认 ') + confirmed + '/' + skills.length);
        if (audioNeed(task)) warn.push('有已登记未交付的配音');
        if (warn.length && !window.confirm('「' + task.id + '」' + warn.join('、') + '。\n确定标记整个任务完成、同时确认全部子项吗？')) return;
        fetch('/noname-kit-api/tasks/complete', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          /* 任务完成时同时提交 notes，将技能写入过程中登记的引擎级注意点保存到 history.notes。 */
          body: JSON.stringify({ taskId: task.id, notes: task.notes || [], summary: task.summary || '用户手动完成并确认全部子项' }),
        }).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok) { setD({ err: body.error || '完成失败' }); return }
          load();
        }, function (error) { setD({ err: error && error.message || String(error) }) });
      };
      var reopenTask = function (task) {
        fetch('/noname-kit-api/tasks/reopen', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskId: task.id }),
        }).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok) { setD({ err: body.error || '重开失败' }); return }
          setD({ msg: '🔁 「' + task.id + '」已重开——补图/补配音或重新确认后可再次收口' });
          load();
        }, function (error) { setD({ err: error && error.message || String(error) }) });
      };
      var cancelRename = function () {
        if (!renameRequest.current) setD({ renameFor: null, draftName: '', renameErr: '' });
      };
      var saveName = async function (task, ev) {
        ev.preventDefault();
        if (renameRequest.current || box.renameFor !== task.id) return;
        renameRequest.current = true;
        setD({ renameBusy: true, renameErr: '' });
        try {
          var response = await fetch('/noname-kit-api/tasks/rename', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ taskId: task.id, displayName: box.draftName.trim() }),
          });
          var result = await response.json();
          if (!result.ok) throw new Error(result.error || '任务名称保存失败');
          taskNameListeners.forEach(function (update) { update(task.id, result.displayName) });
          setD({ renameFor: null, draftName: '' });
        } catch (err) {
          setD({ renameErr: err.message || '任务名称保存失败，请重试。' });
        } finally {
          renameRequest.current = false;
          setD({ renameBusy: false });
        }
      };

      var removeTask = function (task) {
        var msg = '删除任务「' + task.id + '」?\n\n将清除:任务记录、轮次、反馈日志。\n不会删除:已写入的扩展代码、备份文件、历史归档。';
        if (!window.confirm(msg)) return;
        fetch('/noname-kit-api/tasks/delete', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskId: task.id }),
        }).then(function (r) { return r.json() }).then(function (body) {
          if (!body.ok) { setD({ err: body.error || '删除失败' }); return }
          load();
        }, function (error) { setD({ err: error && error.message || String(error) }) });
      };

      if (box.loading) return e('div', 'nnk-hint', '加载中…');
      var fmt = function (ts) { return new Date(ts).toLocaleString() };
      var visibleTasks = props?.taskFilter ? box.list.filter(props.taskFilter) : box.list;
      var open = visibleTasks.filter(function (t) { return t.status === 'open' });
      var done = visibleTasks.filter(function (t) { return t.status !== 'open' });

      /** 任务是否还有已登记未交付的配音(技能级或阵亡语音):决定「🔊 补配音」按钮与提示。 */
      var audioNeed = function (task) {
        var lack = (Array.isArray(task.skills) ? task.skills : []).some(function (s) {
          return s.audios && s.audios.length && (!s.audioFiles || s.audioFiles.length < s.audios.length);
        });
        var dieLack = task.dieAudios && task.dieAudios.length &&
          (!task.dieAudioFiles || task.dieAudioFiles.length < task.dieAudios.length);
        return lack || dieLack;
      };

      var renderRow = function (task, isDoneSection) {
        var detail = box.details.get(task.id) || {};
        var expanded = !!detail.expanded;
        var fbTarget = detail.feedback;
        var toggleDetails = function () {
          setDetail(task.id, function (current) { return { expanded: !current.expanded } });
        };
        var toggleFeedback = function (skill) {
          setDetail(task.id, function (current) {
            if (current.feedback?.skill === skill) return current.expanded ? { feedback: null } : { expanded: true };
            return { expanded: true, feedback: { skill: skill, issue: '' } };
          });
        };
        var skills = Array.isArray(task.skills) ? task.skills : [];
        var isModeTask = task.type === 'mode';
        var isMechanicTask = task.type === 'mechanic';
        var needsImage = !isModeTask && !isMechanicTask;
        return h('div', { key: task.id, className: 'nnk-taskrow' },
          h('div', { className: 'nnk-task-title' },
            h('span', { className: 'nnk-badge ' + (task.status === 'open' ? 'nnk-status-open' : 'nnk-status-done') },
              task.status === 'open' ? '🔵进行中' : '✅已完成'),
            h('b', { 'data-nnk-literal': true }, task.displayName || task.id)
          ),
          task.displayName ? h('div', { className: 'nnk-taskmeta', 'data-nnk-literal': true }, '任务 ID：' + task.id) : null,
          h('div', { className: 'nnk-taskmeta' }, e('span', 'nnk-ui-text', '📂 '), task.folder + (task.onlineRequested ? (task.onlineScope === 'package' ? ' · 需适配联机（整个扩展包）' : ' · 需适配联机') : '') + ' · 返工 ' + task.rounds + ' 轮 · ' + fmt(task.updatedAt)),
          task.imageFile ? h('div', { className: 'nnk-taskmeta', 'data-nnk-literal': true }, e('span', 'nnk-ui-text', '📷 '), '已交付图片: ' + task.imageFile) : null,
          skills.length
            ? e('div', 'nnk-taskmeta nnk-ui-text', (isMechanicTask ? '机制确认进度: ' : isModeTask ? '规则确认进度: ' : '技能确认进度: ') + skills.filter(function (s) { return s.status === 'confirmed' }).length + '/' + skills.length + (isModeTask ? ' · 模式任务:不涉及图片' : (needsImage && !task.imageFile ? (task.target ? ' · 编辑任务:不涉及图片' : ' · 📷 缺图片(不登记图片不会自动完成)') : '')) + (audioNeed(task) ? ' · 🔊 缺配音(已登记的配音复制齐才会自动完成)' : ''))
            : null,
          h('div', { className: 'nnk-task-actions' },
            h('button', { className: 'nnk-smallbtn', 'aria-expanded': expanded, onClick: toggleDetails }, expanded ? '收起' : (isMechanicTask ? '展开机制' : skills.length ? '展开技能树' : '展开')),
            h('button', { type: 'button', className: 'nnk-smallbtn', disabled: !!box.renameBusy || box.renameFor === task.id, onClick: function () {
              setD({ renameFor: task.id, draftName: task.displayName || '', renameErr: '', err: '', msg: '' });
            } }, '重命名'),
            !isDoneSection ? h('button', { className: 'nnk-smallbtn', onClick: function () { toggleFeedback('') } }, '🔁 反馈') : null,
            !isDoneSection && !task.imageFile && needsImage ? h('button', { className: 'nnk-smallbtn', disabled: box.imageBusy, onClick: function () { addImage(task) } }, '📷 补图') : null,
            !isDoneSection && audioNeed(task) ? h('button', { className: 'nnk-smallbtn', disabled: !!box.audioBusy, onClick: function () { openAudio(task) } }, '🔊 补配音') : null,
            !isDoneSection ? h('button', { className: 'nnk-smallbtn', disabled: box.imageBusy && box.imageFor === task.id, onClick: function () { markDone(task) } }, '✅ 标记完成') : null,
            isDoneSection ? h('button', { className: 'nnk-smallbtn', title: '回到进行中:可补图/补配音或重新确认后再次收口' , onClick: function () { reopenTask(task) } }, '🔁 重开') : null,
            h('button', { className: 'nnk-smallbtn nnk-danger', disabled: (box.imageBusy && box.imageFor === task.id) || (box.audioBusy && box.audioFor === task.id), onClick: function () { removeTask(task) } }, '🗑 删除')
          ),
          box.renameFor === task.id ? h('form', { className: 'nnk-card', 'aria-label': '重命名任务 ' + task.id, onSubmit: function (ev) { saveName(task, ev) } },
            h('label', { style: { display: 'block' } },
              e('span', 'nnk-label', '任务名称'),
              h('input', { type: 'text', className: 'nnk-input', value: box.draftName, maxLength: 60, autoFocus: true, disabled: !!box.renameBusy,
                placeholder: task.id, onFocus: function (ev) { ev.target.select() },
                onChange: function (ev) { setD({ draftName: ev.target.value, renameErr: '' }) },
                onKeyDown: function (ev) {
                  if (ev.key === 'Escape' && !ev.nativeEvent?.isComposing) { ev.stopPropagation(); cancelRename() }
                }
              })
            ),
            e('div', 'nnk-hint', '只改列表名称，任务 ID 和游戏内名称保持不变。留空可恢复默认。'),
            box.renameErr ? h('div', { className: 'nnk-err', role: 'alert' }, box.renameErr) : null,
            h('div', { className: 'nnk-task-actions', style: { marginTop: '8px' } },
              h('button', { type: 'submit', className: 'nnk-smallbtn', disabled: !!box.renameBusy }, box.renameBusy ? '保存中…' : '保存名称'),
              h('button', { type: 'button', className: 'nnk-smallbtn', disabled: !!box.renameBusy, onClick: cancelRename }, '取消')
            )
          ) : null,
          box.imageFor === task.id && !isDoneSection ? h('form', { className: 'nnk-card nnk-task-image', 'aria-label': '给任务' + task.id + '补图', onSubmit: function (ev) { submitImage(task, ev) } },
            e('div', 'nnk-hint', '将本地图片复制到此扩展的 image/ 目录，并登记到任务。'),
            h(PathInput, { kind: 'image', label: '图片本地路径', value: box.imageSource, disabled: box.imageBusy, autoFocus: true,
              placeholder: '例如 D:\\图片\\武将.png', onValue: function (value) {
                var patch = { imageSource: value, imageErr: '' };
                if (!box.imageNameEdited) patch.imageName = cleanMediaSource(value).split(/[\\/]/).pop() || '';
                setD(patch);
              } }),
            h('label', { style: { display: 'block', marginTop: '8px' } },
              e('span', 'nnk-label', '包内图片文件名'),
              h('input', { className: 'nnk-input', value: box.imageName, disabled: box.imageBusy, placeholder: '例如 武将内部ID.jpg；留空使用原文件名', onChange: function (ev) { setD({ imageName: ev.target.value, imageNameEdited: true, imageErr: '' }) } })
            ),
            box.imageErr ? h('div', { className: 'nnk-err', role: 'alert' }, box.imageErr) : null,
            h('div', { className: 'nnk-task-actions', style: { marginTop: '8px' } },
              h('button', { type: 'submit', className: 'nnk-smallbtn', disabled: box.imageBusy }, box.imageBusy ? '正在补图…' : '保存图片'),
              h('button', { type: 'button', className: 'nnk-smallbtn', disabled: box.imageBusy, onClick: function () { if (!imageRequest.current) setD({ imageFor: null, imageErr: '' }) } }, '取消')
            )
          ) : null,
          box.audioFor === task.id && !isDoneSection ? h('form', { className: 'nnk-card', 'aria-label': '给任务' + task.id + '补配音', onSubmit: function (ev) { ev.preventDefault(); addAudio(task) } },
            h(PathInput, { kind: 'audio', label: '配音本地路径', value: box.audioSource, disabled: box.audioBusy, autoFocus: true,
              placeholder: '例如 D:\\配音\\台词.mp3', onValue: function (value) { setD({ audioSource: value, err: '' }) } }),
            h('label', { className: 'nnk-field', style: { display: 'block' } },
              e('span', 'nnk-label', '配音归属'),
              h('select', { className: 'nnk-input', value: box.audioSkill == null ? '' : box.audioSkill ? 'skill:' + box.audioSkill : 'die', disabled: box.audioBusy,
                onChange: function (ev) { setD({ audioSkill: ev.target.value === 'die' ? '' : ev.target.value.slice(6), err: '' }) } },
                h('option', { value: '', disabled: true }, '请选择技能或阵亡语音'),
                skills.map(function (s, i) { return h('option', { key: i, value: 'skill:' + s.name }, '技能 · ' + s.name) }),
                h('option', { value: 'die' }, '阵亡语音'))),
            h('label', { style: { display: 'block' } },
              e('span', 'nnk-label', '包内 MP3 文件名'),
              h('input', { className: 'nnk-input', value: box.audioName, disabled: box.audioBusy, placeholder: box.audioSkill === '' ? '武将内部ID.mp3' : '技能内部ID1.mp3',
                onChange: function (ev) { setD({ audioName: ev.target.value, err: '' }) } })),
            box.audioSkill != null ? e('div', 'nnk-hint', '保存到 audio/' + (box.audioSkill ? 'skill/' : 'die/') + box.audioName.trim()) : null,
            h('div', { className: 'nnk-task-actions', style: { marginTop: '8px' } },
              h('button', { type: 'submit', className: 'nnk-smallbtn', disabled: box.audioBusy }, box.audioBusy ? '正在补配音…' : '保存配音'),
              h('button', { type: 'button', className: 'nnk-smallbtn', disabled: box.audioBusy, onClick: function () { setD({ audioFor: null, audioSource: '', audioName: '', err: '' }) } }, '取消'))
          ) : null,
          expanded && skills.length ? h('div', { className: 'nnk-task-skills', role: 'list' }, skills.map(function (s, i) {
            var badge = SKILL_BADGE[s.status] || SKILL_BADGE.open;
            return h('div', { key: s.name + '-' + i, className: 'nnk-card nnk-task-skill', role: 'listitem', style: { padding: '8px', marginBottom: '4px' } },
              h('div', { className: 'nnk-task-skill-head', style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                h('span', { className: 'nnk-badge ' + badge[0] }, badge[1]),
                h('b', { style: { fontSize: '12px' } }, (i + 1) + '. ' + (s.name || '(未命名)')),
                s.rounds ? e('span', 'nnk-hint', '返工 ' + s.rounds + ' 轮') : null,
                h('span', { style: { flex: '1' } }),
                !isDoneSection && s.status !== 'confirmed' ? h('button', { className: 'nnk-smallbtn', onClick: function () { confirmSkill(task, s.name) } }, '✅ 确认无误') : null,
                !isDoneSection ? h('button', { className: 'nnk-smallbtn', onClick: function () { toggleFeedback(s.name) } }, '🔁 反馈') : null
              ),
              !s.textMode && s.desc ? h('div', { className: 'nnk-hint nnk-task-description', 'data-nnk-literal': true }, s.desc) : null,
              (task.cardSkills || (s.textMode ? [s] : [])).map(function (row) {
                return h('div', { key: row.skillId || row.name, className: 'nnk-hint nnk-task-description', 'data-nnk-literal': true },
                  task.cardSkills ? h('b', {}, row.name + (row.skillId ? ' (' + row.skillId + ')' : '') + '\n') : null,
                  row.poptip ? '局内文本（提示引用表达式）：' + row.desc :
                    row.textMode === 'exact' ? '局内技能文本：' + row.desc : row.textMode === 'keep' ? '保留原有局内文本' : '局内文本由 AI 拟写后确认',
                  row.implementationNote ? h('div', { 'data-nnk-literal': true }, '注释（仅供实现）：' + row.implementationNote) : null);
              }),
              s.feedbacks && s.feedbacks.length ? s.feedbacks.map(function (f, j) {
                return e('div', 'nnk-fbrow', '第' + (j + 1) + '轮: ' + (f.issue || '').slice(0, 80));
              }) : null
            );
          })) : null,
          expanded && fbTarget && !isDoneSection ? h('div', { className: 'nnk-task-feedback' },
            e('div', 'nnk-hint', '向' + (fbTarget.skill ? '技能「' + fbTarget.skill + '」' : '任务「' + task.id + '」') + '反馈。提交后会发给当前会话的 AI。已确认方案内的修复继续进行，涉及玩法变更或范围扩大时需先确认。'),
            h('textarea', {
              className: 'nnk-mini', value: fbTarget.issue,
              placeholder: '现象 / game.log 输出 / 报错',
              onChange: function (ev) { setDetail(task.id, { feedback: { skill: fbTarget.skill, issue: ev.target.value } }) },
            }),
            h('button', { className: 'nnk-smallbtn', disabled: box.sending !== null, onClick: function () { feedbackSubmit(task, fbTarget) } }, box.sending === task.id ? '提交中…' : '提交反馈')
          ) : null,
          expanded && task.feedbacks && task.feedbacks.length
            ? task.feedbacks.map(function (fb, i) {
                // 反馈按提交时间正序编号，第 1 轮对应首次提交的问题。
                return e('div', 'nnk-fbrow', '第' + (i + 1) + '轮反馈' + (fb.skill ? '(' + fb.skill + ')' : '') + ': ' + (fb.issue || '').slice(0, 80))
              })
            : null
        );
      };

      var projectEmpty = props?.projectEmpty;
      var empty = projectEmpty || e('div', 'nnk-hint', '没有进行中的任务。在工坊「🛠 任务」页创建一个吧。');
      if (box.loadError || (projectEmpty && done.length)) empty = null;
      var unsaved = box.sending || box.imageBusy || box.audioBusy || box.renameBusy || box.list.some(function (task) {
        return (box.imageFor === task.id && (box.imageSource || box.imageName)) ||
          (box.audioFor === task.id && (box.audioSource || box.audioName)) ||
          (box.renameFor === task.id && box.draftName !== (task.displayName || '')) || box.details.get(task.id)?.feedback?.issue;
      });
      return h('div', { className: 'nnk-task-list', 'data-nnk-draft': unsaved ? '任务列表' : undefined },
        box.loadError ? e('div', 'nnk-err', box.loadError) : null,
        box.err ? e('div', 'nnk-err', box.err) : null,
        box.msg ? e('div', 'nnk-ok', box.msg) : null,
        projectEmpty ? null : e('div', 'nnk-hint', '🔵 进行中 ' + open.length + ' 个 · ✅ 已完成 ' + done.length + ' 个'),
        open.length ? h('div', {}, open.map(function (task) { return renderRow(task, false) })) : empty,
        done.length ? [
          e('div', 'nnk-label', '已完成'),
          h('div', {}, done.map(function (task) { return renderRow(task, true) }))
        ] : null
      );
    }

    /** 按当前视口钳制 localStorage 中保存的浮窗位置；双击标题栏可复位。 */
    function usePanelViewport(active) {
      var updateViewport = React.useState(0)[1];
      React.useEffect(function () {
        if (!active) return;
        var onResize = function () { updateViewport(function (value) { return value + 1 }) };
        window.addEventListener('resize', onResize);
        return function () { window.removeEventListener('resize', onResize) };
      }, [active]);
    }

    function clampPanelPos(pos, width) {
      var vw = window.innerWidth || 1200;
      var vh = window.innerHeight || 800;
      return {
        x: Math.min(Math.max(8, Number(pos.x) || 8), Math.max(8, vw - width - 8)),
        y: Math.min(Math.max(8, Number(pos.y) || 8), Math.max(8, vh - 240))
      };
    }

    /** 悬浮窗框架:拖动/位置记忆/开关,内容复用 TaskListContent。 */
    function TaskPanelWindow(props) {
      var sessions = props && props.sessions;
      var uiSession = props && props.uiSession;
      var openState = React.useState(panelBus.open);
      var isOpen = openState[0], setIsOpen = openState[1];
      usePanelViewport(isOpen);
      var posState = React.useState(function () {
        try { return JSON.parse(localStorage.getItem('dsh-noname-kit.panelPos')) || { x: 90, y: 70 } } catch (e) { return { x: 90, y: 70 } }
      });
      var pos = posState[0], setPos = posState[1];
      var dragCleanup = React.useRef(null);
      React.useEffect(function () { return function () { if (dragCleanup.current) dragCleanup.current() } }, []);

      React.useEffect(function () { return panelBus.sub(function (v) { setIsOpen(v) }) }, []);

      // 拖动:标题栏 mousedown → document mousemove/mouseup
      var startDrag = function (ev) {
        if (dragCleanup.current) dragCleanup.current();
        var origin = clampPanelPos(pos, 380);
        var startX = ev.clientX - origin.x, startY = ev.clientY - origin.y;
        var latest = null;
        var move = function (e2) {
          var next = { x: Math.max(0, e2.clientX - startX), y: Math.max(0, e2.clientY - startY) };
          latest = next;
          setPos(next);
        };
        var clearDrag = function () {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          if (dragCleanup.current === clearDrag) dragCleanup.current = null;
        };
        var up = function () {
          clearDrag();
          // 闭包里的 pos 是拖动前的快照,必须存 move 里更新过的 latest
          try { localStorage.setItem('dsh-noname-kit.panelPos', JSON.stringify(latest || pos)) } catch (e) {}
        };
        dragCleanup.current = clearDrag;
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      };

      if (!isOpen) return null;
      var safePos = clampPanelPos(pos, 380);
      return h('div', { className: 'nnk-panel', style: { '--nnk-panel-y': safePos.y + 'px', '--nnk-panel-limit': '560px', left: safePos.x + 'px', top: safePos.y + 'px', maxHeight: 'min(560px, calc(100vh - 24px))' } },
        h('div', { className: 'nnk-panel-head', onMouseDown: startDrag, onDoubleClick: function () {
          var d = { x: 90, y: 70 };
          setPos(d);
          try { localStorage.setItem('dsh-noname-kit.panelPos', JSON.stringify(d)) } catch (e) {}
        }, title: '拖动移动 · 双击复位' },
        e('span', 'nnk-panel-title', '📋 无名杀任务列表'),
          h('button', { className: 'nnk-panel-close', onClick: function () { panelBus.set(false) } }, '✕')
        ),
        h('div', { className: 'nnk-panel-body' }, h(TaskListContent, { sessions: sessions, uiSession: uiSession }))
      );
    }

    /** 侧栏底部按钮:开关任务浮窗(wide=侧栏展开, false=56px 窄轨只显示图标)。 */
    function SidebarTaskButton(props) {
      var openState = React.useState(panelBus.open);
      var isOpen = openState[0], setIsOpen = openState[1];
      React.useEffect(function () { return panelBus.sub(function (v) { setIsOpen(v) }) }, []);
      var wide = props && props.wide !== false;
      return h('button', {
        className: 'nnk-smallbtn',
        style: wide ? {} : { fontSize: '16px', padding: '4px' },
        title: '无名杀任务列表',
        onClick: function () { panelBus.set(!panelBus.open) },
      }, wide ? (isOpen ? '📋 关闭任务列表' : '📋 任务列表') : '📋');
    }

    /** 工坊浮窗总线:输入条工坊入口按钮开关(hero 初始屏与任意会话可见)。 */
    var workshopBus = {
      open: false,
      subs: [],
      set: function (v) { this.open = v; this.subs.forEach(function (f) { f(v) }) },
      sub: function (f) { var self = this; this.subs.push(f); return function () { self.subs = self.subs.filter(function (x) { return x !== f }) } },
    };

    /** 工坊橙点、更新提示与设置页共用版本检测结果。
     *  GET /noname-kit-api/update 只做本地探测(读 profile 的 package.json + 算
     *  preset 哈希),版本信息取服务端进程内的 6 小时缓存,不发网络请求。 */
    var healthBus = {
      state: { loaded: false, failed: false, update: null, preset: null, updateCheck: true, installForm: null, installHint: null },
      subs: [],
      // 先将新状态保存到局部变量，再通知订阅者，避免回调中 this 的变化影响状态读取。
      set: function (next) {
        this.state = Object.assign({}, this.state, next);
        var snapshot = this.state;
        this.subs.forEach(function (f) { f(snapshot) });
      },
      sub: function (f) { var self = this; this.subs.push(f); return function () { self.subs = self.subs.filter(function (x) { return x !== f }) } },
      adopt: function (body) {
        this.set({
          loaded: true, failed: false,
          update: body.check || null,
          preset: body.preset || null,
          updateCheck: body.updateCheck !== false,
          installForm: body.installForm || null,
          installHint: body.installHint || null,
        });
        return body;
      },
      refresh: function () {
        var self = this;
        return fetch('/noname-kit-api/update').then(function (r) { return r.json() })
          .then(function (body) { return self.adopt(body) },
            function () { self.set({ loaded: true, failed: true }); return null });
      },
      attentionText: function () {
        var s = this.state;
        if (s.preset && s.preset.state === 'missing') return '「无名杀开发模式」preset 未安装'
        if (s.preset && s.preset.state === 'stale') return 'preset 与插件版本不一致'
        if (s.update?.pendingRestart) return 'v' + s.update.pendingRestart + ' 已安装，请重启 DSH'
        if (s.update && s.update.hasUpdate) return '插件有新版本 v' + s.update.latest
        return ''
      },
    };

    function updateBlocker(sessions) {
      var list = sessions.list?.getSnapshot?.();
      if (!list?.byId || list.phase === 'pending') return '正在同步会话状态，请稍后重试。';
      if (Object.values(list.byId).some(function (row) { return row.running })) {
        return '有会话正在执行任务，请等任务结束后再更新。';
      }
      var draft = document.querySelector('[data-nnk-draft]:not(.nnk-motion-snapshot *)');
      if (draft) return '「' + draft.dataset.nnkDraft + '」有未保存或正在提交的内容，请先处理后再更新。';
      return '';
    }

    // 与 DSH 插件页采用相同的稳定版筛选。镜像可能尚未列出 npm 的最新版本，
    // updateBundle 仍会在移除旧版之前按精确版本核实来源、包类型和当前宿主兼容性。
    function updateTarget(check, list) {
      var candidate = list.versions.find(function (v) { return v.bundle && !v.incompatible && v.deprecated === undefined && !v.prerelease });
      var latest = check.latest;
      if (list.installed === check.current && check.source === 'npm' && !check.deprecated && /^\d+\.\d+\.\d+$/.test(latest) &&
          !list.versions.some(function (v) { return v.version === latest }) &&
          (!candidate || latest.localeCompare(candidate.version, 'en', { numeric: true }) > 0)) return latest;
      return candidate?.version;
    }

    function UpdatePrompt(props) {
      var check = props.check, name = 'dsh-noname-kit';
      var state = React.useState({});
      var notice = state[0], show = state[1];
      var pending = React.useRef(null);
      function stop() {
        if (pending.current) pending.current();
        pending.current = null;
      }
      React.useEffect(function () { return stop }, []);
      function later() {
        stop();
        healthBus.set({ offer: null });
      }
      function manual(message) {
        stop();
        show({ message: message || '无法连接 DSH 插件管理器，请在插件页检查更新。', manual: true });
      }
      function start() {
        if (pending.current) return;
        try {
          var blocked = updateBlocker(props.sessions);
          if (blocked) return show({ message: blocked });
          // 借用已注册的插件页，同一个控制器继续展示进度、错误、恢复和重启提示。
          var entry = props.ctx.get('slots').entriesOfSlot?.('main').find(function (item) { return item.options.key === 'plugins' });
          var manager = entry?.inject?.(), store = manager?.hooks?.pluginManager;
          var navigation = props.ctx.get('pluginNavigation');
          if (!store?.subscribe || !manager.checkVersions || !manager.openUpdate || !manager.runUpdate || !navigation?.openBundle) {
            return manual('当前 DSH 无法从工坊发起更新，请使用原有的手动方式。');
          }
          if (store.getSnapshot().update) return show({ message: '请先在 DSH 插件页处理已有的更新。' });
          show({ checking: true });
          manager.checkVersions(name);
          function checked() {
            if (!pending.current) return;
            var snapshot = store.getSnapshot(), result = snapshot.versions?.[name];
            if (result?.phase === 'checking') return;
            stop();
            var list = result?.list;
            if (list?.status !== 'listed') return manual(list?.problem === 'not-updatable'
              ? '当前安装方式不支持从 DSH 插件页更新。' : 'DSH 未能查询可安装的版本，请稍后重试或手动更新。');
            var version = updateTarget(check, list);
            if (!version) return show({ message: list.installed === check.latest
              ? '此版本已安装，请按 DSH 的提示重启。' : 'DSH 未找到适用于当前环境的新版，请在插件页查看版本兼容性。' });
            // 查询期间会话或表单可能已变化。「稍后」也会取消对查询结果的订阅。
            var reason = updateBlocker(props.sessions);
            if (reason || snapshot.update) return show({ message: reason || 'DSH 正在处理其他更新。' });
            manager.openUpdate(name, version);
            var dialog = store.getSnapshot().update;
            if (dialog?.phase !== 'confirm' || dialog.packageName !== name || dialog.to !== version) {
              return manual('DSH 未能打开更新窗口，请在插件页检查。');
            }
            navigation.openBundle(name);
            workshopBus.set(false);
            // 仅对用户刚选择的版本开始更新。目标有变时由原生窗口展示新版本并确认。
            if (version === check.latest) manager.runUpdate();
            later();
          }
          pending.current = store.subscribe(function () {
            try { checked() } catch (error) { manual() }
          });
          checked();
        } catch (error) { manual() }
      }
      if (check.pendingRestart) return h(ModalFrame, { title: '重启 DSH', style: { width: '440px' }, onClose: later },
        e('div', 'nnk-modal-title', 'NONAME-KIT v' + check.pendingRestart + ' 已安装'),
        e('div', 'nnk-label', '当前仍在运行 v' + check.current + '。请先保存工作，再完全退出并重新打开 DSH。'),
        h('div', { className: 'nnk-modal-actions' }, h('button', { type: 'button', className: 'nnk-smallbtn', onClick: later }, '知道了')));
      var command = notice.manual && (check.installHint || healthBus.state.installHint);
      return h(ModalFrame, { title: '更新 NONAME-KIT', style: { width: '440px' }, onClose: later },
        e('div', 'nnk-modal-title', 'NONAME-KIT 有新版本'),
        e('div', 'nnk-label', '当前 v' + check.current + ' → v' + check.latest),
        e('div', 'nnk-hint', '更新由 DSH 执行，可能需要重启。请先保存正在编辑的内容。'),
        notice.checking ? h('div', { className: 'nnk-hint', role: 'status' }, '正在通过 DSH 查询可安装版本…') : null,
        notice.message ? h('div', { className: 'nnk-err', role: 'alert' }, notice.message) : null,
        command ? h('code', { className: 'nnk-cmd' }, command) : null,
        notice.manual ? e('div', 'nnk-hint', '手动更新前请先退出 DSH。操作方法见工坊「设置 → 版本与一致性」和使用说明。') : null,
        h('div', { className: 'nnk-modal-actions', style: { justifyContent: 'flex-end', alignItems: 'center' } },
          h('button', { type: 'button', className: 'nnk-smallbtn', onClick: later }, '稍后'),
          h('button', { type: 'button', className: 'nnk-submit', style: { marginTop: 0 }, disabled: notice.checking, onClick: start }, '立即更新')));
    }

    function WorkshopUpdates(props) {
      var state = React.useState(healthBus.state.offer);
      React.useEffect(function () { return healthBus.sub(function (s) { state[1](s.offer) }) }, []);
      return state[0] ? h(UpdatePrompt, { ctx: props.ctx, sessions: props.sessions, check: state[0] }) : null;
    }

    /** 输入条工坊入口:conversation.input.left 是 list 插槽,追加不替换官方件。 */
    function WorkshopChipButton(props) {
      var openState = React.useState(workshopBus.open);
      var isOpen = openState[0], setIsOpen = openState[1];
      var healthState = React.useState(healthBus.state);
      var health = healthState[0], setHealth = healthState[1];
      React.useEffect(function () { return workshopBus.sub(function (v) { setIsOpen(v) }) }, []);
      React.useEffect(function () {
        var off = healthBus.sub(setHealth);
        healthBus.refresh();
        return off;
      }, []);
      var attention = healthBus.attentionText();
      return h('button', {
        type: 'button',
        className: 'nnk-smallbtn nnk-brand-label',
        style: { margin: '0 6px', whiteSpace: 'nowrap' },
        title: '无名杀工坊:创建任务 / 任务列表 / 历史' + (attention ? '(⚠️ ' + attention + ')' : ''),
        onClick: function () {
          // The embedded conversation has the same chip. Keep the floating workshop accessible there.
          if (workshopBus.open) return workshopBus.set(false);
          if (!(preferProject() && projectLayout?.panelInfo.getSnapshot().activePanelId !== panelKey && openProject(props))) workshopBus.set(true);
          if (health.update?.hasUpdate || health.update?.pendingRestart) healthBus.set({ offer: health.update });
        },
      }, h(WorkshopIcon), isOpen ? '关闭工坊' : '工坊', attention ? h('span', { className: 'nnk-dot' }) : null);
    }

    /** 工坊浮窗跟随当前会话，提交时再确定接收任务的会话。 */
    function WorkshopPanelWindow(props) {
      var sessions = props && props.sessions;
      var uiSession = props && props.uiSession;
      var openState = React.useState(workshopBus.open);
      var isOpen = openState[0], setIsOpen = openState[1];
      usePanelViewport(isOpen);
      var posState = React.useState(function () {
        try { return JSON.parse(localStorage.getItem('dsh-noname-kit.workshopPanelPos')) || { x: 620, y: 70 } } catch (e) { return { x: 620, y: 70 } }
      });
      var pos = posState[0], setPos = posState[1];
      var dragCleanup = React.useRef(null);
      React.useEffect(function () { return function () { if (dragCleanup.current) dragCleanup.current() } }, []);
      React.useEffect(function () { return workshopBus.sub(function (v) { setIsOpen(v) }) }, []);
      var startDrag = function (ev) {
        if (dragCleanup.current) dragCleanup.current();
        var origin = clampPanelPos(pos, 420);
        var startX = ev.clientX - origin.x, startY = ev.clientY - origin.y;
        var latest = null;
        var move = function (e2) { var next = { x: Math.max(0, e2.clientX - startX), y: Math.max(0, e2.clientY - startY) }; latest = next; setPos(next) };
        var clearDrag = function () {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          if (dragCleanup.current === clearDrag) dragCleanup.current = null;
        };
        var up = function () {
          clearDrag();
          try { localStorage.setItem('dsh-noname-kit.workshopPanelPos', JSON.stringify(latest || pos)) } catch (e) {}
        };
        dragCleanup.current = clearDrag;
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      };
      if (!isOpen) return null;
      var sid = readCurrentSessionId(sessions, uiSession);
      var safePos = clampPanelPos(pos, 420);
      return h('div', { className: 'nnk-panel', style: { '--nnk-panel-y': safePos.y + 'px', '--nnk-panel-limit': '640px', left: safePos.x + 'px', top: safePos.y + 'px', width: '420px', maxHeight: 'min(640px, calc(100vh - 24px))' } },
        h('div', { className: 'nnk-panel-head', onMouseDown: startDrag, onDoubleClick: function () {
          var d = { x: 620, y: 70 };
          setPos(d);
          try { localStorage.setItem('dsh-noname-kit.workshopPanelPos', JSON.stringify(d)) } catch (e) {}
        }, title: '拖动移动 · 双击复位' },
          h('span', { className: 'nnk-panel-title nnk-brand-label' }, h(WorkshopIcon), '无名杀工坊'),
          h(TutorialEntry),
          h('button', { className: 'nnk-panel-close', onClick: function () { workshopBus.set(false) } }, '✕')
        ),
        h('div', { className: 'nnk-panel-body' },
          sid
            ? h(WorkshopView, { sessionId: sid, sessions: sessions, uiSession: uiSession, taskNavigation: props.taskNavigation, renderFactorySlot: props.renderFactorySlot, followCurrentSession: true })
            : e('div', 'nnk-hint', '当前没有会话——先新建会话,再用工坊派任务。')
        )
      );
    }

    // The main panel inherits DSH's current session. Selecting a package never creates a session.
    var panelKey = 'noname-kit-project';
    var projectLayout = null;
    var projectPreference = 'dsh-noname-kit.projectMode';
    function preferProject() {
      try { return localStorage.getItem(projectPreference) === '1' } catch (error) { return false }
    }
    function projectSession(host) {
      if (!projectLayout || !host) return null;
      var sid = readCurrentSessionId(host.sessions, host.uiSession);
      try {
        prepareTaskDispatch(host.sessions, sid);
        return sid;
      } catch (error) { return null }
    }
    function openProject(host) {
      if (!projectSession(host)) return false;
      try { projectLayout.selectPanel(panelKey) } catch (error) { return false }
      workshopBus.set(false);
      return true;
    }
    var supplementPreference = 'dsh-noname-kit.project.autoSupplement';
    var supplementListeners = new Set();
    function subscribeSupplement(fn) {
      supplementListeners.add(fn);
      return function () { supplementListeners.delete(fn) };
    }
    function readSupplement() {
      try { return localStorage.getItem(supplementPreference) !== '0' } catch (error) { return true }
    }
    function ProjectPreference(props) {
      var supplement = React.useSyncExternalStore(subscribeSupplement, readSupplement);
      var state = React.useState(preferProject);
      if (!projectLayout) return null;
      return h('section', { className: 'nnk-settings-section' },
        h('label', { className: 'nnk-label' },
          h('input', { type: 'checkbox', checked: state[0], onChange: function (ev) {
            var checked = ev.target.checked;
            try { localStorage.setItem(projectPreference, checked ? '1' : '0') } catch (error) {}
            state[1](checked);
          } }), ' 用项目工作台打开工坊'),
        e('div', 'nnk-hint', '仅在无名杀开发模式下生效。关闭后，工坊按钮继续打开原来的浮窗。'),
        h('label', { className: 'nnk-label' },
          h('input', { type: 'checkbox', checked: supplement, onChange: function (ev) {
            try { localStorage.setItem(supplementPreference, ev.target.checked ? '1' : '0') } catch (error) { return }
            supplementListeners.forEach(function (fn) { fn() });
          } }), ' 自动补充未识别的项目内容'),
        e('div', 'nnk-hint', '工作台先扫描源码。遇到缺项时，在隔离进程中按单机默认设置运行扩展加载代码。关闭后只做静态扫描。'),
        props.shortcutHelp,
        !props.inside && projectSession(props) ? h('button', { type: 'button', className: 'nnk-smallbtn', onClick: function () { openProject(props) } }, '打开项目工作台') : null);
    }
    function ProjectChatView(props) {
      return props.renderSlot('conversation.session', { view: 'chat' });
    }
    function ProjectSession(props) {
      var supplement = React.useSyncExternalStore(subscribeSupplement, readSupplement);
      var host = props.host;
      var sid = props.sessionId;
      var ready = React.useState(null);
      var problem = React.useState('');
      function listen(callback) {
        var projection = host.sessions.binding(sid)?.session?.projections?.faceOf?.('agentPreset');
        var dispose = [projection, host.sessions.list, host.uiSession?.adapter?.current].map(function (face) {
          return face?.subscribe?.(callback);
        });
        return function () { dispose.forEach(function (off) { if (typeof off === 'function') off() }) };
      }
      var allowed = React.useSyncExternalStore(listen, function () { return !!sid && projectSession(host) === sid });
      function exit() {
        if (host.layout.panelInfo?.getSnapshot?.()?.activePanelId === panelKey) host.layout.selectPanel(null);
      }
      React.useEffect(function () {
        if (!allowed) { exit(); return }
        var current = true;
        import('/noname-kit-api/project-ui.js').then(function (view) {
          if (!current) return;
          var Page = view.createProjectUI(React, {
            WorkshopIcon: WorkshopIcon, AppearanceScope: AppearanceScope, TutorialEntry: TutorialEntry,
            NewTaskForm: NewTaskForm, TaskListContent: TaskListContent,
            SettingsPanel: SettingsPanel, HistoryPanel: HistoryPanel, OnlinePanel: OnlinePanel
          });
          ready[1](function () { return Page });
        }).catch(function (error) { if (current) problem[1](error.message) });
        return function () { current = false };
      }, [allowed, sid]);
      React.useEffect(function () {
        if (ready[0] && host.taskChat === sid) host.taskChat = null;
      }, [sid, ready[0]]);
      if (!allowed) return null;
      if (!ready[0]) return h('div', { className: 'nnk-wrap' },
        problem[0] ? '工作台加载失败，' + problem[0] : '正在打开项目工作台…',
        h('button', { className:'nnk-smallbtn', onClick:exit }, '返回对话'));
      function prepareDispatch(newSession) {
        if (projectSession(host) !== sid) throw new Error('当前会话已切换，请重新选择任务。');
        var dispatch = prepareTaskDispatch(host.sessions, sid);
        function check() {
          if (projectSession(host) !== sid) throw new Error('当前会话已切换，请回到原会话。');
          dispatch.check();
        }
        var current = { check:check, send:function (text) { check(); return dispatch.send(text) } };
        return newSession ? prepareNewTaskDispatch(host, sid, current) : current;
      }
      var chat = props.renderFactorySlot('conversation.content', {
        variant:'embedded', phase:'active', hero:false,
      }, { slots:{ views:ProjectChatView } });
      return React.createElement(ready[0], { key:sid, sessionId:sid, host:host, renderFactorySlot:props.renderFactorySlot, chat:chat, autoSupplement:supplement, startInChat:host.taskChat === sid, onExit:exit, prepareDispatch:prepareDispatch });
    }
    function registerProject(ctx, slots, sessions, uiSession, taskNavigation) {
      if (typeof slots.registerFactory !== 'function' || typeof ctx.inject !== 'function') return;
      ctx.inject(['layout'], function (scope) {
        var layout = scope.get('layout');
        if (!layout?.selectPanel || !layout.panelInfo?.getSnapshot) return;
        var host = { sessions:sessions, uiSession:uiSession, layout:layout, taskNavigation:taskNavigation };
        // 旧版 DSH 没有快捷键目录，工作台仍可使用原有按键。
        try { host.shortcuts = scope.get('shortcuts') } catch (error) {}
        scope.slots.inject('main', function* () {
          yield scope.slots.register({
            name:'main', key:panelKey,
            children:{ 'noname-kit.project.session':{ kind:'single', scope:'session-maybe' } }
          }, function (props) { return props.renderSlot('noname-kit.project.session', {}) });
          yield scope.slots.register({ name:'noname-kit.project.session' }, function (props) {
            return React.createElement(ProjectSession, Object.assign({}, props, { host:host }));
          });
          projectLayout = layout;
          yield function () {
            if (layout.panelInfo.getSnapshot().activePanelId === panelKey) layout.selectPanel(null);
            if (projectLayout === layout) projectLayout = null;
          };
        });
      });
    }

    exports.apply = function (ctx) {
      ctx.effect(mountMotionLifecycle);
      ctx.effect(mountPhoneViewport);
      var slots = ctx.get('slots');
      var sessions = ctx.get('sessions');
      // uiSession 容错取:不进 inject——某版缺这个服务时只降级「当前会话」读法,不拖垮插件
      var uiSession = null;
      try { uiSession = ctx.get('uiSession') || null } catch (e) {}

      function taskNavigation() {
        return { workspaces:ctx.get('workspaces'), uiWorkspace:ctx.get('uiWorkspace') };
      }
      registerProject(ctx, slots, sessions, uiSession, taskNavigation);

      // 顶部页签(与官方"轨迹"同一插槽,order 排在后面)
      slots.inject('conversation.view', function () {
        return slots.register({
          name: 'conversation.view',
          id: 'noname-workshop',
          order: 20,
          label: function () { return '无名杀工坊' },
          inject: function (sessionId) { return { sessionId: sessionId } },
        }, function (props) {
          props = props || {};
          // 左侧留出边距，避免 DSH 的侧栏拖动手柄盖住工坊按钮。
          return React.createElement(AppearanceScope, null,
            React.createElement('div', { className: 'nnk-host-frame', style: { paddingLeft: '48px' } },
              React.createElement(WorkshopView, Object.assign({}, props, { sessions: sessions, uiSession: uiSession, taskNavigation: taskNavigation }))));
        });
      });

      // 工具结果卡片(按工具名认领渲染)
      var card = function (key, component) {
        slots.inject('tool.call.toolview', function () {
          return slots.register({ name: 'tool.call.toolview', key: key }, function (props) {
            return React.createElement(AppearanceScope, null, React.createElement(component, props));
          });
        });
      };
      card('noname_validate', ValidateCard);
      card('noname_write_extension', WriteCard);
      card('noname_skills_written', CompleteCard);

      // 悬浮任务列表:侧栏按钮开关 + shell 浮层渲染(传 sessions 供浮窗反馈发消息)
      ctx.slots.inject('sidebar.footer.action', function () {
        return ctx.slots.register({ name: 'sidebar.footer.action', id: 'noname-kit-tasks', order: 5 }, function (props) {
          return React.createElement(AppearanceScope, null, React.createElement(SidebarTaskButton, props));
        });
      });
      ctx.slots.inject('shell.overlay', function () {
        return ctx.slots.register({ name: 'shell.overlay', id: 'noname-kit-tasks' }, function (props) {
          return React.createElement(AppearanceScope, null, React.createElement(TaskPanelWindow, Object.assign({}, props, { sessions: sessions, uiSession: uiSession })));
        });
      });

      // 工坊入口:输入条 list 插槽(hero 初始屏与任意会话都渲染)+ 独立工坊浮层。
      ctx.slots.inject('conversation.input.left', function () {
        return ctx.slots.register({ name: 'conversation.input.left', id: 'noname-workshop-chip', order: 90 }, function (props) {
          return React.createElement(AppearanceScope, null, React.createElement(WorkshopChipButton, Object.assign({}, props, { sessions:sessions, uiSession:uiSession })));
        });
      });
      ctx.slots.inject('shell.overlay', function () {
        return ctx.slots.register({ name: 'shell.overlay', id: 'noname-kit-workshop' }, function (props) {
          return React.createElement(AppearanceScope, null,
            React.createElement(WorkshopPanelWindow, Object.assign({}, props, { sessions: sessions, uiSession: uiSession, taskNavigation: taskNavigation })),
            React.createElement(WorkshopUpdates, { ctx: ctx, sessions: sessions }));
        });
      });
    };

    exports.inject = ['slots', 'sessions'];
    return module.exports;
  }
});
