/* Standalone authentication only. No old learning controllers or progress keys.
 * SDK v3.10.0 configuration matches the existing site's published configuration.
 * Authentication storage is shared on the same origin; learning storage is not.
 */
export const SITE_ACCOUNT_CONFIG = Object.freeze({
  envId: 'ielts-learning-d5gnsv9d5e3b32220',
  region: 'ap-shanghai',
  publicKey: 'eyJhbGciOiJSUzI1NiIsImtpZCI6ImMyY2VmOWEzLTRhZTYtNGVhZi1hMDIyLTExZTRjZDA0NjA3MSJ9.eyJpc3MiOiJodHRwczovL2llbHRzLWxlYXJuaW5nLWQ1Z25zdjlkNWUzYjMyMjIwLmFwLXNoYW5naGFpLnRjYi1hcGkudGVuY2VudGNsb3VkYXBpLmNvbSIsInN1YiI6ImFub24iLCJhdWQiOiJpZWx0cy1sZWFybmluZy1kNWduc3Y5ZDVlM2IzMjIyMCIsImV4cCI6NDA5Mzc2NzAyNiwiaWF0IjoxNzkwMDgzODI2LCJub25jZSI6IklZR0dGaEdOUlRDbnRUbGN3R0dpb3ciLCJhdF9oYXNoIjoiSVlHR0ZoR05SVENudFRsY3dHR2lvdyIsIm5hbWUiOiJBbm9ueW1vdXMiLCJzY29wZSI6ImFub255bW91cyIsInByb2plY3RfaWQiOiJpZWx0cy1sZWFybmluZy1kNWduc3Y5ZDVlM2IzMjIyMCIsIm1ldGEiOnsicGxhdGZvcm0iOiJQdWJsaXNoYWJsZUtleSJ9LCJyb2xlIjoiYW5vbiIsImlzX2Fub255bW91cyI6dHJ1ZSwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiYW5vbnltb3VzIiwicHJvdmlkZXJzIjpbImFub255bW91cyJdfSwidXNlcl9tZXRhZGF0YSI6eyJuYW1lIjoiQW5vbnltb3VzIn0sInVzZXJfdHlwZSI6IiIsImNsaWVudF90eXBlIjoiY2xpZW50X3VzZXIiLCJpc19zeXN0ZW1fYWRtaW4iOmZhbHNlfQ.nMU30HOsWXMWWUP8dvATHSlpDaDY1VivTjnzUod7VWuf8zPekVd9IaI8b0djSP8SHc6uL9HQkhiIGtXLAGbvFguo6ejdNZzH1om43tqyIGUiCqnykmuMkibmq2MPK9VrTJl4h8BIo7lpd7nd0KnzLHEiGYCRO_tYet1bM6lExHiA7fBu95A3KV-fCXSKWPx2kb3Xdmc_rNgGrcMWd8ky0bI6prESurVbYX-dlDNoHhStarvxUrKQIZYFZ1nSXYY7YyN-nR0rZSEvTmNcfKcjMlqcEny1nTac-_9IoKIOR2tKWcC_LeOwsXheZFxanxnQV6_QvvHubasV9ytaKAfVRg',
  registrationEnabled: true,
});

const AUTH_LOCK = 'ielts-auth-session-v1';
const AUTH_EPOCH = 'ielts-auth-transition-v1';
const IDENTITY_EVENTS = new Set(['SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED', 'PASSWORD_RECOVERY', 'BIND_IDENTITY']);
const hex = value => Array.from(new TextEncoder().encode(value), byte => byte.toString(16).padStart(2, '0')).join('');
export const accountOwner = (envId, uid) => `cb1:${hex(envId)}:${hex(uid)}`;

export function normalizePhone(value) {
  const phone = String(value ?? '').trim().replace(/[\s()-]/g, '').replace(/^(?:\+86|0086)/, '');
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('请输入正确的 11 位中国大陆手机号');
  return phone;
}

