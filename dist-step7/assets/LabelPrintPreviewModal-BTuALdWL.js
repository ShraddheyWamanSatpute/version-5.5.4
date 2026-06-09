import{j as i,T as d,B as l,x as p}from"./main-Cio9DHSN.js";import{r as h}from"./firebase-all-DKnch7Rp.js";import{C as v}from"./CRUDModal-DLzLZiA1.js";import{B as $}from"./Button-DOHmIXT6.js";import{P as f}from"./Print-C0jtbjWD.js";function c(n){return String(n||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;")}function x(n){const e=String(n||"").trim().slice(0,10);if(!e)return"—";if(e.length<10)return e;const[a,o,t]=e.split("-");return!a||!o||!t?"—":`${t.padStart(2,"0")}/${o.padStart(2,"0")}/${a}`}function j(n,e){return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Labels</title>
  <style>
    @page { margin: 6mm; }
    body { font-family: Arial, sans-serif; margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm; }
    .label { border: 1px solid #000; padding: 4mm; height: 35mm; }
    .name { font-size: 12pt; font-weight: 700; line-height: 1.1; }
    .meta { margin-top: 2mm; font-size: 9pt; }
    .barcode { margin-top: 2mm; font-size: 10pt; letter-spacing: 0.5px; }
  </style>
</head>
<body>
  <div class="grid">
    ${n.map(t=>`<div class="label">
          <div class="name">${c(t.name)}</div>
          <div class="meta">EXP: ${c(t.expiry?x(t.expiry):"—")}</div>
          <div class="meta">LOT: ${c(t.lot||"—")}</div>
          <div class="barcode">${c(t.barcode||"")}</div>
        </div>`).join("")}
  </div>
  <script>window.onload=function(){window.print();};<\/script>
</body>
</html>`}function w(n,e){return`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Labels</title>
  <style>
    @page { margin: 6mm; }
    body { font-family: Arial, sans-serif; margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm; }
    .label { border: 1px solid #000; padding: 4mm; height: 34mm; }
    .name { font-size: 12pt; font-weight: 700; line-height: 1.1; }
    .meta { margin-top: 2mm; font-size: 8.5pt; color: #333; }
    .barcode { margin-top: 2mm; font-size: 10pt; letter-spacing: 0.5px; }
  </style>
</head>
<body>
  <div class="grid">
    ${n.map(t=>`<div class="label">
          <div class="name">${c(t.name)}</div>
          <div class="meta">Format: ${c(t.format||"auto")}</div>
          <div class="barcode">${c(t.barcode||"")}</div>
        </div>`).join("")}
  </div>
  <script>window.onload=function(){window.print();};<\/script>
</body>
</html>`}function S(n){const e=document.createElement("iframe");e.setAttribute("aria-hidden","true"),e.setAttribute("title","Print labels"),Object.assign(e.style,{position:"fixed",right:"0",bottom:"0",width:"0",height:"0",border:"0",opacity:"0",pointerEvents:"none"}),document.body.appendChild(e);const a=e.contentWindow,o=e.contentDocument;if(!a||!o){try{document.body.removeChild(e)}catch{}return}let t=!1;const s=()=>{if(!t){t=!0;try{a.focus(),a.print()}catch{}setTimeout(()=>{try{document.body.removeChild(e)}catch{}},1e3)}};e.onload=s,o.open(),o.write(n),o.close(),o.readyState==="complete"&&queueMicrotask(s)}const g={display:"grid",gridTemplateColumns:{xs:"1fr",sm:"repeat(2, 1fr)"},gap:1.5,maxWidth:720,mx:"auto"},u={border:"1px solid",borderColor:"text.primary",p:1.25,minHeight:132,fontFamily:"Arial, Helvetica, sans-serif"},C={...u,minHeight:128};function E(n){const{open:e,onClose:a,variant:o,labels:t}=n,s=t.length,b=h.useMemo(()=>s===0?"No stickers selected.":`${s} sticker${s===1?"":"s"} — preview matches print layout.`,[s]),y=h.useCallback(()=>{if(t.length===0)return;const r=o==="expiry"?j(t):w(t);S(r)},[t,o]);return i.jsx(v,{open:e,onClose:()=>a(),title:"Print labels",subtitle:b,icon:i.jsx(f,{sx:{color:"inherit"}}),mode:"edit",maxWidth:"md",hideSaveButton:!0,actions:i.jsx($,{variant:"contained",startIcon:i.jsx(f,{}),onClick:y,disabled:s===0,sx:{bgcolor:p.brandColors.navy,color:p.brandColors.offWhite,"&:hover":{bgcolor:p.brandColors.navy}},children:"Print"}),children:s===0?i.jsx(d,{variant:"body2",color:"text.secondary",children:"Nothing to preview."}):o==="expiry"?i.jsx(l,{sx:g,children:t.map((r,m)=>i.jsxs(l,{sx:u,children:[i.jsx(d,{sx:{fontSize:"1rem",fontWeight:700,lineHeight:1.1},children:r.name}),i.jsxs(d,{sx:{mt:.5,fontSize:"0.75rem"},children:["EXP: ",r.expiry?x(r.expiry):"—"]}),i.jsxs(d,{sx:{fontSize:"0.75rem"},children:["LOT: ",r.lot||"—"]}),i.jsx(d,{sx:{mt:.5,fontSize:"0.8rem",letterSpacing:.5},children:r.barcode||""})]},`${r.name}-${r.barcode}-${m}`))}):i.jsx(l,{sx:g,children:t.map((r,m)=>i.jsxs(l,{sx:C,children:[i.jsx(d,{sx:{fontSize:"1rem",fontWeight:700,lineHeight:1.1},children:r.name}),i.jsxs(d,{sx:{mt:.5,fontSize:"0.72rem",color:"text.secondary"},children:["Format: ",r.format||"auto"]}),i.jsx(d,{sx:{mt:.5,fontSize:"0.8rem",letterSpacing:.5},children:r.barcode||""})]},`${r.name}-${r.barcode}-${m}`))})})}export{E as L};
