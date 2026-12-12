"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ArrowLeft, Search, Phone, MessageCircle, Copy, MapPin, ShieldCheck, Star, RefreshCw, ContactRound } from "lucide-react";

type Contact = {
  id: string; name: string; name_ml: string | null; category: string; district: string;
  taluk: string | null; local_body: string | null; address: string | null;
  phone_numbers: string[]; whatsapp: string | null; keywords: string[] | null;
  source_url: string | null; location_url: string | null; verified: boolean; last_verified_at: string | null;
};

const DISTRICTS = ["Thiruvananthapuram","Kollam","Pathanamthitta","Alappuzha","Kottayam","Idukki","Ernakulam","Thrissur","Palakkad","Malappuram","Kozhikode","Wayanad","Kannur","Kasaragod"];
const CATEGORIES = ["Police Station","Police Control Room","Village Office","Taluk / Revenue Office","RDO Office","Collectorate / District Office","Akshaya Centre","Civil Supplies Office","Taluk Supply Office","Panchayat / Municipality","District Panchayat","Government Office","Government Hospital","PHC / CHC","Fire & Rescue","Health / Medical","Emergency","Other"];

export default function SmartContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [query, setQuery] = useState("");
  const [district, setDistrict] = useState("");
  const [category, setCategory] = useState("");
  const [taluk, setTaluk] = useState("");
  const pathname = usePathname();
  const showFavorites = pathname.startsWith("/dashboard/");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [copied, setCopied] = useState("");

  async function loadContacts() {
    setLoading(true); setError("");
    // Supabase/PostgREST commonly caps a single response at 1,000 rows.
    // Fetch every page so large district directories are not silently truncated.
    const pageSize = 1000;
    const allRows: Contact[] = [];
    let offset = 0;
    let error: { code?: string; message?: string } | null = null;
    while (true) {
      const result = await supabase.from("smart_contacts").select("*").eq("active", true).order("name").range(offset, offset + pageSize - 1);
      if (result.error) { error = result.error; break; }
      const batch = (result.data || []) as Contact[];
      allRows.push(...batch);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
    if (error) {
      console.error("Smart Contacts load error:", error);
      const message = error.message || "";
      if (error.code === "42P01" || /relation .*smart_contacts.* does not exist/i.test(message)) {
        setError("Smart Contacts database table കണ്ടെത്താനായില്ല. Supabase SQL Editor-ൽ smart_contacts migration run ചെയ്യുക.");
      } else if (error.code === "PGRST205" || /schema cache/i.test(message)) {
        setError("smart_contacts table Supabase API-യിൽ ലഭ്യമല്ല. Migration run ചെയ്ത ശേഷം Supabase schema cache refresh ചെയ്ത് വീണ്ടും ശ്രമിക്കുക.");
      } else if (/permission denied|row-level security|not allowed/i.test(message)) {
        setError("Smart Contacts വായിക്കാൻ Supabase permission/RLS policy അനുവദിക്കുന്നില്ല. Public active-contacts SELECT policy പരിശോധിക്കുക.");
      } else {
        setError("കോൺടാക്ടുകൾ ലോഡ് ചെയ്യാനായില്ല: " + (message || "Supabase connection പരിശോധിക്കുക."));
      }
      setContacts([]);
    }
    else setContacts(allRows);
    setLoading(false);
  }
  useEffect(() => {
    loadContacts();
    try { setFavorites(JSON.parse(localStorage.getItem("smart_contacts_favorites") || "[]")); } catch { setFavorites([]); }
  }, []);

  const taluks = useMemo(() => Array.from(new Set(contacts.filter(c => !district || c.district === district).map(c => c.taluk).filter(Boolean) as string[])).sort(), [contacts,district]);
  const filtered = useMemo(() => contacts.filter(c => {
    const haystack = [c.name,c.name_ml,c.category,c.district,c.taluk,c.local_body,c.address,...(c.phone_numbers || []),...(c.keywords || [])].join(" ").toLocaleLowerCase();
    return (!query || haystack.includes(query.toLocaleLowerCase())) &&
      (!district || c.district === district) &&
      (!category || c.category === category) &&
      (!taluk || c.taluk === taluk) &&
      (!onlyFavorites || favorites.includes(c.id));
  }), [contacts,query,district,category,taluk,onlyFavorites,favorites]);
  const shouldShowResults = Boolean(district || query.trim());
  const nameSuggestions = useMemo(() => contacts.filter(c => query.trim() && [c.name,c.name_ml].filter(Boolean).join(" ").toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice(0,8), [contacts,query]);

  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites,id];
    setFavorites(next); localStorage.setItem("smart_contacts_favorites",JSON.stringify(next));
  }
  async function copyNumber(value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(value); window.setTimeout(() => setCopied(""),1800); }
    catch { setCopied("Copy not available"); }
  }
  const digits = (value: string) => value.replace(/[^0-9+]/g,"");
  const mapLink = (c: Contact) => c.location_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.name,c.address,c.local_body,c.taluk,c.district,"Kerala"].filter(Boolean).join(", "))}`;

  return <main className="min-h-screen bg-[#f4f8ff] px-3 py-5 text-slate-800 dark:bg-[#071225] dark:text-slate-100 sm:px-6">
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex items-center justify-between gap-3"><div className="flex items-center gap-2">{showFavorites && <Link href="/dashboard/smart-contacts/import" className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700">Bulk Import</Link>}
        <Link href="/" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold shadow-sm dark:border-white/10 dark:bg-white/5"><ArrowLeft size={16}/> Home</Link>
        <button onClick={loadContacts} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"><RefreshCw size={15}/> Refresh</button></div>
      </div>
      <section className="mb-6 rounded-3xl border border-white/70 bg-white/85 p-5 shadow-[0_18px_60px_rgba(31,64,120,.09)] backdrop-blur-xl dark:border-white/10 dark:bg-white/[.06] sm:p-7">
        <div className="flex items-center gap-3"><div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-500 p-3 text-white"><ContactRound size={25}/></div><div><p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-600 dark:text-teal-300">Akshaya PKP Directory</p><h1 className="text-2xl font-black sm:text-3xl">Smart Contacts</h1></div></div>
        <p className="mt-3 max-w-2xl text-sm text-slate-600 dark:text-slate-300">കേരളത്തിലെ സർക്കാർ ഓഫീസുകൾ, പോലീസ് സ്റ്റേഷനുകൾ, വില്ലേജ് ഓഫീസുകൾ, അക്ഷയ കേന്ദ്രങ്ങൾ എന്നിവയുടെ കോൺടാക്ടുകൾ തിരയാം.</p>
        <div className="relative mt-5"><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={19}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="പേര് / സ്ഥലം / ഫോൺ / കീവേഡ് തിരയുക..." list="smart-contact-name-suggestions" className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 dark:border-white/10 dark:bg-[#0b1830]"/></div>
        <datalist id="smart-contact-name-suggestions">{nameSuggestions.map(c=><option key={c.id} value={c.name}>{c.name_ml || c.category}</option>)}</datalist>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <select value={district} onChange={e=>{setDistrict(e.target.value);setTaluk("");}} className="rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-white/10 dark:bg-[#0b1830]"><option value="">Select District</option>{DISTRICTS.map(x=><option key={x} value={x}>{x}</option>)}</select>
          <select value={taluk} onChange={e=>setTaluk(e.target.value)} className="rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-white/10 dark:bg-[#0b1830]"><option value="">Select Taluk</option>{taluks.map(x=><option key={x} value={x}>{x}</option>)}</select>
          <select value={category} onChange={e=>setCategory(e.target.value)} className="rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-white/10 dark:bg-[#0b1830]"><option value="">Select Category</option>{CATEGORIES.map(x=><option key={x} value={x}>{x}</option>)}</select>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold">{shouldShowResults ? `${filtered.length} contacts` : "Select a district or search by name to view contacts"}</span>{showFavorites&&<button onClick={()=>setOnlyFavorites(!onlyFavorites)} className={`inline-flex items-center gap-2 rounded-full px-3 py-2 font-semibold ${onlyFavorites?"bg-amber-100 text-amber-800":"bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200"}`}><Star size={15} fill={onlyFavorites?"currentColor":"none"}/> {onlyFavorites?"All contacts":"My favourites"}</button>}</div>
      </section>
      {error && <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}
      {loading ? <div className="py-14 text-center text-sm text-slate-500">Contacts loading...</div> : !shouldShowResults ? <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/20">ആദ്യം District തിരഞ്ഞെടുക്കുക, അല്ലെങ്കിൽ പേരുപയോഗിച്ച് തിരയുക.</div> : filtered.length===0 ? <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/20">{contacts.length===0?"ഇതുവരെ കോൺടാക്ടുകൾ ചേർത്തിട്ടില്ല. ഔദ്യോഗികമായി സ്ഥിരീകരിച്ച നമ്പറുകൾ ചേർത്തശേഷം ഇവിടെ കാണിക്കും.":"തിരച്ചിലിന് അനുയോജ്യമായ കോൺടാക്ടുകൾ കണ്ടെത്തിയില്ല."}</div> :
        <div className="grid gap-3 md:grid-cols-2">{filtered.map(c=><article key={c.id} className="rounded-2xl border border-white/80 bg-white p-4 shadow-[0_8px_28px_rgba(31,64,120,.07)] dark:border-white/10 dark:bg-white/[.06]">
          <div className="flex items-start justify-between gap-3"><div><span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-200">{c.category}</span><h2 className="mt-2 text-lg font-extrabold">{c.name}</h2>{c.name_ml&&<p className="text-sm text-slate-500">{c.name_ml}</p>}</div><button onClick={()=>toggleFavorite(c.id)} aria-label="Toggle favourite" className="rounded-xl p-2 text-amber-500 hover:bg-amber-50"><Star size={19} fill={favorites.includes(c.id)?"currentColor":"none"}/></button></div>
          <p className="mt-2 text-xs text-slate-500">{[c.taluk,c.district,c.local_body].filter(Boolean).join(" • ")}</p>{c.address&&<p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{c.address}</p>}
          <div className="mt-3 space-y-2">{(c.phone_numbers||[]).map((n,i)=><div key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2 dark:bg-white/[.04]"><span className="mr-auto min-w-[115px] font-bold text-slate-800 dark:text-white">{n}</span><a href={`tel:${digits(n)}`} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white" aria-label={`Call ${n}`}><Phone size={14}/> Call</a><button onClick={()=>copyNumber(n)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-200 px-3 py-2 text-xs font-bold text-slate-700 dark:bg-white/10 dark:text-slate-100" title="Copy number"><Copy size={14}/> Copy</button></div>)}</div>
          <div className="mt-3 flex flex-wrap gap-2"><a href={mapLink(c)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-200"><MapPin size={15}/> Location / Maps</a></div>
          {c.whatsapp&&<a href={`https://wa.me/${digits(c.whatsapp)}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"><MessageCircle size={15}/> WhatsApp</a>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] dark:border-white/10">{c.verified?<span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300"><ShieldCheck size={14}/> Verified {c.last_verified_at?new Date(c.last_verified_at).toLocaleDateString("en-IN"):""}</span>:<span className="font-semibold text-amber-700 dark:text-amber-300">Not verified — confirm before use</span>}{c.source_url&&<a href={c.source_url} target="_blank" rel="noreferrer" className="text-indigo-600 underline dark:text-indigo-300">Source</a>}</div>
        </article>)}</div>}
      {copied&&<div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-xl">{copied==="Copy not available"?copied:"Copied "+copied}</div>}
    </div>
  </main>;
}
