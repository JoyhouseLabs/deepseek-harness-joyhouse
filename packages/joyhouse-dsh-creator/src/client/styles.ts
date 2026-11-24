// Studio follows the shell's UI type scale, independent of the chat text setting.
export const CSS = `
.creator {
  font: var(--dsw-font-s-14, 14px/22px system-ui, sans-serif);
}
.creator h1, .creator h3 {
  font: var(--dsw-font-base-strong-16, 500 16px/24px system-ui, sans-serif);
}
.creator h2 {
  font: var(--dsw-font-l-20, 500 20px/28px system-ui, sans-serif);
}
.creator h4 {
  font: var(--dsw-font-s-strong-14, 500 14px/22px system-ui, sans-serif);
}
.creator input, .creator textarea, .creator select {
  font: var(--dsw-font-s-14, 14px/22px system-ui, sans-serif);
}
.creator label.field, .creator .workflow-steps li, .creator .creation-next > span,
.creator .reference-pagination, .creator .reference-excerpt {
  font: var(--dsw-font-xs-13, 13px/20px system-ui, sans-serif);
}
.creator small, .creator .tag, .creator .nav-foot, .creator .inline-ai,
.creator .reference-chip, .creator > header .actions {
  font: var(--dsw-font-xxs-12, 12px/18px system-ui, sans-serif);
}
.creator > header .actions button {
  min-height: 30px;
  padding-block: 5px;
}
.creator > header .actions button.close {
  padding: 0;
}

.creator{--ink:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--paper:var(--dsw-alias-bg-base);--panel:var(--dsw-alias-bg-module-platform);--line:var(--dsw-alias-border-l2);--accent:var(--dsw-alias-state-business-primary);color:var(--ink);background:var(--paper);position:relative;display:flex;flex-direction:column;flex:1;width:100%;height:100%;container-type:inline-size;max-width:none;max-height:none;min-width:0;min-height:0;margin:0;border:0;border-radius:0;padding:0;box-sizing:border-box;overflow:hidden}.creator *{box-sizing:border-box}.creator header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;padding:12px 18px;border-bottom:1px solid var(--line);flex:0 0 auto}.creator h1{margin:0}.creator h2{margin:0 0 14px}.creator h3{margin:0 0 10px}.creator small,.creator .muted{color:var(--muted)}.creator button{font:inherit}.creator button{border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);padding:8px 13px;cursor:pointer}.creator button.primary{background:var(--accent);color:var(--dsw-alias-label-primary-inverted);border-color:var(--accent)}.creator button:disabled{opacity:.45;cursor:default}.creator button:focus-visible,.creator input:focus-visible,.creator textarea:focus-visible,.creator select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.creator header>div:first-child{min-width:0}.creator header small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.creator header .actions{margin:0;flex-shrink:0;gap:8px}.creator button.close{display:grid;place-items:center;width:30px;height:30px;flex:0 0 30px;padding:0;border-radius:9px;font-size:18px;line-height:1}.creator .body{flex:1;display:flex;min-height:0;min-width:0}.creator nav{width:185px;flex-shrink:0;padding:22px 14px;border-right:1px solid var(--line);display:flex;flex-direction:column;gap:7px;overflow:auto}.creator nav button{text-align:left;background:transparent;border-color:transparent}.creator nav button[aria-current=true]{background:var(--panel);color:var(--accent);border-color:var(--line)}.creator main{min-height:0;min-width:0;flex:1;padding:28px;overflow:auto}.creator .top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:24px}.creator .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(245px,1fr));gap:16px}.creator .card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:20px;margin-bottom:16px;overflow-wrap:anywhere}.creator .cards .card{margin:0}.creator .actions{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin:12px 0}.creator label.field{display:block;margin-bottom:14px}.creator input:not([type=checkbox]),.creator textarea,.creator select{display:block;width:100%;border:1px solid var(--line);border-radius:8px;padding:10px 12px;background:var(--paper);color:var(--ink);margin-top:6px}.creator textarea{min-height:100px;resize:vertical;line-height:1.7}.creator .editor{min-height:380px}.creator .cols{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(280px,1fr);gap:24px}.creator .notice{position:sticky;top:0;padding:12px;background:var(--panel);border:1px solid var(--line);border-radius:8px;z-index:2;margin-bottom:18px;overflow-wrap:anywhere}.creator .error{color:var(--dsw-alias-state-error-primary)}.creator pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;line-height:1.85;margin:14px 0;max-height:550px;overflow:auto}.creator details{margin-top:12px}.creator summary{cursor:pointer;color:var(--muted)}.creator .check{display:flex;gap:9px;align-items:flex-start;margin:12px 0;line-height:1.6}.creator .check input{margin-top:5px}.creator .empty{padding:60px 20px;text-align:center}.creator .empty p{max-width:480px;margin:16px auto 24px}.creator .tag{border:1px solid var(--line);border-radius:5px;padding:3px 7px;color:var(--muted)}.creator .source-head{display:flex;justify-content:space-between;gap:15px;align-items:center}.creator .source-head label{display:flex;gap:10px;align-items:center}.creator .compact{max-width:780px}.creator .nav-foot{margin-top:auto;padding-top:24px;color:var(--muted)}
.creator .workflow-steps{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:16px 0}.creator .workflow-steps li{padding:7px 10px;border:1px solid var(--line);border-radius:8px;color:var(--muted)}.creator .workflow-steps li[aria-current=step]{color:var(--accent);border-color:var(--accent);font-weight:600}.creator .workflow-steps li[data-done=true]{color:var(--ink)}
.creator .storyboard-settings{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px}.creator .shot-card{padding:16px;border:1px solid var(--line);border-radius:10px;margin:16px 0;background:var(--paper)}
@container(max-width:900px){.creator .cols{grid-template-columns:1fr}.creator nav{width:150px}.creator main{padding:20px}}@container(max-width:600px){.creator header{padding:12px 16px}.creator .body{flex-direction:column}.creator nav{width:100%;flex-direction:row;overflow:auto;padding:8px;flex-shrink:0;border-right:0;border-bottom:1px solid var(--line)}.creator nav button{white-space:nowrap}.creator .nav-foot{display:none}.creator main{padding:18px}.creator .top{flex-wrap:wrap}.creator .cards{grid-template-columns:1fr}}

.creator .production fieldset,.creator .shot-production fieldset{border:0;padding:0;margin:12px 0;min-width:0}.creator .media-slot{border-top:1px solid var(--line);padding:16px 0}.creator .media-preview img,.creator .media-preview video{display:block;max-width:100%;max-height:600px;margin:12px auto}.creator .media-job{padding:10px 0;border-bottom:1px solid var(--line)}.creator .media-job small{display:block}.creator .production input[type=file],.creator .shot-production input[type=file]{max-width:220px}.creator .production h4{margin-top:24px}

.creator .voice-studio{margin:24px 0;padding:20px;border:1px solid var(--line);border-radius:16px}.creator .teleprompter{margin:16px 0;padding:18px;background:var(--paper);font-size:20px;line-height:1.8;white-space:pre-wrap}.creator .voice-studio audio{display:block;width:100%;margin:12px 0}.creator .voice-alignment fieldset{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.creator .voice-alignment fieldset .actions,.creator .voice-alignment fieldset p,.creator .voice-alignment fieldset .check{grid-column:1/-1}

.creator .template-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.creator .template-card{border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px}
.creator .template-card[data-selected=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.creator .template-card p{flex:1;margin:0}
.creator .template-sample{padding:20px;border-radius:8px;min-height:130px;display:flex;flex-direction:column;justify-content:space-between;gap:14px}
.creator .template-sample>span{width:40px;height:4px}
.creator .template-sample small{padding:6px 10px;border-radius:4px}
.creator .shot-production .notice{position:static}
.creator .shot-production{border-top:1px solid var(--line);margin-top:16px;padding-top:12px}

.creator .creation-workspace{max-width:1140px;margin:0 auto;width:100%;min-width:0}
.creator .project-toolbar{display:flex;align-items:center;gap:16px;margin-bottom:16px}
.creator .creation-steps{width:100%;display:flex;flex-direction:row;gap:8px;padding:8px;border:1px solid var(--line);border-radius:12px;background:var(--paper);margin-bottom:24px;overflow:auto}
.creator .creation-steps button{flex:1;white-space:nowrap;text-align:center}
.creator .creation-steps button[aria-current=step]{background:var(--accent);color:white}
.creator .step-guide{margin:20px 0 24px}.creator .step-guide h2{margin:0 0 8px}.creator .step-guide p{color:var(--muted);margin:0}
.creator .board-settings{padding:12px;border:1px solid var(--line);border-radius:10px;margin-bottom:18px}
.creator .shot-strip{display:flex;gap:8px;overflow-x:auto;padding:8px 0}.creator .shot-strip button{flex-shrink:0;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.creator .shot-strip button[aria-pressed=true]{border-color:var(--accent);color:var(--accent)}
.creator .creation-next{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;border-top:1px solid var(--line);background:var(--paper);padding:16px 0;margin-top:24px}.creator .creation-next>span{color:var(--muted)}
.creator .editable-field{margin-bottom:20px}.creator .editable-field .field{margin-bottom:6px}.creator .inline-ai{padding:5px 9px;color:var(--accent)}
.creator .part-assistant{padding:16px;margin-top:10px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}.creator .part-assistant textarea{min-height:64px}.creator .edit-comparison{display:grid;grid-template-columns:1fr 1fr;gap:16px}.creator .edit-comparison pre{max-height:260px}
.creator .generation-drawer{margin:20px 0;padding:14px;border:1px solid var(--line);border-radius:10px}
@container(max-width:650px){.creator .edit-comparison{grid-template-columns:1fr}.creator .creation-steps button{flex:0 0 auto}}

.creator .prompt-generation fieldset{border:0;padding:0;margin:0;min-width:0}
.creator .library-columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}
.creator .library-columns>section{border:1px solid var(--line);border-radius:10px;padding:14px}
.creator .library-item{border-top:1px solid var(--line);padding-top:10px;margin-top:12px}.creator .library-item small{display:block}
.creator .library-preview img{max-width:100%;max-height:160px;background:var(--panel)}.creator .library-preview audio{display:block;width:100%;margin:12px 0}
.creator .logo-settings{display:flex;gap:14px;flex-wrap:wrap}.creator .logo-settings label{flex:1;min-width:130px}
.creator .render-candidate{border:1px solid var(--line);border-radius:12px;padding:16px;margin:12px 0}.creator .render-candidate small{display:block;color:var(--muted);margin-top:6px}

.creator .references-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.45fr);gap:24px;align-items:start}
.creator .reference-tools{display:flex;gap:12px;flex-wrap:wrap;align-items:end}.creator .reference-tools>.field{flex:1;min-width:140px}.creator .reference-tools>.field:first-child{flex:2;min-width:230px}
.creator .reference-pagination{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:12px 0;color:var(--muted)}.creator .reference-pagination .actions{margin:0}.creator .reference-pagination label{display:flex;gap:8px;align-items:center}.creator .reference-pagination select{width:auto;margin:0}
.creator .reference-selection{padding:12px;border:1px solid var(--line);border-radius:8px}.creator .reference-selection .actions{margin:0 0 6px}.creator .reference-chip{margin:6px 6px 0 0;max-width:100%;overflow-wrap:anywhere}
.creator .reference-item .source-head{align-items:start}.creator .reference-item .source-head button{flex-shrink:0;white-space:nowrap}.creator .reference-item .source-head label{min-width:0}.creator .reference-excerpt{color:var(--muted);margin:10px 0}.creator .reference-item pre{max-height:360px;overflow:auto}
.creator .reference-analysis>details{border:1px solid var(--line);border-radius:12px;padding:16px}.creator .reference-analysis>details>summary{font-weight:600}.creator .reference-analysis .card:first-child{margin-top:14px}
.creator .reference-search-link{display:inline-block;border:1px solid var(--line);border-radius:8px;padding:8px 13px;color:var(--accent);background:var(--paper);text-decoration:none}
@container(max-width:1000px){.creator .references-columns{grid-template-columns:minmax(0,1fr)}}

.creator .series-workspace fieldset{border:0;padding:0;margin:0;min-width:0}.creator .series-workspace .shot-strip{margin-bottom:16px}.creator .series-workspace>.top{position:sticky;top:0;background:var(--paper);z-index:1;padding:10px 0;flex-wrap:wrap}
.creator nav.episode-navigation{display:flex;flex-direction:row;width:100%;min-width:0;gap:6px;overflow-x:auto;padding:8px 0;border:0;border-bottom:1px solid var(--line);margin-bottom:20px}.creator nav.episode-navigation button{flex-shrink:0;white-space:nowrap}.creator nav.episode-navigation button[aria-current=page]{color:var(--accent);border-color:var(--accent)}
.creator .experiment-record fieldset,.creator .episode-assets fieldset,.creator .generation-drawer fieldset{border:0;padding:0;min-width:0}.creator .experiment-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.creator .experiment-record details{padding:12px;border:1px solid var(--line);border-radius:8px;margin-bottom:12px}.creator .episode-assets{border-top:1px solid var(--line);margin-top:24px;padding-top:20px}.creator .episode-assets input[type=file]{max-width:240px}.creator .release-downloads{display:flex;gap:12px;flex-wrap:wrap;padding:16px 0}.creator .release-downloads a{display:block;overflow-wrap:anywhere;color:var(--accent)}
@container(max-width:750px){.creator .experiment-fields{grid-template-columns:1fr}}
`;
