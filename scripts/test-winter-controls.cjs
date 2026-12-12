const assert = require('node:assert/strict');
const fs = require('node:fs');
require('../npr-engine.js');
const n = global.NoNameNPR;
const source = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
// Limit this regression check to the historical set, even if the tournament continues.
const opponents = ['Пантеон','Атланты Северной Пальмиры','Факел'];
source.matches = source.matches.filter(row => opponents.includes(row.match.opponent) &&
  row.match.match_date.slice(0,10) <= '2026-12-05' && row.match.is_published);
const a = n.buildSeasonAnalytics(source);
assert.deepEqual(a.matches.map(({match:m})=>[m.opponent,m.home_score,m.away_score]),
  [[opponents[0],6,4],[opponents[1],7,3],[opponents[2],2,15]]);
assert.deepEqual([a.wins,a.draws,a.losses,a.scored,a.conceded,a.totals.passes,a.totals.saves],[2,0,1,15,22,665,48]);
assert.deepEqual(a.timing.intervals.map(t=>[t.home,t.away]),[[2,3],[0,3],[5,4],[5,6],[3,6]]);
assert.deepEqual(a.timing.halves.map(t=>[t.home,t.away]),[[3,9],[12,13]]);
assert.deepEqual(a.matches.map(row=>n.analyseGoalScenarios(row).comeback),[true,true,false]);
assert.deepEqual([a.scenarios.homeFirst,a.scenarios.awayFirst,a.scenarios.winAfterConcedingFirst,a.scenarios.holdLeadRate],[1,2,1,100]);
assert.deepEqual(['def','mid','att'].map(pos=>{
  const t=a.lines[pos],r=n.deriveStats(t);
  return [t.goals,t.assists,t.passes,n.formatPercent(r.passAccuracy),t.shots,n.formatPercent(r.shotAccuracy)];
}),[[5,3,155,'73,55%',18,'44,44%'],[5,5,176,'84,66%',32,'53,13%'],[5,4,186,'77,96%',28,'53,57%']]);
const k=n.keeperLineMetrics(a);
assert.deepEqual([k.saves,k.errors,k.passes,n.formatPercent(k.passAccuracy)],[48,0,148,'77,70%']);
const season=n.buildNPRSeason(source,a.matches[0].match.season_id,'published');
const rankings=n.nprStandings(season,'all');
assert.deepEqual([...rankings.values()].filter(r=>r.rank&&r.rank<=3).map(r=>[r.name,n.formatNPR(r.mean)]),
 [['Максим Погорелов','9,47'],['Глеб Сунчаков','8,45'],['Руслан Мамедов','8,40']]);
const player=n.buildPlayerHistories(source).players.find(p=>p.name==='Александр Борщ');
const totals=n.summarizePlayer(player).totals;
assert.deepEqual([totals.goals,totals.assists,totals.passes,totals.accurate_passes,n.formatNPR(rankings.get(player.id).mean)],[0,1,38,30,'5,88']);
assert.deepEqual(season.byPlayer.get(player.id).map(r=>n.formatNPR(r.breakdown.rating)),['7,44','5,43','4,79']);
const last=a.matches[2], team=source.matches.find(row=>row.match.id===last.match.id).teamStats;
assert.deepEqual([team.passes,team.accurate_passes,team.shots,team.shots_on_target,team.saves,team.errors,last.cards.filter(c=>c.team==='noname'&&c.card_type==='yellow').length],[162,120,15,6,20,11,1]);
const winner=season.winners.get(last.match.id)[0];
assert.deepEqual([season.players.get(winner.playerId),n.formatNPR(winner.breakdown.rating)],['Руслан Мамедов','8,45']);
const awards=n.clubAchievements(source);
assert.equal(awards.length,11);
assert.deepEqual(awards.map(r=>r.value),[4,3,7,17,13,3,5,39,3,2,3]);
assert.deepEqual(awards.slice(0,2).map(r=>r.winners.map(p=>p.name).sort()),
 [['Виталий Иванов','Павел Кривошеин'],['Максим Погорелов','Павел Кривошеин']]);
console.log('PASS winter 2026: 3 matches, totals, timing, scenarios, lines, ratings, awards, player and match');
