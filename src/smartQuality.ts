export type VideoGeometry={width?:number;height?:number};
/** Keep exact coded dimensions; refuse oversized or odd geometry instead of quietly resizing. */
export function originalGeometry(v:VideoGeometry){
 const {width,height}=v;
 if(!width||!height||!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width%2||height%2||Math.max(width,height)>4096||Math.min(width,height)>2160)throw Error("A resolução original não é compatível com a conversão segura neste dispositivo (até 4K, dimensões pares).");
 return {width,height};
}
export function sameGeometry(a:VideoGeometry,b:VideoGeometry){return !!a.width&&!!a.height&&a.width===b.width&&a.height===b.height}
