function syncNativeReminders(snapshot){
 try{window.AndroidAPI?.syncReminders?.(JSON.stringify([...CalendarSeries.entries(snapshot.events||[])]))}catch(e){console.warn('Напоминания не обновлены')}
}

function showNativeNotification(title,message,eventId){
 try{
  if(window.AndroidAPI&&typeof window.AndroidAPI.showNotification==='function'){
   window.AndroidAPI.showNotification(String(title||'Шкафчик'),String(message||''),String(eventId||''));
   return true;
  }
 }catch(err){console.warn('Android notification error',err)}
 return false;
}
window.addEventListener('notificationResult',function(event){
 const result=event.detail||{};
 const status=$('notificationStatus');
 if(status){
  if(result.success)status.textContent='Android успешно принял уведомление.';
  else if(result.error==='permission_denied')status.textContent='Android запретил уведомления. Проверь разрешение в настройках телефона.';
  else status.textContent='Не удалось отправить уведомление: '+(result.error||'неизвестная ошибка');
 }
});
$('exactAlarmBtn').onclick=()=>{
 if(window.AndroidAPI&&typeof window.AndroidAPI.requestExactAlarmAccess==='function'){
  window.AndroidAPI.requestExactAlarmAccess();
  $('notificationStatus').textContent='Открыл настройки точных будильников Android. Разреши доступ и вернись в приложение.';
 }else $('notificationStatus').textContent='Функция доступна только в установленном Android-приложении.';
};
$('notificationSettingsBtn').onclick=()=>{
 if(window.AndroidAPI&&typeof window.AndroidAPI.requestNotificationPermission==='function'){
  window.AndroidAPI.requestNotificationPermission();
  $('notificationStatus').textContent='Проверь разрешение на уведомления в Android.';
 }else $('notificationStatus').textContent='Открой настройки уведомлений Android для приложения.';
};
window.exactAlarmPermissionResult=function(granted){
 const s=$('notificationStatus');
 if(s)s.textContent=granted?'Точные будильники разрешены. Расписание обновлено.':'Точные будильники пока не разрешены. Напоминания могут приходить с задержкой.';
};
window.notificationPermissionResult=function(granted){
 const s=$('notificationStatus');
 if(s)s.textContent=granted?'Уведомления разрешены.':'Уведомления запрещены Android. Разреши их в настройках приложения.';
};
$('testNotificationBtn').onclick=()=>{
 const ok=showNativeNotification('Шкафчик','Уведомления работают. Можно настраивать напоминания о событиях.');
 $('notificationStatus').textContent=ok?'Запрос отправлен Android. Подожди несколько секунд.':'Android API не найден. Открой APK, собранный конструктором с включёнными уведомлениями.';
};
function scanCalendarReminders(){
 if(restoring||!storageReady||typeof window.AndroidAPI?.syncReminders==='function')return;
 if(!Array.isArray(db.events)||!db.events.length)return;
 const now=new Date(),today=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
 const sent=Array.isArray(db.notificationSent)?db.notificationSent:[];
 let changed=false;
 for(let offset=0;offset<=1;offset++){
  const day=new Date(today.getFullYear(),today.getMonth(),today.getDate()+offset,12);
  const keyDate=dayKey(day);
  for(const ev of CalendarSeries.entries(db.events)){
   if(!eventOccursOn(ev,day))continue;
   const time=ev.allDay?'09:00':ev.time||'09:00';
   const parts=time.split(':').map(Number);
   const eventAt=new Date(day.getFullYear(),day.getMonth(),day.getDate(),parts[0]||0,parts[1]||0);
   const remindAt=new Date(eventAt.getTime()-(Number(ev.reminder)||0)*60000);
   const dedupe=String(ev.id)+'|'+keyDate+'|'+remindAt.getTime();
   if(sent.includes(dedupe))continue;
   // Send only near the reminder moment; do not fire stale reminders after an event.
   if(now>=remindAt && now<=new Date(eventAt.getTime()+5*60000)){
    const message=[ev.description||'', ev.allDay?'Весь день':'Время: '+time].filter(Boolean).join('\n');
    if(showNativeNotification(ev.title||'Напоминание',message,ev.id)){
     sent.push(dedupe);changed=true;
    }
   }
  }
 }
 if(changed){db.notificationSent=sent.slice(-500);save();}
}
let reminderScanTimer=null;
function startReminderScanner(){
 if(reminderScanTimer)clearInterval(reminderScanTimer);
 // В Android расписанием управляет системный AlarmManager; JS-проверка остаётся
 // только для запуска приложения в браузере и не дублирует системные уведомления.
 if(window.AndroidAPI&&typeof window.AndroidAPI.syncReminders==='function')return;
 scanCalendarReminders();
 reminderScanTimer=setInterval(scanCalendarReminders,15000);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scanCalendarReminders()});
window.addEventListener('focus',scanCalendarReminders);

window.openReminderEvent=function(id){
 const [eventId,occurrence]=String(id).split('|');
 const ev=Array.from(CalendarSeries.entries(db.events)).find(x=>x.id===eventId);
 if(!ev){console.warn('Reminder event not found',id);return false}
 const p=(occurrence||ev.date||'').split('-').map(Number);
 if(p.length===3&&p.every(Number.isFinite)){
  calendarSelected=new Date(p[0],p[1]-1,p[2]);
  calendarCursor=new Date(p[0],p[1]-1,1);
 }
 setBottomTab('calendar');
 renderCalendar();
 setTimeout(()=>editCalendarEvent(ev.id),180);
 return true;
};

