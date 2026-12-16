function classify(cards) {
  const ranks=cards.map(c=>c.rank).sort((a,b)=>a-b), n=ranks.length;
  const counts={}; ranks.forEach(r=>counts[r]=(counts[r]||0)+1);
  const vals=Object.keys(counts).map(Number).sort((a,b)=>a-b);
  const groups=vals.map(r=>counts[r]);
  const max=Math.max(...groups), unique=vals.length;
  if(n===1)return {type:"single",power:ranks[0],len:1};
  if(n===2 && ranks[0]===16 && ranks[1]===17)return {type:"rocket",power:99,len:2};
  if(n===2 && unique===1)return {type:"pair",power:vals[0],len:2};
  if(n===3 && unique===1)return {type:"triple",power:vals[0],len:3};
  if(n===4 && unique===1)return {type:"bomb",power:vals[0],len:4};
  if(n===4 && groups.includes(3))return {type:"triple1",power:vals[groups.indexOf(3)],len:4};
  if(n===5 && groups.includes(3)&&groups.includes(2))return {type:"triple2",power:vals[groups.indexOf(3)],len:5};
  if(n>=5 && unique===n && vals[unique-1]<=14 && vals[unique-1]-vals[0]===n-1)return {type:"straight",power:vals[unique-1],len:n};
  if(n>=6 && n%2===0 && unique===n/2 && groups.every(x=>x===2) && vals[unique-1]<=14 && vals[unique-1]-vals[0]===unique-1)return {type:"pairs",power:vals[unique-1],len:n};
  if(n>=6 && n%3===0 && unique===n/3 && groups.every(x=>x===3) && vals[unique-1]<=14 && vals[unique-1]-vals[0]===unique-1)return {type:"airplane",power:vals[unique-1],len:n};
  if(n===6 && groups.includes(4))return {type:"four2",power:vals[groups.indexOf(4)],len:6};
  return null;
}
function beats(a,b) {
  if(a.type==="rocket")return true;
  if(b.type==="rocket")return false;
  if(a.type==="bomb"&&b.type!=="bomb")return true;
  if(b.type==="bomb"&&a.type!=="bomb")return false;
  return a.type===b.type && a.len===b.len && a.power>b.power;
}
module.exports={classify,beats};