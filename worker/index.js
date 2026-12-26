// Cloudflare Workers（無料枠）で動く通知中継。アプリ→Worker→FCM→各スマホ
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const enc = (s) => new TextEncoder().encode(s);

async function accessToken(sa) {
  const now = Math.floor(Date.now()/1000);
  const head = b64u(enc(JSON.stringify({alg:'RS256',typ:'JWT'})));
  const claim = b64u(enc(JSON.stringify({
    iss: sa.client_email, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now+3600,
    scope: 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email'
  })));
  const pem = sa.private_key.replace(/-----[^-]+-----/g,'').replace(/\s/g,'');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'}, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc(head+'.'+claim));
  const jwt = head+'.'+claim+'.'+b64u(sig);
  const r = await fetch('https://oauth2.googleapis.com/token', {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion='+jwt});
  return (await r.json()).access_token;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = {'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN, 'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Allow-Methods':'POST,OPTIONS'};
    if (req.method === 'OPTIONS') return new Response(null, {headers: cors});
    if (req.method !== 'POST' || origin !== env.ALLOWED_ORIGIN) return new Response('forbidden', {status:403, headers: cors});
    const n = await req.json().catch(()=>({}));
    const sa = JSON.parse(env.FCM_SA);
    const at = await accessToken(sa);
    const db = env.DB_URL.replace(/\/$/,'');
    const all = await (await fetch(db+'/fcmTokens.json?access_token='+at)).json() || {};
    let sent = 0;
    await Promise.all(Object.keys(all).map(async (k) => {
      const token = all[k].token; if (!token) return;
      const r = await fetch('https://fcm.googleapis.com/v1/projects/'+sa.project_id+'/messages:send', {
        method:'POST', headers:{'Authorization':'Bearer '+at,'Content-Type':'application/json'},
        body: JSON.stringify({message:{token, notification:{title:'EN | '+String(n.title||'').slice(0,100), body:String(n.body||'').slice(0,300)}, webpush:{fcm_options:{link: env.ALLOWED_ORIGIN+env.APP_PATH}}}})
      });
      if (r.ok) sent++;
      else if (r.status === 404 || r.status === 400) await fetch(db+'/fcmTokens/'+k+'.json?access_token='+at, {method:'DELETE'});
    }));
    return new Response(JSON.stringify({sent}), {headers:{...cors,'Content-Type':'application/json'}});
  }
};
