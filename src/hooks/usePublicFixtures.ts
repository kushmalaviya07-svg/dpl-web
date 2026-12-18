import { useEffect, useState } from 'react';
import { supabase } from './useSupabase';
export type Fixture = {player_of_match?:string|null;id:string; match_number:number; status:string; match_type:string; date:string|null; time:string|null; venue:string|null; result:string|null; winner?:string|null; match_teams:{team_id:string}[]};
export type PublicTeam = {id:string; short_name:string; logo_url:string|null};
export function usePublicFixtures(){
 const [state,setState]=useState<{matches:Fixture[];teams:PublicTeam[];loading:boolean;error:string|null}>({matches:[],teams:[],loading:true,error:null});
 useEffect(()=>{let active=true; let sequence=0; async function load(){const seq=++sequence; try {const [m,t]=await Promise.all([supabase.from('matches').select('id,match_number,status,match_type,date,time,venue,result,winner,player_of_match,match_teams(team_id)').order('match_number'),supabase.from('teams').select('id,short_name,logo_url')]); if(m.error||t.error) throw new Error(m.error?.message||t.error?.message); if(active&&seq===sequence)setState({matches:m.data as Fixture[],teams:t.data as PublicTeam[],loading:false,error:null});}catch(e){if(active&&seq===sequence)setState(s=>({...s,loading:false,error:e instanceof Error?e.message:'Unable to load fixtures'}));}} void load();
 const channel=supabase.channel('fixture55:'+Math.random())
   .on('postgres_changes',{event:'*',schema:'public',table:'matches'},()=>{if(active)void load()})
   .subscribe();
 const timer=window.setInterval(load,15000); return()=>{active=false;void supabase.removeChannel(channel);window.clearInterval(timer);};},[]); return state;
}
