const routes={auction:'reverse-auction',operasional:'projects','custom-2-rain':'custom-2','timeline-shell':'timeline'};
const name=location.pathname.slice(1).replace(/\.html$/,'');
location.replace('/'+location.search+(location.hash||'#/'+routes[name]));