export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(email)) {
    throw new Error('请输入有效的邮箱地址');
  }
  return email;
}

function maskEmail(email) {
  const [name, domain] = email.split('@');
  return name.slice(0, 2) + '***@' + domain;
}

function emailResult(result, mode, verifying = false) {
  if (!result?.error) return unwrap(result);
  const error = result.error;
  const reason = [error.code, error.error, error.message].join(' ');
  if (/resource_exhausted|too_many|rate.?limit|频繁/i.test(reason)) throw new Error('操作频繁，请稍后再试');
  if (/login_type_disabled|unimplemented|smtp|email.*disabled/i.test(reason)) throw new Error('邮件服务暂不可用，请稍后再试');
  if (/already.*(used|exist|bound|registered)|already_exists|已被.*使用|已绑定|已注册/i.test(reason) ||
      (mode === 'bind' && /failed_precondition/i.test(reason))) {
    throw new Error('邮箱可能已用于其他账号，请换一个邮箱。当前账号和进度已保留。');
  }
  if (/user.?not.?exist|not_found|user.*not found|用户不存在|未注册/i.test(reason)) {
    throw new Error('请确认邮箱。原手机号用户请先在已登录设备的「我的账号」绑定邮箱。');
  }
  if (verifying && /invalid_argument|invalid.*code|expired|验证码|otp_invalid/i.test(reason)) {
    throw new Error('验证码不正确或已过期，请检查最新邮件');
  }
  throw new Error(verifying ? '验证失败，请检查验证码或稍后重试' : '暂时无法发送验证码，请稍后重试');
}

function unwrap(result) {
  if (result?.error) throw new Error(result.error.message || '账号服务暂时不可用');
  if (!result || !result.data || typeof result.data !== 'object') throw new Error('账号服务返回格式无效');
  return result.data;
}

