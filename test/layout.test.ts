import { it, expect } from "vitest";


// Exercise the actual browser script using Chrome when installed on the CI runner.
it("renders each UNEX layout and checks mixed joints and post extensions", async () => {
  const files = "node:fs";
  const source=(await import(files)).readFileSync("src/http/unex-layout.txt","utf8");
  const nodeModule = "node:child_process";
  const {spawnSync} = await import(nodeModule);
  if (spawnSync("google-chrome", ["--version"]).status !== 0) {
    expect(source).toContain("bcl:layout");
    return;
  }
  const check = `
    const root=document.getElementById("unex-layout").shadowRoot;
    const $=id=>root.getElementById(id);
    const set=(id,i)=>{ $(id).selectedIndex=i; $(id).dispatchEvent(new Event("change")); };
    let count=0;
    for(let s=0;s<$("style").length;s++){
      set("style",s);
      for(let j=0;j<$("preset").length-1;j++){
        set("preset",j);
        for(const idx of [0,1]){
          set("focus",idx);
          if(root.querySelectorAll("#plan svg,#elev svg").length!==2||root.innerHTML.includes("NaN"))throw Error("layout failed");
        }
        count++;
      }
    }
    set("style",0);
    set("preset",2);
    const has=(key,part)=>{ if(!$(key).textContent.includes(part))throw Error(key+" missing "+part); };
    has("stats","30 bars");has("stats","Minimum 10");has("detail","49.5 mm");has("reason","107 mm");
    has("hardware","BSQB");
    set("mount",1);
    if(!$("mounting").hidden)throw Error("Face fix with top plate");
    set("mount",0);
    set("preset",3);
    has("elev","90° left in plan");has("plan","90°");
    set("preset",0);
    has("elev","37.5° pitch change");
    set("focus",2);has("mounting","-37.5° support");
    set("preset",0);
    set("focus",1);
    if(!$("readout").textContent.includes("-37.5°"))throw Error("landing slope");
    set("preset",1);
    set("focus",1);
    if(!$("readout").textContent.startsWith("Top slope 0°"))throw Error("level top");
    document.dispatchEvent(new CustomEvent("bcl:layout",{detail:{drawing:{heightMm:950,sections:[
      {horizontalMm:1200,riseMm:0,pitchDeg:0,cornerAfter:true,cornerDeg:45,bays:[{widthMm:1200}]},
      {horizontalMm:900,riseMm:900,pitchDeg:45,bays:[{widthMm:1272}]}]},input:{sections:[{},{}]}}}));
    $("load").click();
    if(!$("joins").textContent.includes("compound"))throw Error("compound joint");
    $("example").click();
    if(!$("delta").textContent.includes("54 mm over"))throw Error("extension check");
    document.body.textContent="passed "+count;
  `;
  const page='<body><script>window.onerror=(msg,file,line)=>{document.body.textContent=msg+" at "+line}</script><div id="unex-layout"></div><script>'+source+'</script><script>'+check+'</script></body>';
  const out=spawnSync("google-chrome",["--headless","--disable-gpu","--disable-background-networking","--dump-dom","data:text/html;charset=utf-8,"+encodeURIComponent(page)],{encoding:"utf8",timeout:35000});
  expect(out.status, String(out.stderr).slice(-450)).toBe(0);
  expect(out.stdout.slice(-340)).toContain("<body>passed 70</body>");
},45000);
