// A single-use database ticket authorizes a bounded batch. No caller-supplied targets or content.
const project = "appartman-907ac";
const tokenUrl = "https://oauth2.googleapis.com/token";
const sendUrl = "https://fcm.googleapis.com/v1/projects/" + project + "/messages:send";
const utf8 = new TextEncoder();
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const encode = value => b64url(utf8.encode(JSON.stringify(value)));
const post = (url, headers, body) => fetch(url, {
  method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(8500)
});

async function authorize(raw) {
  const account = JSON.parse(raw || "{}");
  if (account.project_id !== project || account.type !== "service_account" ||
      !account.client_email?.endsWith("@" + project + ".iam.gserviceaccount.com")) throw Error("account");
  const pkcs8 = account.private_key.replace(/-----[^-]+-----|\s/g, "");
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pkcs8), c => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now()/1000);
  const input = encode({ alg:"RS256", typ:"JWT" }) + "." + encode({
    iss: account.client_email, scope:"https://www.googleapis.com/auth/firebase.messaging",
    aud:tokenUrl, iat:now, exp:now+600
  });
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,utf8.encode(input));
  const res = await post(tokenUrl, {"Content-Type":"application/x-www-form-urlencoded"},
    new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:input+"."+b64url(signature)}));
  if (!res.ok) throw Error("oauth");
  const token=(await res.json()).access_token;
  if (!token) throw Error("oauth");
  return token;
}

export async function deliver(item,token,dry=false) {
  // Validate-only targets an unused topic. Live requests are always single-installation.
  const target = dry ? {topic:"appartman_config_validation"} : {fid:item.fid};
  if (!dry && !/^[a-zA-Z0-9_-]{22}$/.test(item.fid)) return "failed";
  const data = item.probe ? {event:"ap_test_ping_v1",probe:item.id} : {event:"news_changed"};
  const android = { priority:"HIGH", ttl:item.probe?"60s":"300s",
    collapse_key:item.probe?"ap_probe":"ap_news" };
  try {
    const res = await post(sendUrl, {Authorization:"Bearer "+token,"Content-Type":"application/json"},
      JSON.stringify({validate_only:dry,message:{...target,data,android}}));
    if (res.ok) return "accepted";
    if(dry){
      const error=(await res.json()).error || {};
      const info=error.details?.find(d=>d.reason);
      return {code:res.status,status:String(error.status||'').slice(0,42),reason:String(info?.reason||'').slice(0,64),
        permission:String(info?.metadata?.permission||'').slice(0,80),message:String(error.message||'').replace(/[\w.-]+@[\w.-]+/g,"[account]").slice(0,220)};
    }
    if ([401,403].includes(res.status)) return "configuration";
    if (res.status===429 || res.status>=500) return "retry";
    if (res.status===404 && (await res.json()).error?.details?.some(d=>d.errorCode==="UNREGISTERED")) return "unregistered";
    return "failed";
  } catch {return "retry";}
}

async function rpc(name, args) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const res = await post(Deno.env.get("SUPABASE_URL")+"/rest/v1/rpc/"+name,
    {"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},JSON.stringify(args));
  if (!res.ok) throw Error("rpc");
  return res.json();
}

export async function handle(req) {
  const ticket=req.headers.get("x-dispatch-ticket")||"";
  if (req.method!=="POST" || !/^[0-9a-f]{64}$/.test(ticket)) return new Response(null,{status:403});
  let batch;
  try {batch=await rpc("fcm_claim",{p_ticket:ticket});}
  catch {return new Response(null,{status:403});}
  if (!batch.dry && !batch.items.length) return Response.json({count:0});
  let token;
  try {token=await authorize(Deno.env.get("APPARTMAN_FCM_SERVICE_ACCOUNT"));}
  catch {
    if(batch.dry) return Response.json({check:"account_or_oauth"},{status:503});
  }
  if (batch.dry) {
    const check=await deliver({},token,true);
    return Response.json({check},{status:check==="accepted"?200:503});
  }
  const results=await Promise.all(batch.items.map(async item=>({
    id:item.id,result:token?await deliver(item,token):"configuration"
  })));
  try {await rpc("fcm_finish",{p_lease:batch.lease,p_results:results});}
  catch {return new Response(null,{status:503});}
  return Response.json({count:results.length});
}
