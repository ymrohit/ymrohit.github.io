import { readFileSync } from "node:fs";

// A small editorial selection for the server-rendered page and blocked-worker
// visits. The question models never receive this list as a ranking feature.
const records=JSON.parse(readFileSync("public/v3/evidence.json","utf8"));
const opening=["speed","docathon","kernel"].map(id=>records.find(r=>r.id===id));
if (opening.some(item=>!item?.plain)) throw Error("Review the public first-visit readings before publishing.");
export default JSON.stringify(opening);
