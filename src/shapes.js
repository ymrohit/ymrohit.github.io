import samples from "./measurements.json" with { type: "json" };

export const count=n=>n.toLocaleString("en-GB");
function prepare({matrix,rope,dtypes}) {
  function group({ops,dimensions}) {
    return dimensions.map(([m,n],offset)=>{
      const rows=dtypes.map((type,j)=>ops.map(([name,items])=>{
        const value=items[offset*2+j];
        return {name,value,m,n,type};
      }));
      const losses=rows.flat().filter(p=>p.value<1).length;
      return {rows,losses,key:count(m)+" × "+count(n)};
    });
  }
  const major=group(matrix),minor=group(rope);
  // Rotary reports have fewer operators and use a separate set of shapes.
  // Flatten them in exactly the same horizontal order as the visible marks.
  const rotary=dtypes.map((_,i)=>minor.flatMap(({rows})=>rows[i]));
  const lines=[...major.map(g=>g.rows),rotary].flat();
  const points=lines.flat();
  let next=0;
  for(const [row,cells] of lines.entries()) {
    cells.forEach((p,col)=>Object.assign(p,{index:next++,row,col}));
  }
  return {major,minor,rotary,lines,points,losses:points.filter(p=>p.value<1).length,
    defaultPoint:points.reduce((a,b)=>a.value<b.value?a:b).index};
}
export const grids=[prepare(samples.original),prepare(samples.shapes)];

export function move({points,lines},index,key) {
  const {row,col}=points[index];
  const shifts={ArrowDown:1,ArrowUp:-1,PageUp:-2,PageDown:2};
  if (Object.hasOwn(shifts,key)) {
    const dest=lines[Math.max(0,Math.min(lines.length-1,row+shifts[key]))];
    // Preserve the column for comparable rows, or move to the closest
    // horizontal neighbour when crossing into a row with fewer operators.
    return dest[Math.floor((col+.5)*dest.length/lines[row].length)].index;
  }
  const offsets={Home:0,End:points.length-1,ArrowLeft:index-1,ArrowRight:index+1};
  return Object.hasOwn(offsets,key)?Math.max(0,Math.min(points.length-1,offsets[key])):null;
}
