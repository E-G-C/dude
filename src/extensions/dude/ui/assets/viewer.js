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
 */var B=t=>Math.min(t.containerWidth/t.imageWidth,Math.max(1,t.containerHeight-82)/t.imageHeight),te=(t,r)=>Math.min(20,Math.max(Math.min(.2,B(t)),r));function C(t){let r=(d,l)=>Math.max(d/2,Math.abs(d-l)/2,l*.15),a=r(t.imageWidth*t.scale,t.containerWidth),n=r(t.imageHeight*t.scale,t.containerHeight);return{...t,offsetX:Math.min(a,Math.max(-a,t.offsetX)),offsetY:Math.min(n,Math.max(-n,t.offsetY))}}var oe=(t,r)=>C({...t,scale:r,offsetX:0,offsetY:Math.min(0,(t.containerHeight-t.imageHeight*r)/2-82)}),re=t=>oe(t,Math.min(1,B(t))),Y=t=>oe(t,te(t,B(t)));function ie(t,r,a=0,n=0){let d=te(t,t.scale*r),l=d/t.scale;return C({...t,scale:d,offsetX:a-(a-t.offsetX)*l,offsetY:n-(n-t.offsetY)*l})}var ne=(t,r,a)=>C({...t,offsetX:t.offsetX+r,offsetY:t.offsetY+a}),ve={clampBoundary:C,firstView:re,fitToScreen:Y,zoomBy:ie,pan:ne},me={zoomIn:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>',zoomOut:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/>',fit:'<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',copy:'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',png:'<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2" fill="currentColor" stroke="none"/><path d="M22 15l-5-5-3 3-3-3-9 9v1a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5z" fill="currentColor" opacity="0.3" stroke="none"/>',svg:'<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/>',close:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',auto:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none"/>',dark:'<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',light:'<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'},J={auto:"Auto theme (click to switch to dark)",dark:"Dark mode (click to switch to light)",light:"Light mode (click to switch to auto)"};function p(t,r){let a=document.createElement(t);for(let[n,d]of Object.entries(r))a.setAttribute(n,d);return a}function Q(t,r,a){return t.setAttribute("aria-label",a),t.innerHTML=`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${me[r]}</svg>`,t}function xe(t,r){let a=getComputedStyle(t);for(let{name:n,value:d}of[...r.attributes])n!=="style"&&d.includes("var(")&&r.setAttribute(n,a.getPropertyValue(n));for(let n of[...r.style])n.startsWith("--")?r.style.removeProperty(n):r.style.getPropertyValue(n).includes("var(")&&r.style.setProperty(n,a.getPropertyValue(n))}function ye(t){return new Promise((r,a)=>{let n=new Image;n.onload=()=>r(n),n.onerror=()=>a(new Error("The drawing did not load as a picture.")),n.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(t)}`})}function ee(t,r){if(self!==top&&self.origin==="null")throw new Error("Downloads are blocked in a sandboxed frame.");let a=p("a",{href:URL.createObjectURL(t),download:r});document.body.append(a),a.click(),a.remove(),setTimeout(()=>URL.revokeObjectURL(a.href),1e3)}var z=null,f=null;function w(){z?.()}function be({svg:t,opener:r,tokens:a=()=>({})}){w();let n=()=>!r.getClientRects().length;if(n())return;let d=new AbortController,l=(e,o,i,s)=>e.addEventListener(o,i,{signal:d.signal,...s}),c=p("dialog",{class:"dude-viewer","aria-label":"Diagram viewer",tabindex:"-1"}),u=p("div",{class:"dude-viewer-stage"}),L=p("p",{class:"dude-viewer-message",role:"alert"}),A=p("div",{class:"dude-viewer-toolbar",role:"toolbar","aria-label":"Diagram viewer controls"}),H=p("template",{});H.innerHTML=t;let O=H.content.firstElementChild,x=O.cloneNode(!0),{width:v,height:b}=O.viewBox.baseVal,h={imageWidth:v,imageHeight:b},k=re,M=(e,o=null)=>{h=e,k=o;let i=v*h.scale,s=b*h.scale;x.style.width=`${i}px`,x.style.height=`${s}px`,x.style.transform=`translate(${h.offsetX-i/2}px, ${h.offsetY-s/2}px)`},y=(e,o,i)=>M(ie(h,e,o,i)),E=(e,o)=>M(ne(h,e,o)),D=()=>M(Y(h),Y),I=(e,{clientX:o,clientY:i})=>y(e,o-h.containerWidth/2,i-h.containerHeight/2),U=(e,o)=>{let i={...h,containerWidth:e,containerHeight:o};M(k?k(i):C(i),k)},W=()=>getComputedStyle(c).backgroundColor,V=e=>{let o=O.cloneNode(!0),i=[o,...o.querySelectorAll("*")];return[x,...x.querySelectorAll("*")].forEach((s,T)=>xe(s,i[T])),o.setAttribute("width",Math.round(v*e)),o.setAttribute("height",Math.round(b*e)),o.style.backgroundColor=W(),new XMLSerializer().serializeToString(o)},K=async()=>{let e=Math.min(Math.max(2,h.scale),4096/Math.max(v,b)),o=await ye(V(e)),i=p("canvas",{width:Math.round(v*e),height:Math.round(b*e)}),s=i.getContext("2d");return s.fillStyle=W(),s.fillRect(0,0,i.width,i.height),s.drawImage(o,0,0,i.width,i.height),new Promise((T,fe)=>{i.toBlob(Z=>Z?T(Z):fe(new Error("The picture is empty.")))})},j,_=async(e,o)=>{try{await e()}catch(i){console.error("Diagram viewer:",i),L.textContent=o,clearTimeout(j),j=setTimeout(()=>{L.textContent=""},5e3)}},le=()=>_(async()=>{await navigator.clipboard.write([new ClipboardItem({"image/png":K()})]),$.classList.add("dude-viewer-copied"),setTimeout(()=>$.classList.remove("dude-viewer-copied"),1e3)},"Couldn’t copy the picture here."),de=()=>_(async()=>ee(await K(),"diagram.png"),"Couldn’t save the file here."),ce=()=>_(async()=>ee(new Blob([V(1)],{type:"image/svg+xml"}),"diagram.svg"),"Couldn’t save the file here."),G=()=>{c.removeAttribute("style");let e=f&&f!==getComputedStyle(r).colorScheme?a(f):{};for(let[o,i]of Object.entries(e))c.style.setProperty(o,i);Q(he,f??"auto",J[f??"auto"])},ue=()=>{f=f===null?"dark":f==="dark"?"light":null,G()},g=(e,o,i)=>{let s=Q(p("button",{type:"button"}),e,o);return l(s,"click",i),A.append(s),s},N=()=>A.append(p("div",{class:"dude-viewer-separator","aria-hidden":"true"}));g("zoomIn","Zoom in",()=>y(1.2)),g("zoomOut","Zoom out",()=>y(1/1.2)),g("fit","Fit to screen",D),N();let $=g("copy","Copy as PNG",le);g("png","Download as PNG",de),g("svg","Download as SVG",ce),N();let he=g("auto",J.auto,ue);N(),g("close","Close viewer",w),l(c,"wheel",e=>{e.preventDefault();let{deltaY:o}=e,s=e.deltaMode||[4.000244140625,100,120].some(T=>o%T===0)?-Math.sign(o):e.ctrlKey?-o/10:e.wheelDeltaY/120;s&&I(1.1**Math.min(1,Math.max(-1,s)),e)},{passive:!1});let R=1;l(c,"gesturestart",e=>{e.preventDefault(),R=1}),l(c,"gesturechange",e=>{e.preventDefault(),I(e.scale/R,e),R=e.scale});let X=null,m=null,S=!1;l(u,"pointerdown",e=>{e.button!==0||m||(u.setPointerCapture(e.pointerId),X=m=e,S=!1,u.classList.add("dude-viewer-dragging"))}),l(u,"pointermove",e=>{e.pointerId===m?.pointerId&&(S||=Math.hypot(e.clientX-X.clientX,e.clientY-X.clientY)>=3,S&&(E(e.clientX-m.clientX,e.clientY-m.clientY),m=e))}),l(u,"lostpointercapture",()=>{m=null,u.classList.remove("dude-viewer-dragging")}),l(u,"click",()=>{S||w()});let q={Escape:w,"+":()=>y(1.2),"=":()=>y(1.2),"-":()=>y(1/1.2),0:D,ArrowLeft:()=>E(50,0),ArrowRight:()=>E(-50,0),ArrowUp:()=>E(0,50),ArrowDown:()=>E(0,-50),Tab:e=>{let o=[...A.querySelectorAll("button")],i=o.indexOf(document.activeElement);o.at((e.shiftKey?Math.max(i,0)-1:i+1)%o.length).focus()}};l(document,"keydown",e=>{e.stopPropagation(),!(e.ctrlKey||e.metaKey||e.altKey||!Object.hasOwn(q,e.key))&&(e.preventDefault(),q[e.key](e))},{capture:!0}),l(c,"close",w);let F=new ResizeObserver(([{contentRect:e}])=>{n()?w():U(e.width,e.height)}),P=document.documentElement.style,{overflow:pe,paddingRight:ge}=P;z=()=>{z=null,d.abort(),F.disconnect(),c.remove(),Object.assign(P,{overflow:pe,paddingRight:ge}),r.focus({preventScroll:!0})},P.paddingRight=`${innerWidth-document.documentElement.clientWidth}px`,P.overflow="hidden",r.after(c),G(),u.append(x),c.append(u,L),c.showModal(),c.append(A),U(u.clientWidth,u.clientHeight),F.observe(u)}var ae=`/*!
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
  overflow: hidden;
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
  position: fixed;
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
  position: fixed;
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
`;var se=document.createElement("style");se.textContent=ae;document.head.append(se);export{w as closeViewer,be as openViewer,ve as viewport};
