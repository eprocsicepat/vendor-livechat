export function deliveryMb51(items,visibleOrders,asOf){
  const samples=[], counts={PASS:0,FAIL:0,PENDING:0,UNVERIFIED:0,EXCLUDED:0};
  for(const line of items){
    if(!visibleOrders.has(line.po_no))continue;
    const receipts=[];
    let balance=0, completed=null, verified=Boolean(line.sap_delivery_date && line.order_milli>0);
    for(const [date,movement,ordered,orderUnit,entered,entryUnit] of JSON.parse(line.gr)){
      if(date && date>asOf)continue;
      const qty=orderUnit===line.uom && ordered!=null ? ordered : entryUnit===line.uom ? entered : null;
      const sign=({'101':1,'102':-1,'122':-1,'123':1,'161':-1,'162':1})[movement];
      if(!date || qty==null || !sign){verified=false;continue;}
      const delta=sign*Math.abs(qty);
      balance+=delta;
      receipts.push({receipt_date:date,qty_milli:delta});
      if(balance<0)verified=false;
      if(balance<line.order_milli)completed=null;
      else completed??=date;
    }
    const state=!verified?'UNVERIFIED':completed?(completed<=line.sap_delivery_date?'PASS':'FAIL'):
      line.sap_open_milli>0 && line.sap_delivery_date?(asOf<=line.sap_delivery_date?'PASS':'FAIL'):'UNVERIFIED';
    counts[state]++;
    samples.push({po_no:line.po_no,po_date:line.po_date,item:line.po_item,description:line.description,open_qty:line.sap_open_milli,target:line.sap_delivery_date,qty:line.order_milli,uom:line.uom,receipts,state,assessed_on:asOf,completed:verified?completed:null});
  }
  return {samples,counts};
}
