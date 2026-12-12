import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const DISTRICTS=new Set(["Thiruvananthapuram","Kollam","Pathanamthitta","Alappuzha","Kottayam","Idukki","Ernakulam","Thrissur","Palakkad","Malappuram","Kozhikode","Wayanad","Kannur","Kasaragod"]);
function db(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)throw new Error("Smart Contacts server configuration missing.");return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});}
export async function POST(request:Request){
 const session=await getResumeSession();if(!session)return NextResponse.json({error:"Login required."},{status:401});if(String(session.role).toLowerCase()!=="admin")return NextResponse.json({error:"Admin access required."},{status:403});
 try{const body=await request.json();const records=Array.isArray(body?.records)?body.records:[];if(!records.length||records.length>100)return NextResponse.json({error:"Send between 1 and 100 records per batch."},{status:400});
 const client=db();let inserted=0,skipped=0;const errors:string[]=[];const review:string[]=[];const seen=new Set<string>();
 for(let i=0;i<records.length;i++){const r=records[i]||{};const name=String(r.name||"").trim(),category=String(r.category||"").trim(),district=String(r.district||"").trim();if(!name||!category||!DISTRICTS.has(district)){skipped++;errors.push("Row "+(i+1)+": required fields missing or invalid.");continue;}
 const phones=Array.isArray(r.phone_numbers)?r.phone_numbers.map((x:any)=>String(x).trim()).filter(Boolean):[];
 const {data:existing,error:lookupError}=await client.from("smart_contacts").select("id,phone_numbers").eq("name",name).eq("category",category).eq("district",district).limit(20);if(lookupError)throw lookupError;
 const incoming=new Set(phones.map((x:string)=>x.replace(/\D/g,"")));const duplicate=(existing||[]).some((x:any)=>{const old=(x.phone_numbers||[]).map((p:string)=>String(p).replace(/\D/g,""));return incoming.size===0?old.length===0:old.some((p:string)=>incoming.has(p));});if(duplicate){skipped++;review.push("Row "+(i+1)+": exact existing contact — "+name);continue;}if((existing||[]).length){review.push("Row "+(i+1)+": same name/category/district exists with different or missing phone — "+name);}
 const payload={name,name_ml:String(r.name_ml||"").trim()||null,category,district,taluk:String(r.taluk||"").trim()||null,local_body:String(r.local_body||"").trim()||null,address:String(r.address||"").trim()||null,phone_numbers:phones,whatsapp:String(r.whatsapp||"").trim()||null,keywords:Array.isArray(r.keywords)?r.keywords.map((x:any)=>String(x).trim()).filter(Boolean):[],source_url:String(r.source_url||"").trim()||null,location_url:String(r.location_url||"").trim()||null,verified:Boolean(r.verified),active:true,last_verified_at:r.verified?new Date().toISOString():null};
 const {error}=await client.from("smart_contacts").insert(payload);if(error){errors.push("Row "+(i+1)+": "+error.message);continue;}inserted++;}
 return NextResponse.json({success:true,inserted,skipped,errors,review});
 }catch(error){console.error("[smart-contacts-import]",error);return NextResponse.json({error:error instanceof Error?error.message:"Import failed."},{status:500});}
}
