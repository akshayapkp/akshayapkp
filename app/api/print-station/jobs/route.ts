import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePrintStationAdmin } from "@/lib/print-station-drive";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){
 if(!await requirePrintStationAdmin()) return NextResponse.json({error:"Admin access required."},{status:403});
 try{
  const url=process.env.PRINT_STATION_SUPABASE_URL||process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SECRET_KEY;
  if(!url||!key) throw new Error("Supabase server credentials are not configured.");
  const {data,error}=await createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}).schema("public").from("print_station_jobs").select("*").order("created_at",{ascending:false}).limit(100);
  if(error) throw error;
  return NextResponse.json({jobs:data||[]});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Could not load print jobs."},{status:500});}
}
