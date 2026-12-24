// Read one published gzip at a time. Limits apply to both its declared size
// and the actual output. The byte count and source label are safe to log.
const limits = {
  index: [512_000, 4_000_000],
  ME2N: [16_000_000, 64_000_000, 60_000],
  MB51: [6_000_000, 48_000_000, 150_000],
  // The master includes suppliers with no PO. Bound the input by bytes and
  // count scanned rows independently from the much smaller retained set.
  MKVZ: [3_000_000, 16_000_000, 600_000],
  SLA: [24_000_000, 64_000_000, 100_000]
};

function check(valid, stage='format') {
  if (!valid) throw new Error(stage);
}

// The transport uses base64. Bound the compressed bytes independently from
// the characters sent over the wire and the uncompressed JSON budget.
const maxGzip=8_000_000;
const maxEncoded=Math.ceil(maxGzip/3)*4;
function size(valid, source, reason, actual, limit) {
  if(valid) return;
  console.warn('SAP payload limit',source,reason,actual,limit);
  throw new Error('size');
}

function unpack(encoded,source) {
  check(typeof encoded==='string' && encoded.startsWith('H4sI') && encoded.length>=24);
  size(encoded.length<=maxEncoded,source,'base64',encoded.length,maxEncoded);
  if (typeof Uint8Array.fromBase64==='function') return Uint8Array.fromBase64(encoded);
  const bytes=new Uint8Array(Math.ceil(encoded.length/4)*3);
  let pos=0;
  for(let start=0;start<encoded.length;start+=65536) {
    const binary=atob(encoded.slice(start,start+65536));
    for(let i=0;i<binary.length;i++) bytes[pos++]=binary.charCodeAt(i);
  }
  return bytes.subarray(0,pos);
}

// Split only the outer data/rows array. JSON.parse still validates every row
// and the surrounding object. Keep quote and escape state across UTF-8 chunks.
export function rowReader(field, limit, project, source='data') {
  const rows=[];
  const key=new RegExp('"'+field+'"\\s*:\\s*$');
  let scanned=0, depth=0, quoted=false, escaped=false, prefix, part='', reading=false, metadata;
  function appendRow() {
    size(++scanned<=limit,source,'rows',scanned,limit);
    size(part.length<=1_048_576,source,'row',part.length,1_048_576);
    const row=JSON.parse(part);
    check(row && typeof row==='object' && Array.isArray(row)===(field==='rows'),'report');
    const value=project(row,metadata);
    if(source!=='MKVZ' || value!==null) rows.push(value);
    part='';
  }
  return {
    write(chunk) {
      let start=0;
      for(let i=0;i<chunk.length;i++) {
        const ch=chunk.charCodeAt(i);
        if(quoted) {
          if(escaped) escaped=false;
          else if(ch===92) escaped=true;
          else if(ch===34) quoted=false;
          continue;
        }
        if(ch===34) quoted=true;
        else if(ch===123 || ch===91) {
          if(ch===91 && depth===1 && !reading) {
            const before=part+chunk.slice(start,i);
            if(key.test(before)) {
              check(prefix===undefined);
              prefix=before;
              metadata=JSON.parse(prefix+'[]}');
              check(Array.isArray(metadata[field]));
              reading=true;
              part='';
              start=i+1;
            }
          }
          depth++;
        } else if(reading && depth===2 && (ch===44 || ch===93)) {
          part+=chunk.slice(start,i);
          if(ch===44 || scanned || part.trim()) appendRow();
          start=i+1;
          if(ch===93) {
            reading=false;
            part='';
            depth--;
          }
        } else if(ch===125 || ch===93) depth--;
      }
      part+=chunk.slice(start);
      size(part.length<=2_097_152,source,reading?'partial-row':'metadata',part.length,2_097_152);
    },
    finish() {
      check(prefix!==undefined && !reading && depth===0 && !quoted);
      const result=JSON.parse(prefix+'[]'+part);
      check(Array.isArray(result[field]) && !result[field].length);
      if(field==='data') check(scanned>0 && result.rows===scanned,'report');
      result[field]=rows;
      return result;
    }
  };
}

export async function decodePayload(encoded, source, project) {
  const [previous,maximum,count]=limits[source];
  const bytes=unpack(encoded,source);
  size(bytes.byteLength<=maxGzip,source,'gzip',bytes.byteLength,maxGzip);
  const expected=new DataView(bytes.buffer,bytes.byteOffset,bytes.length).getUint32(bytes.length-4,true);
  size(expected>0 && expected<=maximum,source,'declared',expected,maximum);
  const reader=new Response(bytes).body.pipeThrough(new DecompressionStream('gzip')).getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const parser=count ? rowReader(source==='SLA'?'rows':'data',count,project,source) : null;
  let used=0, index='';
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      used+=value.byteLength;
      size(used<=expected,source,'overflow',used,expected);
      const text=decoder.decode(value,{stream:true});
      if(parser) parser.write(text);
      else index+=text;
    }
    size(used===expected,source,'incomplete',used,expected);
    const tail=decoder.decode();
    if(parser) parser.write(tail);
    const result=parser ? parser.finish() : JSON.parse(index+tail);
    if(used>previous || encoded.length>8_000_000) console.info('SAP large source decoded',source,used);
    return result;
  } catch(error) {
    await reader.cancel().catch(()=>{});
    // Never pass native JSON errors (which can contain source text) to callers.
    throw new Error(['size','report'].includes(error.message) ? error.message : 'format');
  }
}
