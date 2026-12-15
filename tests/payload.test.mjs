import test from "node:test";
import assert from "node:assert/strict";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

async function sizeOf(dir) {
  const files = await readdir(dir,{withFileTypes:true});
  const sizes = await Promise.all(files.map(async entry=>{
    const path=join(dir,entry.name);
    return entry.isDirectory() ? sizeOf(path) : (await stat(path)).size;
  }));
  return sizes.reduce((a,b)=>a+b,0);
}

test("the entire uncompressed client build, including all studies, is below 50 MB",async()=>{
  const bytes = await sizeOf("dist/client");
  console.log("Complete static site",bytes,"bytes");
  assert.ok(bytes<50_000_000, "Static site exceeds the 50 MB budget at "+bytes+" bytes");
});
