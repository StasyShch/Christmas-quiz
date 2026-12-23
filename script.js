"use strict";
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const labels=['Новогоднее кино','Кино наоборот','Музыкальный переводчик','Испорченные пословицы','Рождественские традиции','Правда или чепуха','Логика с подвохом','Эмодзи','Смешной аукцион','Крокодил'];
const durations=[15,15,15,20,15,10,15,15,45,60], colors=['red','blue'];
const KEY='elki-v2-';
let game=[],s=null,mode='classic',fb,offset=0,connected=false,clockInterval,unsubs=[],netUnsubs=[],remoteBids=[0,0],remoteAnswers=['',''],joined=[false,false],busy=false,hostError='',audioCtx,rec=null,clips=[],capturePending=false,phone=null,phoneState=null,phoneBid=[0,0],phoneUnsubs=[],phoneRound='',phoneAnswerVersion=0,phoneAckVersion=0,phoneLastAck='',phoneLastSent='',phoneSeen=false,phoneStatus='',phoneSubmitting=false,phoneBidBusy=false,phoneExpired=false,phoneSound=false,phoneReady=false,phoneError='',revealedRound='',lastConfetti='',renderedPhase='';
const now=()=>Date.now()+offset;
const key=(id,m)=>KEY+m+'-'+id;
function readSave(id,m){try{return JSON.parse(localStorage.getItem(key(id,m))||'null')}catch{return null}}
function save(){try{if(s)localStorage.setItem(key(s.id,mode),JSON.stringify(s))}catch{}}
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')}
function clearList(list){list.splice(0).forEach(f=>{try{f()}catch{}})}
function actionError(e){return e?.code?.includes('permission')?'Нет доступа. Проверьте правила Firebase и подключение команды.':(e?.message||'Ошибка соединения.')}
function btn(t,fn,cl='',disabled=false){return `<button class="${cl}" onclick="${fn}" ${disabled?'disabled':''}>${t}</button>`}
function team(i){return (i?'🔵 ':'🔴 ')+esc(s.names[i])}
function initAudio(){try{audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();audioCtx.resume().catch(()=>{})}catch{}}
function beep(){try{if(!audioCtx||audioCtx.state!=='running')return;for(let i=0;i<2;i++){let o=audioCtx.createOscillator(),g=audioCtx.createGain();o.connect(g);g.connect(audioCtx.destination);o.frequency.value=740+i*180;g.gain.value=.10;o.start(audioCtx.currentTime+i*.22);o.stop(audioCtx.currentTime+i*.22+.18)}}catch{}}
document.addEventListener('pointerdown',initAudio,{passive:true});
function loading(msg){$('menu').hidden=false;$('play').hidden=true;$('phone').hidden=true;$('menu').innerHTML=`<h1>🎄 Ёлки-палки!</h1><p class="loading">${esc(msg)}</p>`}
function menu(){if(rec||capturePending)return;if(s&&mode==='mobile'&&s.phase==='timed'){alert('Сначала поставьте игру на паузу.');return}if(s&&mode==='classic'&&s.phase==='timed')pause();clearList(unsubs);s=null;game=[];remoteBids=[0,0];joined=[false,false];$('play').hidden=true;$('phone').hidden=true;$('menu').hidden=false;$('menu').innerHTML='<h1>🎄 Ёлки-палки!</h1><p>Две команды. Один праздник. Кто победит?</p><div class="mode-grid">'+btn('✏️ Классическая игра<small>Один экран, бумага и устные ответы</small>',"chooseMode('classic')",'primary')+btn('📱 Игра с телефонами<small>Два QR-кода, одновременные ответы и ставки</small>',"chooseMode('mobile')")+'</div><p class="muted">6 игр · 46 заданий · 10 раундов</p>'}
function chooseMode(m){mode=m;$('menu').innerHTML=`<h1>🎄 Ёлки-палки!</h1><p>${m==='mobile'?'📱 Игра с телефонами':'✏️ Классическая игра'} · выберите игру</p><div class="games">`+Array.from({length:6},(_,i)=>btn(`${i?'🔒':'🎁'} Игра № ${i+1}<small>${i?'Секретная':'Тестовая'}${readSave(i+1,m)?' · есть сохранение':''}</small>`,`load(${i+1})`)).join('')+'</div>'+btn('← Выбрать режим','menu()')}
async function initFB(){if(fb)return fb;fb=await import('./firebase-web.js');netUnsubs.push(fb.watch('.info/serverTimeOffset',v=>{offset=Number(v)||0}),fb.watch('.info/connected',v=>{connected=!!v;updateNetwork();if(phone){updatePhoneClock();if(!connected)phoneStatus='Нет связи. Последний подтверждённый ответ сохранён.';setPhoneStatus(phoneStatus)}}));return fb}
async function waitConnected(){for(let i=0;i<80;i++){if(connected)return;await new Promise(r=>setTimeout(r,150))}throw Error('Не удалось подключиться к Firebase. Проверьте интернет и настройки.')}
function fresh(id){return {id,i:0,score:[0,0],names:['Красные','Синие'],phase:'lobby',remaining:0,deadline:0,turn:0,bids:[0,0],bidturn:0,count:0,judged:[null,null],winner:null}}
async function load(id,force=false){if(busy)return;busy=true;loading('Загрузка игры…');try{
 const res=await fetch('games/game'+id+'.json');if(!res.ok)throw Error('Не удалось загрузить вопросы.');game=await res.json();
 s=force?fresh(id):(readSave(id,mode)||fresh(id));hostError='';remoteAnswers=['',''];remoteBids=[0,0];joined=[false,false];revealedRound='';lastConfetti='';
 if(mode==='mobile'){
   await initFB();await waitConnected();
   if(s.room){
     let meta=await fb.read('rooms/'+s.room+'/meta').catch(()=>null);
     if(!meta||meta.host!==fb.uid){if(!confirm('Сохранённая комната недоступна. Создать новую?'))throw Error('Комната не восстановлена.');s=fresh(id)}
   }
   if(!s.room){s.room=token();s.tokens={red:token(),blue:token()};await fb.put('rooms/'+s.room+'/meta',{host:fb.uid,redToken:s.tokens.red,blueToken:s.tokens.blue,created:now()});}
   save();await publish();bindHost();
 }else if(s.phase==='lobby')openQuestion(false);
 $('menu').hidden=true;$('play').hidden=false;render();
}catch(e){const msg=actionError(e);clearList(unsubs);s=null;game=[];chooseMode(mode);$('menu').insertAdjacentHTML('beforeend',`<p class="status-error">${esc(msg)}</p><p class="muted">Если это мобильная игра, сначала опубликуйте database.rules.json в Firebase.</p>`)}finally{busy=false}}
function path(p){return 'rooms/'+s.room+'/'+p}
function round(){return 'r'+s.i}
function crocIndex(){return game.slice(0,s.i).filter(q=>q.c===9).length}
function crocTeam(){return (crocIndex()+1)%2}
function publicState(){const q=game[s.i];const p={game:s.id,index:s.i,total:game.length,round:round(),phase:s.phase,names:s.names,score:s.score,deadline:s.deadline||0,remaining:s.remaining||0,category:q?.c??-1,winner:s.winner??-1,crocTeam:q?.c===9?crocTeam():-1,player:q?.c===9?Math.floor(crocIndex()/2)%2+1:0};
 if(q&&q.c!==9&&s.phase!=='lobby'){p.question=q.q;p.hint=q.h||''}return p}
