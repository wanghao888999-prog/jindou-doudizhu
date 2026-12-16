const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const { classify, beats } = require("./rules");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));

const rooms = new Map();
const makeCode = () => String(Math.floor(100000 + Math.random() * 900000));
const deck = () => {
  const d = [];
  for (let r = 3; r <= 15; r++) for (let s = 0; s < 4; s++) d.push({ rank:r, suit:s });
  d.push({rank:16,suit:4},{rank:17,suit:4});
  return d;
};
const shuffled = a => { for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
const label = r => ({11:"J",12:"Q",13:"K",14:"A",15:"2",16:"小王",17:"大王"}[r] || String(r));
function pub(room) {
  return { code:room.code, phase:room.phase, players:room.players.map((p,i)=>({id:p.id,name:p.name,ready:p.ready, count:p.hand?.length||0, seat:i})),
    landlord:room.landlord, turn:room.turn, last:room.last, bottom:room.phase==="playing"?room.bottom.map(c=>label(c.rank)):[], message:room.message };
}
function sendRoom(room) { io.to(room.code).emit("room", pub(room)); }
function start(room) {
  const cards=shuffled(deck());
  room.players.forEach((p,i)=>p.hand=cards.slice(i*17,(i+1)*17).sort((a,b)=>a.rank-b.rank||a.suit-b.suit));
  room.bottom=cards.slice(51); room.phase="bidding"; room.bidTurn=0; room.bids=[null,null,null]; room.landlord=null; room.last=null; room.passCount=0; room.turn=0; room.message="开始叫地主";
}
io.on("connection", socket => {
  socket.on("create", ({name}, cb) => {
    let code; do { code=makeCode(); } while(rooms.has(code));
    const room={code,host:socket.id,phase:"waiting",players:[{id:socket.id,name:(name||"玩家").slice(0,12),ready:false,hand:[]}],bottom:[],message:"等待好友加入"};
    rooms.set(code,room); socket.join(code); cb?.({ok:true,code}); sendRoom(room);
  });
  socket.on("join", ({code,name}, cb) => {
    const room=rooms.get(String(code||""));
    if(!room) return cb?.({ok:false,error:"房间不存在"});
    if(room.phase!=="waiting" || room.players.length>=3) return cb?.({ok:false,error:"房间已满或已开始"});
    room.players.push({id:socket.id,name:(name||"玩家").slice(0,12),ready:false,hand:[]});
    socket.join(room.code); cb?.({ok:true,code:room.code}); sendRoom(room);
  });
  socket.on("ready", () => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.id===socket.id)); if(!room)return;
    const p=room.players.find(p=>p.id===socket.id); p.ready=!p.ready; sendRoom(room);
  });
  socket.on("start", () => {
    const room=[...rooms.values()].find(r=>r.host===socket.id); if(!room || room.players.length!==3 || room.players.some(p=>!p.ready))return;
    start(room); sendRoom(room);
    room.players.forEach(p=>io.to(p.id).emit("hand",p.hand.map(c=>({rank:c.rank,suit:c.suit,text:label(c.rank)}))));
  });
  socket.on("bid", value => {
    const room=[...rooms.values()].find(r=>r.phase==="bidding" && r.players[r.bidTurn]?.id===socket.id); if(!room)return;
    room.bids[room.bidTurn]=Math.max(0,Math.min(3,Number(value)||0)); room.bidTurn++;
    if(room.bidTurn===3){
      const max=Math.max(...room.bids);
      if(max===0){ start(room); sendRoom(room); room.players.forEach(p=>io.to(p.id).emit("hand",p.hand.map(c=>({rank:c.rank,suit:c.suit,text:label(c.rank)})))); return; }
      room.landlord=room.bids.indexOf(max); const p=room.players[room.landlord]; p.hand.push(...room.bottom); p.hand.sort((a,b)=>a.rank-b.rank||a.suit-b.suit);
      room.turn=room.landlord; room.phase="playing"; room.message=`${p.name} 成为地主`;
      room.players.forEach(x=>io.to(x.id).emit("hand",x.hand.map(c=>({rank:c.rank,suit:c.suit,text:label(c.rank)}))));
    } else room.message=`${room.players[room.bidTurn]?.name||"玩家"} 叫地主`;
    sendRoom(room);
  });
  socket.on("play", cards => {
    const room=[...rooms.values()].find(r=>r.phase==="playing" && r.players[r.turn]?.id===socket.id); if(!room)return;
    const p=room.players[room.turn]; if(!Array.isArray(cards)||!cards.length)return;
    const chosen=cards.map(x=>p.hand.find(c=>c.rank===x.rank&&c.suit===x.suit)).filter(Boolean);
    if(chosen.length!==cards.length)return;
    const move=classify(chosen); if(!move || (room.last && room.last.player!==p.id && !beats(move,room.last.move))) return;
    chosen.forEach(c=>p.hand.splice(p.hand.findIndex(x=>x.rank===c.rank&&x.suit===c.suit),1));
    room.last={player:p.id,move,cards:chosen.map(c=>label(c.rank))}; room.passCount=0;
    if(!p.hand.length){room.phase="ended";room.message=`${p.name} 获胜`;}
    else {room.turn=(room.turn+1)%3;room.message=`${p.name} 出牌`;}
    room.players.forEach(x=>io.to(x.id).emit("hand",x.hand.map(c=>({rank:c.rank,suit:c.suit,text:label(c.rank)}))));
    sendRoom(room);
  });
  socket.on("pass", () => {
    const room=[...rooms.values()].find(r=>r.phase==="playing" && r.players[r.turn]?.id===socket.id); if(!room||!room.last||room.last.player===socket.id)return;
    room.passCount++;
    if(room.passCount>=2){room.turn=room.players.findIndex(p=>p.id===room.last.player);room.last=null;room.passCount=0;}
    else room.turn=(room.turn+1)%3;
    room.message="不出"; sendRoom(room);
  });
  socket.on("disconnect", () => {
    for(const [code,r] of rooms){r.players=r.players.filter(p=>p.id!==socket.id); if(!r.players.length)rooms.delete(code); else {if(r.host===socket.id)r.host=r.players[0].id; sendRoom(r);}}
  });
});
const port=process.env.PORT||3000;
server.listen(port,()=>console.log("斗地主 H5 running on "+port));