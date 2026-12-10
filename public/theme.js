(function(){
  var $=function(id){return document.getElementById(id);};
  var btn=$('theme-toggle'),sun=$('icon-sun'),moon=$('icon-moon');
  if(!btn)return;
  function applyTheme(t){
    document.documentElement.setAttribute('data-theme',t);
    try{localStorage.setItem('theme',t);}catch(e){}
    var isDark=t==='dark';
    if(sun)sun.style.display=isDark?'':'none';
    if(moon)moon.style.display=isDark?'none':'';
    btn.setAttribute('aria-label',isDark?'Switch to light theme':'Switch to dark theme');
  }
  var current=document.documentElement.getAttribute('data-theme')||(window.matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
  applyTheme(current);
  btn.addEventListener('click',function(){
    var next=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';
    applyTheme(next);
  });
})();
