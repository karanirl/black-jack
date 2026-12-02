const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, 'public')));
const rooms = new Map();
const STARTING_BANK = 10000;
const ROUNDS = 10;
const MIN_BET = 100;
const MAX_BET = 2500;
const suits = ['♠','♥','♦','♣'];
const ranks = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];

function code(){ return crypto.randomBytes(3).toString('hex').toUpperCase(); }
function deck(){ const d=[]; for(const s of suits) for(const r of ranks) d.push({suit:s,rank:r}); for(let i=d.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]];} return d; }
function value(cards){let total=0,aces=0; for(const c of cards){ if(c.rank==='A'){total+=11;aces++;} else total += ['K','Q','J'].includes(c.rank)?10:Number(c.rank); } while(total>21&&aces){total-=10;aces--;} return total;}
function isBlackjack(cards){return cards.length===2&&value(cards)===21;}
function safe(room){return {code:room.code,hostId:room.hostId,maxPlayers:room.maxPlayers,players:room.players.map(p=>({id:p.id,name:p.name,bank:p.bank,connected:p.connected,bet:p.bet,stood:p.stood,busted:p.busted,hand:p.hand,roundNet:p.roundNet,wins:p.wins,losses:p.losses,pushes:p.pushes})),status:room.status,round:room.round,totalRounds:room.totalRounds,minBet:room.minBet,maxBet:room.maxBet,dealer:room.dealer.map((c,i)=>room.status==='playing'&&i===1?{hidden:true}:{...c}),dealerTotal:room.status==='playing'?null:value(room.dealer),turnIndex:room.turnIndex,message:room.message,history:room.history,results:room.results};}
function emit(room){io.to(room.code).emit('state',safe(room));}
function player(room,id){return room.players.find(p=>p.id===id);}
function beginRound(room){
 room.status='betting'; room.round++; room.deck=deck(); room.dealer=[]; room.turnIndex=0; room.message=`Round ${room.round}: place your bets.`;
 for(const p of room.players){p.hand=[];p.bet=0;p.stood=false;p.busted=false;p.roundNet=0;}
 emit(room);
}
function allBets(room){return room.players.every(p=>p.bet>0);}
function deal(room){
 room.status='playing'; room.dealer=[room.deck.pop(),room.deck.pop()];
 for(const p of room.players){p.hand=[room.deck.pop(),room.deck.pop()];}
 room.message='Cards are dealt. Take your turn.';
 // Natural blackjacks automatically stand.
 room.players.forEach(p=>{if(isBlackjack(p.hand))p.stood=true;});
 advance(room);
}
function advance(room){
 while(room.turnIndex<room.players.length && (room.players[room.turnIndex].stood||room.players[room.turnIndex].busted)) room.turnIndex++;
 if(room.turnIndex>=room.players.length){dealerPlay(room);return;}
 emit(room);
}
function dealerPlay(room){
 room.status='settling';
 while(value(room.dealer)<17) room.dealer.push(room.deck.pop());
 const dv=value(room.dealer), dealerBust=dv>21;
 for(const p of room.players){
  const pv=value(p.hand); let net=0;
  if(p.busted) net=-p.bet;
  else if(isBlackjack(p.hand)&&!isBlackjack(room.dealer)) net=Math.round(p.bet*1.5);
  else if(isBlackjack(room.dealer)&&!isBlackjack(p.hand)) net=-p.bet;
  else if(dealerBust||pv>dv) net=p.bet;
  else if(pv<dv) net=-p.bet;
  p.bank+=net; p.roundNet=net;
  if(net>0)p.wins++; else if(net<0)p.losses++; else p.pushes++;
 }
 room.history.push({round:room.round,dealer:room.dealer.map(c=>c.rank+c.suit),dealerTotal:dv,players:room.players.map(p=>({id:p.id,name:p.name,hand:p.hand.map(c=>c.rank+c.suit),total:value(p.hand),bet:p.bet,net:p.roundNet,bank:p.bank}))});
 room.message=dealerBust?`Dealer busts with ${dv}. Payouts settled.`:`Dealer stands on ${dv}. Payouts settled.`;
 room.status='roundEnd';
 if(room.round>=room.totalRounds){room.status='finished';room.results=[...room.players].sort((a,b)=>b.bank-a.bank).map((p,i)=>({rank:i+1,id:p.id,name:p.name,bank:p.bank,profit:p.bank-STARTING_BANK,wins:p.wins,losses:p.losses,pushes:p.pushes}));room.message='Tournament complete. The final table is ready.';}
 emit(room);
}
function hostOnly(socket,room){return room.hostId===socket.id;}
io.on('connection',socket=>{
 socket.on('createRoom',({name,maxPlayers})=>{
  maxPlayers=Math.max(1,Math.min(4,Number(maxPlayers)||1));
  let c; do{c=code();}while(rooms.has(c));
  const p={id:socket.id,name:String(name||'Player 1').trim().slice(0,18)||'Player 1',bank:STARTING_BANK,connected:true,bet:0,hand:[],stood:false,busted:false,roundNet:0,wins:0,losses:0,pushes:0};
  const room={code:c,hostId:socket.id,maxPlayers,players:[p],status:'lobby',round:0,totalRounds:ROUNDS,minBet:MIN_BET,maxBet:MAX_BET,dealer:[],deck:[],turnIndex:0,message:'Waiting for players to join…',history:[],results:[]};
  rooms.set(c,room);socket.join(c);socket.emit('joined',{id:socket.id,code:c});emit(room);
 });
 socket.on('joinRoom',({code:c,name})=>{
  const room=rooms.get(String(c||'').toUpperCase()); if(!room)return socket.emit('errorMsg','That room code was not found.');
  if(room.status!=='lobby')return socket.emit('errorMsg','This game has already started.');
  if(room.players.length>=room.maxPlayers)return socket.emit('errorMsg','This table is full.');
  const clean=String(name||'Player').trim().slice(0,18)||'Player';
  if(room.players.some(p=>p.name.toLowerCase()===clean.toLowerCase()))return socket.emit('errorMsg','That name is already taken at this table.');
  room.players.push({id:socket.id,name:clean,bank:STARTING_BANK,connected:true,bet:0,hand:[],stood:false,busted:false,roundNet:0,wins:0,losses:0,pushes:0});
  socket.join(room.code);socket.emit('joined',{id:socket.id,code:room.code});room.message=`${clean} joined the table.`;emit(room);
 });
 socket.on('startGame',()=>{const room=[...rooms.values()].find(r=>r.hostId===socket.id);if(!room||!hostOnly(socket,room))return;if(room.status!=='lobby'||room.players.length!==room.maxPlayers)return socket.emit('errorMsg','Wait until every seat is filled.');beginRound(room);});
 socket.on('placeBet',amount=>{const room=[...rooms.values()].find(r=>player(r,socket.id));if(!room||room.status!=='betting')return;const p=player(room,socket.id);amount=Math.floor(Number(amount));if(!Number.isFinite(amount)||amount<Math.min(room.minBet,p.bank)||amount>room.maxBet||amount>p.bank)return socket.emit('errorMsg',`Bet must be ${room.minBet.toLocaleString()}–${Math.min(room.maxBet,p.bank).toLocaleString()} chips.`);p.bet=amount;room.message=`${p.name} placed a bet.`;if(allBets(room))deal(room);else emit(room);});
 socket.on('action',action=>{const room=[...rooms.values()].find(r=>player(r,socket.id));if(!room||room.status!=='playing')return;const p=player(room,socket.id);if(room.players[room.turnIndex]?.id!==socket.id)return socket.emit('errorMsg','Wait for your turn.');
  if(action==='hit'){p.hand.push(room.deck.pop());if(value(p.hand)>21){p.busted=true;p.stood=true;}else if(value(p.hand)===21)p.stood=true;}
  else if(action==='stand'){p.stood=true;}
  else if(action==='double'){if(p.hand.length!==2||p.bank<p.bet||p.busted)return socket.emit('errorMsg','Double Down is not available.');p.bet*=2;p.hand.push(room.deck.pop());p.stood=true;if(value(p.hand)>21)p.busted=true;}
  else return;
  room.message=`${p.name} ${action==='hit'?'hits':action==='stand'?'stands':'doubles down'}.`;if(p.busted)room.message=`${p.name} busts.`;advance(room);
 });
 socket.on('nextRound',()=>{const room=[...rooms.values()].find(r=>r.hostId===socket.id);if(!room||room.status!=='roundEnd')return;beginRound(room);});
 socket.on('playAgain',()=>{const room=[...rooms.values()].find(r=>r.hostId===socket.id);if(!room||room.status!=='finished')return;room.players.forEach(p=>{p.bank=STARTING_BANK;p.wins=0;p.losses=0;p.pushes=0;p.roundNet=0;});room.round=0;room.history=[];room.results=[];beginRound(room);});
 socket.on('disconnect',()=>{for(const room of rooms.values()){const p=player(room,socket.id);if(p){p.connected=false;room.message=`${p.name} disconnected. They can rejoin only by refreshing before the game ends.`;emit(room);}}});
});
const PORT=process.env.PORT||3000;server.listen(PORT,()=>console.log(`Blackjack Casino running on http://localhost:${PORT}`));
