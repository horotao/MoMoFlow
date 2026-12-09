import { useId } from 'react';
import type { CSSProperties } from 'react';
import { boxRadius } from './transform';
import type { Box } from './detection';

type Point = [number, number];
function roundedBox(b: Box, w: number, h: number) {
  const x = b.x_min*w/1000, y = b.y_min*h/1000;
  const width = (b.x_max-b.x_min)*w/1000, height = (b.y_max-b.y_min)*h/1000;
  const rx = boxRadius(width, height);
  const arc = (i: number, fraction: number): Point => {
    const a = Math.PI*(1+i/2+fraction/2);
    return [x+(i===0||i===3 ? rx : width-rx)+rx*Math.cos(a),
      y+(i<2 ? rx : height-rx)+rx*Math.sin(a)];
  };
  return { rect: {x,y,width,height,rx}, arc };
}
function hull(points: Point[]) {
  const sorted = points.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
  function chain(list: Point[]) {
    const stack: Point[] = [];
    for (const p of list) {
      while (stack.length >= 2) {
        const a=stack[stack.length-2], b=stack[stack.length-1];
        if ((b[0]-a[0])*(p[1]-a[1]) > (b[1]-a[1])*(p[0]-a[0])) break;
        stack.pop();
      }
      stack.push(p);
    }
    return stack.slice(0,-1);
  }
  return [...chain(sorted),...chain([...sorted].reverse())].map(p=>p.join(',')).join(' ');
}
export function MoveTrail({ source, target, width, height }: {source: Box; target: Box; width: number; height: number}) {
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  if (!width || !height) return null;
  const a=roundedBox(source,width,height), b=roundedBox(target,width,height);
  const corners=[0,1,2,3];
  const outline=<><rect {...a.rect}/>{corners.map(i=>{
    const [x1,y1]=a.arc(i,.5), [x2,y2]=b.arc(i,.5);
    return <line key={i} {...{x1,y1,x2,y2}}/>;
  })}<rect {...b.rect} className="trail-target"/></>;
  const points=corners.flatMap(i=>[a,b].flatMap(box=>Array.from({length:6},(_,j)=>box.arc(i,j/5))));
  const dx=b.rect.x-a.rect.x+(b.rect.width-a.rect.width)/2, dy=b.rect.y-a.rect.y+(b.rect.height-a.rect.height)/2;
  const distance=Math.hypot(dx,dy), band=Math.max(60,Math.hypot(a.rect.width,a.rect.height));
  const sweep=<g transform={`translate(${a.rect.x+a.rect.width/2} ${a.rect.y+a.rect.height/2}) rotate(${Math.atan2(dy,dx)*180/Math.PI})`}>
    <g className="trail-sweep" style={{'--from':-1.5*band+'px','--to':distance+band+'px'} as CSSProperties}>
      <rect width={band*1.3} y={-height-width} height={2*(height+width)} fill={`url(#${id}-light)`}/>
    </g></g>;
  return <svg className="move-trail" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    <defs>
      <linearGradient id={id+'-light'}>{[0,.06,.32,.82,1,.82,.32,.06,0].map((v,i)=><stop key={i} offset={[0,.12,.28,.44,.5,.56,.72,.88,1][i]} stopColor="white" stopOpacity={v}/>)}</linearGradient>
      <clipPath id={id+'-clip'}><polygon points={hull(points)}/></clipPath>
      <mask id={id+'-edges'}><g fill="none" stroke="white" strokeWidth="2.7">{outline}</g></mask>
    </defs>
    <g clipPath={`url(#${id}-clip)`} opacity=".28"><g style={{filter:'blur(32px)'}}>{sweep}</g></g>
    <rect {...b.rect} fill="white" fillOpacity=".25"/>
    <g className="trail-edges" fill="none" stroke="white" strokeWidth="2" strokeOpacity=".38">{outline}</g>
    <g mask={`url(#${id}-edges)`}>{sweep}</g>
  </svg>;
}
