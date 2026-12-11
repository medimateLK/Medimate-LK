// Browser history is the source of truth. Only routes, never clinical data, appear in the URL.
export const pagesByRole={guardian:['dashboard','patients','medicines','schedule','prescriptions','device','history','messages','notifications','info','settings'],patient:['dashboard','medicines','schedule','prescriptions','history','messages','notifications','info','settings'],doctor:['dashboard','patients','medicines','schedule','prescriptions','history','messages','notifications','info','settings']};
export function safePage(page,role){return pagesByRole[role]?.includes(page)?page:'dashboard'}
export function routeUrl(href,page){const u=new URL(href);if(page==='dashboard')u.searchParams.delete('page');else u.searchParams.set('page',page);return u.pathname+u.search+u.hash}
export function routeFromUrl(href,role){return safePage(new URL(href).searchParams.get('page'),role)}
export function readRoute(state,uid,role){const r=state?.medimate;if(!r||r.uid!==uid||!Number.isInteger(r.depth)||r.depth<0)return null;return {uid,page:safePage(r.page,role),depth:r.depth,chat:r.chat===true,target:r.chat===true?r.target||null:null}}
export function advanceRoute(current,page,role){const next=safePage(page,role);return {...current,page:next,chat:false,target:null,depth:current.depth+1}}
