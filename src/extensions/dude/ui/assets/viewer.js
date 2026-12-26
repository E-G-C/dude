/*!
 * Diagram viewer for Dude Canvas, ported from the lightbox of Expand 0.0.6
 * (https://github.com/E-G-C/expand, commit 7737665: content/lightbox.js,
 * viewport.js, toolbar.js, export.js, and theme.js).
 *
 * MIT License
 *
 * Copyright (c) 2026 Enrique Gonzalez
 * Toolbar icons based on Feather: Copyright (c) 2013-2017 Cole Bemis
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */var D=.8571428571428571,be=2,ve=4096,V=e=>Math.min(e.containerWidth/e.imageWidth,Math.max(1,e.containerHeight-82)/e.imageHeight),ie=(e,o)=>Math.min(20,Math.max(Math.min(.2,V(e)),o));function _(e){let o=(s,l)=>Math.max(s/2,Math.abs(s-l)/2,l*.15),i=o(e.imageWidth*e.scale,e.containerWidth),a=o(e.imageHeight*e.scale,e.containerHeight);return{...e,offsetX:Math.min(i,Math.max(-i,e.offsetX)),offsetY:Math.min(a,Math.max(-a,e.offsetY))}}var ee=(e,o)=>_({...e,scale:o,offsetX:0,offsetY:Math.min(0,(e.containerHeight-e.imageHeight*o)/2-82)}),te=e=>ee(e,Math.min(1,V(e))),J=e=>ee(e,ie(e,V(e)));function xe(e,o){if(V(e)>=D)return te(e);let{containerWidth:i,containerHeight:a}=e,s=e.imageWidth*D,l=e.imageHeight*D,g=(c,t,p,[m,y])=>(c-t)/2+(y*c>p?(p-(m+y)*c)/2:0),n=ee(e,D),d=a-82;return s>i&&(n.offsetX=g(s,i,i,o.x)),l>d&&(n.offsetY=g(l,a,d,o.y)),_(n)}function ae(e,o,i=0,a=0){let s=ie(e,e.scale*o),l=s/e.scale;return _({...e,scale:s,offsetX:i-(i-e.offsetX)*l,offsetY:a-(a-e.offsetY)*l})}var se=(e,o,i)=>_({...e,offsetX:e.offsetX+o,offsetY:e.offsetY+i}),Le={clampBoundary:_,firstView:te,fitToScreen:J,zoomBy:ae,pan:se},ke={zoomIn:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>',zoomOut:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/>',fit:'<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',copy:'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',copySvg:'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/><path d="M14 13.5l-2 2 2 2M17 13.5l2 2-2 2" stroke-width="1.5"/>',png:'<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2" fill="currentColor" stroke="none"/><path d="M22 15l-5-5-3 3-3-3-9 9v1a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5z" fill="currentColor" opacity="0.3" stroke="none"/>',svg:'<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/>',close:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',auto:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none"/>',dark:'<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',light:'<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'},ne={auto:"Auto theme (click to switch to dark)",dark:"Dark mode (click to switch to light)",light:"Light mode (click to switch to auto)"};function Y(e,o){for(let[i,a]of Object.entries(o))e.setAttribute(i,a);return e}var S=(e,o)=>Y(document.createElement(e),o);function le(e,o,i){return e.setAttribute("aria-label",i),e.innerHTML=`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ke[o]}</svg>`,e}function Se(e,o){let i=getComputedStyle(e);for(let{name:a,value:s}of[...o.attributes])a!=="style"&&s.includes("var(")&&o.setAttribute(a,i.getPropertyValue(a));for(let a of[...o.style])a.startsWith("--")?o.style.removeProperty(a):o.style.getPropertyValue(a).includes("var(")&&o.style.setProperty(a,i.getPropertyValue(a))}function Ce(e){return new Promise((o,i)=>{let a=new Image;a.onload=()=>o(a),a.onerror=()=>i(new Error("The drawing did not load as a picture.")),a.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(e)}`})}function Ee(e,o){let i=S("a",{href:URL.createObjectURL(e),download:o});document.body.append(i),i.click(),i.remove(),setTimeout(()=>URL.revokeObjectURL(i.href),1e3)}var Q=null,O=null,Z=!1;function H(){Q?.()}function de({host:e,opening:o,onClick:i,signal:a}){let s=(r,u,f,w)=>r.addEventListener(u,f,{signal:a,...w}),l=S("div",{class:"dude-viewer-stage"}),g=S("p",{class:"dude-viewer-message",role:"alert"}),n=S("div",{class:"dude-viewer-toolbar",role:"toolbar","aria-label":"Diagram viewer controls"}),d,c,t={},p=o,m=(r,u=null)=>{t=r,p=u;let f=t.imageWidth*t.scale,w=t.imageHeight*t.scale;c.style.width=`${f}px`,c.style.height=`${w}px`,c.style.transform=`translate(${t.offsetX-f/2}px, ${t.offsetY-w/2}px)`},y=(r,u,f)=>m(ae(t,r,u,f)),v=(r,u)=>m(se(t,r,u)),k=()=>m(J(t),J),A=(r,{clientX:u,clientY:f})=>{let{left:w,top:b}=l.getBoundingClientRect();y(r,u-w-t.containerWidth/2,f-b-t.containerHeight/2)},P=r=>m(p?p(r):_(r),p),R=(r,u)=>P({...t,containerWidth:r,containerHeight:u}),B=r=>{let u=S("template",{}),{imageWidth:f,imageHeight:w,scale:b,offsetX:z,offsetY:F}=t;u.innerHTML=r,d=u.content.firstElementChild,c=d.cloneNode(!0),l.replaceChildren(c);let{width:W,height:X}=d.viewBox.baseVal;t={...t,imageWidth:W,imageHeight:X},b&&P({...t,offsetX:z+(W-f)*b/2,offsetY:F+(X-w)*b/2})},C=()=>getComputedStyle(e).backgroundColor,T=r=>{let u=d.cloneNode(!0),f=[c,...c.querySelectorAll("*")];return[u,...u.querySelectorAll("*")].forEach((w,b)=>Se(f[b],w)),u.setAttribute("width",Math.round(t.imageWidth*r)),u.setAttribute("height",Math.round(t.imageHeight*r)),u.style.backgroundColor=C(),new XMLSerializer().serializeToString(u)},N=async()=>{let{imageWidth:r,imageHeight:u}=t,f=Math.min(Math.max(be,t.scale),ve/Math.max(r,u)),w=await Ce(T(f)),b=S("canvas",{width:Math.round(r*f),height:Math.round(u*f)}),z=b.getContext("2d");return z.fillStyle=C(),z.fillRect(0,0,b.width,b.height),z.drawImage(w,0,0,b.width,b.height),new Promise((F,W)=>{b.toBlob(X=>X?F(X):W(new Error("The picture is empty.")))})},h,x=async(r,u)=>{try{await r()}catch(f){console.error("Diagram viewer:",f),g.textContent=u,clearTimeout(h),h=setTimeout(()=>{g.textContent=""},5e3)}},M=r=>{r.classList.add("dude-viewer-copied"),setTimeout(()=>r.classList.remove("dude-viewer-copied"),1e3)},K=()=>x(async()=>{await navigator.clipboard.write([new ClipboardItem({"image/png":N()})]),M(me)},"Couldn’t copy the picture here."),fe=()=>x(async()=>{await navigator.clipboard.writeText(T(1)),M(we)},"Couldn’t copy the picture here."),oe=(r,u)=>x(async()=>{if(Z)return;Z=!0,setTimeout(()=>{Z=!1},1e3);let f=await u(),w=await fetch("/api/save-as",{method:"POST",body:f});if(w.status===501)Ee(f,r);else if(!w.ok)throw new Error(`Saving failed with ${w.status}.`)},"Couldn’t save the file here."),L=(r,u,f)=>{let w=le(S("button",{type:"button"}),r,u);return s(w,"click",f),n.append(w),w},re=()=>n.append(S("div",{class:"dude-viewer-separator","aria-hidden":"true"}));L("zoomIn","Zoom in",()=>y(1.2)),L("zoomOut","Zoom out",()=>y(1/1.2)),L("fit","Fit to screen",k),re();let me=L("copy","Copy as PNG",K),we=L("copySvg","Copy as SVG",fe);L("png","Save as PNG",()=>oe("diagram.png",N)),L("svg","Save as SVG",()=>oe("diagram.svg",()=>new Blob([T(1)],{type:"image/svg+xml"}))),s(e,"wheel",r=>{r.preventDefault();let{deltaY:u}=r,w=r.deltaMode||[4.000244140625,100,120].some(b=>u%b===0)?-Math.sign(u):r.ctrlKey?-u/10:r.wheelDeltaY/120;w&&A(1.1**Math.min(1,Math.max(-1,w)),r)},{passive:!1});let U=1;s(e,"gesturestart",r=>{r.preventDefault(),U=1}),s(e,"gesturechange",r=>{r.preventDefault(),A(r.scale/U,r),U=r.scale});let j=null,$=null,q=!1,G=null;s(l,"pointerdown",r=>{r.button!==0||$||(G=r.target.closest(".pele-node"),l.setPointerCapture(r.pointerId),j=$=r,q=!1,l.classList.add("dude-viewer-dragging"))}),s(l,"pointermove",r=>{r.pointerId===$?.pointerId&&(q||=Math.hypot(r.clientX-j.clientX,r.clientY-j.clientY)>=3,q&&(v(r.clientX-$.clientX,r.clientY-$.clientY),$=r))}),s(l,"lostpointercapture",()=>{$=null,l.classList.remove("dude-viewer-dragging")}),s(l,"click",({target:r})=>{let u=(r.closest(".pele-node")??G)?.dataset.id,f=q;q=!1,G=null,f||i(u)});let ye={"+":()=>y(1.2),"=":()=>y(1.2),"-":()=>y(1/1.2),0:k,ArrowLeft:()=>v(50,0),ArrowRight:()=>v(-50,0),ArrowUp:()=>v(0,50),ArrowDown:()=>v(0,-50)};return e.append(l,g),{stage:l,toolbar:n,tool:L,separator:re,keys:ye,draw:B,resize:R,move:v}}function Oe({svg:e,opener:o,onPick:i,tokens:a=()=>({})}){H();let s=()=>!o.getClientRects().length;if(s())return;let l=new AbortController,g=(h,x,M,K)=>h.addEventListener(x,M,{signal:l.signal,...K}),n=S("dialog",{class:"dude-viewer","aria-label":"Diagram viewer",tabindex:"-1"}),{stage:d,toolbar:c,tool:t,separator:p,keys:m,draw:y,resize:v}=de({host:n,opening:te,signal:l.signal,onClick(h){H(),h&&i?.(h)}}),k=()=>{n.removeAttribute("style");let h=O&&O!==getComputedStyle(o).colorScheme?a(O):{};for(let[x,M]of Object.entries(h))n.style.setProperty(x,M);le(P,O??"auto",ne[O??"auto"])},A=()=>{O=O===null?"dark":O==="dark"?"light":null,k()};p();let P=t("auto",ne.auto,A);p(),t("close","Close viewer",H);let R={...m,Escape:H,Tab:h=>{let x=[...c.querySelectorAll("button")],M=x.indexOf(document.activeElement);x.at((h.shiftKey?Math.max(M,0)-1:M+1)%x.length).focus()}};g(document,"keydown",h=>{h.stopPropagation(),!(h.ctrlKey||h.metaKey||h.altKey||!Object.hasOwn(R,h.key))&&(h.preventDefault(),R[h.key](h))},{capture:!0}),g(n,"close",H);let B=new ResizeObserver(([{contentRect:h}])=>{s()?H():v(h.width,h.height)}),C=document.documentElement.style,{overflow:T,paddingRight:N}=C;Q=()=>{Q=null,l.abort(),B.disconnect(),n.remove(),Object.assign(C,{overflow:T,paddingRight:N}),o.focus({preventScroll:!0})},C.paddingRight=`${innerWidth-document.documentElement.clientWidth}px`,C.overflow="hidden",o.after(n),k(),y(e),n.showModal(),n.append(c),v(d.clientWidth,d.clientHeight),B.observe(d)}var ce={"":["","fg-muted"],done:["✓","fg-muted"],res:["–","fg-muted"],up:["○","border-control","","4 3"],cur:["◉","accent-fg","3px"],blk:["✕","danger-fg","3px"],gate:["!","attention-fg","3px"]},Ae={flowchart:{wrappingWidth:260,nodeSpacing:10,rankSpacing:24}},I=e=>e.trim().replace(/[^\p{L}\p{N} .,]/gu,o=>`#${o.codePointAt(0)};`);function ue(e,o,i){let a=new Map(o.flatMap(({boxes:g})=>g).map(({id:g},n)=>[g,`n${n}`])),s=({id:g,k:n,label:d,sub:c,icon:t})=>`${a.get(g)}["<b>${I(`${t?"":ce[n][0]} ${d}`)}</b>${c?`<br/>${I(c)}`:""}"]`,l=o.flatMap(({id:g,heading:n,boxes:d},c)=>{if(!n)return d.map(s);let t=g?d.slice(4).map((p,m)=>`${a.get(d[m].id)} ~~~ ${a.get(p.id)}`):[];return a.set(g,`g${c}`),[`subgraph g${c}["${I(n)}"]`,...d.map(s),...t,"end"]});for(let[g,n,d="",c=""]of i)l.push(`${a.get(g)} ${d.includes("loop")?"-.->":d.includes("both")?"<==>":"-->"}${c&&`|"${I(c)}"|`} ${a.get(n)}`);return`flowchart ${e}
${l.join(`
`)}`}function ge(e,o,i,a){let{fontSize:s,fontFamily:l}=getComputedStyle(a),g=S("template",{});g.innerHTML=e(o,{links:!1,images:!1,fontSize:parseFloat(s),fontFamily:l,limit:1e6,config:Ae}).svg;let n=g.content.firstElementChild;n.classList.add("dude-own");for(let d of n.querySelectorAll(".pele-node")){let{k:c,opens:t=!0}=i[d.dataset.id.slice(1)],[,p,m="",y=""]=ce[c];Object.assign(d.querySelector("rect").style,{stroke:`var(--dude-${p})`,strokeWidth:m,strokeDasharray:y}),d.classList.toggle("dude-opens",t)}for(let d of n.querySelectorAll(".pele-node [font-weight] ~ tspan:not([font-weight])"))d.style.fill="var(--dude-fg-muted)";return n.outerHTML}function Re(e,o,i,a){let s=n=>[...n].map(d=>({node:d,id:d.dataset.n,k:d.dataset.k,icon:!d.querySelector(".dude-glyph"),opens:d.localName==="button",label:d.querySelector(".dude-dag-label").textContent,sub:d.querySelector(".dude-dag-sub")?.textContent})),l=[...o.querySelectorAll(".dude-dag-col, .dude-band")].map(n=>{let d=n.querySelector("p");return{id:n.dataset.n,heading:(d.firstElementChild??d).textContent,boxes:s(n.querySelectorAll(".dude-dag-node"))}});l.push({boxes:s([...o.querySelectorAll(".dude-dag-node")].filter(n=>!n.closest(".dude-dag-col, .dude-band")))});let g=l.flatMap(n=>n.boxes);return{svg:ge(e,ue(a?"TB":"LR",l,i),g,o),onPick(n){let{node:d,opens:c}=g[n.slice(1)];c&&(d.focus({preventScroll:!0}),d.click())}}}var E=null;function Te(){let e=S("div",{class:"dude-map-view",role:"group",tabindex:"-1","aria-label":"Prerequisite graph: prerequisites first, then the work that follows"}),o={frame:e,drawn:"",svg:"",onPick:null,draw:null},{stage:i,toolbar:a,keys:s,draw:l,resize:g,move:n}=de({host:e,opening:t=>xe(t,d()),onClick:t=>t&&o.onPick(t)}),d=()=>{let[t,p]=[i.querySelector(".pele-node"),i.firstElementChild].map(m=>m.getBoundingClientRect());return{x:[t.left,t.right].map(m=>(m-p.left)/p.width),y:[t.top,t.bottom].map(m=>(m-p.top)/p.height)}};o.draw=(t,p)=>{let m=e.querySelector(".pele-node:focus")?.dataset.workPath;l(t);for(let y of i.querySelectorAll(".pele-node")){let{id:v,name:k}=p[y.dataset.id.slice(1)];Y(y,{role:"button",tabindex:"0","aria-label":k,"data-work-path":v}),v===m&&y.focus({preventScroll:!0})}for(let y of i.querySelectorAll(".pele-cluster-label"))Y(y,{role:"heading","aria-level":"3"})};let c=Y(document.createElementNS("http://www.w3.org/2000/svg","rect"),{class:"dude-map-ring",rx:7});return i.addEventListener("focusout",()=>c.remove()),i.addEventListener("focusin",({target:t})=>{if(!t.matches(".pele-node:focus-visible"))return;let{x:p,y:m,width:y,height:v}=t.querySelector("rect").getBBox();i.firstElementChild.append(Y(c,{transform:t.getAttribute("transform"),x:p-5,y:m-5,width:y+10,height:v+10}));let k=t.getBoundingClientRect(),A=i.getBoundingClientRect(),P=16,R=(T,N,h,x)=>T<h?h-T:N>x?Math.max(h-T,x-N):0,B=R(k.left,k.right,A.left+P,A.right-P),C=R(k.top,k.bottom,A.top+P,A.bottom-82);(B||C)&&n(B,C)}),e.addEventListener("keydown",t=>{if(t.ctrlKey||t.metaKey||t.altKey)return;let p=t.target.closest(".pele-node")?.dataset.id,m=p&&["Enter"," "].includes(t.key)?()=>o.onPick(p):Object.hasOwn(s,t.key)&&s[t.key];m&&(t.preventDefault(),m())}),e.append(a),new ResizeObserver(([{contentRect:{width:t,height:p}}])=>{t&&g(t,p)}).observe(i),o}function Me(e){let o=new Map(e.map(s=>[s.id,s])),i=new Map,a=(s,l=[])=>{if(!i.has(s)){let g=s.after.map(n=>o.get(n)).filter(n=>!l.includes(n));i.set(s,Math.max(0,...g.map(n=>1+a(n,[...l,s]))))}return i.get(s)};return[...e].sort((s,l)=>a(s)-a(l)||s.id.localeCompare(l.id))}function Be(e,o,i,a){E??=Te(),E.frame.parentNode!==o&&o.append(E.frame);let s=i.map(({heading:c,boxes:t})=>({heading:c,boxes:Me(t)})),l=s.flatMap(c=>c.boxes),g=ue("LR",s,l.flatMap(({id:c,after:t})=>t.map(p=>[p,c]))),{fontSize:n,fontFamily:d}=getComputedStyle(o);return E.onPick=c=>a(l[c.slice(1)].id),E.drawn!==g+n+d&&(E.drawn=g+n+d,E.svg=ge(e,g,l,o),E.draw(E.svg,l)),E}var pe=`/*!
 * Diagram viewer for Dude Canvas, ported from styles/lightbox.css of Expand 0.0.6
 * (https://github.com/E-G-C/expand). Copyright (c) 2026 Enrique Gonzalez. MIT; full text in viewer.mjs.
 * Sizes and places are the extension's. Colors are Canvas's.
 */

.dude-viewer {
  position: fixed;
  inset: 0;
  width: auto;
  height: auto;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  background-color: var(--dude-bg-surface);
  color: var(--dude-fg-default);
  outline: none;
}

.dude-viewer-stage {
  position: relative;
  width: 100%;
  height: 100%;
  /* Not hidden: the browser would scroll that to a box that gets the focus. */
  overflow: clip;
  cursor: grab;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}

.dude-viewer-stage.dude-viewer-dragging {
  cursor: grabbing;
}

.dude-viewer-stage > svg {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: none !important;
}

.dude-viewer-toolbar {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  padding: 6px 10px;
  border: 1px solid var(--dude-border-default);
  border-radius: 10px;
  background-color: var(--dude-bg-raised);
  box-shadow: var(--dude-shadow-overlay);
}

.dude-viewer-toolbar button {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background-color: transparent;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.dude-viewer-toolbar button:hover {
  background-color: var(--dude-bg-hover);
}

.dude-viewer-toolbar button:focus-visible {
  outline: 2px solid var(--dude-focus-ring);
  outline-offset: 2px;
}

/* A narrow window has less room for each button. */
@media (max-width: 480px) {
  .dude-viewer-toolbar {
    gap: 2px;
  }

  .dude-viewer-toolbar button {
    width: 30px;
  }
}

/* Tooltips */
.dude-viewer-toolbar button::after {
  content: attr(aria-label);
  position: absolute;
  bottom: 100%;
  left: 50%;
  transform: translateX(-50%);
  margin-bottom: 6px;
  padding: 4px 8px;
  border: 1px solid var(--dude-border-default);
  border-radius: 4px;
  background-color: var(--dude-bg-raised);
  color: var(--dude-fg-default);
  font-size: 11px;
  line-height: 1.3;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.dude-viewer-toolbar button:is(:hover, :focus-visible)::after {
  opacity: 1;
}

.dude-viewer-separator {
  align-self: stretch;
  margin: 4px;
  border-left: 1px solid var(--dude-border-default);
}

.dude-viewer-toolbar .dude-viewer-copied,
.dude-viewer-toolbar .dude-viewer-copied:hover {
  background-color: var(--dude-success-fg);
  color: var(--dude-bg-surface);
  transition: background-color 0.3s ease;
}

/* Forced colors take the green away, so the system's own highlight says that the picture is copied. */
@media (forced-colors: active) {
  .dude-viewer-toolbar .dude-viewer-copied,
  .dude-viewer-toolbar .dude-viewer-copied:hover {
    background-color: Highlight;
    color: HighlightText;
  }
}

/* New: says that copying or saving failed. Sits above the tooltips. */
.dude-viewer-message {
  position: absolute;
  bottom: 104px;
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - 32px);
  margin: 0;
  padding: 6px 12px;
  border: 1px solid var(--dude-danger-fg);
  border-radius: 6px;
  background-color: var(--dude-danger-subtle);
  font-size: 12px;
  line-height: 16px;
}

.dude-viewer-message:empty {
  display: none;
}

/* New: Canvas's own diagrams. Their boxes are as white as on the page, and the pointer shows which ones open something. */
.dude-own {
  --pele-surface: var(--dude-bg-surface);
}

.dude-viewer-stage:not(.dude-viewer-dragging) .dude-opens {
  cursor: pointer;
}

.dude-viewer-stage:not(.dude-viewer-dragging) .dude-opens:hover > rect {
  fill: var(--dude-bg-hover);
}

/* New: the Workbench map, the same stage in a frame of the page. */
.dude-map-view {
  position: absolute;
  inset: 0;
  background-color: var(--dude-bg-surface);
  outline: none;
}

.dude-map-view > .dude-viewer-toolbar {
  bottom: 12px;
}

.dude-map-view > .dude-viewer-message {
  bottom: 92px;
}

.dude-map-view .pele-node {
  outline: none;
}

/* Outside the box, because a thick outline means that work is in progress. */
.dude-map-ring {
  fill: none;
  stroke: var(--dude-focus-ring);
  stroke-width: 2px;
  vector-effect: non-scaling-stroke;
}

/* An SVG keeps the page's colors in this mode, so it gets the system's here, like Pele's own colors in styles.css. */
@media (forced-colors: active) {
  .dude-own {
    --dude-bg-surface: Canvas;
    --dude-bg-hover: Canvas;
    --dude-fg-muted: CanvasText;
    --dude-border-control: CanvasText;
    --dude-accent-fg: CanvasText;
    --dude-danger-fg: CanvasText;
    --dude-attention-fg: CanvasText;
    --dude-focus-ring: Highlight;
  }
}
`;var he=document.createElement("style");he.textContent=pe;document.head.append(he);export{H as closeViewer,Re as drawPage,Oe as openViewer,Be as showMap,Le as viewport};