async function publish(){if(mode!=='mobile'||!s?.room)return;await fb.put(path('state'),publicState())}
function updateNetwork(){if(s&&mode==='mobile'&&!$('play').hidden){let el=$('network');el.hidden=false;el.classList.toggle('good',connected&&!hostError);el.textContent=hostError||(connected?'● Firebase подключён — '+joined.filter(Boolean).length+'/2 команды':'Нет связи с Firebase. Дождитесь восстановления.');}
 if(phone){let el=$('phone-network');el.classList.toggle('good',connected&&!phoneError);el.textContent=phoneError||(connected?'● Подключено':'Нет связи. Ввод временно недоступен.');}}
let publishChain=Promise.resolve();
function changed(redraw=true){save();if(redraw)render();if(mode==='mobile'&&s?.room){const dest=path('state'),data=publicState();publishChain=publishChain.catch(()=>{}).then(()=>fb.put(dest,data)).then(()=>{hostError='';updateNetwork()}).catch(e=>{hostError=actionError(e);updateNetwork()});return publishChain}return Promise.resolve()}
function bindHost(){clearList(unsubs);if(mode!=='mobile'||!s?.room)return;
 const room=s.room;unsubs.push(fb.watch(path('claims'),v=>{if(s?.room!==room)return;joined=colors.map(c=>!!v?.[c]?.uid);updateNetwork();if(s.phase==='lobby')updateLobby()},e=>{hostError=actionError(e);updateNetwork()}));bindRound()}
