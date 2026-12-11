export const portalLinks = [
  ['saving','Saving','piggy-bank'],
  ['timeline','Update','calendar-event'],['workspace','Topik','chat-left-text'],['live-chat','Live Chat','chat-text'],['projects','Project','folder2'],
  ['notifications','Notifikasi','bell'],
  ['announcement','Pengumuman','megaphone'],
  ['users','Pengguna','person-gear'],['categories','Pengaturan kategori','tags']
] as const;

const adminOnly = new Set<string>(['categories']);

const hiddenForVendor = new Set<string>(['announcement','projects','users']);

const hiddenForProcurement = new Set<string>(['projects','notifications','announcement']);

export function availableLinks(role:string){
  return portalLinks.filter(([key])=>{
    if(key==='saving')return role==='procurement'||role==='admin';
    if(adminOnly.has(key))return role==='admin';
    if(role==='procurement' && hiddenForProcurement.has(key))return false;
    if(role==='vendor' && hiddenForVendor.has(key))return false;
    return true;
  });
}
