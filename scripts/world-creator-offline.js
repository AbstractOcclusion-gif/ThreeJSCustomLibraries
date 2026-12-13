// Turn the existing Vite entry into a standalone classic-script document.
// This module is deliberately independent of Vite and the browser for regression tests.
const ENTRY='<script type="module" src="./main.js"></script>';
const STARTUP_GUARD=`<script>(function(){
 function report(message){var el=document.getElementById('error');if(el){el.hidden=false;el.textContent='World Creator: '+message;}var status=document.getElementById('status');if(status)status.textContent='Startup / runtime error';}
 window.addEventListener('error',function(e){if(e.message)report(e.message);});
 window.addEventListener('unhandledrejection',function(e){report(e.reason&&e.reason.message||String(e.reason));});
})();</script>`;
export function assembleWorldCreator(html,output){
 const chunks=output.filter(x=>x.type==='chunk'),assets=output.filter(x=>x.type==='asset');
 if(chunks.length!==1||!chunks[0].isEntry||chunks[0].imports?.length||chunks[0].dynamicImports?.length||chunks[0].referencedFiles?.length)throw Error('World Creator requires one self-contained script');
 if(assets.some(a=>!a.fileName.endsWith('.css')))throw Error('External output assets remain: '+assets.filter(a=>!a.fileName.endsWith('.css')).map(a=>a.fileName).join(', '));
 if(html.split(ENTRY).length!==2||html.split('</head>').length!==2)throw Error('Unexpected World Creator HTML entry');
 const css=assets.map(a=>typeof a.source==='string'?a.source:new TextDecoder().decode(a.source)).join('\n');
 if(/<\/style/i.test(css))throw Error('Unexpected style terminator in bundled CSS');
 const script=chunks[0].code.replace(/<\/script/gi,'<\\/script');
 return html.replace('</head>',()=>'<style>'+css+'</style></head>').replace(ENTRY,()=>STARTUP_GUARD+'<script>'+script+'</script>');
}