export function createAccount(options = {}) {
  const host = options.host || globalThis;
  const config = options.config || SITE_ACCOUNT_CONFIG;
  const now = options.now || Date.now;
  const listeners = new Set();
  const cooldowns = new Map();
  let snapshot = Object.freeze({status: 'checking', user: null, revision: 0, error: null});
  let active = true, busy = false, challenge = null, challengeVersion = 0, verificationVersion = 0;
  let auth = null, app = null, subscription = null, setupError = null, verifiedEpoch = null;
  let refreshQueued = false, retryTimer = null, retryDelay = options.retryMs ?? 3000;
  const later = (fn, ms) => { const timer = (host.setTimeout || globalThis.setTimeout)(fn, ms); timer?.unref?.(); return timer; };
  const clearRetry = () => { (host.clearTimeout || globalThis.clearTimeout)(retryTimer); retryTimer = null; };
  function retryRefresh() {
    clearRetry();
    if (!active || setupError) return;
    retryTimer = later(() => { retryTimer = null; queueRefresh(); }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 60000);
  }
  async function readSession(operation) {
    let timer;
    try { return await Promise.race([operation(), new Promise((_,reject)=>{
      timer = later(()=>reject(new Error('账号连接暂时超时，正在自动重试')),options.requestTimeoutMs??20000);
    })]); } finally { (host.clearTimeout||globalThis.clearTimeout)(timer); }
  }

  function publish(status, user = null, error = null) {
    if (!active) return snapshot;
    snapshot = Object.freeze({status, user, revision: snapshot.revision + 1, error});
    for (const listener of listeners) {
      try { listener(snapshot); } catch (error) { host.console?.error?.('Account subscriber failed', error); }
    }
    return snapshot;
  }
  function assertActive() { if (!active) throw new Error('账号连接已关闭'); }
  function epoch() { return host.localStorage?.getItem(AUTH_EPOCH) || ''; }
  function advanceEpoch() {
    if (!host.localStorage || !host.crypto?.randomUUID) throw new Error('当前浏览器无法安全地切换账号');
    const value = host.crypto.randomUUID();
    host.localStorage.setItem(AUTH_EPOCH, value);
    if (epoch() !== value) throw new Error('账号切换未能确认，请重试');
    return value;
  }
  function cancelCode() { challengeVersion++; challenge = null; }
  function invalidate() {
    verificationVersion++;
    verifiedEpoch = null;
    publish('checking');
  }
  function queueRefresh() {
    if (!active || busy || refreshQueued) return;
    refreshQueued = true;
    // Provider callbacks may run while its auth lock is held. Re-enter on the
    // next task rather than awaiting another auth operation inside that lock.
    (host.setTimeout || globalThis.setTimeout)(() => {
      refreshQueued = false;
      if (active && !busy) refresh().catch(() => {});
    }, 0);
  }
  function userIdentity(user) {
    if (!user || typeof user.id !== 'string' || !user.id || user.id.length > 512 || user.is_anonymous === true || (!user.phone && !user.email)) {
      throw new Error('请使用网站的已验证手机或邮箱账号登录');
    }
    let phone = null;
    if (user.phone) {
      try { phone = normalizePhone(user.phone); }
      catch {
        phone = String(user.phone).replace(/[\s()-]/g, '');
        if (!/^\+[1-9]\d{6,14}$/.test(phone)) throw new Error('认证手机号格式无效');
      }
    }
    const email = typeof user.email === 'string' ? user.email : null;
    return Object.freeze({
      id: user.id, uid: user.id, provider: 'cloudbase', owner: accountOwner(config.envId, user.id),
      phone, email, displayName: phone ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : maskEmail(email),
    });
  }

  async function refresh(expected = null) {
    assertActive();
    const ticket = ++verificationVersion;
    let startedEpoch;
    // A foreground verification is not a logout. Keep the verified account
    // visible while the SDK refreshes its own persistent session.
    const previous = snapshot.user;
    publish('checking', previous);
    const unchanged = () => {
      assertActive();
      if (ticket !== verificationVersion || epoch() !== startedEpoch) throw new Error('账号已在其他页面变化，请重新确认');
    };
    try {
      startedEpoch = epoch();
      if (setupError) throw setupError;
      const initial = unwrap(await readSession(()=>auth.getSession()));
      unchanged();
      if (!initial.session) {
        clearRetry(); retryDelay = options.retryMs ?? 3000;
        verifiedEpoch = null;
        if (expected) throw new Error('账号验证尚未完成');
        return publish('guest');
      }
      // getUser(true) asks the provider to validate the session. A cached UID alone is never accepted.
      const user = userIdentity(unwrap(await readSession(()=>auth.getUser(true))).user);
      unchanged();
      const before = initial.session.user?.id || initial.session.sub || initial.user?.id;
      const final = unwrap(await readSession(()=>auth.getSession()));
      unchanged();
      const after = final.session?.user?.id || final.session?.sub || final.user?.id;
      if (!before || !after || before !== user.uid || after !== user.uid) throw new Error('账号会话发生变化，请重新登录');
      if (expected?.uid && user.uid !== expected.uid) throw new Error('登录账号已变化，请重新确认');
      if (expected && user.email?.trim().toLowerCase() !== expected.email) throw new Error('邮箱验证尚未完成，请重新确认');
      verifiedEpoch = startedEpoch;
      clearRetry(); retryDelay = options.retryMs ?? 3000;
      return publish('signed-in', user);
    } catch (error) {
      if (active && ticket === verificationVersion) {
        verifiedEpoch = null;
        const result = publish('unavailable', null, error.message || '暂时无法确认登录状态');
        retryRefresh(); return result;
      }
      return snapshot;
    }
  }

  async function guarded(operation) {
    assertActive();
    if (setupError) throw setupError;
    if (busy) throw new Error('账号操作正在进行，请稍候');
    if (!host.navigator?.locks?.request) throw new Error('当前浏览器暂不支持安全的账号切换，请更新浏览器后重试');
    busy = true;
    try {
      return await host.navigator.locks.request(AUTH_LOCK, {mode: 'exclusive', ifAvailable: true}, async lock => {
        if (!lock) throw new Error('另一页面正在验证账号，请稍后重试');
        return await operation();
      });
    } finally { busy = false; }
  }
  function retryAfter(email) {
    return Math.max(0, Math.ceil(((cooldowns.get(normalizeEmail(email)) || 0) - now()) / 1000));
  }

  // Bind only to a verified session. The learning store continues to use this same UID.
  async function checkBinding(uid) {
    if (snapshot.status === 'checking' && snapshot.user?.uid === uid) await refresh();
    assertIdentity(uid);
    const user = userIdentity(unwrap(await readSession(() => auth.getUser(true))).user);
    assertIdentity(uid);
    if (user.uid !== uid) {
      cancelCode();
      await refresh();
      throw new Error('登录账号已变化，请重新打开「我的账号」');
    }
    if (user.email) throw new Error('此账号已有登录邮箱，请刷新后查看');
  }

  async function sendCode(value, mode = 'login') {
    const email = normalizeEmail(value);
    const uid = mode === 'bind' ? snapshot.user?.uid : null;
    return guarded(async () => {
      if (mode !== 'bind' && snapshot.status === 'checking') await refresh();
      if (!['login','bind','register'].includes(mode)) throw new Error('请重新打开登录窗口');
      if (mode === 'register' && !config.registrationEnabled) throw new Error('注册暂未开放');
      if (mode !== 'bind' && snapshot.status !== 'guest') throw new Error('请先确认当前账号');
      const remaining = retryAfter(email);
      if (remaining) throw new Error(`请在 ${remaining} 秒后重新获取验证码`);
      const version = challengeVersion, startedEpoch = epoch();
      if (mode === 'bind') await checkBinding(uid);
      if (version !== challengeVersion || startedEpoch !== epoch()) throw new Error('请重新打开账号窗口');
      const result = mode === 'bind'
        ? await auth.updateUser({email})
        : await auth.signInWithOtp({email, options:{shouldCreateUser:mode === 'register'}});
      assertActive();
      const data = emailResult(result, mode);
      if (version !== challengeVersion || startedEpoch !== epoch()) throw new Error('账号已变化，请重新获取验证码');
      if (typeof data.verifyOtp !== 'function') throw new Error('邮箱验证码暂不可用');
      cooldowns.set(email, now() + 60000);
      challenge = {version, mode, email, uid, epoch:startedEpoch, verifyOtp:data.verifyOtp};
      return {maskedEmail:maskEmail(email)};
    });
  }

  async function verifyCode(value) {
    const token = String(value ?? '').trim();
    if (!/^\d{4,8}$/.test(token)) throw new Error('请输入邮件中的数字验证码');
    return guarded(async () => {
      const pending = challenge;
      const assertPending = () => {
        if (!pending || pending !== challenge || pending.version !== challengeVersion || pending.epoch !== epoch()) {
          cancelCode();
          throw new Error('验证码步骤已失效，请重新发送');
        }
      };
      assertPending();
      const {mode, email, uid} = pending;
      if (mode === 'bind') {
        await checkBinding(uid);
        assertPending();
      } else {
        if (snapshot.status === 'checking') await refresh();
        assertPending();
        if (snapshot.status !== 'guest') throw new Error('登录状态已变化，请重新确认账号');
        pending.epoch = advanceEpoch();
        invalidate();
      }
      try {
        const reply = await pending.verifyOtp(mode === 'bind' ? {email, token} : {token});
        emailResult(reply, mode, true);
        assertActive();
        assertPending();
      } catch (error) {
        await refresh();
        throw error;
      }
      cancelCode();
      const result = await refresh({email, uid});
      if (result.status !== 'signed-in' || result.user.email?.toLowerCase() !== email || (uid && result.user.uid !== uid)) {
        throw new Error(result.error || '账号验证尚未完成，请重新确认');
      }
      return result;
    });
  }

  async function logout() {
    return guarded(async () => {
      cancelCode();
      advanceEpoch();
      invalidate();
      try {
        unwrap(await auth.signOut());
        return await refresh();
      } catch (error) { await refresh(); throw error; }
    });
  }
  function assertIdentity(uid) {
    assertActive();
    if (!uid || snapshot.status !== 'signed-in' || snapshot.user?.uid !== uid || verifiedEpoch !== epoch()) {
      throw new Error('登录状态已变化，请重新登录后保存；原账号记录仍保留');
    }
    return snapshot.user;
  }
  const onStorage = event => {
    if (event.key === AUTH_EPOCH) { cancelCode(); invalidate(); queueRefresh(); }
  };
  const onReturn = () => queueRefresh();
  const onVisible = () => { if (host.document?.visibilityState !== 'hidden') queueRefresh(); };
  try {
    const sdk = options.sdk || host.IELTSCloudBaseSDK;
    if (!sdk?.init) throw new Error('账号组件未能载入，请刷新后重试');
    if (!config.envId || !config.region || !config.publicKey) throw new Error('网站账号配置不完整');
    app = sdk.init({env: config.envId, region: config.region, accessKey: config.publicKey, persistence: 'local', auth: {detectSessionInUrl: false}});
    auth = app.auth;
    if (!auth || ['getSession', 'getUser', 'signInWithOtp', 'signOut', 'onAuthStateChange'].some(key => typeof auth[key] !== 'function')) {
      throw new Error('需要网站当前的 CloudBase v3 账号组件');
    }
    subscription = auth.onAuthStateChange((event, session) => {
      if (!active || busy) return;
      if (IDENTITY_EVENTS.has(event)) {
        cancelCode(); invalidate(); queueRefresh();
      } else if (event === 'TOKEN_REFRESHED' && snapshot.user && (session?.user?.id || session?.sub) !== snapshot.user.uid) {
        cancelCode(); invalidate(); queueRefresh();
      }
    });
  } catch (error) { setupError = error; }
  host.addEventListener?.('storage', onStorage);
  host.addEventListener?.('focus', onReturn);
  host.addEventListener?.('online', onReturn);
  host.document?.addEventListener?.('visibilitychange', onVisible);
  const ready = refresh();
  async function wordCloud(uid, action, operation = {}) {
    assertIdentity(uid);
    if (!app?.rdb || !['read','commit'].includes(action)) throw new Error('账号云端保存暂不可用');
    const parameters = {expected_subject:uid};
    if (action === 'commit') Object.assign(parameters, {expected_revision:operation.expectedRevision,
      record_state:operation.state, operation_id:operation.operationId});
    const reply = await app.rdb().rpc('word_context_' + action, parameters);
    assertIdentity(uid);
    if (reply?.error || !reply?.data) throw new Error('云端暂未同步，记录已保留在本机，请稍后重试');
    return reply.data;
  }
  return Object.freeze({
    ready, getSession: () => snapshot, refresh, sendCode, verifyCode, cancelCode, retryAfter, logout, assertIdentity, wordCloud,
    // The function does not expose tokens, SDK objects, or old progress APIs.
    subscribe(listener) { assertActive(); listeners.add(listener); listener(snapshot); return () => listeners.delete(listener); },
    dispose() {
      active = false; cancelCode(); verificationVersion++; clearRetry(); listeners.clear();
      subscription?.data?.subscription?.unsubscribe?.();
      host.removeEventListener?.('storage', onStorage);
      host.removeEventListener?.('focus', onReturn);
      host.removeEventListener?.('online', onReturn);
      host.document?.removeEventListener?.('visibilitychange', onVisible);
    },
  });
}
