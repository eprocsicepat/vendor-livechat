export const portalLinks = [
  ['timeline','Update','calendar-event'],['workspace','Topik','chat-left-text'],['live-chat','Live Chat','chat-text'],['projects','Project','folder2'],
  ['notifications','Notifikasi','bell'],
  ['profile','Profil akun','person-circle'],['announcement','Pengumuman','megaphone'],
  ['users','Pengguna','person-gear'],['categories','Pengaturan kategori','tags']
] as const;

const adminOnly = new Set<string>(['users','categories']);

const hiddenForVendor = new Set<string>(['announcement','projects','profile']);

const hiddenForProcurement = new Set<string>(['projects','notifications','profile','announcement']);

export function availableLinks(role:string){
  return portalLinks.filter(([key])=>{
    if(adminOnly.has(key))return role==='admin';
    if(role==='procurement' && hiddenForProcurement.has(key))return false;
    if(role==='vendor' && hiddenForVendor.has(key))return false;
    return true;
  });
}
