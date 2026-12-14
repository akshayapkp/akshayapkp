import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePrintStationAdmin } from "@/lib/print-station-drive";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function db() {
 const url=process.env.PRINT_STATION_SUPABASE_URL||process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SECRET_KEY;
 if(!url||!key) throw new Error("Supabase server credentials are not configured.");
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}).schema("public");
}
const defaults={pricing:{blackWhite:5,colour:15,a4:5,a3:15,minimumCopies:1},printer:{name:"",connectionType:"usb",autoPrint:false},location:{name:"Akshaya Center Pookiparamba",address:""},qr:{enabled:false,customerUrl:""}};
export async function GET(){
 if(!await requirePrintStationAdmin()) return NextResponse.json({error:"Admin access required."},{status:403});
 try { const {data,error}=await db().from("print_station_settings").select("settings,updated_at").eq("id","akshaya-pkp").maybeSingle(); if(error) throw error; return NextResponse.json({settings:{...defaults,...(data?.settings||{})},updatedAt:data?.updated_at||null}); }
 catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Could not load Print Station settings."},{status:500});}
}
export async function PUT(request:Request){
 if(!await requirePrintStationAdmin()) return NextResponse.json({error:"Admin access required."},{status:403});
 try {
  const body=await request.json(); const s=body?.settings;
  if(!s||typeof s!=="object") return NextResponse.json({error:"Settings payload is required."},{status:400});
  const pricing=s.pricing||{};
  for(const k of ["blackWhite","colour","a4","a3"]) if(!Number.isFinite(Number(pricing[k]))||Number(pricing[k])<0) return NextResponse.json({error:"Prices must be zero or greater."},{status:400});
  const safe={pricing:{blackWhite:Number(pricing.blackWhite),colour:Number(pricing.colour),a4:Number(pricing.a4),a3:Number(pricing.a3),minimumCopies:Math.max(1,Math.floor(Number(pricing.minimumCopies)||1))},printer:{name:String(s.printer?.name||"").slice(0,120),connectionType:["usb","network"].includes(s.printer?.connectionType) ? s.printer.connectionType : "usb",autoPrint:!!s.printer?.autoPrint},location:{name:String(s.location?.name||"").slice(0,120),address:String(s.location?.address||"").slice(0,500)},qr:{enabled:false,customerUrl:""}};
  const {error}=await db().from("print_station_settings").upsert({id:"akshaya-pkp",settings:safe,updated_at:new Date().toISOString()},{onConflict:"id"});
  if(error) throw error;
  return NextResponse.json({success:true,settings:safe});
 } catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Could not save Print Station settings."},{status:500});}
}
