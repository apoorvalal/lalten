// Render all equations once using KaTeX. No client scripts or fonts to fetch.
const fs = require("node:fs");
const katex = require("katex");
const source = fs.readFileSync("page.html","utf8");
const html = source.replace(/@@(block|inline)\{(.+?)\}@@/g, (_,mode,tex) =>
  katex.renderToString(tex,{displayMode:mode==="block",output:"mathml",throwOnError:true,strict:"error"}));
if(html.includes("@@")) throw Error("Unrendered math");
fs.writeFileSync("index.html",html);
console.log("KaTeX",katex.version,Buffer.byteLength(html),"bytes");
