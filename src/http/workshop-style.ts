export const WORKSHOP_CSS = `.ws-stop{color:#b3261e!important}.ws-page,.ws-setup{font:13px/1.32 Arial,sans-serif;color:#182c40;background:white;box-sizing:border-box;padding:12px;margin:12px auto;max-width:1180px;font-variant-numeric:tabular-nums}
.ws-page header,.ws-setup header{display:flex;align-items:center;gap:24px;border-bottom:2px solid #076cb1;padding-bottom:9px;margin-bottom:10px}
.ws-page header img,.ws-setup header img{width:155px;max-height:48px;object-fit:contain}
.ws-page header strong,.ws-setup header strong{font-size:21px}
.ws-page header>b,.ws-setup header>b{margin-left:auto;color:#a33621;text-align:right}
.ws-columns{display:grid;grid-template-columns:41% 57%;gap:2%}
.ws-columns>div{min-width:0}
.ws-page h3,.ws-setup h3{font:bold 15px Arial;color:#0667a8;margin:6px 0}
.ws-page p,.ws-setup p{margin:5px 0}
.ws-page table{display:table!important;width:100%;border-collapse:collapse;overflow:visible!important;font-size:inherit}
.ws-page table td,.ws-page table th{font:inherit;vertical-align:middle;text-align:left;white-space:normal;padding:4px 3px;border-bottom:1px solid #b8c9d8}
.ws-page table th{background:#006bb0;color:white;font-weight:bold;white-space:nowrap}
.ws-page table tr{break-inside:avoid}
.ws-page td b,.ws-offset{color:#005d9f;font-weight:bold}
.ws-page td strong{font-size:1.2em}
svg.ws-section{width:52px}
.ws-section{display:block;max-width:60px;max-height:32px;margin:auto}
.ws-elev svg{display:block;width:100%;max-height:490px;pointer-events:none}
.ws-switched{display:block;width:100%;max-width:420px;max-height:300px;margin:6px 0}
.ws-detail{display:flex;gap:12px;align-items:center}
.ws-detail svg{width:108px;max-height:65px;pointer-events:none}
.ws-send{display:flex;align-items:center;gap:14px;background:#eef5fb;padding:6px 10px;margin:8px 0;break-inside:avoid}
.ws-send .ws-section{margin:0}
.ws-parts{display:grid;grid-template-columns:1fr 1fr;gap:3px 10px}
.ws-strip,.ws-setup aside,.ws-hold{padding:10px 12px;background:#eef5fb;margin:8px 0;break-inside:avoid}
.ws-hold{background:#fff3ed;color:#952e17}
.ws-strip svg{display:block;margin:auto;max-width:780px;width:100%}
.ws-setup .ws-method{display:flex;gap:20px;align-items:center}
.ws-method svg{width:40%;max-height:235px}
.ws-page small{font-size:10px}
@media screen and (max-width:900px){.ws-columns{display:block}.ws-page,.ws-setup{overflow:auto}.ws-page header,.ws-setup header{flex-wrap:wrap;gap:8px}}
@media print{
 @page{size:A4 landscape;margin:9mm}
 main:has(.ws-page){padding:0!important;margin:0!important;max-width:none!important}
 body:has(#live-cuts .ws-page) main>*:not(#live-cuts):not(:has(#live-cuts)){display:none!important}
 body:has(.ws-page) .workspace{min-height:0}
 .ws-page,.ws-setup{max-width:none;margin:0;padding:0;font-size:11.8px;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .ws-page+.ws-setup,.ws-setup+.ws-page{break-before:page}
 .ws-page table td,.ws-page table th{padding:3px}
 .ws-page header,.ws-setup header{margin:0 0 6px}
 .ws-page .ws-elev svg{max-height:487px}
 .ws-columns:has(.ws-switched) .ws-elev svg{max-height:290px}
 .ws-switched{max-height:190px}
 .ws-page .ws-section{max-height:29px;max-width:48px}
 .ws-strip,.ws-setup aside,.ws-hold{padding:6px 10px;margin:5px 0}
 .ws-strip svg{max-height:105px}
 .ws-setup .ws-method svg{max-height:198px}
 .ws-setup .ws-hold{font-size:10px}
 .ws-page h3{font-size:13px}
}`;
