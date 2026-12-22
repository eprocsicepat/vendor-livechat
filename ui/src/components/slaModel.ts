export type SlaRow = {
  po:string; date:string; item:string; description:string;
  target:string|null; delivered:string|null;
  qty:number; shipped:number|null; remaining:number|null;
  itemStatus:string; poStatus:string; supplier:string;
  itemText:string; doc:string; source:string; note?:string;
};
export type SlaSummary = { total:number; onTime:number; rows?:SlaRow[] };

export function visibleSla(sla:SlaSummary|undefined|null,status:string) {
  if (!sla?.rows || !status) return sla;
  // A PO status belongs to the entire published PO, including any hidden items.
  const rows=sla.rows.filter(row=>row.poStatus===status);
  const total=new Set(rows.map(row=>row.po.replace(/^0+/,''))).size;
  return {rows,total,onTime:status==='On Time'?total:0};
}
