export const portalLinks = [
  ['timeline','Update','calendar-event'],['workspace','Topik','chat-left-text'],['live-chat','Live Chat','chat-text'],['projects','Project','folder2'],
  ['faq','FAQ','question-circle'],['notifications','Notifikasi','bell'],['team','Our Team','people'],
  ['profile','Profil akun','person-circle'],['announcement','Pengumuman','megaphone'],
  ['users','Pengguna','person-gear'],['categories','Pengaturan kategori','tags'],
  ['custom-1','Custom 1','lightning'],['custom-2','Custom 2','cloud-rain'],['custom-3','Custom 3','grid'],['custom-4','Custom 4','grid']
] as const;

const adminOnly = new Set<string>(['users','categories','custom-1','custom-2','custom-3','custom-4']);

const hiddenForVendor = new Set<string>(['announcement','projects','faq','team','profile']);

const hiddenForProcurement = new Set<string>(['projects','faq','notifications','team','profile','announcement']);

export function availableLinks(role:string){
  return portalLinks.filter(([key])=>{
    if(adminOnly.has(key))return role==='admin';
    if(role==='procurement' && hiddenForProcurement.has(key))return false;
    if(role==='vendor' && hiddenForVendor.has(key))return false;
    return true;
  });
}