let roundUnsubs=[];
function bindRound(){clearList(roundUnsubs);if(mode!=='mobile'||!s?.room)return;let r=round(),room=s.room;remoteBids=[0,0];remoteAnswers=['',''];if(game[s.i]?.c===8){unsubs.push(()=>clearList(roundUnsubs));roundUnsubs.push(fb.watch(path('bids/'+r),v=>{if(s?.room!==room||round()!==r)return;remoteBids=colors.map(c=>v?.[c]||0);if(s.phase==='bid')updateBidDisplay()},e=>{hostError=actionError(e);updateNetwork()}));}if(s.phase==='reveal')bindAnswers()}
function bindAnswers(){if(mode!=='mobile'||revealedRound===round())return;revealedRound=round();let r=round(),room=s.room;colors.forEach((c,i)=>roundUnsubs.push(fb.watch(path('answers/'+r+'/'+c),v=>{if(s?.room!==room||round()!==r)return;remoteAnswers[i]=v??'';let el=$('written-'+i);if(el)el.textContent=remoteAnswers[i]||'— нет ответа —'},e=>{hostError=actionError(e);updateNetwork()})));unsubs.push(()=>clearList(roundUnsubs))}
function openQuestion(send=true){const q=game[s.i];Object.assign(s,{phase:!q?'final':q.c===8?'bid':q.c===9?'ready':'timed',remaining:q?durations[q.c]*1000:0,deadline:q&&q.c<8?now()+durations[q.c]*1000:0,turn:0,bids:[0,0],bidturn:s.i%2,count:0,judged:[null,null],winner:null});if(send){bindRound();changed()}else save()}
function lobbyStart(){if(!joined.every(Boolean)){if(!confirm('Подключены не обе команды. Начать всё равно?'))return}openQuestion()}
function getRemaining(){return s.phase==='timed'?Math.max(0,s.deadline-now()):Math.max(0,s.remaining||0)}
function displayClock(ms){return Math.ceil(ms/1000).toString().padStart(2,'0')}
function hostClock(){let el=$('clock');if(!s||!el)return;let ms=getRemaining();el.textContent=displayClock(ms);el.classList.toggle('urgent',ms<=5000&&s.phase==='timed');if(s.phase==='timed'&&ms<=0){beep();finishTime()}}
function pause(){if(s?.phase!=='timed')return;s.remaining=getRemaining();s.deadline=0;s.phase='paused';changed()}
function resume(){if(s?.phase!=='paused')return;if(s.remaining<=0){finishTime();return}s.deadline=now()+s.remaining;s.phase='timed';changed()}
function add(){if(!s||!['timed','paused'].includes(s.phase))return;if(s.phase==='timed')s.deadline+=10000;else s.remaining+=10000;changed()}
function finishTime(){if(!s||!['timed','paused'].includes(s.phase))return;const c=game[s.i]?.c;s.remaining=0;s.deadline=0;s.phase=c>=8?'judge':mode==='mobile'?'locked':'respond';s.turn=0;changed()}
function startSpecial(){s.phase='timed';s.remaining=durations[game[s.i].c]*1000;s.deadline=now()+s.remaining;changed()}
function timerUI(){return `<div id="clock" class="timer">${displayClock(getRemaining())}</div><div class="clock-controls">`+btn(s.phase==='paused'?'▶ Продолжить':'⏸ Пауза',s.phase==='paused'?'resume()':'pause()','primary')+btn('+10 сек.','add()')+btn('Все готовы / завершить','finishTime()')+'</div>'}
function cleanupClips(){clips.forEach(c=>URL.revokeObjectURL(c.url));clips=[]}
function next(){if(rec||capturePending)return;cleanupClips();s.i++;revealedRound='';openQuestion()}
function skip(){if(confirm('Пропустить задание?'))next()}
function point(i,n){s.score[i]+=n;changed(false);scores()}
function rename(i,value){s.names[i]=value.trim().slice(0,40)||['Красные','Синие'][i];changed()}
function judge(i,n){if(s.judged[i]!==null)return;s.judged[i]=n;s.score[i]+=n;changed()}
function judgeAuction(success){if(s.judged[0]!==null||s.winner===null)return;const i=success?s.winner:1-s.winner;s.judged=[0,0];s.judged[i]=2;s.score[i]+=2;changed()}
function reveal(){if(s.phase!=='locked')return;s.phase='reveal';changed().then(()=>{if(s?.phase==='reveal')bindAnswers()})}
function responseNext(){if(rec||capturePending)return;if(!s.turn){s.turn=1;changed()}else{s.phase='reveal';changed()}}
function classicBid(){let v=Number($('bid').value);if(!Number.isInteger(v)||v<=Math.max(...s.bids)||v>100){alert('Введите целую ставку выше предыдущей (до 100).');return}s.bids[s.bidturn]=v;s.bidturn=1-s.bidturn;changed()}
function auctionStart(){let b=mode==='mobile'?remoteBids:s.bids;if(!Math.max(...b)||b[0]===b[1]){alert('Нужна единственная максимальная ставка.');return}s.bids=[...b];s.winner=b[0]>b[1]?0:1;startSpecial()}
function count(n){s.count=Math.max(0,s.count+n);changed()}
function phase(p){s.phase=p;changed()}
async function reset(){if(rec||capturePending||busy||!confirm('Начать эту игру заново? Счёт будет сброшен.'))return;if(mode==='mobile'&&s.room){try{await fb.del('rooms/'+s.room)}catch(e){alert(actionError(e));return}}let id=s.id;clearList(unsubs);cleanupClips();localStorage.removeItem(key(id,mode));s=null;load(id,true)}
async function closeRoom(){if(!s?.room||!confirm('Закрыть комнату и удалить её ответы?'))return;try{await fb.del('rooms/'+s.room);localStorage.removeItem(key(s.id,mode));s.phase='closed';menu()}catch(e){alert(actionError(e))}}
async function record(){if(capturePending)return;try{if(rec){rec.stop();return}capturePending=true;let stream=await navigator.mediaDevices.getUserMedia({audio:true});let chunks=[],who=game[s.i]?.c===8?s.winner:(s.i%2+s.turn)%2;rec=new MediaRecorder(stream);rec.ondataavailable=e=>chunks.push(e.data);rec.onstop=()=>{clips.push({who,url:URL.createObjectURL(new Blob(chunks,{type:rec.mimeType}))});stream.getTracks().forEach(t=>t.stop());rec=null;render()};rec.start()}catch(e){alert('Микрофон недоступен. Можно ответить устно без записи.')}finally{capturePending=false;render()}}
function scores(){$('scores').innerHTML=s.names.map((n,i)=>`<div class="team ${i?'blue':''}"><input aria-label="Название команды" value="${esc(n)}" onchange="rename(${i},this.value)"><div>${btn('−1',`point(${i},-1)`)}<strong>${s.score[i]}</strong>${btn('+1',`point(${i},1)`)}</div></div>`).join('')}
function joinLink(i){let u=new URL(location.href);u.search='';u.hash='join='+s.room+'&team='+colors[i]+'&token='+s.tokens[colors[i]];return u.href}
function copyLink(i){const url=joinLink(i);if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>alert('Ссылка скопирована')).catch(()=>prompt('Скопируйте ссылку',url));else prompt('Скопируйте ссылку',url)}
function lobbyUI(){return '<h2>Подключите команды</h2><p class="muted">Отсканируйте два QR-кода камерой телефона. Откроется экран своей команды.</p><div class="qr-grid">'+colors.map((c,i)=>`<div class="qr-panel ${c}"><h3>${team(i)}</h3><canvas id="qr-${i}" aria-label="QR-код команды"></canvas><div class="qr-links"><a href="${esc(joinLink(i))}" target="_blank" rel="noopener">Открыть ссылку</a>${btn('Копировать',`copyLink(${i})`)}</div><p class="status" id="join-${i}">${joined[i]?'● Подключена':'○ Ожидаем подключения'}</p></div>`).join('')+'</div>'+btn('Начать игру','lobbyStart()','primary')}
function updateLobby(){for(let i=0;i<2;i++)if($('join-'+i))$('join-'+i).textContent=joined[i]?'● Подключена':'○ Ожидаем подключения'}
function bidsHTML(b){return '<div class="bid-grid">'+b.map((v,i)=>`<div id="bid-panel-${i}" class="bid-panel ${colors[i]} ${v>b[1-i]?'leader':''}"><p>${team(i)}</p><div id="bid-value-${i}" class="bid-value">${v||'—'}</div></div>`).join('')+'</div><p id="bid-leader" class="ready-label">'+(b[0]===b[1]?(b[0]?'Ничья — повысьте ставку':'Ожидаем ставки'):'Лидируют '+team(b[0]>b[1]?0:1))+'</p>'}
function updateBidDisplay(){let b=remoteBids;for(let i=0;i<2;i++){if($('bid-value-'+i))$('bid-value-'+i).textContent=b[i]||'—';$('bid-panel-'+i)?.classList.toggle('leader',b[i]>b[1-i])}if($('bid-leader'))$('bid-leader').textContent=b[0]===b[1]?(b[0]?'Ничья — повысьте ставку':'Ожидаем ставки'):'Лидируют '+s.names[b[0]>b[1]?0:1];if($('auction-start'))$('auction-start').disabled=!Math.max(...b)||b[0]===b[1]}
function confetti(){let k=mode+s.id+s.room;if(lastConfetti===k)return;lastConfetti=k;for(let i=0;i<45;i++){let x=document.createElement('span');x.className='confetti';x.textContent=['✦','●','❄'][i%3];x.style.left=Math.random()*100+'vw';x.style.color=['#f3d48b','#ef6577','#80b8ff'][i%3];x.style.animationDelay=Math.random()*2+'s';document.body.append(x);setTimeout(()=>x.remove(),5200)}}
function render(){if(!s)return;scores();$('bar').style.width=(s.i/game.length*100)+'%';$('network').hidden=mode!=='mobile';updateNetwork();const q=game[s.i];let h='',c='';if(s.phase==='lobby'){h=lobbyUI()}else if(!q||s.phase==='final'){h='<h1>🎉 Финал!</h1><h2>'+ (s.score[0]===s.score[1]?'Ничья!':team(s.score[0]>s.score[1]?0:1)+' побеждают!')+'</h2>';confetti()}else{
 h=`<div class="tag">Игра ${s.id} · ${s.i+1} / ${game.length} · ${labels[q.c]}</div>`;
 if(q.c===9){let i=crocTeam();h+=`<h2>${team(i)} · игрок ${Math.floor(crocIndex()/2)%2+1}</h2>`;
 if(s.phase==='ready')h+='<p>Только показывающий смотрит на главный экран.</p>'+btn('Показать секретное задание',"phase('peek')",'primary');
 else if(s.phase==='peek')h+=`<h2>${esc(q.q)}</h2>`+btn('Скрыть и начать','startSpecial()','primary');
 else if(['timed','paused'].includes(s.phase))h+='<h2>Показывайте без слов!</h2>'+timerUI();
 else{h+=`<p>${esc(q.q)}</p>`+(s.judged[i]===null?btn('Угадали +1',`judge(${i},1)`,'primary')+btn('Не угадали',`judge(${i},0)`):`<p class="ready-label">${s.judged[i]?'Угадали +1':'Не угадали'}</p>`);if(s.judged[i]!==null)c+=btn('Следующее задание','next()','primary')}}
 else{h+=`<h2 class="${q.c===7?'emoji':''}">${esc(q.q)}</h2>`;if(q.c===7)h+=`<p>${esc(q.h||'Угадайте')}</p>`;
 if(q.c===8){if(s.phase==='bid'){let b=mode==='mobile'?remoteBids:s.bids;h+=bidsHTML(b);
 if(mode==='classic')h+=`<p>Ход: ${team(s.bidturn)}</p><input id="bid" type="number" min="1" max="100" value="${Math.max(...b)+1}">`+btn('Ставка','classicBid()','primary')+btn('Пас / начать','auctionStart()');
 else h+='<p class="muted">Ставки поступают с телефонов. Начните, когда обе команды готовы.</p><button id="auction-start" class="primary" onclick="auctionStart()" '+(!Math.max(...b)||b[0]===b[1]?'disabled':'')+'>▶ Начать выполнение</button>'}
 else if(['timed','paused'].includes(s.phase)){h+=`<p>${team(s.winner)}: назовите ${s.bids[s.winner]} ответов</p><p>Названо: <strong>${s.count}</strong> ${btn('−','count(-1)')}${btn('+','count(1)')}</p>`+timerUI()+btn(rec?'⏹ Остановить запись':'🎙 Запись устного ответа','record()')}
 else{h+=`<p>${team(s.winner)} · названо ${s.count} из ${s.bids[s.winner]}</p>`+btn(rec?'⏹ Остановить запись':'🎙 Запись устного ответа','record()');if(s.judged[0]===null)h+=btn('Выполнена +2','judgeAuction(true)','primary',!!rec)+btn('Не выполнена: сопернику +2','judgeAuction(false)','',!!rec);else c+=btn('Следующее задание','next()','primary',!!rec);}}
 else if(['timed','paused'].includes(s.phase))h+=`<p class="muted">${mode==='mobile'?'Запишите ответ на телефоне.':'Обсудите и запишите ответ на бумаге.'}</p>`+timerUI();
 else if(s.phase==='locked')h+='<p class="ready-label">Время вышло. Ответы зафиксированы.</p>'+btn('Показать ответы','reveal()','primary');
 else if(s.phase==='respond')h+=`<h3>Отвечают ${team((s.i%2+s.turn)%2)}</h3><p class="muted">Зачитайте ответ с бумаги. Запись необязательна.</p>`+btn(rec?'⏹ Остановить запись':'🎙 Записать ответ','record()')+btn(s.turn?'Показать ответ':'Передать ход','responseNext()','primary',!!rec||capturePending);
 else if(s.phase==='reveal'){h+=`<div class="answer"><strong>Правильный ответ</strong><h2>${esc(q.a)}</h2></div><div class="answer-grid">`+s.names.map((n,i)=>`<div class="result-panel ${colors[i]}"><h3>${team(i)}</h3>${mode==='mobile'?'<p class="written" id="written-'+i+'">'+esc(remoteAnswers[i]||'— нет ответа —')+'</p>':''}${s.judged[i]===null?btn('Верно +1',`judge(${i},1)`,'primary')+btn('Неверно',`judge(${i},0)`):`<p class="ready-label">${s.judged[i]?'✓ Верно +1':'✗ Неверно'}</p>`}</div>`).join('')+'</div>';if(s.judged.every(x=>x!==null))c+=btn('Следующий вопрос','next()','primary')}
 }
 if(!rec&&!capturePending)c+=btn('Пропустить','skip()');}
 c+=btn('В меню','menu()','',!!rec||capturePending)+btn('Сброс игры','reset()','',!!rec||capturePending);if(mode==='mobile')c+=btn('Закрыть комнату','closeRoom()','',!!rec||capturePending);
 $('card').innerHTML=h;$('controls').innerHTML=c;if(s.phase==='lobby'){for(let i=0;i<2;i++)makeQR(joinLink(i),$('qr-'+i))}
 if(clips.length&&(['reveal','judge'].includes(s.phase)||q?.c===8))clips.forEach(x=>{let label=document.createElement('p');label.className='muted';label.textContent='🎙 '+s.names[x.who];let a=document.createElement('audio');a.controls=true;a.src=x.url;$('card').append(label,a)});hostClock()}
