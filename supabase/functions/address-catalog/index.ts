import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SOURCE_COMMIT = "e44ca84316a8b3d6ff3d9b898b806b1c3d853449";
const SOURCE_ROOT = `https://raw.githubusercontent.com/onurusluca/turkey-geo-api/${SOURCE_COMMIT}/data/jsonl`;
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, OPTIONS"};
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), {status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, max-age=300"}});
const typeNames: Record<number,string> = {1:"Meydan",2:"Bulvar",3:"Cadde",4:"Sokak",5:"Küme Evler"};
const rawCache = new Map<string,string>();
async function readSource(path:string):Promise<string>{
 const cached=rawCache.get(path);if(cached)return cached;
 const response=await fetch(`${SOURCE_ROOT}/${path}`,{headers:{Accept:"text/plain"},signal:AbortSignal.timeout(25000)});
 if(!response.ok)throw new Error(`Adres veri kaynağı HTTP ${response.status}: ${path}`);
 const body=await response.text();if(!body||body.length<2)throw new Error(`Adres veri dosyası boş: ${path}`);
 rawCache.set(path,body);return body;
}
function parseLines(text:string):any[]{const rows:any[]=[];for(const line of text.split("\n")){if(!line.trim())continue;try{rows.push(JSON.parse(line));}catch{/* ignore malformed line */}}return rows;}
async function upsertBatches(admin:any,table:string,rows:any[],conflict="id"){
 for(let i=0;i<rows.length;i+=400){const {error}=await admin.from(table).upsert(rows.slice(i,i+400),{onConflict:conflict});if(error)throw new Error(`${table}: ${error.message}`);}
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="GET")return json({error:"Method not allowed"},405);
 try{
  const url=new URL(req.url),level=url.searchParams.get("level");
  const provinceId=Number(url.searchParams.get("province_id")),districtId=Number(url.searchParams.get("district_id")),neighborhoodId=Number(url.searchParams.get("neighborhood_id"));
  const apiUrl=Deno.env.get("SUPABASE_URL")!,publishable=Deno.env.get("SUPABASE_PUBLISHABLE_KEY")??Deno.env.get("SUPABASE_ANON_KEY")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin=createClient(apiUrl,serviceKey,{auth:{persistSession:false}});

  // Public read-only mode: address catalogs are non-personal reference data and never write.
  if(url.searchParams.get("readonly")==="1"){
   if(level==="provinces"){
    const {data,error}=await admin.from("address_provinces").select("id,name,plate_code").order("plate_code");
    if(error)throw error;
    return json({data:data??[],count:data?.length??0,readonly:true});
   }
   if(level==="districts"){
    if(!Number.isInteger(provinceId)||provinceId<1||provinceId>81)return json({error:"Geçersiz il seçimi."},400);
    const source=parseLines(await readSource(`province-${provinceId}/districts.jsonl`));
    const rows=source.map(x=>({id:Number(x.id),source_id:Number(x.id),province_id:provinceId,name:String(x.name??"")})).filter(x=>Number.isSafeInteger(x.id)&&x.name).sort((a,b)=>a.name.localeCompare(b.name,"tr"));
    return json({data:rows,count:rows.length,readonly:true});
   }
   if(level==="neighborhoods"){
    if(!Number.isInteger(provinceId)||provinceId<1||provinceId>81||!Number.isSafeInteger(districtId)||districtId<1)return json({error:"Geçersiz ilçe seçimi."},400);
    const source=parseLines(await readSource(`province-${provinceId}/neighborhoods.jsonl`));
    const rows=source.filter(x=>Number(x.district_id)===districtId).map(x=>({id:Number(x.id),source_id:Number(x.id),district_id:districtId,province_id:provinceId,name:String(x.name??"")})).filter(x=>Number.isSafeInteger(x.id)&&x.name).sort((a,b)=>a.name.localeCompare(b.name,"tr"));
    return json({data:rows,count:rows.length,readonly:true});
   }
   if(level==="streets"){
    if(!Number.isInteger(provinceId)||provinceId<1||provinceId>81||!Number.isSafeInteger(neighborhoodId)||neighborhoodId<1)return json({error:"Geçersiz mahalle seçimi."},400);
    const source=parseLines(await readSource(`province-${provinceId}/streets.jsonl`));
    const rows=source.filter(x=>Number(x.neighborhood_id)===neighborhoodId).map(x=>({id:Number(x.id),neighborhood_id:neighborhoodId,name:String(x.name??""),full_official_name:String(x.full_official_name??""),type_code:Number(x.type_code),type_name:typeNames[Number(x.type_code)]??"Diğer"})).filter(x=>Number.isSafeInteger(x.id)&&x.name&&Number.isInteger(x.type_code)).sort((a,b)=>a.type_code-b.type_code||a.name.localeCompare(b.name,"tr"));
    return json({data:rows,count:rows.length,readonly:true});
   }
   return json({error:"readonly=1 ile provinces, districts, neighborhoods veya streets kullanın."},400);
  }

  // All non-readonly paths can mutate address tables and therefore require a verified Supabase user.
  const authHeader=req.headers.get("Authorization")??"";
  const userClient=createClient(apiUrl,publishable,{global:{headers:{Authorization:authHeader}}});
  const {data:userData,error:userError}=await userClient.auth.getUser();
  if(userError||!userData.user||!userData.user.email_confirmed_at)return json({error:"Adres kataloğuna yazma işlemi için doğrulanmış e-posta ile giriş yapmalısınız."},401);

  if(level==="districts"){
   if(!Number.isInteger(provinceId)||provinceId<1||provinceId>81)return json({error:"Geçersiz il seçimi."},400);
   const {data:province}=await admin.from("address_provinces").select("id").eq("id",provinceId).maybeSingle();
   if(!province)return json({error:"İl kaydı bulunamadı."},404);
   const source=parseLines(await readSource(`province-${provinceId}/districts.jsonl`));
   const canonical=source.map(x=>({id:Number(x.id),province_id:provinceId,name:String(x.name??""),name_normalized:String(x.name??"").toLocaleLowerCase("tr-TR")})).filter(x=>Number.isSafeInteger(x.id)&&x.name);
   if(!canonical.length)return json({error:"Bu il için ilçe kaydı bulunamadı."},502);
   await upsertBatches(admin,"address_districts_uavt",canonical);
   const legacy=canonical.map(x=>({source_id:x.id,province_id:provinceId,name:x.name,name_normalized:x.name_normalized}));
   await upsertBatches(admin,"address_districts",legacy,"source_id");
   const {data,error}=await admin.from("address_districts").select("id,source_id,province_id,name").eq("province_id",provinceId).order("name");
   if(error)throw error;
   return json({data:data??[],count:data?.length??0,source:"Turkey Geographic Data API",source_commit:SOURCE_COMMIT});
  }

  if(level==="neighborhoods"){
   if(!Number.isSafeInteger(districtId)||districtId<1)return json({error:"Geçersiz ilçe seçimi."},400);
   const {data:district,error:districtError}=await admin.from("address_districts").select("id,source_id,province_id").eq("id",districtId).maybeSingle();
   if(districtError||!district||!district.source_id)return json({error:"İlçe kaydı bulunamadı; önce ilçe listesini yenileyin."},404);
   const source=parseLines(await readSource(`province-${district.province_id}/neighborhoods.jsonl`));
   const filtered=source.filter(x=>Number(x.district_id)===Number(district.source_id));
   const canonical=filtered.map(x=>({id:Number(x.id),district_id:Number(district.source_id),province_id:district.province_id,name:String(x.name??""),name_normalized:String(x.name??"").toLocaleLowerCase("tr-TR")})).filter(x=>Number.isSafeInteger(x.id)&&x.name);
   if(!canonical.length)return json({error:"Seçilen ilçe için mahalle kaydı bulunamadı."},502);
   await upsertBatches(admin,"address_neighborhoods_uavt",canonical);
   const legacy=canonical.map(x=>({source_id:x.id,district_id:district.id,province_id:district.province_id,name:x.name,name_normalized:x.name_normalized}));
   await upsertBatches(admin,"address_neighborhoods",legacy,"source_id");
   const {data,error}=await admin.from("address_neighborhoods").select("id,source_id,district_id,province_id,name").eq("district_id",district.id).order("name");
   if(error)throw error;
   return json({data:data??[],count:data?.length??0,source:"Turkey Geographic Data API",source_commit:SOURCE_COMMIT});
  }

  if(level==="streets"){
   if(!Number.isSafeInteger(neighborhoodId)||neighborhoodId<1)return json({error:"Geçersiz mahalle seçimi."},400);
   const {data:neighborhood,error:neighborhoodError}=await admin.from("address_neighborhoods").select("id,source_id,district_id,province_id").eq("id",neighborhoodId).maybeSingle();
   if(neighborhoodError||!neighborhood||!neighborhood.source_id)return json({error:"Mahalle kaydı bulunamadı; önce mahalle listesini yenileyin."},404);
   const {data:canonicalNeighborhood,error:canonicalError}=await admin.from("address_neighborhoods_uavt").select("id,district_id,province_id").eq("id",neighborhood.source_id).maybeSingle();
   if(canonicalError||!canonicalNeighborhood)return json({error:"Mahalle kaynak eşleştirmesi bulunamadı; mahalle listesini yeniden yükleyin."},409);
   const source=parseLines(await readSource(`province-${neighborhood.province_id}/streets.jsonl`));
   const rows=source.filter(x=>Number(x.neighborhood_id)===Number(neighborhood.source_id)).map(x=>({
    id:Number(x.id),district_id:canonicalNeighborhood.district_id,neighborhood_id:canonicalNeighborhood.id,province_id:neighborhood.province_id,
    name:String(x.name??""),full_official_name:String(x.full_official_name??""),type_code:Number(x.type_code),type_name:typeNames[Number(x.type_code)]??"Diğer"
   })).filter(x=>Number.isSafeInteger(x.id)&&x.name&&Number.isInteger(x.type_code));
   if(!rows.length)return json({error:"Bu mahalle için cadde/sokak kaydı bulunamadı."},404);
   await upsertBatches(admin,"address_streets_uavt",rows);
   const {data,error}=await admin.from("address_streets_uavt").select("id,neighborhood_id,name,full_official_name,type_code,type_name").eq("neighborhood_id",canonicalNeighborhood.id).order("type_code").order("name");
   if(error)throw error;
   return json({data:data??[],count:data?.length??0,source:"Turkey Geographic Data API",source_commit:SOURCE_COMMIT});
  }
  return json({error:"level= districts, neighborhoods veya streets kullanın."},400);
 }catch(error){console.error("address-catalog error:",error);return json({error:error instanceof Error?error.message:"Adres verileri alınırken beklenmeyen hata oluştu."},500);}
});