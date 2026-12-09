/* Separate URL-addressable pages share the existing camera controls and bridge client. */
// The former ESP32 CAMs page is now the "All 6 cameras" section (#all-cameras) at the bottom of Panel 2,
// on Settings. Old links still load this page and are rewritten to that anchor.
function isLegacyEsp32Path(pathname) {
  return ['/esp32-cams','/local-dashboard/esp32-cams'].includes(pathname.replace(/\/+$/,''));
}
function dashboardPageForPath(pathname) {
  const path=pathname.replace(/\/+$/,'');
  if(['/settings','/local-dashboard/settings','/dashboard/settings','/ui/settings'].includes(path))return 'settings';
  if(['/cctv-configuration','/local-dashboard/cctv-configuration','/dashboard/cctv-configuration','/ui/cctv-configuration'].includes(path))return 'cctv';
  return 'dashboard';
}
function isLocalDashboardPath(pathname) {
  return /^\/local-dashboard(?:\/(?:cctv-configuration|settings|esp32-cams))?\/?$/.test(pathname);
}
// The bridge also serves this page at /dashboard (e.g. embedded in the host app); its pages live under that prefix.
function isBridgeDashboardPath(pathname) {
  return /^\/(?:dashboard|ui)(?:\/(?:cctv-configuration|settings))?\/?$/.test(pathname);
}
function dashboardPageUrl(page,{calibrate=false}={}) {
  const prefix=isLocalDashboardPath(location.pathname)?'/local-dashboard':isBridgeDashboardPath(location.pathname)?'/dashboard':'';
  const paths={dashboard:prefix||'/',cctv:prefix+'/cctv-configuration',settings:prefix+'/settings'};
  if(!Object.hasOwn(paths,page))throw Error('Unknown dashboard page');
  const query=new URLSearchParams(location.search);
  query.delete('calibrate');
  if(calibrate)query.set('calibrate','1');
  return paths[page]+(query.size?'?'+query:'');
}
// Same index.html, so rewrite old ESP32 CAMs addresses/anchors in place (keeping ?bridge=).
if(typeof history!=='undefined' && typeof history.replaceState==='function') {
  const oldOverviewAnchor=location.hash==='#all-cameras' &&
    ['','/local-dashboard','/dashboard','/ui'].includes(location.pathname.replace(/\/+$/,''));
  if(isLegacyEsp32Path(location.pathname) || oldOverviewAnchor)history.replaceState(null,'',dashboardPageUrl('settings')+'#all-cameras');
  // Calibration moved to Settings; preserve old bookmarked calibration links.
  else if(dashboardPageForPath(location.pathname)==='cctv' && new URLSearchParams(location.search).get('calibrate')==='1')
    history.replaceState(null,'',dashboardPageUrl('settings',{calibrate:true}));
}
const DASHBOARD_PAGE=dashboardPageForPath(location.pathname);
const DASHBOARD_PAGE_TITLES={dashboard:'Inventory',cctv:'CCTV Monitoring',settings:'Settings'};
// #all-cameras opens the section; scroll only once its Settings view is showing.
function openAllCamerasSection() {
  if(location.hash!=='#all-cameras')return;
  const section=document.getElementById('all-cameras');
  // The section lives on the Settings "ESP32 Cameras" tab (defined in index.html).
  if(typeof selectSettingsTab==='function')selectSettingsTab('esp32');
  if(!section || section.closest?.('[data-dashboard-view]')?.hidden)return;
  section.open=true;
  const scroll=()=>section.scrollIntoView({behavior:'smooth',block:'start'});
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(scroll);else scroll();
}
if(typeof window!=='undefined' && typeof window.addEventListener==='function')window.addEventListener('hashchange',openAllCamerasSection);
document.documentElement.dataset.dashboardPage=DASHBOARD_PAGE;
document.title=`${DASHBOARD_PAGE_TITLES[DASHBOARD_PAGE]} · Smart Storage`;
// Only a tab-local presentation preference; no device or inventory data is stored.
function rememberConnectionModels() {
  const section=document.getElementById('connectionModels');
  if(!section)return;
  const key='smart_storage_connection_models_open';
  try { section.open=sessionStorage.getItem(key)==='true'; } catch (_) {}
  const save=()=>{try { sessionStorage.setItem(key,String(section.open)); } catch (_) {}};
  section.addEventListener('toggle',save);
  // Navigation can happen before the browser dispatches the queued toggle event.
  window.addEventListener('pagehide',save);
}

document.addEventListener('DOMContentLoaded',()=>{
  rememberConnectionModels();
  document.getElementById('dashboardPageTitle').textContent=DASHBOARD_PAGE_TITLES[DASHBOARD_PAGE];
  for(const link of document.querySelectorAll('[data-dashboard-link]')) {
    const page=link.dataset.dashboardLink;
    link.href=dashboardPageUrl(page,{calibrate:link.hasAttribute('data-calibrate')});
    if(page===DASHBOARD_PAGE && !link.hasAttribute('data-calibrate'))link.setAttribute('aria-current','page');
  }
  for(const view of document.querySelectorAll('[data-dashboard-view]'))view.hidden=view.dataset.dashboardView!==DASHBOARD_PAGE;
  if(DASHBOARD_PAGE==='settings' && new URLSearchParams(location.search).get('calibrate')==='1')toggleRoiCalibrationMode(true);
  openAllCamerasSection();
});