$('home').onclick=e=>{e.preventDefault();if(!phone)menu()};
function phonePath(p){return 'rooms/'+phone.room+'/'+p}
function setPhoneStatus(v){phoneStatus=v||'';let el=$('phone-status');if(el)el.textContent=phoneStatus}
function soundEnable(){initAudio();phoneSound=true;beep();let el=$('sound-btn');if(el){el.textContent='🔔 Звук включён';el.disabled=true}}
async function joinPhone(params){phone={room:params.get('join'),team:params.get('team'),token:params.get('token')};if(!/^[a-f0-9]{32}$/.test(phone.room||'')||!colors.includes(phone.team)||!(/^[a-f0-9]{32}$/.test(phone.token||''))){loading('Неверная ссылка команды. Отсканируйте QR-код снова.');return}
 $('menu').hidden=true;$('play').hidden=true;$('phone').hidden=false;$('phone-head').innerHTML=`<div class="phone-team ${phone.team}">${phone.team==='red'?'🔴 Красные':'🔵 Синие'}</div>`;
 $('phone-card').innerHTML='<p>Подключение к комнате…</p>';try{await initFB();await waitConnected();await fb.put(phonePath('claims/'+phone.team),{uid:fb.uid,token:phone.token});phoneReady=true;phoneUnsubs.push(fb.watch(phonePath('state'),state=>{if(!state){phoneError='Комната закрыта.';updateNetwork();$('phone-card').innerHTML='<p>Комната закрыта. Отсканируйте новый QR-код.</p>';phoneState=null;return}phoneError='';const prev=phoneState,newRound=state.round!==phoneRound;phoneState=state;if(newRound){phoneRound=state.round;phoneAnswerVersion++;phoneAckVersion=phoneAnswerVersion;phoneLastSent='';phoneLastAck='';phoneExpired=false;phoneStatus='';phoneBid=[0,0];clearList(phoneRoundUnsubs);if(state.category>=0&&state.category<8)restoreAnswer();if(state.category===8)watchPhoneBids();}
 if(!newRound&&prev?.phase==='timed'&&['locked','judge','respond','reveal'].includes(state.phase)&&!phoneExpired){phoneExpired=true;beep()}
 const structural=newRound||!prev||prev.phase!==state.phase||prev.category!==state.category||prev.winner!==state.winner;
 if(structural)renderPhone();else updatePhoneClock();updatePhoneHeader();updateNetwork()},e=>{phoneError=actionError(e);phoneState=null;updateNetwork();$('phone-card').innerHTML='<p>Комната недоступна. Проверьте ссылку и правила Firebase.</p>'}));}catch(e){phoneError=actionError(e);updateNetwork();$('phone-card').innerHTML='<p>Не удалось войти. Возможно, QR-код уже использован другим телефоном или комната закрыта.</p>'+btn('Повторить подключение','location.reload()','primary')}}
