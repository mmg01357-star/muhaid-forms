(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const config=window.MUHAID_SUPABASE_CONFIG||{};
  const auth={client:null,user:null,profile:null,authorized:false,offline:false,users:[],projects:[]};
  window.MUHAID_AUTH=auth;
  function passwordSetupIntent(){const params=[new URLSearchParams(location.hash.replace(/^#/,'') ),new URLSearchParams(location.search.replace(/^\?/,'') )];for(const item of params){const type=item.get('type')||item.get('auth_flow')||'';if(['invite','recovery'].includes(type))return type;}return params.some(item=>item.has('access_token')||item.has('code'))?'setup':''}
  const initialPasswordSetupIntent=passwordSetupIntent();
  let resolveReady,readyResolved=false,needsPasswordSetup=!!initialPasswordSetupIntent;
  let lastSeenUserId='',accessCheckSequence=0;
  const ACCESS_CACHE='muhaid-forms-access-v2:';
  const CACHE_TTL=30*24*60*60*1000;
  const GLOBAL_SCOPE='*';
  const RIYADH={project_code:'riyadh',display_name:'الرياض',active:true};
  window.MUHAID_AUTH_READY=new Promise(resolve=>{resolveReady=resolve});
  function resolveInitial(result){if(readyResolved)return;readyResolved=true;resolveReady(result)}
  function say(id,message,kind='info'){const node=$(id);if(!node)return;node.textContent=message||'';node.dataset.kind=kind}
  function authMessage(message,kind='info'){say('authMessage',message,kind)}
  function clearInviteLink(inputId,panelId){const input=$(inputId),panel=$(panelId);if(input)input.value='';if(panel)panel.hidden=true}
  function showInviteLink(inputId,panelId,url){const input=$(inputId),panel=$(panelId);if(!input||!panel||typeof url!=='string'||!url)return false;input.value=url;panel.hidden=false;return true}
  function canAdmin(profile=auth.profile){return profile?.role==='global_admin'||(profile?.role==='admin'&&profile?.project_code!==GLOBAL_SCOPE)}
  async function copyInviteLink(button){const input=$(button.dataset.copyInvite),statusId=button.dataset.copyStatus;if(!input?.value){say(statusId,'لا يوجد رابط لنسخه.','error');return}let copied=false;try{await navigator.clipboard.writeText(input.value);copied=true}catch(_){try{input.focus();input.select();copied=document.execCommand('copy')}catch(_){copied=false}}say(statusId,copied?'تم نسخ الرابط؛ أرسله يدويًا إلى المستخدم المقصود عبر WhatsApp.':'تعذر النسخ التلقائي؛ حدّد الرابط وانسخه يدويًا.',copied?'success':'error')}
  function setMode(mode){
    if(mode!=='bootstrap')clearInviteLink('bootstrapInviteLink','bootstrapLinkPanel');
    const activeForm=mode==='password'?'setPasswordForm':`${mode}Form`;
    for(const id of ['loginForm','resetForm','bootstrapForm','setPasswordForm'])if($(id))$(id).hidden=id!==activeForm;
    const title={login:'تسجيل الدخول',reset:'استعادة كلمة المرور',bootstrap:'تهيئة مسؤول التطبيق الأول',password:'تعيين كلمة المرور'}[mode]||'تسجيل الدخول';
    $('authTitle').textContent=title;
    $('authPrompt').textContent=mode==='login'?'سجّل الدخول بحساب تمت إضافته إلى أحد مشاريع التطبيق.':mode==='reset'?'أدخل البريد المرتبط بحسابك وسنرسل رابط استعادة كلمة المرور.':mode==='bootstrap'?'أدخل بريد المسؤول الأول ورمز الإعداد؛ سيظهر رابط الدعوة لنسخه ومشاركته يدويًا.':'أدخل كلمة مرور جديدة، ثم أكدها في الحقل التالي لإكمال الدعوة أو الاستعادة.';
    authMessage('');
  }
  function showPasswordSetup(message,kind='info'){
    auth.authorized=false;auth.offline=false;
    document.body.classList.remove('authenticated');
    $('authScreen').hidden=false;$('accountBlock').hidden=true;$('adminNavButton').hidden=true;
    setMode('password');authMessage(message,kind);
  }
  function revealAuth(message='',kind='info'){
    auth.authorized=false;auth.offline=false;
    clearInviteLink('adminInviteLink','adminInviteLinkPanel');
    document.body.classList.remove('authenticated');
    $('authScreen').hidden=false;$('accountBlock').hidden=true;$('adminNavButton').hidden=true;
    setMode('login');if(message)authMessage(message,kind);
  }
  function siteRedirect(){return`${location.origin}${location.pathname}`}
  function networkFailure(error){const text=String(error?.message||error||'').toLowerCase();return!navigator.onLine||/failed to fetch|network|load failed|fetch error|offline/.test(text)}
  function validAccessRow(value){return value&&value.active===true&&typeof value.project_code==='string'&&((value.project_code===GLOBAL_SCOPE&&value.role==='global_admin')||(value.project_code!==GLOBAL_SCOPE&&['admin','user'].includes(value.role)))}
  function cachedAccess(userId){try{const value=JSON.parse(localStorage.getItem(ACCESS_CACHE+userId)||'null');if(validAccessRow(value)&&Date.now()-Number(value.checkedAt||0)<CACHE_TTL)return value;return null}catch(_){return null}}
  function cacheAccess(userId,profile){try{localStorage.setItem(ACCESS_CACHE+userId,JSON.stringify({...profile,checkedAt:Date.now()}))}catch(_){}}
  async function verifyAccess(user){
    try{
      const {data,error}=await auth.client.from('user_access').select('project_code,role,active').eq('user_id',user.id).eq('active',true);
      if(error){if(networkFailure(error)){const cached=cachedAccess(user.id);if(cached)return{profile:cached,offline:true};}return{error};}
      const rows=Array.isArray(data)?data:[];
      const profile=rows.find(row=>row.project_code===GLOBAL_SCOPE&&row.role==='global_admin')||rows.find(row=>row.project_code==='riyadh')||rows.find(row=>row.project_code!==GLOBAL_SCOPE&&['admin','user'].includes(row.role));
      if(!profile||!validAccessRow(profile))return{denied:true};
      cacheAccess(user.id,profile);return{profile,offline:false};
    }catch(error){if(networkFailure(error)){const cached=cachedAccess(user.id);if(cached)return{profile:cached,offline:true};}return{error};}
  }
  function showAccount(user,profile,offline){
    auth.user=user;auth.profile=profile;auth.authorized=true;auth.offline=offline;lastSeenUserId=user.id;
    document.body.classList.add('authenticated');$('authScreen').hidden=true;$('accountBlock').hidden=false;
    $('accountEmail').textContent=user.email||'حساب المستخدم';$('accountEmail').title=user.email||'';
    $('accountRole').textContent=profile.role==='global_admin'?'مسؤول عام':profile.role==='admin'?'مسؤول مشروع':'مستخدم';
    $('adminNavButton').hidden=!canAdmin(profile);
    const onlineText=$('onlineText');if(offline&&onlineText)onlineText.textContent='دخول سابق محفوظ · دون اتصال';
    if(!readyResolved)resolveInitial({authorized:true,userId:user.id});
    window.dispatchEvent(new Event('muhaid-auth:authorized'));
  }
  async function acceptSession(session){
    if(!session?.user){if(needsPasswordSetup){showPasswordSetup('لم يتم العثور على جلسة صالحة للرابط. افتح رابط الدعوة الأصلي أو اطلب رابطًا جديدًا.','error');resolveInitial({authorized:false,passwordSetup:true});return;}revealAuth();resolveInitial({authorized:false});return;}
    const user=session.user;
    if(lastSeenUserId&&lastSeenUserId!==user.id){location.reload();return;}
    if(needsPasswordSetup){auth.user=user;showPasswordSetup('أنشئ كلمة مرور جديدة لإكمال الدعوة أو الاستعادة.');resolveInitial({authorized:false,passwordSetup:true});return;}
    const sequence=++accessCheckSequence,result=await verifyAccess(user);
    if(sequence!==accessCheckSequence)return;
    if(result.profile){showAccount(user,result.profile,result.offline);if(result.offline)authMessage('تعذر التحقق عبر الإنترنت؛ سُمح بالعمل دون اتصال بناءً على آخر صلاحية محفوظة. سيُعاد التحقق عند عودة الاتصال.');return;}
    if(result.denied){await auth.client.auth.signOut({scope:'local'});revealAuth('هذا الحساب غير مفعّل لأي مشروع. تواصل مع مسؤول التطبيق.','error');resolveInitial({authorized:false});return;}
    if(result.error){revealAuth(navigator.onLine?'تعذر التحقق من صلاحية الحساب. حاول مجددًا.':'لا يوجد اتصال ولا توجد صلاحية محفوظة لهذا الجهاز. اتصل بالإنترنت ثم سجّل الدخول.','error');resolveInitial({authorized:false});return;}
  }
  function processAuthEvent(event,session){
    if(event==='SIGNED_OUT'){
      if(auth.user?.id)lastSeenUserId=auth.user.id;
      auth.user=null;auth.profile=null;if(needsPasswordSetup){showPasswordSetup('جلسة الدعوة غير متاحة. افتح رابط الدعوة الأصلي أو اطلب رابطًا جديدًا.','error');resolveInitial({authorized:false,passwordSetup:true});return;}revealAuth('تم تسجيل الخروج.');resolveInitial({authorized:false});return;
    }
    if(event==='PASSWORD_RECOVERY')needsPasswordSetup=true;
    if(!session){if(event==='INITIAL_SESSION'){if(needsPasswordSetup){showPasswordSetup('جارٍ التحقق من رابط الدعوة أو الاستعادة…');resolveInitial({authorized:false,passwordSetup:true});return;}revealAuth();resolveInitial({authorized:false});}return;}
    if(needsPasswordSetup){auth.user=session.user;showPasswordSetup('أنشئ كلمة مرور جديدة لإكمال الدعوة أو الاستعادة.');resolveInitial({authorized:false,passwordSetup:true});return;}
    if(['INITIAL_SESSION','SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED'].includes(event))acceptSession(session);
  }
  function selectedProject(){return $('adminProjectSelect')?.value||((auth.profile?.role==='global_admin')?'riyadh':auth.profile?.project_code||'riyadh')}
  async function callManage(body){
    if(!auth.client||!auth.authorized||!canAdmin())throw new Error('يلزم تسجيل الدخول بحساب مسؤول نشط.');
    const payload={...body};if(body.action!=='projects'&&payload.project_code===undefined)payload.project_code=selectedProject();
    const {data,error}=await auth.client.functions.invoke('manage-users',{body:payload});
    if(error){let message=data?.error||'';if(!message&&error.context?.clone){try{const details=await error.context.clone().json();message=details?.error||''}catch(_){}}throw new Error(message||error.message||'تعذر تنفيذ الطلب.');}
    if(data?.error)throw new Error(data.error);
    return data;
  }
  function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
  function roleLabel(role){return role==='global_admin'?'مسؤول عام':role==='admin'?'مسؤول مشروع':'مستخدم';}
  function updateProjectCaption(){const code=selectedProject(),project=auth.projects.find(item=>item.project_code===code);const scope=$('adminScope');if(scope)scope.textContent=code==='*'?'صلاحية عامة لكل المشاريع':`مشروع: ${project?.display_name||code}`;const form=$('inviteUserForm');if(form)form.hidden=code==='*';}
  function renderUsers(){
    const list=$('adminUsersList');if(!list)return;
    const users=auth.users||[],scope=selectedProject();
    if(!users.length){list.innerHTML=`<div class="admin-empty">${scope==='*'?'لا توجد حسابات أو صلاحيات مسجلة بعد.':'لا يوجد مستخدمون مضافون إلى هذا المشروع بعد.'}</div>`;return;}
    list.innerHTML=users.map(user=>{
      const status=user.status==='invited'?'بانتظار قبول الدعوة':user.status==='inactive'?'موقوف':'نشط';
      const mine=user.user_id===auth.user?.id;
      const globalRow=user.role==='global_admin'&&user.project_code==='*';
      const controls=globalRow?`<div class="admin-user-controls"><span class="admin-status">كل المشاريع · ${roleLabel(user.role)}</span></div>`:`<div class="admin-user-controls"><label class="admin-role-control">الدور في ${escapeHtml(user.project_name)}<select data-access-role data-user-id="${escapeHtml(user.user_id)}" data-project-code="${escapeHtml(user.project_code)}" aria-label="الدور لـ ${escapeHtml(user.email)} في ${escapeHtml(user.project_name)}"><option value="user" ${user.role==='user'?'selected':''}>مستخدم</option><option value="admin" ${user.role==='admin'?'selected':''}>مسؤول مشروع</option></select></label><button class="mini ${user.active?'red':''}" type="button" data-access-toggle data-user-id="${escapeHtml(user.user_id)}" data-project-code="${escapeHtml(user.project_code)}">${user.active?'إيقاف الوصول':'إعادة التفعيل'}</button></div>`;
      return `<article class="admin-user-row"><div class="admin-user-main"><strong dir="ltr">${escapeHtml(user.email)}</strong><div class="admin-user-meta"><span class="admin-status admin-status-${escapeHtml(user.status)}">${status}</span><span class="admin-user-project">${escapeHtml(user.project_name)}</span>${mine?'<span class="admin-self">أنت</span>':''}</div></div>${controls}</article>`;
    }).join('');
  }
  async function loadProjects(){
    const select=$('adminProjectSelect');if(!select)return;
    try{
      const data=await callManage({action:'projects'});
      auth.projects=Array.isArray(data.projects)?data.projects:[RIYADH];
      const options=[];
      if(data.global)options.push('<option value="*">كل المشاريع</option>');
      for(const project of auth.projects)options.push(`<option value="${escapeHtml(project.project_code)}">${escapeHtml(project.display_name)}</option>`);
      select.innerHTML=options.join('');
      const preferred=auth.profile?.role==='global_admin'?'riyadh':auth.profile?.project_code;
      select.value=auth.projects.some(project=>project.project_code===preferred)?preferred:(data.global?'*':auth.projects[0]?.project_code||'riyadh');
      updateProjectCaption();
    }catch(error){
      auth.projects=[RIYADH];select.innerHTML='<option value="riyadh">الرياض</option>';select.value=auth.profile?.role==='global_admin'?'riyadh':(auth.profile?.project_code||'riyadh');updateProjectCaption();say('adminMessage',error.message,'error');
    }
  }
  async function refreshUsers(){
    if(!auth.authorized||!canAdmin()||auth.offline){say('adminMessage',auth.offline?'إدارة المستخدمين تحتاج اتصالًا بالإنترنت.':'','error');return;}
    say('adminMessage','جارٍ تحميل قائمة الصلاحيات…');$('adminUsersList').innerHTML='<div class="admin-empty">جارٍ التحميل…</div>';
    try{const data=await callManage({action:'list',project_code:selectedProject()});auth.users=Array.isArray(data.users)?data.users:[];renderUsers();say('adminMessage',`تم تحميل ${auth.users.length} صلاحية مستخدم.`);}
    catch(error){auth.users=[];$('adminUsersList').innerHTML='<div class="admin-empty">تعذر تحميل المستخدمين.</div>';say('adminMessage',error.message,'error');}
  }
  async function inviteUser(event){
    event.preventDefault();const email=$('inviteEmail').value.trim().toLowerCase(),role=$('inviteRole').value,projectCode=selectedProject();
    if(!email)return;if(projectCode==='*'){say('adminMessage','اختر مشروعًا محددًا قبل إضافة مستخدم.','error');return;}
    clearInviteLink('adminInviteLink','adminInviteLinkPanel');say('adminMessage','جارٍ إضافة المستخدم للمشروع…');$('inviteUserButton').disabled=true;
    try{
      const data=await callManage({action:'invite',email,role,project_code:projectCode});
      $('inviteEmail').value='';let completionMessage='';
      if(data?.invite_url){showInviteLink('adminInviteLink','adminInviteLinkPanel',data.invite_url);completionMessage=data.link_type==='recovery'?`الحساب ${email} موجود بالفعل؛ تم إنشاء رابط استعادة كلمة المرور لنفس الحساب دون تغيير دوره أو حالته أو صلاحياته. انسخه وأرسله يدويًا عبر WhatsApp.`:`تم إنشاء رابط دعوة ${email}. انسخه وأرسله يدويًا إلى صاحب البريد المقصود عبر WhatsApp.`;}
      else if(data?.existing_account){completionMessage=`الحساب ${email} موجود بالفعل؛ أُضيفت له صلاحية المشروع دون إنشاء حساب مكرر.`;}
      else throw new Error('لم يرجع الخادم نتيجة إضافة صالحة.');
      await refreshUsers();
      say('adminMessage',completionMessage);
    }catch(error){say('adminMessage',error.message,'error');}
    finally{$('inviteUserButton').disabled=false;}
  }
  async function updateAccess(row,changes){
    say('adminMessage','جارٍ حفظ الصلاحية…');
    try{
      const data=await callManage({action:'update',user_id:row.user_id,project_code:row.project_code,role:changes.role??row.role,active:changes.active??row.active});
      await refreshUsers();
      if(row.user_id===auth.user?.id)await acceptSession({user:auth.user});
      return data;
    }catch(error){say('adminMessage',error.message,'error');renderUsers();}
  }
  function bindAuthForms(){
    $('loginForm').addEventListener('submit',async event=>{
      event.preventDefault();const email=$('loginEmail').value.trim().toLowerCase(),password=$('loginPassword').value;
      if(!auth.client){authMessage('إعداد Supabase غير مكتمل.','error');return;}
      authMessage('جارٍ تسجيل الدخول…');
      const {error}=await auth.client.auth.signInWithPassword({email,password});
      if(error){authMessage('تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور أو اطلب دعوة من المسؤول.','error');return;}
      $('loginPassword').value='';authMessage('تم تسجيل الدخول؛ جارٍ التحقق من صلاحيات المشاريع.');
    });
    $('showResetButton').addEventListener('click',()=>setMode('reset'));
    $('showBootstrapButton').addEventListener('click',()=>setMode('bootstrap'));
    $('backToLoginFromReset').addEventListener('click',()=>setMode('login'));
    $('backToLoginFromBootstrap').addEventListener('click',()=>setMode('login'));
    $('resetForm').addEventListener('submit',async event=>{
      event.preventDefault();if(!auth.client){authMessage('إعداد Supabase غير مكتمل.','error');return;}
      const email=$('resetEmail').value.trim().toLowerCase();authMessage('جارٍ إرسال رابط الاستعادة…');
      const {error}=await auth.client.auth.resetPasswordForEmail(email,{redirectTo:siteRedirect()});
      authMessage(error?'تعذر إرسال رابط الاستعادة. تحقق من إعداد البريد وحاول مجددًا.':'إذا كان الحساب موجودًا، ستصل رسالة استعادة إلى البريد المدخل.');
    });
    $('bootstrapForm').addEventListener('submit',async event=>{
      event.preventDefault();if(!auth.client){authMessage('إعداد Supabase غير مكتمل.','error');return;}
      const email=$('bootstrapEmail').value.trim().toLowerCase(),setupToken=$('bootstrapToken').value,submitButton=$('bootstrapForm').querySelector('[type="submit"]');clearInviteLink('bootstrapInviteLink','bootstrapLinkPanel');submitButton.disabled=true;authMessage('جارٍ إنشاء رابط دعوة مسؤول التطبيق الأول…');
      let data,error;try{({data,error}=await auth.client.functions.invoke('bootstrap-admin',{body:{action:'bootstrap',email,setup_token:setupToken}}))}catch(_){$('bootstrapToken').value='';submitButton.disabled=false;authMessage('تعذر الاتصال بخدمة تهيئة المسؤول. أدخل رمز الإعداد وحاول مجددًا.','error');return;}
      $('bootstrapToken').value='';submitButton.disabled=false;
      if(error||!data?.ok||!data?.invite_url){authMessage(data?.error||'تعذر إنشاء رابط الدعوة. تحقق من إعداد Supabase ورمز التهيئة.','error');return;}
      $('bootstrapEmail').value='';showInviteLink('bootstrapInviteLink','bootstrapLinkPanel',data.invite_url);authMessage('تم إنشاء رابط دعوة المسؤول الأول. انسخه وأرسله يدويًا للمستخدم المقصود عبر WhatsApp.');
    });
    $('setPasswordForm').addEventListener('submit',async event=>{
      event.preventDefault();const password=$('newPassword').value,confirm=$('confirmPassword').value;
      if(password.length<8){authMessage('استخدم كلمة مرور من 8 أحرف على الأقل.','error');return;}
      if(password!==confirm){authMessage('كلمتا المرور غير متطابقتين.','error');return;}
      authMessage('جارٍ حفظ كلمة المرور…');const {error}=await auth.client.auth.updateUser({password});
      if(error){authMessage('تعذر حفظ كلمة المرور. افتح أحدث رابط دعوة أو استعادة وحاول مجددًا.','error');return;}
      needsPasswordSetup=false;$('newPassword').value='';$('confirmPassword').value='';history.replaceState({},document.title,siteRedirect());
      const {data}=await auth.client.auth.getSession();if(data.session)await acceptSession(data.session);else{setMode('login');authMessage('تم حفظ كلمة المرور. سجّل الدخول الآن.');}
    });
    $('signOutButton').addEventListener('click',async()=>{clearInviteLink('adminInviteLink','adminInviteLinkPanel');if(auth.client)await auth.client.auth.signOut({scope:'local'});});
    $('adminNavButton').addEventListener('click',async()=>{if(!auth.authorized||!canAdmin())return;clearInviteLink('adminInviteLink','adminInviteLinkPanel');window.MUHAID_APP?.showAdmin();await loadProjects();await refreshUsers();});
    $('adminBackButton').addEventListener('click',()=>{clearInviteLink('adminInviteLink','adminInviteLinkPanel');window.MUHAID_APP?.showBasics();});
    $('refreshUsersButton').addEventListener('click',refreshUsers);
    $('adminProjectSelect').addEventListener('change',async()=>{clearInviteLink('adminInviteLink','adminInviteLinkPanel');updateProjectCaption();await refreshUsers();});
    $('inviteUserForm').addEventListener('submit',inviteUser);
    document.querySelectorAll('[data-copy-invite]').forEach(button=>button.addEventListener('click',()=>copyInviteLink(button)));
    $('adminUsersList').addEventListener('click',async event=>{const button=event.target.closest('[data-access-toggle]');if(!button)return;const row=auth.users?.find(user=>user.user_id===button.dataset.userId&&user.project_code===button.dataset.projectCode);if(!row)return;await updateAccess(row,{active:!row.active});});
    $('adminUsersList').addEventListener('change',async event=>{const select=event.target.closest('[data-access-role]');if(!select)return;const row=auth.users?.find(user=>user.user_id===select.dataset.userId&&user.project_code===select.dataset.projectCode);if(!row)return;await updateAccess(row,{role:select.value});});
    window.addEventListener('online',()=>{if(auth.user)acceptSession({user:auth.user});});
    window.addEventListener('focus',()=>{if(auth.user&&navigator.onLine)acceptSession({user:auth.user});});
  }
  async function checkBootstrap(){if(!auth.client)return;const button=$('showBootstrapButton');button.hidden=true;try{const {data,error}=await auth.client.functions.invoke('bootstrap-admin',{body:{action:'status'}});if(!error&&data?.available)button.hidden=false;}catch(_){button.hidden=true;}}
  bindAuthForms();
  if(!window.supabase?.createClient||!config.url||!config.publishableKey){revealAuth('إعداد Supabase غير مكتمل؛ أضف رابط المشروع ومفتاحه العام في ملف الإعداد المحلي.','error');resolveInitial({authorized:false,configMissing:true});return;}
  auth.client=window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit',storageKey:'muhaid-forms-auth-v1'}});
  auth.client.auth.onAuthStateChange((event,session)=>{setTimeout(()=>processAuthEvent(event,session),0);});
  checkBootstrap();
  window.addEventListener('muhaid-auth:authorized',()=>{if(auth.authorized&&canAdmin())loadProjects();});
  if(needsPasswordSetup){setMode('password');authMessage(`أكمل تعيين كلمة المرور من رابط ${initialPasswordSetupIntent==='invite'?'الدعوة':initialPasswordSetupIntent==='recovery'?'الاستعادة':'الحساب'}؛ أدخلها ثم أكدها.`);}
})();
