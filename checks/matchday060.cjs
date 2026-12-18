// node checks/matchday060.cjs — offline tests, no database connection
const assert=require("node:assert/strict");
const ts=require("typescript"),fs=require("fs");
function load(path){
 const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
 const m={};new Function("exports","require",code)(m,require);return m;
}
const {rankMatch,shortcut,momentum,alerts,battingChance}=load("src/matchday/metrics.ts");
const {achievementEvent}=load("src/components/028/AchievementEvents.tsx");
const base={batting:[{player_id:"a",runs:60,fours:5,sixes:2},{player_id:"b",runs:100},{player_id:"d",runs:49}],
 bowling:[{bowler_id:"c",wickets:2,maidens:1}],
 ballByBall:["catch","stumping","run_out"].map(k=>({fielder_involved:"c",dismissal_flag:true,dismissal_type:k,runs_scored:{fielding_award_type:k}}))};
assert.deepEqual(rankMatch(base).map(x=>x.points),[140,90,89,49]);
base.ballByBall.pop();assert.equal(rankMatch(base)[1].id,"a");
for(const key of "012346WDFN")assert.equal(shortcut({key}),key.toLowerCase());
for(const arg of [{ctrlKey:true},{altKey:true},{shiftKey:true},{metaKey:true},{isComposing:true},{repeat:true},{target:{isContentEditable:true}},{target:{closest:()=>true}},{key:'5'}])assert.equal(shortcut({key:"1",...arg}),"");
assert.deepEqual(alerts(1,3,12,2,true).slice(0,3),["FINAL BALL","3 to win · 1 ball left","Bowler limit reached · 2 overs"]);
assert.equal(alerts(6,1,6,3,false)[0],"FINAL OVER");
const i={id:'i',target:110,legal_balls:66,total_runs:106,wickets_fall:3};
const p=x=>battingChance({...i,...x},12,9);
assert(p({})>p({total_runs:97}));assert(p({})>p({wickets_fall:8}));
assert.equal(p({target:null,legal_balls:0,total_runs:0,wickets_fall:0}),50);
const ball={innings_id:"i",over_number:1,batsman_id:"a",bowler_id:"c",event_type:"dot"};
const wide={...ball,event_type:"wide",runs_scored:{extras:1,wides:1}};
const wicket={...ball,event_type:'wicket',dismissal_flag:true,dismissal_type:'simple_out'};
const m=momentum([wide,ball,wicket,{...ball,event_type:'strike_swap'},{...ball,innings_id:'x'}],'i')[0];
assert.deepEqual([m.runs,m.wickets,m.balls],[1,1,2]);
const event=(balls,runs=0)=>achievementEvent({innings:[i],ballByBall:balls,batting:[{innings_id:"i",player_id:"a",runs}]},balls.at(-1),12);
assert.equal(event([wicket,wicket,wicket]),'HAT_TRICK');
assert.notEqual(event([wicket,wicket,{...wicket,dismissal_type:"run_out"}]),"HAT_TRICK");
for(const [n,label] of [[51,"FIFTY"],[101,"HUNDRED"]])assert.equal(event([{...ball,event_type:'four',batsman_scored_runs:4}],n),label);
const maiden=[...Array(5).fill(ball),{...ball,over_complete:true}];
assert.equal(event(maiden),'MAIDEN');assert.notEqual(event([wide,...maiden]),'MAIDEN');
console.log("PASS: shortcuts, input guards, limits, target, probability, momentum, MVP, undo and milestones");