let phoneRoundUnsubs=[];
function updatePhoneHeader(){if(!phoneState)return;let i=colors.indexOf(phone.team),n=phoneState.names?.[i]|| (i?'Синие':'Красные');$('phone-head').innerHTML=`<div class="phone-team ${phone.team}">${i?'🔵':'🔴'} ${esc(n)} · ${phoneState.score?.[i]??0}</div>`}
async function restoreAnswer(){const r=phoneRound,version=phoneAnswerVersion;try{const v=await fb.read(phonePath('answers/'+r+'/'+phone.team));if(r!==phoneRound||version!==phoneAnswerVersion||phoneLastSent!=='')return;phoneLastSent=phoneLastAck=typeof v==='string'?v:'';if($('phone-answer'))$('phone-answer').value=phoneLastSent;if(v!==null){setPhoneStatus('Ответ восстановлен');if(!['timed','paused','lobby'].includes(phoneState?.phase))renderPhone()}}catch{}}
function watchPhoneBids(){const r=phoneRound;phoneRoundUnsubs.push(fb.watch(phonePath('bids/'+r),v=>{if(r!==phoneRound)return;phoneBid=colors.map(c=>v?.[c]||0);updatePhoneBids()},e=>setPhoneStatus(actionError(e))))}
function updatePhoneBids(){for(let i=0;i<2;i++)if($('phone-bid-'+i))$('phone-bid-'+i).textContent=phoneBid[i]||'—';let el=$('phone-bid-status');if(el)el.textContent=phoneBid[0]===phoneBid[1]?(phoneBid[0]?'Ничья — повысьте ставку':'Ожидаем ставки'):(colors[phoneBid[0]>phoneBid[1]?0:1]===phone.team?'Ваша ставка лидирует':'Соперник лидирует')}
function canType(){return phoneReady&&connected&&phoneState?.category<8&&phoneState?.category>=0&&phoneState?.phase==='timed'&&now()<phoneState.deadline}
function phoneMs(){return phoneState?.phase==='timed'?Math.max(0,phoneState.deadline-now()):phoneState?.phase==='paused'?phoneState.remaining||0:0}
function updatePhoneClock(){if(!phoneState)return;let ms=phoneMs(),el=$('phone-clock');if(el){el.textContent=displayClock(ms);el.classList.toggle('urgent',ms<=5000&&phoneState.phase==='timed')}
 let input=$('phone-answer'),send=$('phone-send');if(input)input.disabled=!canType();if(send)send.disabled=!canType();
 const bid=$('phone-bid-input'),bidBtn=$('phone-bid-submit');if(bid)bid.disabled=!connected||phoneState.phase!=='bid';if(bidBtn)bidBtn.disabled=!connected||phoneState.phase!=='bid'||phoneBidBusy;
 if(phoneState.phase==='timed'&&ms>0)phoneExpired=false;
 if(phoneState.phase==='timed'&&ms<=0&&!phoneExpired){phoneExpired=true;beep();if(input)setPhoneStatus('Время вышло. Ввод закрыт.')}
}
function phoneTimer(){return `<div class="timer" id="phone-clock">${displayClock(phoneMs())}</div>`+(phoneState.phase==='paused'?'<p class="ready-label">⏸ Пауза</p>':'')}
function renderPhone(){const p=phoneState;if(!p)return;let h=`<p class="tag">Игра ${p.game} · ${Math.min(p.index+1,p.total)} / ${p.total}${p.category>=0?' · '+labels[p.category]:''}</p>`;
 if(p.phase==='lobby')h+='<h2>Вы в игре!</h2><p>Ожидайте начала на общем экране.</p>';
 else if(p.phase==='final')h+='<h2>🎉 Игра окончена!</h2><p>Посмотрите результаты на главном экране.</p>';
 else if(p.category===9){if(['ready','peek'].includes(p.phase))h+='<h2>Крокодил</h2><p>Задание только на главном компьютере.</p>';else if(['timed','paused'].includes(p.phase))h+='<h2>Крокодил</h2>'+phoneTimer();else h+='<h2>Время вышло!</h2><p>Оценка на главном экране.</p>';}
 else if(p.category===8){h+=`<h2>${esc(p.question)}</h2>`;if(p.phase==='bid'){h+='<div class="phone-bids"><div>🔴 <strong id="phone-bid-0">—</strong></div><div>🔵 <strong id="phone-bid-1">—</strong></div></div><p id="phone-bid-status"></p><label for="phone-bid-input">Ваша ставка</label><div><input class="bid-input" id="phone-bid-input" type="number" inputmode="numeric" min="1" max="100" placeholder="0"><button id="phone-bid-submit" class="primary" onclick="submitPhoneBid()">Сделать ставку</button></div><p class="phone-note">Можно увеличивать свою ставку. В случае ничьей повысьте её.</p>'}
 else if(['timed','paused'].includes(p.phase))h+=`<p>${esc(p.names?.[p.winner]||'Команда')} выполняет задание устно.</p>`+phoneTimer();else h+='<p>Время вышло. Модератор начисляет баллы.</p>';}
 else {h+=`<h2 class="${p.category===7?'emoji':''}">${esc(p.question)}</h2>${p.hint?'<p>'+esc(p.hint)+'</p>':''}`;
 if(['timed','paused'].includes(p.phase))h+=phoneTimer()+`<label for="phone-answer">Ответ вашей команды</label><textarea id="phone-answer" maxlength="500" placeholder="Напишите ответ…" oninput="sendPhoneAnswer(this.value)" ${canType()?'':'disabled'}>${esc(phoneLastSent)}</textarea><div class="phone-actions"><button id="phone-send" class="primary" onclick="confirmPhoneAnswer()" ${canType()?'':'disabled'}>Сохранить ответ</button></div><p class="phone-note">Ответ сохраняется при вводе. Можно исправлять до окончания времени.</p>`;
 else h+='<h3>Ввод закрыт</h3><div class="answer"><p>Ваш ответ:</p><p>'+esc(phoneLastAck||'— нет подтверждённого ответа —')+'</p></div><p>Правильный ответ и проверка — на общем экране.</p>';}
 h+='<p id="phone-status" class="status"></p><button id="sound-btn" onclick="soundEnable()" '+(phoneSound?'disabled':'')+'>'+(phoneSound?'🔔 Звук включён':'🔔 Включить звук таймера')+'</button>';
 $('phone-card').innerHTML=h;setPhoneStatus(phoneStatus);updatePhoneBids();updatePhoneClock();}
async function sendPhoneAnswer(value,explicit=false){if(!canType())return;const r=phoneRound,v=value.slice(0,500),version=++phoneAnswerVersion;phoneLastSent=v;setPhoneStatus('Сохраняем…');try{await fb.put(phonePath('answers/'+r+'/'+phone.team),v);if(r!==phoneRound)return;if(version>=phoneAckVersion){phoneAckVersion=version;phoneLastAck=v}if(version!==phoneAnswerVersion)return;setPhoneStatus(v?'✓ Ответ сохранён':'Ответ очищен');if(!['timed','paused'].includes(phoneState.phase))renderPhone()}catch(e){if(r===phoneRound&&version===phoneAnswerVersion){setPhoneStatus('Ответ не принят: '+(!canType()?'время вышло или игра на паузе':actionError(e)));if(!canType()){try{const accepted=await fb.read(phonePath('answers/'+r+'/'+phone.team));if(r===phoneRound&&version===phoneAnswerVersion){phoneLastAck=accepted||'';if(!['timed','paused'].includes(phoneState.phase))renderPhone()}}catch{}}}}}
function confirmPhoneAnswer(){const input=$('phone-answer');if(input)sendPhoneAnswer(input.value,true)}
async function submitPhoneBid(){if(phoneBidBusy||!connected||phoneState?.phase!=='bid')return;let v=Number($('phone-bid-input').value),i=colors.indexOf(phone.team);if(!Number.isInteger(v)||v<=phoneBid[i]||v>100){setPhoneStatus('Введите целое число выше вашей ставки (1–100).');return}const r=phoneRound;phoneBidBusy=true;updatePhoneClock();try{await fb.put(phonePath('bids/'+r+'/'+phone.team),v);if(r===phoneRound)setPhoneStatus('✓ Ставка принята')}catch(e){if(r===phoneRound)setPhoneStatus('Ставка не принята: '+actionError(e))}finally{phoneBidBusy=false;updatePhoneClock()}}
clockInterval=setInterval(()=>{if(phone)updatePhoneClock();else if(s&&s.phase==='timed')hostClock()},100);
const params=new URLSearchParams(location.hash.slice(1));if(params.has('join'))joinPhone(params);else menu();
